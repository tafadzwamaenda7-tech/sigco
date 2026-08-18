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

/** Wilder RSI (0–100), aligned to the input array. */
export function rsi(closes: number[], period: number): number[] {
  if (closes.length < period + 1) return new Array(closes.length).fill(50);
  const out = new Array<number>(closes.length).fill(50);
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i]! - closes[i - 1]!;
    if (d > 0) avgGain += d; else avgLoss -= d;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    avgGain = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

/** Simple moving average. */
export function sma(closes: number[], period: number): number[] {
  const out = new Array<number>(closes.length).fill(NaN);
  for (let i = period - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j]!;
    out[i] = sum / period;
  }
  return out;
}

/** Bollinger Bands: returns { upper, middle, lower } arrays. */
export function bollinger(closes: number[], period = 20, mult = 2): {
  upper: number[];
  middle: number[];
  lower: number[];
} {
  const mid = sma(closes, period);
  const upper = new Array<number>(closes.length).fill(NaN);
  const lower = new Array<number>(closes.length).fill(NaN);
  for (let i = period - 1; i < closes.length; i++) {
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j]! - mid[i]!;
      sumSq += diff * diff;
    }
    const std = Math.sqrt(sumSq / period);
    upper[i] = mid[i]! + mult * std;
    lower[i] = mid[i]! - mult * std;
  }
  return { upper, middle: mid, lower };
}

/** MACD line, signal, and histogram arrays. */
export function macd(closes: number[], fast = 12, slow = 26, signal = 9): {
  macdLine: number[];
  signalLine: number[];
  histogram: number[];
} {
  const emaFast = ema(closes, fast);
  const emaSlow = ema(closes, slow);
  const macdLine = new Array<number>(closes.length).fill(0);
  for (let i = 0; i < closes.length; i++) {
    macdLine[i] = emaFast[i]! - emaSlow[i]!;
  }
  const signalLine = ema(macdLine, signal);
  const histogram = new Array<number>(closes.length).fill(0);
  for (let i = 0; i < closes.length; i++) {
    histogram[i] = macdLine[i]! - signalLine[i]!;
  }
  return { macdLine, signalLine, histogram };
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
