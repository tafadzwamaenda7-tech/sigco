import { memo } from "react";
import type { EngineResult, Instrument, Signal } from "@/lib/signal-engine";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import { SignalGradeBadge, SignalKindBadge, Triangle } from "@/components/terminal/primitives";

export function SignalTicket({ s, inst }: { s: Signal; inst: Instrument }) {
  const buy = s.direction === "BUY";
  const tone = buy ? "var(--bull)" : "var(--bear)";
  return (
    <article
      className="overflow-hidden rounded-xl border border-border bg-card"
      style={{ borderLeft: `3px solid ${tone}` }}
    >
      <header className="flex items-center justify-between gap-2 px-3 pb-2 pt-2.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className="flex items-center gap-1.5 font-mono text-xs font-bold tracking-wider"
            style={{ color: tone }}
          >
            <Triangle dir={buy ? "up" : "down"} color={tone} size={8} />
            {s.direction}
          </span>
          <SignalKindBadge kind={s.kind} />
          <SignalGradeBadge
            grade={s.grade}
            score={s.score}
            title={`${s.score}% confidence — ${s.qualityFactors.join(" · ")}`}
          />
        </span>
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground/40">
          {fmtSignalTime(s.time)}
        </span>
      </header>
      <div className="grid grid-cols-3 gap-2 px-3 pb-2">
        {(
          [
            ["Entry", s.entry],
            ["Stop", s.stop],
            ["Target", s.target],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <div className="text-[9px] uppercase tracking-wider text-muted-foreground/40">{k}</div>
            <div
              className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums"
              style={k === "Entry" ? { color: tone } : undefined}
            >
              {fmtPrice(v, inst.digits)}
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 px-3 pb-2">
        <span
          className="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
          style={{
            color: tone,
            background: `color-mix(in srgb, ${tone} 8%, transparent)`,
          }}
        >
          {s.rr.toFixed(1)}:1 R:R
        </span>
      </div>
      <ul className="space-y-1 px-3 pb-3">
        {s.reasons.map((r) => (
          <li key={r} className="flex gap-1.5 text-[10px] leading-relaxed text-muted-foreground/50">
            <span className="shrink-0" style={{ color: tone }}>—</span>
            <span>{r}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function SignalsPanelInner({ inst, result }: { inst: Instrument; result: EngineResult }) {
  const sigs = result.signals;
  return (
    <section className="flex min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-border pb-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
          </span>
          Signals
        </h2>
        <span className="rounded-full border border-border bg-surface px-2 font-mono text-[10px] font-semibold text-foreground/60">
          {sigs.length}
        </span>
      </header>
      <div className="min-h-0 space-y-2.5 overflow-y-auto pt-2.5">
        {sigs.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface">
              <span className="font-mono text-lg text-muted-foreground/30">0</span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-foreground/50">No signals yet</p>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground/50">
                The engine needs structure, zone, sweep and confirmation to align
                before marking a trade.
              </p>
            </div>
          </div>
        ) : (
          sigs
            .slice()
            .reverse()
            .map((s) => <SignalTicket key={s.time} s={s} inst={inst} />)
        )}
      </div>
    </section>
  );
}

export const SignalsPanel = memo(SignalsPanelInner);
