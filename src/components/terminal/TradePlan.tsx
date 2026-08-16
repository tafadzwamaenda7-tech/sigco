import { memo, useState } from "react";
import type { Instrument, ManageAction, Signal } from "@/lib/signal-engine";
import { buildManagementPlan, suggestPositionSize } from "@/lib/signal-engine";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import { BEAR, BULL, SignalGradeBadge, Triangle } from "@/components/terminal/primitives";

const MANAGE_TONE: Record<ManageAction, string> = {
  scale: "var(--tvaccent)",
  trail: "var(--bull)",
  target: "var(--bull)",
  stop: "var(--bear)",
  time: "var(--muted-foreground)",
};

const RISK_PRESETS = [25, 50, 100, 250] as const;

/**
 * Preview plan for the most recent signal. Derived from real engine output:
 * given a risk amount, it shows the matching reward at the signal's R:R and
 * the stop distance. No order execution — just the math, clearly labelled.
 */
function TradePlanInner({
  inst,
  signal,
  defaultRisk = 50,
}: {
  inst: Instrument;
  signal: Signal | null;
  defaultRisk?: number;
}) {
  const [risk, setRisk] = useState(defaultRisk);
  if (!signal)
    return (
      <section className="overflow-hidden rounded-lg border border-hairline bg-panel">
        <header className="border-b border-hairline bg-raised/40 px-3 py-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Plan · last signal
          </h2>
        </header>
        <p className="px-3 py-6 text-center text-[11px] leading-relaxed text-muted-foreground">
          No active signal on this instrument yet. When the engine fires one, its
          risk, size, and management plan appear here.
        </p>
      </section>
    );

  const buy = signal.direction === "BUY";
  const tone = buy ? BULL : BEAR;
  const reward = risk * signal.rr;
  const stopDist = Math.abs(signal.entry - signal.stop);
  const riskW = 100 / (1 + signal.rr);
  const rewardW = 100 - riskW;
  const plan = buildManagementPlan(signal);
  const size = suggestPositionSize(signal, inst, risk);
  const perUnitLabel = inst.category === "FX" ? `$${inst.usdPerPip}/pip` : `$${inst.usdPerPoint}/point`;
  const fmtUnits = (u: number) =>
    u >= 1000 ? `${(u / 1000).toFixed(2)}k` : u >= 100 ? u.toFixed(1) : u.toFixed(2);
  const fmtR = (r: number) => String(Math.round(r * 10) / 10);

  return (
    <section className="overflow-hidden rounded-lg border border-hairline bg-panel">
      <header className="flex items-center justify-between border-b border-hairline bg-raised/40 px-3 py-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Plan · last signal
        </h2>
        <span
          className="flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold"
          style={{
            color: tone,
            borderColor: `color-mix(in srgb, ${tone} 45%, transparent)`,
            background: `color-mix(in srgb, ${tone} 10%, transparent)`,
          }}
        >
          <Triangle dir={buy ? "up" : "down"} color={tone} size={7} />
          {signal.direction}
        </span>
        <SignalGradeBadge
          grade={signal.grade}
          score={signal.score}
          title={`${signal.score}% confidence — ${signal.qualityFactors.join(" · ")}`}
        />
      </header>

      <div className="grid grid-cols-3 gap-2 px-3 py-3">
        {(
          [
            ["Entry", signal.entry, tone],
            ["Stop", signal.stop, BEAR],
            ["Target", signal.target, BULL],
          ] as const
        ).map(([k, v, color]) => (
          <div key={k}>
            <div className="text-[9px] uppercase tracking-wider text-muted-foreground">{k}</div>
            <div
              className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums"
              style={{ color }}
            >
              {fmtPrice(v, inst.digits)}
            </div>
          </div>
        ))}
      </div>

      <div className="px-3">
        <div
          className="flex h-2 w-full overflow-hidden rounded-full"
          role="img"
          aria-label={`Risk to reward ratio ${signal.rr.toFixed(1)} to 1`}
        >
          <div className="h-full" style={{ width: `${riskW}%`, background: `${BEAR}66` }} />
          <div className="h-full" style={{ width: `${rewardW}%`, background: `${BULL}66` }} />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[9px] text-muted-foreground">
          <span>RISK {riskW.toFixed(0)}%</span>
          <span>{signal.rr.toFixed(1)}:1</span>
          <span>REWARD {rewardW.toFixed(0)}%</span>
        </div>
      </div>

      <div className="mt-2 space-y-2 border-t border-hairline/60 px-3 py-2.5">
        <div className="flex items-center justify-between text-[10px] text-muted-foreground">
          <span>Risk</span>
          <span className="font-mono font-semibold tabular-nums text-foreground">${risk}</span>
        </div>
        <input
          type="range"
          className="risk-range w-full"
          min={10}
          max={500}
          step={5}
          value={risk}
          onChange={(e) => setRisk(Number(e.target.value))}
          aria-label="Risk amount"
        />
        <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
          <span>$10</span>
          <span>$500</span>
        </div>
        <div className="mt-1 flex items-center justify-between rounded-md bg-raised px-2.5 py-2">
          <span className="text-[10px] text-muted-foreground">
            Risk ${risk} at {signal.rr.toFixed(1)}:1
          </span>
          <span className="font-mono text-xs font-bold tabular-nums" style={{ color: tone }}>
            → ${reward.toFixed(inst.digits > 3 ? 0 : 2)}
          </span>
        </div>
        <div className="flex items-center justify-between font-mono text-[9px] text-muted-foreground">
          <span>
            Stop dist <span className="text-foreground">{fmtPrice(stopDist, inst.digits)}</span>
          </span>
          <span>{fmtSignalTime(signal.time)}</span>
        </div>
      </div>

      <div className="border-t border-hairline/60 px-3 py-2.5">
        <h3 className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Size · risk ${risk}</span>
          <span className="normal-case tracking-normal" title="Demo contract assumptions — 1 FX unit = $1/pip, 1 synthetic unit = $0.10/point">
            {perUnitLabel}
          </span>
        </h3>
        <div className="mt-1.5 space-y-1 font-mono text-[10px] tabular-nums text-muted-foreground">
          <div className="flex items-center justify-between">
            <span>Units</span>
            <span className="font-semibold text-foreground">{fmtUnits(size.units)}</span>
          </div>
          {size.stopPips > 0 && (
            <div className="flex items-center justify-between">
              <span>Stop distance</span>
              <span className="text-foreground">{size.stopPips.toFixed(1)} pips</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span>Max loss</span>
            <span style={{ color: BEAR }}>-${size.lossUsd.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Profit @ target</span>
            <span style={{ color: tone }}>+${size.winUsd.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div className="border-t border-hairline/60 px-3 py-2.5">
        <h3 className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          Management
        </h3>
        <ol className="mt-1.5 space-y-1">
          {plan.steps.map((step) => (
            <li key={step.action} className="flex items-center gap-2">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: MANAGE_TONE[step.action] }}
              />
              <span className="min-w-0 flex-1 text-[10px] leading-snug text-muted-foreground">
                {step.label}
              </span>
              {step.atR != null && step.price != null && (
                <span
                  className="shrink-0 font-mono text-[9px] font-semibold tabular-nums"
                  style={{ color: MANAGE_TONE[step.action] }}
                >
                  {step.atR > 0 ? "+" : ""}
                  {fmtR(step.atR)}R @ {fmtPrice(step.price, inst.digits)}
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>

      <div className="flex justify-end gap-1.5 px-3 pb-3">
        {RISK_PRESETS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRisk(r)}
            className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
              risk === r
                ? "border-[var(--tvaccent)] bg-[var(--tvaccent)] text-white"
                : "border-hairline text-muted-foreground hover:text-foreground"
            }`}
          >
            ${r}
          </button>
        ))}
      </div>
    </section>
  );
}

export const TradePlan = memo(TradePlanInner);
