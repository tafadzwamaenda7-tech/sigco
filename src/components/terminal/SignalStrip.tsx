import { fmtPrice } from "@/lib/format";
import type { EngineResult, Instrument, Signal } from "@/lib/signal-engine";
import { SignalKindBadge, SignalGradeBadge } from "@/components/terminal/primitives";

export function SignalStrip({
  signal,
  inst,
  result,
  onTap,
}: {
  signal: Signal | null;
  inst: Instrument;
  result: EngineResult;
  onTap: () => void;
}) {
  const digits = inst.digits;

  return (
    <button
      type="button"
      onClick={onTap}
      className="shrink-0 border-t border-border bg-panel px-3 py-2 text-left transition-colors active:bg-surface"
    >
      {signal ? (
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums sm:gap-2">
          <span
            className="shrink-0 rounded-md px-1.5 py-px text-[9px] font-black uppercase"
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
          <span className="text-muted-foreground/30">·</span>
          <span className="text-foreground/70">{fmtPrice(signal.entry, digits)}</span>
          <span className="text-muted-foreground/30">·</span>
          <span className="text-bear">{fmtPrice(signal.stop, digits)}</span>
          <span className="text-muted-foreground/30">·</span>
          <span className="text-bull">{fmtPrice(signal.target, digits)}</span>
          <span className="ml-auto font-semibold text-muted-foreground/60">
            {signal.rr.toFixed(1)}R
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground/50">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-surface text-[8px]">
            —
          </span>
          <span>No active signal</span>
          {result.equilibrium != null && (
            <span className="ml-auto tabular-nums text-muted-foreground/40">
              EQ {fmtPrice(result.equilibrium, digits)}
            </span>
          )}
        </div>
      )}
    </button>
  );
}
