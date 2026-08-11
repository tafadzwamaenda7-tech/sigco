export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
};

export type Zone = {
  kind: "demand" | "supply";
  top: number;
  bottom: number;
  index: number;
  mitigated: boolean;
  invalidated: boolean;
};

export type Signal = {
  direction: "BUY" | "SELL";
  time: number;
  barIndex: number;
  entry: number;
  stop: number;
  target: number;
  rr: number;
  reasons: string[];
};

export type Instrument = {
  symbol: string;
  label: string;
  category: "FX" | "SYN";
  base: number;
  vol: number;
  trend: number;
  digits: number;
};

export const INSTRUMENTS: Instrument[] = [
  { symbol: "EURUSD", label: "EUR/USD", category: "FX", base: 1.085, vol: 0.0012, trend: 0.9, digits: 5 },
  { symbol: "GBPUSD", label: "GBP/USD", category: "FX", base: 1.2715, vol: 0.0016, trend: 1.0, digits: 5 },
  { symbol: "USDJPY", label: "USD/JPY", category: "FX", base: 156.4, vol: 0.19, trend: 1.1, digits: 3 },
  { symbol: "V75", label: "Volatility 75", category: "SYN", base: 250000, vol: 900, trend: 1.25, digits: 2 },
  { symbol: "BOOM500", label: "Boom 500", category: "SYN", base: 9450, vol: 22, trend: 0.8, digits: 3 },
];

/* ---------- deterministic PRNG ---------- */

function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- candle synthesis ---------- */

const H4 = 4 * 60 * 60 * 1000;

export function build4H(inst: Instrument, count = 320): Candle[] {
  const rnd = mulberry32(hashSeed(inst.symbol));
  const out: Candle[] = [];
  let price = inst.base;
  let t = Date.UTC(2026, 0, 5) - count * H4;

  let regimeLeft = 45 + Math.floor(rnd() * 36);
  let regimeDir = rnd() > 0.5 ? 1 : -1;

  while (out.length < count) {
    if (regimeLeft <= 0) {
      regimeLeft = 45 + Math.floor(rnd() * 36);
      regimeDir *= -1;
    }
    const impulse = 6 + Math.floor(rnd() * 7);
    const pullback = 3 + Math.floor(rnd() * 4);
    const legStep = inst.vol * inst.trend * (0.7 + rnd() * 0.7);

    for (let phase = 0; phase < 2 && out.length < count; phase++) {
      const len = phase === 0 ? impulse : pullback;
      const dir = phase === 0 ? regimeDir : -regimeDir;
      const step = phase === 0 ? legStep : legStep * 0.55;
      for (let i = 0; i < len && out.length < count; i++) {
        const o = price;
        const drift = dir * step * (0.55 + rnd() * 0.9);
        const noise = (rnd() - 0.5) * inst.vol * 0.8;
        const c = o + drift + noise;
        const wick = inst.vol * (0.25 + rnd() * 0.75);
        const h = Math.max(o, c) + wick * rnd();
        const l = Math.min(o, c) - wick * rnd();
        out.push({ t, o, h, l, c });
        price = c;
        t += H4;
        regimeLeft--;
      }
    }
  }
  return out;
}

export function build1H(inst: Instrument, h4: Candle[]): Candle[] {
  const rnd = mulberry32(hashSeed(inst.symbol + ":1h"));
  const out: Candle[] = [];
  for (const p of h4) {
    let prev = p.o;
    for (let i = 0; i < 4; i++) {
      const target = p.o + ((p.c - p.o) * (i + 1)) / 4;
      const noise = (rnd() - 0.5) * inst.vol * 0.28;
      const c = i === 3 ? p.c : target + noise;
      const wick = inst.vol * 0.22 * rnd();
      const h = Math.min(p.h, Math.max(prev, c) + wick);
      const l = Math.max(p.l, Math.min(prev, c) - wick);
      out.push({ t: p.t + i * 60 * 60 * 1000, o: prev, h, l, c });
      prev = c;
    }
  }
  return out;
}

/* ---------- swings ---------- */

const K = 2;

type Swing = { index: number; price: number };

