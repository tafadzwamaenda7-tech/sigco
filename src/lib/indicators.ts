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

/** Wilder-smoothed Average True Range, aligned to the input array (0 until period bars warm up). */
export function atr(candles: Candle[], period: number): number[] {
  const out = new Array<number>(candles.length).fill(0);
  for (let i = 1; i < candles.length; i++) {
    const tr = Math.max(
      candles[i]!.h - candles[i]!.l,
      Math.abs(candles[i]!.h - candles[i - 1]!.c),
      Math.abs(candles[i]!.l - candles[i - 1]!.c),
    );
    out[i] = i < period ? tr : (out[i - 1]! * (period - 1) + tr) / period;
  }
  return out;
}

/**
 * Volume Weighted Average Price. Uses typical price × cumulative volume
 * as proxy when real volume is unavailable (Deriv synthetic indices).
 * Falls back to close-based calculation.
 */
export function vwap(candles: Candle[]): number[] {
  const out = new Array<number>(candles.length);
  let cumTPV = 0;
  let cumVol = 0;
  let dayStart = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const tp = (c.h + c.l + c.c) / 3;
    // Reset on new UTC day
    const day = Math.floor(c.t / (24 * 60 * 60 * 1000));
    const prevDay = i > 0 ? Math.floor(candles[i - 1]!.t / (24 * 60 * 60 * 1000)) : day;
    if (day !== prevDay) {
      cumTPV = 0;
      cumVol = 0;
      dayStart = i;
    }
    // Use tick count as volume proxy (each candle = 1 unit)
    const vol = 1;
    cumTPV += tp * vol;
    cumVol += vol;
    out[i] = cumVol > 0 ? cumTPV / cumVol : tp;
  }
  return out;
}

/**
 * Stochastic Oscillator (%K and %D). Measures where close is relative
 * to the high-low range over `period` bars.
 */
export function stochastic(
  candles: Candle[],
  period = 14,
  smoothK = 3,
  smoothD = 3,
): { k: number[]; d: number[] } {
  const len = candles.length;
  const raw = new Array<number>(len).fill(NaN);
  for (let i = period - 1; i < len; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j]!.h > hh) hh = candles[j]!.h;
      if (candles[j]!.l < ll) ll = candles[j]!.l;
    }
    const range = hh - ll;
    raw[i] = range > 0 ? ((candles[i]!.c - ll) / range) * 100 : 50;
  }
  const k = sma(raw.map((v) => (isNaN(v) ? 50 : v)), smoothK);
  const d = sma(k.map((v) => (isNaN(v) ? 50 : v)), smoothD);
  return { k, d };
}

/**
 * Average Directional Index (ADX) with +DI and -DI.
 * Measures trend strength regardless of direction (0–100).
 */
export function adx(candles: Candle[], period = 14): {
  adx: number[];
  plusDI: number[];
  minusDI: number[];
} {
  const len = candles.length;
  const plusDM = new Array<number>(len).fill(0);
  const minusDM = new Array<number>(len).fill(0);
  const trArr = new Array<number>(len).fill(0);

  for (let i = 1; i < len; i++) {
    const upMove = candles[i]!.h - candles[i - 1]!.h;
    const downMove = candles[i - 1]!.l - candles[i]!.l;
    plusDM[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDM[i] = downMove > upMove && downMove > 0 ? downMove : 0;
    trArr[i] = Math.max(
      candles[i]!.h - candles[i]!.l,
      Math.abs(candles[i]!.h - candles[i - 1]!.c),
      Math.abs(candles[i]!.l - candles[i - 1]!.c),
    );
  }

  const smoothTR = new Array<number>(len).fill(0);
  const smoothPlusDM = new Array<number>(len).fill(0);
  const smoothMinusDM = new Array<number>(len).fill(0);

  // Wilder smoothing
  for (let i = period; i < len; i++) {
    if (i === period) {
      for (let j = 1; j <= period; j++) {
        smoothTR[i] += trArr[j]!;
        smoothPlusDM[i] += plusDM[j]!;
        smoothMinusDM[i] += minusDM[j]!;
      }
    } else {
      smoothTR[i] = smoothTR[i - 1]! - smoothTR[i - 1]! / period + trArr[i]!;
      smoothPlusDM[i] = smoothPlusDM[i - 1]! - smoothPlusDM[i - 1]! / period + plusDM[i]!;
      smoothMinusDM[i] = smoothMinusDM[i - 1]! - smoothMinusDM[i - 1]! / period + minusDM[i]!;
    }
  }

  const plusDI = new Array<number>(len).fill(0);
  const minusDI = new Array<number>(len).fill(0);
  const dx = new Array<number>(len).fill(0);

  for (let i = period; i < len; i++) {
    plusDI[i] = smoothTR[i]! > 0 ? (smoothPlusDM[i]! / smoothTR[i]!) * 100 : 0;
    minusDI[i] = smoothTR[i]! > 0 ? (smoothMinusDM[i]! / smoothTR[i]!) * 100 : 0;
    const diSum = plusDI[i]! + minusDI[i]!;
    dx[i] = diSum > 0 ? (Math.abs(plusDI[i]! - minusDI[i]!) / diSum) * 100 : 0;
  }

  const adxOut = new Array<number>(len).fill(0);
  let adxSum = 0;
  for (let i = period; i < period + period && i < len; i++) adxSum += dx[i]!;
  const adxStart = Math.min(period + period, len);
  if (adxStart > period) adxOut[adxStart - 1] = adxSum / (adxStart - period);
  for (let i = adxStart; i < len; i++) {
    adxOut[i] = (adxOut[i - 1]! * (period - 1) + dx[i]!) / period;
  }

  return { adx: adxOut, plusDI, minusDI };
}
