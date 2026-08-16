import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { EngineResult, Instrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { TradePlan } from "@/components/terminal/TradePlan";
import { SignalsPanel } from "@/components/terminal/SignalsPanel";
import { GlobalFeed } from "@/components/terminal/GlobalFeed";
import { PositionsPanel } from "@/components/terminal/PositionsPanel";
import { RulesPanel } from "@/components/terminal/RulesPanel";
import { StatsPanel } from "@/components/terminal/StatsPanel";
import { SegmentedControl } from "@/components/terminal/primitives";

const TABS = ["PLAN", "SIGNALS", "POSITIONS", "FEED", "STATS", "RULES"] as const;
type Tab = (typeof TABS)[number];

const SNAP_COLLAPSED = 0;
const SNAP_HALF = 0.45;
const SNAP_FULL = 0.92;
const SNAPS = [SNAP_COLLAPSED, SNAP_HALF, SNAP_FULL];
/** Fraction of the container below which the drawer content stays hidden. */
const CONTENT_THRESHOLD = 0.08;

/**
 * Tabbed signal drawer — used as the desktop right-hand panel and the mobile
 * bottom sheet. In `sheet` mode the drawer is a draggable bottom sheet: drag
 * the grip up/down to resize, snap to collapsed / half / full on release, and
 * collapse all the way so the chart takes the whole viewport.
 */
export function PanelsDrawer({
  inst,
  signal,
  result,
  data,
  defaultRisk,
  onSelect,
  className,
  sheet = false,
}: {
  inst: Instrument;
  signal: EngineResult["signals"][number] | null;
  result: EngineResult;
  data: Record<string, LiveInstrumentData>;
  defaultRisk?: number;
  onSelect: (symbol: string) => void;
  className?: string;
  sheet?: boolean;
}) {
  const [tab, setTab] = useState<Tab>("PLAN");
  const [open, setOpen] = useState(true);
  const [f, setF] = useState(SNAP_COLLAPSED);
  const sheetRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{
    startY: number;
    startF: number;
    containerH: number;
    moved: number;
  } | null>(null);
  const liveFor = data[inst.symbol];

  function handleSheetPointerDown(e: React.PointerEvent) {
    if (!sheet) return;
    const parent = sheetRef.current?.parentElement;
    const containerH = parent?.clientHeight ?? 600;
    dragRef.current = { startY: e.clientY, startF: f, containerH, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handleSheetPointerMove(e: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const dy = d.startY - e.clientY;
    d.moved = Math.max(d.moved, Math.abs(dy));
    const next = Math.max(SNAP_COLLAPSED, Math.min(SNAP_FULL, d.startF + dy / d.containerH));
    setF(next);
  }

  function handleSheetPointerUp() {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    if (d.moved < 6) {
      // A tap on the grip toggles between collapsed and half.
      setF((cur) => (cur === SNAP_COLLAPSED ? SNAP_HALF : SNAP_COLLAPSED));
      return;
    }
    setF((cur) =>
      SNAPS.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a), SNAPS[0]!),
    );
  }

  function toggleSheet() {
    setF((cur) => (cur === SNAP_COLLAPSED ? SNAP_HALF : SNAP_COLLAPSED));
  }

  const expanded = f > CONTENT_THRESHOLD;
  const sheetHeight = sheet && f > 0 ? `${Math.max(f, CONTENT_THRESHOLD) * 100}%` : undefined;

  return (
    <aside
      ref={sheetRef}
      className={`flex min-h-0 flex-col ${className ?? ""}`}
      style={sheetHeight ? { height: sheetHeight } : undefined}
    >
      {sheet && (
        <div
          className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={handleSheetPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerUp}
          onPointerCancel={handleSheetPointerUp}
          title="Drag to resize"
        >
          <div className="mx-auto mb-1.5 mt-2 h-1 w-10 shrink-0 rounded-full bg-hairline" />
          <div className="flex items-center justify-between gap-2 border-b border-hairline px-3 pb-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">{inst.label}</p>
              <p className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
                {inst.derivSymbol} · signal drawer
              </p>
            </div>
            <button
              type="button"
              onClick={toggleSheet}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label={f === SNAP_COLLAPSED ? "Expand panel" : "Collapse panel"}
              aria-pressed={f > SNAP_COLLAPSED}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-hairline bg-background/60 text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-med ${
                  f > SNAP_COLLAPSED ? "" : "rotate-180"
                }`}
              />
            </button>
          </div>
        </div>
      )}

      {(!sheet || expanded) && (
        <>
          {/* Tab bar — same segmented control as the timeframe switch. */}
          <div className="no-scrollbar shrink-0 overflow-x-auto border-b border-hairline px-2 py-1.5 lg:py-2">
            <SegmentedControl
              value={tab}
              items={TABS}
              className="w-max"
              size="md"
              onChange={(t) => {
                if (sheet) {
                  if (tab === t) {
                    setF(SNAP_COLLAPSED);
                    return;
                  }
                  setTab(t);
                  setOpen(true);
                  if (f === SNAP_COLLAPSED) setF(SNAP_HALF);
                  return;
                }
                if (tab === t) setOpen((o) => !o);
                else {
                  setTab(t);
                  setOpen(true);
                }
              }}
            />
          </div>

          {open && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 pb-safe">
              {tab === "PLAN" && (
                <TradePlan inst={inst} signal={signal} defaultRisk={defaultRisk ?? 50} />
              )}
              {tab === "SIGNALS" && <SignalsPanel inst={inst} result={result} />}
              {tab === "POSITIONS" && <PositionsPanel data={data} onSelect={onSelect} />}
              {tab === "FEED" && <GlobalFeed data={data} onSelect={onSelect} />}
              {tab === "STATS" && liveFor && <StatsPanel inst={inst} live={liveFor} />}
              {tab === "RULES" && <RulesPanel />}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
