import { memo } from "react";
import type { Instrument, Signal, SignalTier } from "@/lib/signal-engine";
import { fmtPrice } from "@/lib/format";
import { GREEN, RED } from "@/components/terminal/primitives";

function ExecutionHUDInner({
  signal,
  inst,
  tier,
}: {
  signal: Signal;
  inst: Instrument;
  tier?: SignalTier;
}) {
  const buy = signal.direction === "BUY";
  const dirColor = buy ? GREEN : RED;
  const isPending = signal.status === "pending" || tier === "pending";
  const isLive = tier === "live";

  return (
    <div className="glass rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 sm:px-4 sm:gap-3">
      {/* Status badge */}
      <span
        className="rounded px-1.5 py-px font-mono text-[9px] font-black uppercase tracking-wider"
        style={{
          color: isPending ? "#f59e0b" : isLive ? dirColor : "var(--muted-foreground)",
          background: isPending ? "rgba(245,158,11,0.12)" : isLive ? `${dirColor}18` : "rgba(255,255,255,0.04)",
        }}
      >
        {isPending ? "PENDING" : isLive ? "LIVE" : signal.status === "active" ? "ACTIVE" : ""}
      </span>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* Direction */}
      <span
        className="font-mono text-[11px] font-black uppercase tracking-wider"
        style={{ color: dirColor }}
      >
        {buy ? "\u25B2" : "\u25BC"} {signal.direction}
      </span>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* Entry */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-muted-foreground/50">Entry</span>
        <span className="font-mono text-[11px] font-bold tabular-nums" style={{ color: dirColor }}>
          {fmtPrice(signal.entry, inst.digits)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* SL */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[9px] font-bold uppercase tracking-widest" style={{ color: `${RED}80` }}>SL</span>
        <span className="font-mono text-[11px] font-bold tabular-nums" style={{ color: RED }}>
          {fmtPrice(signal.stop, inst.digits)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* TP */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[9px] font-bold uppercase tracking-widest" style={{ color: `${GREEN}80` }}>TP</span>
        <span className="font-mono text-[11px] font-bold tabular-nums" style={{ color: GREEN }}>
          {fmtPrice(signal.target, inst.digits)}
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* R:R */}
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-muted-foreground/50">R:R</span>
        <span
          className="rounded px-1.5 py-px font-mono text-[10px] font-black tabular-nums"
          style={{
            color: dirColor,
            background: `${dirColor}14`,
          }}
        >
          {signal.rr.toFixed(1)}:1
        </span>
      </div>

      <div className="h-4 w-px bg-border/30 hidden sm:block" />

      {/* Kind + Grade */}
      <span className="font-mono text-[9px] font-bold uppercase text-muted-foreground/50">
        {signal.kind}
      </span>
      <span
        className="rounded px-1 py-px font-mono text-[9px] font-black"
        style={{
          color: signal.grade === "A+" ? "#f59e0b" : signal.grade === "A" ? GREEN : signal.grade === "B" ? "#06B6D4" : "var(--muted-foreground)",
        }}
      >
        {signal.grade}
      </span>
    </div>
  );
}

export const ExecutionHUD = memo(ExecutionHUDInner);
