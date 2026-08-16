import type { Candle } from "@/lib/signal-engine";

/** Exponential moving average over closes, aligned to the input array. */
export function ema(closes: number[], period: number): number[] {
  if (closes.length === 0) return [];
  const k = 2 / (period + 1);
  const out = new Array<number>(closes.length);
  let prev = closes[0]!;
  out[0] = prev;
  for (let i = 1; i < closes.length; i++) {
    prev = closes[i]! * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function closesOf(candles: Candle[]): number[] {
  return candles.map((c) => c.c);
}

export function emaLines(candles: Candle[], periods: number[]): Record<number, number[]> {
  const closes = closesOf(candles);
  const out: Record<number, number[]> = {};
  for (const p of periods) out[p] = ema(closes, p);
  return out;
}
