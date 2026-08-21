import { useState } from "react";
import type { Candle, EngineResult, Instrument, Signal } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { TradePlan } from "@/components/terminal/TradePlan";
import { SignalsPanel } from "@/components/terminal/SignalsPanel";
import { GlobalFeed } from "@/components/terminal/GlobalFeed";
import { PositionsPanel } from "@/components/terminal/PositionsPanel";
import { RulesPanel } from "@/components/terminal/RulesPanel";
import { StatsPanel } from "@/components/terminal/StatsPanel";

const TABS = ["PLAN", "SIGNALS", "POSITIONS", "FEED", "STATS", "RULES"] as const;
type Tab = (typeof TABS)[number];

export function PanelsDrawer({
  inst,
  signal,
  result,
  data,
  candles,
  defaultRisk,
  onSelect,
  onSelectSignal,
  className,
}: {
  inst: Instrument;
  signal: EngineResult["signals"][number] | null;
  result: EngineResult;
  data: Record<string, LiveInstrumentData>;
  candles?: Candle[];
  defaultRisk?: number;
  onSelect: (symbol: string) => void;
  onSelectSignal?: (signal: Signal | null) => void;
  className?: string;
}) {
  const [tab, setTab] = useState<Tab>("PLAN");
  const [open, setOpen] = useState(true);
  const liveFor = data[inst.symbol];

  function selectTab(t: Tab) {
    if (tab === t) setOpen((o) => !o);
    else {
      setTab(t);
      setOpen(true);
    }
  }

  return (
    <aside className={`flex min-h-0 flex-col overflow-hidden ${className ?? ""}`}>
      <div className="no-scrollbar flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border px-2 py-1.5">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => selectTab(t)}
            className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-all duration-200 ${
              t === tab
                ? "bg-surface2 text-foreground"
                : "text-muted-foreground/50 hover:text-muted-foreground"
            }`}
          >
            {t}
            {t === "SIGNALS" && result.signals.length > 0 && (
              <span className="ml-1 opacity-50">{result.signals.length}</span>
            )}
          </button>
        ))}
      </div>

      {open && (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          {tab === "PLAN" && (
            <TradePlan inst={inst} signal={signal} defaultRisk={defaultRisk ?? 50} />
          )}
          {tab === "SIGNALS" && <SignalsPanel inst={inst} result={result} {...(candles != null ? { candles } : {})} {...(onSelectSignal != null ? { onSelectSignal } : {})} />}
          {tab === "POSITIONS" && <PositionsPanel data={data} onSelect={onSelect} />}
          {tab === "FEED" && <GlobalFeed data={data} onSelect={onSelect} />}
          {tab === "STATS" && liveFor && <StatsPanel inst={inst} live={liveFor} />}
          {tab === "RULES" && <RulesPanel />}
        </div>
      )}
    </aside>
  );
}
