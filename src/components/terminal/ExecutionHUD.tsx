import { memo } from "react";
import type { Instrument, Signal } from "@/lib/signal-engine";
import { fmtPrice } from "@/lib/format";

function ExecutionHUDInner({
  signal,
  inst,
}: {
  signal: Signal;
  inst: Instrument;
}) {
  const buy = signal.direction === "BUY";
  const tone = buy ? "var(--neon)" : "var(--purple-accent)";

  return (
    <div className="glass rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 sm:px-4 sm:gap-3">
      {/* Direction */}
      <span
        className="font-mono text-[11px] font-black uppercase tracking-wider"
        style={{ color: tone }}
      >
        {buy ? "▲" : "▼"} {signal.direction}
      </span>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* Entry */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-muted-foreground/30">Entry</span>
        <span className="font-mono text-[11px] font-bold tabular-nums" style={{ color: tone }}>
          {fmtPrice(signal.entry, inst.digits)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* SL */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-[#F87171]/50">SL</span>
        <span className="font-mono text-[11px] font-bold tabular-nums text-[#F87171]">
          {fmtPrice(signal.stop, inst.digits)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* TP */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-[#34D399]/50">TP</span>
        <span className="font-mono text-[11px] font-bold tabular-nums text-[#34D399]">
          {fmtPrice(signal.target, inst.digits)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* R:R */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-muted-foreground/30">R:R</span>
        <span
          className="rounded px-1.5 py-px font-mono text-[10px] font-black tabular-nums"
          style={{
            color: tone,
            background: `color-mix(in srgb, ${tone} 10%, transparent)`,
          }}
        >
          {signal.rr.toFixed(1)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* Kind + Grade */}
      <span className="font-mono text-[9px] font-bold uppercase text-muted-foreground/30">
        {signal.kind}
      </span>
      <span
        className="rounded px-1 py-px font-mono text-[9px] font-black"
        style={{ color: signal.grade === "A+" ? "var(--neon)" : signal.grade === "A" ? "#34D399" : "#06B6D4" }}
      >
        {signal.grade}
      </span>
    </div>
  );
}

export const ExecutionHUD = memo(ExecutionHUDInner);
