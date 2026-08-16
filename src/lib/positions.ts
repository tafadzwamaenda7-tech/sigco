import type { LiveInstrumentData } from "@/lib/live-data";
import { buildManagementPlan, suggestPositionSize } from "@/lib/signal-engine";
import type { ManagementPlan, PositionSize } from "@/lib/signal-engine";

export type PositionStatus = "OPEN" | "SCALED" | "TP" | "SL";

export type DemoPosition = {
  symbol: string;
  label: string;
  direction: "BUY" | "SELL";
  entry: number;
  stop: number;
  target: number;
  rr: number;
  time: number;
  status: PositionStatus;
  /** Effective stop after trail-to-breakeven (entry once 1R is banked). */
  effectiveStop: number;
  /** Floating / closed P&L in risk dollars. */
  pnl: number;
  /** The signal's exit sequence (partial TP, trail, time stop). */
  management: ManagementPlan;
  /** Position size matched to the risk budget. */
  size: PositionSize;
};

const RISK = 50;

/**
 * Simulated positions straight from the engine: every live signal becomes a
 * paper position risking $RISK, managed with the signal's plan — 50% banks at
 * +1R, the remainder trails to breakeven, then runs to the full target. "Live"
 * quotes decide the current phase. Demo math for the UI, never real orders.
 */
export function buildDemoPositions(data: Record<string, LiveInstrumentData>): DemoPosition[] {
  const out: DemoPosition[] = [];
  for (const d of Object.values(data)) {
    const s = d.result.signals[d.result.signals.length - 1];
    if (!s || d.quote <= 0) continue;
    const buy = s.direction === "BUY";
    const management = buildManagementPlan(s);
    const riskPts = Math.abs(s.entry - s.stop) || 1;
    const points = buy ? d.quote - s.entry : s.entry - d.quote;
    const rNow = points / riskPts;

    const atTarget = rNow >= s.rr;
    const atPartial = rNow >= 1;
    const preScaleStop = buy ? d.quote <= s.stop : d.quote >= s.stop;

    let status: PositionStatus;
    let pnl: number;
    if (atTarget) {
      status = "TP";
      pnl = RISK * s.rr;
    } else if (atPartial) {
      status = "SCALED";
      const floating = Math.max(0, RISK * 0.5 * Math.min(rNow, s.rr));
      pnl = RISK * 0.5 + floating;
    } else if (preScaleStop) {
      status = "SL";
      pnl = -RISK;
    } else {
      status = "OPEN";
      pnl = RISK * rNow;
    }

    out.push({
      symbol: d.inst.symbol,
      label: d.inst.label,
      direction: s.direction,
      entry: s.entry,
      stop: s.stop,
      target: s.target,
      rr: s.rr,
      time: s.time,
      status,
      effectiveStop: status === "SCALED" ? management.trailPrice : s.stop,
      pnl,
      management,
      size: suggestPositionSize(s, d.inst, RISK),
    });
  }
  return out.sort((a, b) => b.time - a.time);
}
