import { memo } from "react";
import type { EngineResult, Instrument, Signal } from "@/lib/signal-engine";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import { BEAR, BULL, SignalGradeBadge, SignalKindBadge, Triangle } from "@/components/terminal/primitives";

export function SignalTicket({ s, inst }: { s: Signal; inst: Instrument }) {
  const buy = s.direction === "BUY";
  const tone = buy ? BULL : BEAR;
  return (
    <article
      className="overflow-hidden rounded-lg border border-hairline bg-panel"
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
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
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
            <div className="text-[9px] uppercase tracking-wider text-muted-foreground">{k}</div>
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
          className="rounded-full bg-raised px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
          style={{ color: tone }}
        >
          {s.rr.toFixed(1)}:1 R:R
        </span>
      </div>
      <ul className="space-y-1 px-3 pb-3">
        {s.reasons.map((r) => (
          <li key={r} className="flex gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
            <span className="shrink-0" style={{ color: tone }}>
              —
            </span>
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
      <header className="flex shrink-0 items-center justify-between border-b border-hairline pb-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--tvaccent)] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--tvaccent)]" />
          </span>
          Signals
        </h2>
        <span className="rounded-full border border-hairline bg-panel px-2 font-mono text-[10px] font-semibold text-foreground">
          {sigs.length}
        </span>
      </header>
      <div className="min-h-0 space-y-2.5 overflow-y-auto pt-2.5">
        {sigs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-hairline p-3 text-[11px] leading-relaxed text-muted-foreground">
            No qualifying setup on {inst.label}. Structure, zone, sweep and confirmation must all
            align before the engine marks a trade — ranging fades, breakouts and 5M scalps are
            watched in parallel.
          </p>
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
