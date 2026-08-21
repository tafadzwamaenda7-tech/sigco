import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type { LiveInstrumentData } from "@/lib/live-data";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import { buildDemoPositions } from "@/lib/positions";
import type { PositionStatus } from "@/lib/positions";
import { Triangle, BULL, BEAR, ACCENT } from "@/components/terminal/primitives";

function PnlChip({ pnl }: { pnl: number }) {
  const positive = pnl >= 0;
  const tone = pnl > 0.5 ? BULL : pnl < -0.5 ? BEAR : "var(--muted-foreground)";
  return (
    <span
      className="rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums"
      style={{ color: tone, borderColor: `color-mix(in srgb, ${tone} 20%, transparent)`, background: `color-mix(in srgb, ${tone} 8%, transparent)` }}
    >
      {positive ? "+" : ""}${pnl.toFixed(2)}
    </span>
  );
}

function StatusChip({ status }: { status: PositionStatus }) {
  const cfg =
    status === "OPEN"
      ? { t: "OPEN", c: ACCENT }
      : status === "SCALED"
        ? { t: "SCALED", c: BULL }
        : status === "TP"
          ? { t: "TP", c: BULL }
          : { t: "SL", c: BEAR };
  return (
    <span className="font-mono text-[10px] font-bold tracking-wider" style={{ color: cfg.c }}>
      {cfg.t}
    </span>
  );
}

export function PositionsPanel({
  data,
  onSelect,
}: {
  data: Record<string, LiveInstrumentData>;
  onSelect: (symbol: string) => void;
}) {
  const [closed, setClosed] = useState<string[]>([]);
  const positions = useMemo(
    () => buildDemoPositions(data).filter((p) => !closed.includes(`${p.symbol}-${p.time}`)),
    [data, closed],
  );
  const pnl = positions.reduce((sum, p) => sum + p.pnl, 0);

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Positions
          <span className="rounded-full bg-primary/15 px-1.5 py-px font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
            Paper
          </span>
        </h2>
        <div className="flex items-center gap-2">
          <PnlChip pnl={pnl} />
          <span className="font-mono text-[10px] text-muted-foreground/60">{positions.length}</span>
        </div>
      </header>

      <ul className="divide-y divide-border/50 px-1 py-1">
        {positions.length === 0 ? (
          <li className="px-2 py-3 text-[11px] leading-relaxed text-muted-foreground/50">
            No open paper positions. Every engine signal opens one automatically.
          </li>
        ) : (
          positions.map((p) => {
            const buy = p.direction === "BUY";
            const tone = buy ? BULL : BEAR;
            const inst = data[p.symbol]?.inst;
            const digits = inst?.digits ?? 4;
            return (
              <li key={`${p.symbol}-${p.time}`}>
                <button
                  type="button"
                  onClick={() => onSelect(p.symbol)}
                  className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 flex-col items-center justify-center rounded-lg border"
                    style={{ color: tone, borderColor: `color-mix(in srgb, ${tone} 20%, transparent)`, background: `color-mix(in srgb, ${tone} 8%, transparent)` }}
                  >
                    <Triangle dir={buy ? "up" : "down"} color={tone} size={7} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[11px] font-medium text-foreground/70">
                        {p.label}
                      </span>
                      <StatusChip status={p.status} />
                    </span>
                    <span className="block font-mono text-[10px] tabular-nums text-muted-foreground/60">
                      {p.direction} @ {fmtPrice(p.entry, digits)} · {fmtSignalTime(p.time)}
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] tabular-nums text-muted-foreground/50">
                      {p.size.units >= 1000
                        ? `${(p.size.units / 1000).toFixed(1)}k`
                        : p.size.units.toFixed(1)}{" "}
                      u · SL {fmtPrice(p.effectiveStop, digits)} / TP {fmtPrice(p.target, digits)} ·{" "}
                      {p.rr.toFixed(1)}R
                      {p.status === "SCALED" && (
                        <span style={{ color: BULL }}> · 50% banked, stop to BE</span>
                      )}
                    </span>
                  </span>
                  <span className="shrink-0">
                    <PnlChip pnl={p.pnl} />
                  </span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      setClosed((prev) => [...prev, `${p.symbol}-${p.time}`]);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        setClosed((prev) => [...prev, `${p.symbol}-${p.time}`]);
                      }
                    }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground/40 transition-colors hover:text-foreground/60"
                    aria-label={`Close ${p.label}`}
                    title="Close position (paper)"
                  >
                    <X className="h-3.5 w-3.5" />
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}
