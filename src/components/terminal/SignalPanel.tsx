import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Candle, EngineResult, Instrument, Signal } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { fmtPrice } from "@/lib/format";
import { TradePlan } from "@/components/terminal/TradePlan";
import { SignalsPanel } from "@/components/terminal/SignalsPanel";
import { GlobalFeed } from "@/components/terminal/GlobalFeed";
import { PositionsPanel } from "@/components/terminal/PositionsPanel";
import { RulesPanel } from "@/components/terminal/RulesPanel";
import { StatsPanel } from "@/components/terminal/StatsPanel";
import {
  SignalKindBadge,
  SignalGradeBadge,
} from "@/components/terminal/primitives";

const TABS = ["PLAN", "SIGNALS", "POSITIONS", "FEED", "STATS", "RULES"] as const;
type Tab = (typeof TABS)[number];

export function SignalPanel({
  open,
  onClose,
  inst,
  signal,
  result,
  data,
  candles,
  defaultRisk,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  inst: Instrument;
  signal: Signal | null;
  result: EngineResult;
  data: Record<string, LiveInstrumentData>;
  candles?: Candle[];
  defaultRisk?: number;
  onSelect: (symbol: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("PLAN");
  const liveFor = data[inst.symbol];

  // Escape handler
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  // Lock background scroll
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={`${inst.label} panel`}>
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div className="absolute inset-x-0 bottom-0 flex h-[85vh] flex-col rounded-t-2xl border-t border-border bg-panel shadow-[0_-16px_60px_rgba(0,0,0,0.6)]">

        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{inst.label}</p>
            <p className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground/40">
              {inst.derivSymbol}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground/50 transition-colors hover:bg-surface hover:text-foreground/60"
            aria-label="Close panel"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <SignalSummary signal={signal} inst={inst} result={result} />

        <div className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-3 py-2">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-wider transition-all duration-200 ${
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

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 pb-safe">
          {tab === "PLAN" && (
            <TradePlan inst={inst} signal={signal} defaultRisk={defaultRisk ?? 50} />
          )}
          {tab === "SIGNALS" && <SignalsPanel inst={inst} result={result} {...(candles != null ? { candles } : {})} />}
          {tab === "POSITIONS" && <PositionsPanel data={data} onSelect={onSelect} />}
          {tab === "FEED" && <GlobalFeed data={data} onSelect={onSelect} />}
          {tab === "STATS" && liveFor && <StatsPanel inst={inst} live={liveFor} />}
          {tab === "RULES" && <RulesPanel />}
        </div>
      </div>
    </div>
  );
}

function SignalSummary({
  signal,
  inst,
  result,
}: {
  signal: Signal | null;
  inst: Instrument;
  result: EngineResult;
}) {
  const digits = inst.digits;
  const biasLabel =
    result.bias === "bullish"
      ? "Bullish"
      : result.bias === "bearish"
        ? "Bearish"
        : "Range";
  const biasColor =
    result.bias === "bullish"
      ? "var(--bull)"
      : result.bias === "bearish"
        ? "var(--bear)"
        : "var(--muted-foreground)";

  return (
    <div className="shrink-0 border-b border-border px-4 py-3">
      <div className="flex items-center gap-2">
        <span
          className="shrink-0 rounded-md px-2 py-0.5 font-mono text-[9px] font-bold uppercase"
          style={{
            color: biasColor,
            background: `color-mix(in srgb, ${biasColor} 10%, transparent)`,
          }}
        >
          {biasLabel}
        </span>
        {result.session && (
          <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-muted-foreground/40">
            {result.session}
          </span>
        )}
      </div>

      {signal ? (
        <div className="mt-2 flex items-center gap-2">
          <span
            className="inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-black uppercase"
            style={{
              color: signal.direction === "BUY" ? "var(--bull)" : "var(--bear)",
              background: signal.direction === "BUY"
                ? "color-mix(in srgb, var(--bull) 10%, transparent)"
                : "color-mix(in srgb, var(--bear) 10%, transparent)",
            }}
          >
            {signal.direction}
          </span>
          <SignalKindBadge kind={signal.kind} />
          <SignalGradeBadge grade={signal.grade} score={signal.score} />
          <span className="ml-auto font-mono text-[11px] font-bold tabular-nums text-foreground/70">
            {signal.rr.toFixed(1)}R
          </span>
        </div>
      ) : (
        <p className="mt-2 font-mono text-[11px] text-muted-foreground/50">No active signal</p>
      )}

      {signal && (
        <div className="mt-2 flex items-center gap-3 font-mono text-[11px] tabular-nums">
          <span className="flex items-center gap-1.5">
            <span className="text-muted-foreground/50">Entry</span>
            <span className="font-semibold text-foreground/70">
              {fmtPrice(signal.entry, digits)}
            </span>
          </span>
          <span className="text-muted-foreground/30">/</span>
          <span className="flex items-center gap-1.5">
            <span className="text-bear">SL</span>
            <span className="text-bear">{fmtPrice(signal.stop, digits)}</span>
          </span>
          <span className="text-muted-foreground/30">/</span>
          <span className="flex items-center gap-1.5">
            <span className="text-bull">TP</span>
            <span className="text-bull">{fmtPrice(signal.target, digits)}</span>
          </span>
        </div>
      )}
    </div>
  );
}