function swingsUpTo(c: Candle[], end: number) {
  const highs: Swing[] = [];
  const lows: Swing[] = [];
  for (let i = K; i <= end - K; i++) {
    const h = c[i]!.h;
    const l = c[i]!.l;
    let isH = true;
    let isL = true;
    for (let j = 1; j <= K; j++) {
      if (c[i - j]!.h >= h || c[i + j]!.h >= h) isH = false;
      if (c[i - j]!.l <= l || c[i + j]!.l <= l) isL = false;
    }
    if (isH) highs.push({ index: i, price: h });
    if (isL) lows.push({ index: i, price: l });
  }
  return { highs, lows };
}

export type EngineResult = {
  bias: "bullish" | "bearish" | "range";
  zones: Zone[];
  signals: Signal[];
  equilibrium: number | null;
  liquidity: number[];
};

function fmt(v: number, digits: number) {
  return v.toFixed(digits);
}

export function runEngine(inst: Instrument, h4: Candle[], h1: Candle[]): EngineResult {
  const zones: Zone[] = [];
  const signals: Signal[] = [];
  let bias: EngineResult["bias"] = "range";
  let equilibrium: number | null = null;
  let liquidity: number[] = [];

  type Pending = {
    zone: Zone;
    dir: 1 | -1;
    sweepPrice: number;
    sweepIdx: number;
    target: number;
    startIdx: number;
    reasons: string[];
  };
  let pending: Pending | null = null;

  for (let b = 20; b < h4.length; b++) {
    const { highs, lows } = swingsUpTo(h4, b - 1);
    if (highs.length < 2 || lows.length < 2) continue;
    const h1a = highs[highs.length - 1]!;
    const h2a = highs[highs.length - 2]!;
    const l1a = lows[lows.length - 1]!;
    const l2a = lows[lows.length - 2]!;

    const localBias: EngineResult["bias"] =
      h1a.price > h2a.price && l1a.price > l2a.price
        ? "bullish"
        : h1a.price < h2a.price && l1a.price < l2a.price
          ? "bearish"
          : "range";

    const mid = (h1a.price + l1a.price) / 2;
    const cur = h4[b]!;

    // invalidate zones price has closed straight through
    for (const z of zones) {
      if (z.invalidated || z.mitigated) continue;
      const buf = (z.top - z.bottom) * 2.5;
      if ((z.kind === "demand" && cur.c < z.bottom - buf) || (z.kind === "supply" && cur.c > z.top + buf)) {
        z.invalidated = true;
      }
    }

    // break of structure -> zone formation
    if (localBias === "bullish" && cur.c > h1a.price) {
      for (let j = b - 1; j >= Math.max(0, b - 12); j--) {
        if (h4[j]!.c < h4[j]!.o) {
          zones.push({ kind: "demand", top: Math.max(h4[j]!.o, h4[j]!.c), bottom: h4[j]!.l, index: j, mitigated: false, invalidated: false });
          break;
        }
      }
    } else if (localBias === "bearish" && cur.c < l1a.price) {
      for (let j = b - 1; j >= Math.max(0, b - 12); j--) {
        if (h4[j]!.c > h4[j]!.o) {
          zones.push({ kind: "supply", top: h4[j]!.h, bottom: Math.min(h4[j]!.o, h4[j]!.c), index: j, mitigated: false, invalidated: false });
          break;
        }
      }
    }

    if (b === h4.length - 1) {
      bias = localBias;
      equilibrium = mid;
      liquidity = [h1a.price, l1a.price];
    }

    if (localBias === "range") continue;
    const dir: 1 | -1 = localBias === "bullish" ? 1 : -1;

    // scan the 4 x 1H candles inside this 4H bar
    for (let s = 0; s < 4; s++) {
      const i = b * 4 + s;
      if (i < 30 || i >= h1.length) break;
      const c1 = h1[i]!;

      if (pending && pending.dir !== dir) pending = null;

      if (pending) {
        const pdir = pending.dir;
        const sw = swingsUpTo(h1, i - 1);
        const pool = pdir === 1 ? sw.highs : sw.lows;
        const ref =
          pool.filter((x) => x.index >= pending.sweepIdx).slice(-1)[0] ?? pool[pool.length - 1];
        const expired = i - pending.startIdx > 24;
        if (ref && ((pdir === 1 && c1.c > ref.price) || (pdir === -1 && c1.c < ref.price))) {
          const entry = c1.c;
          const stop = pending.sweepPrice;
          const target = pending.target;
          const risk = Math.abs(entry - stop);
          const reward = Math.abs(target - entry);
          const rr = risk > 0 ? reward / risk : 0;
          if (rr >= 1.3) {
            pending.zone.mitigated = true;
            signals.push({
              direction: pdir === 1 ? "BUY" : "SELL",
              time: c1.t,
              barIndex: i,
              entry,
              stop,
              target,
              rr,
              reasons: [
                ...pending.reasons,
                "1H change of character confirmed reversal",
                `Risk:reward ${rr.toFixed(1)}:1`,
              ],
            });
            pending = null;
            continue;
          }
          pending = null;
        } else if (expired) {
          pending = null;
        }
      }

      if (pending) continue;

      // premium / discount filter
      if (dir === 1 && c1.l >= mid) continue;
      if (dir === -1 && c1.h <= mid) continue;

      // zone tap
      const zone = zones.find(
        (z) =>
          !z.mitigated &&
          !z.invalidated &&
          ((dir === 1 && z.kind === "demand") || (dir === -1 && z.kind === "supply")) &&
          c1.l <= z.top + (z.top - z.bottom) * 0.35 &&
          c1.h >= z.bottom - (z.top - z.bottom) * 0.35,
      );
      if (!zone) continue;

      // liquidity sweep in the last 10 1H candles
      const sw = swingsUpTo(h1, i - 1);
      const liqRef =
        dir === 1
          ? sw.lows.filter((x) => x.index >= i - 40).slice(-1)[0]
          : sw.highs.filter((x) => x.index >= i - 40).slice(-1)[0];
      if (!liqRef) continue;

      let sweptIdx = -1;
      let sweptPrice = 0;
      for (let k = Math.max(0, i - 16); k <= i; k++) {
        if (dir === 1 && h1[k]!.l < liqRef.price) {
          sweptIdx = k;
          sweptPrice = Math.min(sweptPrice || Infinity, h1[k]!.l);
        }
        if (dir === -1 && h1[k]!.h > liqRef.price) {
          sweptIdx = k;
          sweptPrice = Math.max(sweptPrice, h1[k]!.h);
        }
      }
      if (sweptIdx < 0) continue;

      pending = {
        zone,
        dir,
        sweepPrice: sweptPrice,
        sweepIdx: sweptIdx,
        target: dir === 1 ? h1a.price : l1a.price,
        startIdx: i,
        reasons: [
          `4H structure: ${localBias}`,
          dir === 1
            ? "Price traded into discount of active range"
            : "Price traded into premium of active range",
          `${dir === 1 ? "Demand" : "Supply"} zone tapped at ${fmt(dir === 1 ? zone.top : zone.bottom, inst.digits)}`,
          `Liquidity swept at ${fmt(sweptPrice, inst.digits)}`,
        ],
      };
    }
  }

  return { bias, zones, signals, equilibrium, liquidity };
}

export type InstrumentData = {
  inst: Instrument;
  h4: Candle[];
  h1: Candle[];
  result: EngineResult;
};

let cache: Record<string, InstrumentData> | null = null;

export function getAllData(): Record<string, InstrumentData> {
  if (cache) return cache;
  const out: Record<string, InstrumentData> = {};
  for (const inst of INSTRUMENTS) {
    const h4 = build4H(inst);
    const h1 = build1H(inst, h4);
    out[inst.symbol] = { inst, h4, h1, result: runEngine(inst, h4, h1) };
  }
  cache = out;
  return out;
}

export const RULES = [
  "Higher-timeframe bias from confirmed 4H swing structure",
  "Break of structure marks the originating supply / demand zone",
  "Premium / discount filter around the active range equilibrium",
  "Entry only on a tap back into an unmitigated zone",
  "Liquidity sweep of a recent 1H swing before reclaim",
  "1H change of character confirmation with minimum 1.3:1 risk:reward",
];
