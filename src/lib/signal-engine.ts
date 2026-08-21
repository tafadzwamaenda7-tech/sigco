import { ema, rsi } from "@/lib/indicators";

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
};

/** Signal archetype. `structure` = classic 1H ICT setup; `sniper` = the same
 *  setup upgraded by a 5M sweep-and-reclaim at the zone; `pullback` = trend
 *  continuation on a pullback to EMA; `momentum` = strong momentum breakout. */
export type SignalKind = "structure" | "sniper" | "range" | "breakout" | "scalp" | "pullback" | "momentum";

/** Confluence grade assigned to every signal from objective factors
 *  (reward-to-risk, HTF alignment, premium/discount depth, zone quality,
 *  sweep/reclaim evidence, confirmation momentum). A+ = rare deep confluence. */
export type SignalGrade = "A+" | "A" | "B" | "C";

export type Zone = {
  kind: "demand" | "supply";
  top: number;
  bottom: number;
  index: number;
  time: number;
  mitigated: boolean;
  invalidated: boolean;
};

export type SignalStrategyStats = {
  /** Blended win rate (backtest prior + live-tracked outcomes), 0..1. */
  winRate: number;
  /** Blended expectancy in R per closed trade. */
  expectancy: number;
  /** Total samples behind the estimate (backtest + live). */
  samples: number;
  /** Live-tracked closed samples on this instrument. */
  liveSamples: number;
  /** Most recent live-resolved signal of this strategy on this instrument. */
  last?: { time: number; outcome: "win" | "loss"; realizedR: number };
};

export type TimeframeKind = "1M" | "5M" | "15M" | "1H" | "4H" | "1D";
export type TrendState = "bullish" | "bearish" | "ranging" | "trending";

export type Signal = {
  kind: SignalKind;
  direction: "BUY" | "SELL";
  time: number;
  barIndex: number;
  entry: number;
  stop: number;
  target: number;
  rr: number;
  reasons: string[];
  /** Zone tapped for structure/sniper setups — kept as an internal reference
   *  for scoring (and later arbitration). */
  zone?: Zone;
  /** 0-100 confluence score (also exposed as `confidence`). */
  score: number;
  grade: SignalGrade;
  /** 0-100 confidence — mirrors `score`. */
  confidence: number;
  /** Human-readable factors behind the grade. */
  qualityFactors: string[];
  /** Price level at which this setup is expected to trigger/activate. Set by
   *  the learning overlay (signal-intel); defaults to the entry level. */
  expectedLevel?: number;
  /** Past performance of this strategy on this instrument — the "past signal"
   *  record carried alongside the current setup. */
  strategyStats?: SignalStrategyStats;
  /** The timeframe this signal was detected on. */
  timeframe?: TimeframeKind;
  /** The trend state of the signal's timeframe when detected. */
  trendState?: TrendState;
  /** Higher timeframe trend confluence — "confirmed" if HTF aligns, "counter" if against, null if no HTF data. */
  htfConfluence?: "confirmed" | "counter" | null;
  /** Whether this signal has already been triggered (active) or is waiting
   *  for price to reach the entry (pending). */
  status?: "active" | "pending";
  /** The predicted price level where this pending signal will trigger.
   *  For pending signals, this is the expected entry if price taps the zone. */
  predictedEntry?: number;
  /** The predicted stop level for this pending signal. */
  predictedStop?: number;
  /** The predicted target for this pending signal. */
  predictedTarget?: number;
  /** How close price currently is to the predicted entry (0..1, 0 = far, 1 = at entry). */
  proximity?: number;
  /** Estimated time in hours until price is likely to reach the entry. */
  etaHours?: number;
};

/* ---------- signal tiers ---------- */

export type SignalTier = "live" | "pending" | "stale" | "dead";

/**
 * Classifies a signal's relevance relative to current price.
 * "live"   = price near entry, signal actionable
 * "pending"= signal waiting for price to reach entry
 * "stale"  = price has moved past entry but not yet at target/stop
 * "dead"   = price has blown past stop or hit target
 */
export function getSignalTier(
  sig: Signal,
  currentPrice: number,
  atrVal: number,
  currentBarIndex: number,
): SignalTier {
  const buy = sig.direction === "BUY";
  const distEntry = Math.abs(currentPrice - sig.entry);
  const barsSince = Math.max(0, currentBarIndex - sig.barIndex);

  if (sig.status === "pending") {
    const hitStop = buy ? currentPrice <= sig.stop : currentPrice >= sig.stop;
    return hitStop ? "dead" : "pending";
  }

  const hitStop = buy ? currentPrice <= sig.stop : currentPrice >= sig.stop;
  if (hitStop) return "dead";

  const hitTarget = buy ? currentPrice >= sig.target : currentPrice <= sig.target;
  if (hitTarget) return "dead";

  const nearEntry = distEntry < atrVal * 2;
  const recent = barsSince < 20;

  if (nearEntry && recent) return "live";

  const movedFar = distEntry > atrVal * 4;
  const old = barsSince > 50;

  if (movedFar || old) return "stale";

  return "live";
}

export type Instrument = {
  symbol: string;
  label: string;
  category: "FX" | "SYN";
  /** Deriv websocket symbol (e.g. "frxEURUSD", "R_75"). */
  derivSymbol: string;
  base: number;
  vol: number;
  trend: number;
  digits: number;
  /** FX: price distance of one pip (0.0001; 0.01 for JPY). 0 for synthetics. */
  pip: number;
  /** FX: USD per pip per 1 unit. 0 for synthetics. */
  usdPerPip: number;
  /** SYN: USD per 1.0 index point per 1 unit. 0 for FX. */
  usdPerPoint: number;
};

export const INSTRUMENTS: Instrument[] = [
  { symbol: "EURUSD", label: "EUR/USD", category: "FX", derivSymbol: "frxEURUSD", base: 1.085, vol: 0.0012, trend: 0.9, digits: 5, pip: 0.0001, usdPerPip: 1, usdPerPoint: 0 },
  { symbol: "GBPUSD", label: "GBP/USD", category: "FX", derivSymbol: "frxGBPUSD", base: 1.2715, vol: 0.0016, trend: 1.0, digits: 5, pip: 0.0001, usdPerPip: 1, usdPerPoint: 0 },
  { symbol: "USDJPY", label: "USD/JPY", category: "FX", derivSymbol: "frxUSDJPY", base: 156.4, vol: 0.19, trend: 1.1, digits: 3, pip: 0.01, usdPerPip: 1, usdPerPoint: 0 },
  { symbol: "XAUUSD", label: "Gold", category: "FX", derivSymbol: "frxXAUUSD", base: 2380, vol: 12, trend: 1.0, digits: 2, pip: 0.01, usdPerPip: 1, usdPerPoint: 0 },
  { symbol: "V75", label: "Volatility 75", category: "SYN", derivSymbol: "R_75", base: 250000, vol: 900, trend: 1.25, digits: 2, pip: 0, usdPerPip: 0, usdPerPoint: 0.1 },
  { symbol: "BOOM500", label: "Boom 500", category: "SYN", derivSymbol: "BOOM500", base: 9450, vol: 22, trend: 0.8, digits: 3, pip: 0, usdPerPip: 0, usdPerPoint: 0.1 },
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
const MIN_SWING_GAP = 3;

type Swing = { index: number; price: number };

/** Fractal-based swing detection with minimum gap between consecutive swings.
 *  A swing high requires K bars on each side with lower highs; a swing low
 *  requires K bars on each side with higher lows. Consecutive swings of the
 *  same type keep only the more extreme one. */
function swingsUpTo(c: Candle[], end: number) {
  const rawHighs: Swing[] = [];
  const rawLows: Swing[] = [];
  for (let i = K; i <= end - K; i++) {
    const h = c[i]!.h;
    const l = c[i]!.l;
    let isH = true;
    let isL = true;
    for (let j = 1; j <= K; j++) {
      if (c[i - j]!.h >= h || c[i + j]!.h >= h) isH = false;
      if (c[i - j]!.l <= l || c[i + j]!.l <= l) isL = false;
    }
    if (isH) rawHighs.push({ index: i, price: h });
    if (isL) rawLows.push({ index: i, price: l });
  }

  const highs: Swing[] = [];
  for (const s of rawHighs) {
    const last = highs[highs.length - 1];
    if (last && s.index - last.index < MIN_SWING_GAP) {
      if (s.price > last.price) highs[highs.length - 1] = s;
    } else {
      highs.push(s);
    }
  }
  const lows: Swing[] = [];
  for (const s of rawLows) {
    const last = lows[lows.length - 1];
    if (last && s.index - last.index < MIN_SWING_GAP) {
      if (s.price < last.price) lows[lows.length - 1] = s;
    } else {
      lows.push(s);
    }
  }
  return { highs, lows };
}

export type StructureEvent = {
  kind: "BOS" | "CHoCH";
  direction: "bullish" | "bearish";
  index: number;
  price: number;
  time: number;
};

export type EngineResult = {
  bias: "bullish" | "bearish" | "range";
  zones: Zone[];
  signals: Signal[];
  equilibrium: number | null;
  liquidity: number[];
  /** Daily (rolled-up 4H) trend every signal is checked against. */
  daily: DailyBias | null;
  /** Session at the latest bar. */
  session: TradeSession;
  /** FVGs detected on 4H. */
  fvgs: FVG[];
  /** Order blocks detected on 4H. */
  orderBlocks: OrderBlock[];
  /** RSI divergence on 1H if present. */
  divergence: { kind: "bullish" | "bearish"; index: number } | null;
  /** Structure breaks (BOS) and changes of character (CHoCH) on 4H. */
  structureEvents: StructureEvent[];
  /** CRT / Turtle Soup signals. */
  crtSignals: CRTSignal[];
  /** Equal highs/lows — liquidity targets for TP. */
  eqLiquidity: EQLiquidity[];
  /** Forward-looking signals: setups predicted to trigger when price reaches a key level. */
  pendingSignals: Signal[];
  /** Per-timeframe signals — each tagged with its source timeframe and trend state. */
  tfSignals: Signal[];
  /** Trend state for each analyzed timeframe. */
  tfTrends: Record<TimeframeKind, { bias: EngineResult["bias"]; state: TrendState }>;
};

function fmt(v: number, digits: number) {
  return v.toFixed(digits);
}

/** Wilder-smoothed average true range, aligned to the input array (0 until `period` bars warm up). */
export function atr(c: Candle[], period: number): number[] {
  const out = new Array<number>(c.length).fill(0);
  for (let i = 1; i < c.length; i++) {
    const tr = Math.max(
      c[i]!.h - c[i]!.l,
      Math.abs(c[i]!.h - c[i - 1]!.c),
      Math.abs(c[i]!.l - c[i - 1]!.c),
    );
    out[i] = i < period ? tr : (out[i - 1]! * (period - 1) + tr) / period;
  }
  return out;
}

export type SignalBase = Omit<Signal, "score" | "grade" | "confidence" | "qualityFactors">;

/* ---------- higher-timeframe & session confluence ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;

export type DailyBias = {
  trend: "up" | "down" | "flat";
  /** Share of recent days agreeing with the trend (0..1). */
  strength: number;
  lastClose: number;
  prevClose: number;
  /** Number of daily closes sampled. */
  days: number;
};

/**
 * Rolls 4H candles into UTC days (last close per day) and reads the trend off
 * the most recent 20 daily closes. Requires at least 3 full days. This is the
 * one-more-lap bias every intraday signal is checked against.
 */
export function buildDailyBias(h4: Candle[]): DailyBias | null {
  const days: Candle[] = [];
  for (const c of h4) {
    const dayStart = Math.floor(c.t / DAY_MS) * DAY_MS;
    const last = days[days.length - 1];
    if (last && last.t === dayStart) {
      last.c = c.c;
    } else {
      days.push({ t: dayStart, o: c.o, h: c.h, l: c.l, c: c.c });
    }
  }
  if (days.length < 3) return null;
  const look = days.slice(-20);
  let up = 0;
  let down = 0;
  for (let i = 1; i < look.length; i++) {
    if (look[i]!.c > look[i - 1]!.c) up++;
    else if (look[i]!.c < look[i - 1]!.c) down++;
  }
  const n = look.length - 1;
  const u = up / n;
  const d = down / n;
  const trend: DailyBias["trend"] = u >= 0.55 && u > d ? "up" : d >= 0.55 && d > u ? "down" : "flat";
  return {
    trend,
    strength: trend === "flat" ? 0 : Math.max(u, d),
    lastClose: look[n]!.c,
    prevClose: look[n - 1]!.c,
    days: look.length,
  };
}

/**
 * Detects the trend state of ANY timeframe using swing analysis.
 * Returns the bias (bullish/bearish/range) and the dominant trend state
 * (trending vs ranging) for that specific timeframe.
 */
export function detectTrend(candles: Candle[]): { bias: EngineResult["bias"]; state: TrendState } {
  if (candles.length < 30) return { bias: "range", state: "ranging" };

  const { highs, lows } = swingsUpTo(candles, candles.length - 1);
  if (highs.length < 2 || lows.length < 2) return { bias: "range", state: "ranging" };

  const h1 = highs[highs.length - 1]!;
  const h2 = highs[highs.length - 2]!;
  const l1 = lows[lows.length - 1]!;
  const l2 = lows[lows.length - 2]!;

  const higherHighs = h1.price > h2.price;
  const higherLows = l1.price > l2.price;
  const lowerHighs = h1.price < h2.price;
  const lowerLows = l1.price < l2.price;

  let bias: EngineResult["bias"] = "range";
  if (higherHighs && higherLows) bias = "bullish";
  else if (lowerHighs && lowerLows) bias = "bearish";

  const atrVal = atr(candles, 14)[candles.length - 1] ?? 0;
  const range = h1.price - l1.price;
  const isTrending = bias !== "range" && range > atrVal * 2;

  const state: TrendState = isTrending ? "trending" : bias === "range" ? "ranging" : bias;

  return { bias, state };
}

/**
 * Detects demand/supply zones on any candle array.
 * Scans for breaks of structure and marks the last opposite-color candle
 * as the zone origin.
 */
function detectZones(candles: Candle[]): Zone[] {
  const zones: Zone[] = [];
  if (candles.length < 30) return zones;

  let prevBias: EngineResult["bias"] = "range";
  let prevHigh = 0;
  let prevLow = Infinity;

  for (let b = 20; b < candles.length; b++) {
    const { highs, lows } = swingsUpTo(candles, b - 1);
    if (highs.length < 2 || lows.length < 2) continue;

    const h1a = highs[highs.length - 1]!;
    const l1a = lows[lows.length - 1]!;
    const cur = candles[b]!;

    const localBias: EngineResult["bias"] =
      h1a.price > prevHigh && l1a.price > prevLow ? "bullish" :
      h1a.price < prevHigh && l1a.price < prevLow ? "bearish" : "range";

    // Invalidate zones price has closed through
    for (const z of zones) {
      if (z.invalidated || z.mitigated) continue;
      const buf = (z.top - z.bottom) * 2.5;
      if ((z.kind === "demand" && cur.c < z.bottom - buf) || (z.kind === "supply" && cur.c > z.top + buf)) {
        z.invalidated = true;
      }
    }

    // Break of structure -> zone formation
    if (localBias === "bullish" && cur.c > h1a.price) {
      for (let j = b - 1; j >= Math.max(0, b - 12); j--) {
        if (candles[j]!.c < candles[j]!.o) {
          zones.push({ kind: "demand", top: Math.max(candles[j]!.o, candles[j]!.c), bottom: candles[j]!.l, index: j, time: candles[j]!.t, mitigated: false, invalidated: false });
          break;
        }
      }
    } else if (localBias === "bearish" && cur.c < l1a.price) {
      for (let j = b - 1; j >= Math.max(0, b - 12); j--) {
        if (candles[j]!.c > candles[j]!.o) {
          zones.push({ kind: "supply", top: candles[j]!.h, bottom: Math.min(candles[j]!.o, candles[j]!.c), index: j, time: candles[j]!.t, mitigated: false, invalidated: false });
          break;
        }
      }
    }

    prevHigh = h1a.price;
    prevLow = l1a.price;
  }

  return zones;
}

export type TradeSession = "asia" | "london" | "ny" | "overlap" | "londonOpen" | "nyOpen" | "londonClose";

export const SESSION_LABEL: Record<TradeSession, string> = {
  asia: "Asia",
  london: "London",
  ny: "New York",
  overlap: "London/NY",
  londonOpen: "London Open",
  nyOpen: "NY Open",
  londonClose: "London Close",
};

/** ICT kill zones (UTC hours):
 *  London Open 02–05, NY Open 07–10, London Close 10–12,
 *  London 07–16, NY 12–21. Narrow kill zones take priority. */
export function sessionAt(timeMs: number): TradeSession {
  const h = new Date(timeMs).getUTCHours();
  if (h >= 2 && h < 5) return "londonOpen";
  if (h >= 7 && h < 10) return "nyOpen";
  if (h >= 10 && h < 12) return "londonClose";
  if (h >= 7 && h < 16) return "london";
  if (h >= 12 && h < 21) return "ny";
  return "asia";
}

/* ---------- quality scoring ---------- */

/** Objective confluence inputs for scoring a signal. Only the fields relevant
 *  to a given archetype need to be supplied. */
export type QualityCtx = {
  h4: Candle[];
  h1?: Candle[];
  m5?: Candle[];
  bias: EngineResult["bias"];
  equilibrium: number | null;
  zone?: Zone;
  /** Confirmation candle body ÷ its own ATR (0..1). */
  confirmationBody?: number;
  /** Range: box height ÷ ATR (1-2 is the sweet spot). */
  boxVsAtr?: number;
  /** Range/breakout: number of edge touches. */
  touches?: number;
  /** Breakout: close beyond the edge ÷ ATR. */
  decisiveness?: number;
  /** Scalp: EMA20-EMA50 gap ÷ 5M ATR. */
  emaSpread?: number;
  /** Higher-timeframe (daily) trend confluence. */
  htf?: DailyBias;
  /** Current trading session. */
  session?: TradeSession;
  /** Whether an FVG is present at the signal entry. */
  hasFVG?: boolean;
  /** Whether an order block is present at the signal entry. */
  hasOB?: boolean;
  /** RSI divergence detected at the signal. */
  divergence?: "bullish" | "bearish" | null;
  /** Candlestick confirmation pattern detected at entry. */
  candlePattern?: CandlePattern | null;
  /** Rejection quality of the confirmation candle. */
  rejectionQuality?: RejectionQuality;
  /** Whether a CRT / Turtle Soup setup aligns with the signal. */
  hasCRT?: boolean;
  /** Whether an EQH/EQL liquidity target is nearby. */
  hasEQLiquidity?: boolean;
  /** Order block strength at the signal zone. */
  obStrength?: OrderBlockStrength;
};

/**
 * Grades a signal from objective confluence. Components are additive and
 * capped at 100: reward-to-risk (20), 4H bias alignment (15), premium/discount
 * placement (15), zone quality (15), sweep/reclaim evidence (12), setup
 * geometry (10), and confirmation momentum (10). A+ ≥ 85, A ≥ 70, B ≥ 55, C below.
 */
export function computeQuality(s: SignalBase, ctx: QualityCtx) {
  const buy = s.direction === "BUY";
  const factors: string[] = [];
  let score = 0;
  const h4Atr = atr(ctx.h4, 14)[ctx.h4.length - 1] ?? 0;

  if (s.rr >= 2) {
    score += 20;
    factors.push("≥ 2:1 reward-to-risk");
  } else if (s.rr >= 1.5) {
    score += 14;
    factors.push("1.5–2:1 reward-to-risk");
  } else {
    score += 8;
    factors.push(`${s.rr.toFixed(1)}:1 reward-to-risk`);
  }

  if (ctx.bias !== "range") {
    const aligned = (buy && ctx.bias === "bullish") || (!buy && ctx.bias === "bearish");
    if (aligned) {
      score += 15;
      factors.push(`Aligned with ${ctx.bias} 4H structure`);
    } else {
      score += 4;
      factors.push("Counter to the prevailing 4H bias");
    }
  } else {
    score += 8;
    factors.push("No 4H bias — mean-reversion context");
  }

  if (ctx.equilibrium != null) {
    const side = buy ? ctx.equilibrium - s.entry : s.entry - ctx.equilibrium;
    if (side > 0) {
      const depth = h4Atr > 0 ? Math.min(side / h4Atr, 1) : 0.5;
      score += 8 + Math.round(depth * 7);
      factors.push(depth >= 0.5 ? "Deep discount/premium entry" : "Entry within discount/premium");
    } else {
      score += 2;
      factors.push("Entry at or past equilibrium");
    }
  } else {
    score += 5;
  }

  if (s.kind === "structure" || s.kind === "sniper") {
    if (ctx.zone) {
      const height = ctx.zone.top - ctx.zone.bottom;
      const fresh = ctx.h4.length - 1 - ctx.zone.index <= 6;
      if (h4Atr > 0 && height < h4Atr) {
        score += 8;
        factors.push("Tight zone (< 1 × ATR)");
      } else {
        score += 4;
        factors.push("Wide zone");
      }
      if (fresh) {
        score += 7;
        factors.push("Zone freshly formed by BOS");
      }
    } else {
      score += 5;
    }
    if (s.kind === "sniper") {
      score += 12;
      factors.push("5M sweep & reclaim at the zone");
    } else {
      score += 5;
      factors.push("Liquidity sweep before reclaim");
    }
  }

  if (s.kind === "range") {
    if (ctx.boxVsAtr != null) {
      const sweet = Math.min(ctx.boxVsAtr / 2, 1);
      score += Math.round(sweet * 10);
      factors.push(sweet >= 0.8 ? "Textbook compression box" : "Compressed box");
    }
    if (ctx.touches != null) score += Math.min(ctx.touches * 1.5, 10);
    score += 5;
    factors.push("Fade at the box edge — defined invalidation");
  }

  if (s.kind === "breakout") {
    if (ctx.touches != null) score += Math.min(ctx.touches * 1.2, 10);
    if (ctx.decisiveness != null) {
      const d = Math.min(ctx.decisiveness, 1);
      score += Math.round(d * 15);
      factors.push(d >= 0.6 ? "High-conviction close beyond the level" : "Marginal close beyond the level");
    }
  }

  if (s.kind === "scalp") {
    if (ctx.emaSpread != null) score += Math.min(ctx.emaSpread * 20, 12);
    score += 5;
    factors.push("5M pullback-and-reclaim in bias direction");
  }

  if (ctx.htf && ctx.htf.trend !== "flat" && ctx.htf.strength >= 0.55) {
    const aligned = (buy && ctx.htf.trend === "up") || (!buy && ctx.htf.trend === "down");
    if (aligned) {
      score += 8;
      factors.push(`Aligned with the ${ctx.htf.trend} daily trend`);
    } else {
      score -= 5;
      factors.push(`Against the ${ctx.htf.trend} daily trend`);
    }
  }

  if (ctx.session && (s.kind === "scalp" || s.kind === "breakout" || s.kind === "structure" || s.kind === "sniper")) {
    if (ctx.session === "asia") {
      score -= 3;
      factors.push("Asia session — thin liquidity");
    } else if (ctx.session === "londonOpen" || ctx.session === "nyOpen") {
      score += 6;
      factors.push(`${SESSION_LABEL[ctx.session]} kill zone — institutional flow`);
    } else if (ctx.session === "londonClose") {
      score += 5;
      factors.push("London Close kill zone — reversal window");
    } else if (ctx.session === "overlap") {
      score += 4;
      factors.push("London/NY overlap — liquid session");
    } else {
      score += 2;
      factors.push(`${SESSION_LABEL[ctx.session]} session`);
    }
  }

  if (ctx.confirmationBody != null) {
    const b = Math.min(ctx.confirmationBody, 1);
    score += Math.round(b * 10);
    if (b >= 0.6) factors.push("Strong confirmation candle");
  }

  if (ctx.hasFVG) {
    score += 6;
    factors.push("FVG imbalance confluence");
  }

  if (ctx.hasOB) {
    score += 5;
    factors.push("Order block alignment");
  }

  if (ctx.divergence) {
    const buy = s.direction === "BUY";
    const aligned = (buy && ctx.divergence === "bullish") || (!buy && ctx.divergence === "bearish");
    if (aligned) {
      score += 7;
      factors.push(`${ctx.divergence} RSI divergence confirming entry`);
    } else {
      score -= 4;
      factors.push(`Counter ${ctx.divergence} RSI divergence`);
    }
  }

  if (ctx.candlePattern) {
    const buy = s.direction === "BUY";
    const aligned =
      (buy && (ctx.candlePattern === "bullish_engulfing" || ctx.candlePattern === "bullish_pin_bar" || ctx.candlePattern === "morning_star")) ||
      (!buy && (ctx.candlePattern === "bearish_engulfing" || ctx.candlePattern === "bearish_pin_bar" || ctx.candlePattern === "evening_star"));
    if (aligned) {
      score += 8;
      factors.push(`Candle pattern confirmation: ${ctx.candlePattern.replace(/_/g, " ")}`);
    } else {
      score -= 3;
      factors.push(`Opposing candle pattern: ${ctx.candlePattern.replace(/_/g, " ")}`);
    }
  }

  if (ctx.rejectionQuality) {
    const rq = ctx.rejectionQuality;
    if (rq.label === "strong") {
      score += 8;
      factors.push(`Strong rejection: ${rq.consecutiveRejections} consecutive, ${(rq.rejectionWickRatio * 100).toFixed(0)}% wick`);
    } else if (rq.label === "good") {
      score += 5;
      factors.push(`Good rejection quality`);
    } else if (rq.label === "decent") {
      score += 2;
      factors.push("Decent rejection wick");
    } else if (rq.label === "weak") {
      score -= 2;
      factors.push("Weak rejection — shallow wick");
    }
  }

  if (ctx.hasCRT) {
    score += 7;
    factors.push("CRT / Turtle Soup HTF sweep confirms reversal");
  }

  if (ctx.hasEQLiquidity) {
    score += 5;
    factors.push("EQH/EQL liquidity target nearby — magnet for price");
  }

  if (ctx.obStrength) {
    if (ctx.obStrength.label === "strong") {
      score += 6;
      factors.push(`Strong OB: retest in ${ctx.obStrength.barsToRetest} bars, ${ctx.obStrength.baseCandles} base candles`);
    } else if (ctx.obStrength.label === "moderate") {
      score += 3;
      factors.push("Moderate OB strength");
    } else {
      score -= 3;
      factors.push("Weak OB — slow retest, filtered");
    }
  }

  const clamped = Math.min(100, Math.max(0, Math.round(score)));
  const grade: SignalGrade = clamped >= 85 ? "A+" : clamped >= 70 ? "A" : clamped >= 55 ? "B" : "C";
  return { score: clamped, grade, confidence: clamped, factors };
}

/** Tags a freshly built signal with its confluence grade. */
function withQuality(s: SignalBase, ctx: QualityCtx): Signal {
  const q = computeQuality(s, ctx);
  return { ...s, score: q.score, grade: q.grade, confidence: q.confidence, qualityFactors: q.factors };
}

/* ---------- conflict arbitration ---------- */

const M5_MS = 5 * 60 * 1000;
const H1_MS = 60 * 60 * 1000;

/** Dedupe / opposition cooldowns per archetype, in ms. `dedupe` merges
 *  near-identical repeats of the same setup; `oppose` drops the weaker of two
 *  opposite-direction setups firing within the window. */
export const ARBITRATE_WINDOWS: Record<SignalKind, { dedupe: number; oppose: number }> = {
  structure: { dedupe: 48 * H1_MS, oppose: 24 * H1_MS },
  sniper: { dedupe: 48 * H1_MS, oppose: 24 * H1_MS },
  range: { dedupe: 24 * H1_MS, oppose: 24 * H1_MS },
  breakout: { dedupe: 8 * H1_MS, oppose: 8 * H1_MS },
  scalp: { dedupe: 3 * H1_MS, oppose: 2 * H1_MS },
  pullback: { dedupe: 12 * H1_MS, oppose: 6 * H1_MS },
  momentum: { dedupe: 8 * H1_MS, oppose: 8 * H1_MS },
};

/**
 * Reduces a raw signal list for one instrument to the setups a trader can act
 * on without contradiction:
 *  1. Near-identical repeats (same kind + direction, close entry, inside the
 *     dedupe window) collapse to the highest-confluence one.
 *  2. Opposite-direction setups firing inside the oppose window collapse to
 *     the higher-scored one — the weaker setup is suppressed.
 * Keeps the returned list in chronological order.
 */
export function arbitrateSignals(signals: Signal[], h4: Candle[]): Signal[] {
  if (signals.length < 2) return signals;
  const atr4 = atr(h4, 14)[h4.length - 1] ?? 0;
  const entryTol = Math.max(atr4 * 1.2, 1e-9);

  const byScore = [...signals].sort((a, b) => b.score - a.score);

  const deduped: Signal[] = [];
  for (const sig of byScore) {
    const win = ARBITRATE_WINDOWS[sig.kind].dedupe;
    const dup = deduped.find(
      (k) =>
        k.kind === sig.kind &&
        k.direction === sig.direction &&
        Math.abs(k.entry - sig.entry) <= entryTol &&
        Math.abs(k.time - sig.time) <= win,
    );
    if (dup) continue;
    deduped.push(sig);
  }

  const final: Signal[] = [];
  for (const sig of deduped) {
    const win = ARBITRATE_WINDOWS[sig.kind].oppose;
    const opp = final.find((k) => k.direction !== sig.direction && Math.abs(k.time - sig.time) <= win);
    if (opp) continue;
    final.push(sig);
  }

  return final.sort((a, b) => a.time - b.time);
}

/**
 * Ranging-market fades on 4H. Detects a box formed by the recent swing highs /
 * lows whose height is small relative to ATR (compression), requires the last
 * few closes to stay inside it, then fades a rejection wick off either edge,
 * targeting the opposite edge.
 */
function detectRange(
  inst: Instrument,
  h4: Candle[],
  bias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  fvgs?: FVG[],
  obs?: OrderBlock[],
  div?: { kind: "bullish" | "bearish" } | null,
): Signal[] {
  const out: Signal[] = [];
  if (h4.length < 40) return out;
  const last = h4.length - 1;
  const { highs, lows } = swingsUpTo(h4, last);

  const winStart = Math.max(0, last - 36);
  const winHighs = highs.filter((x) => x.index >= winStart);
  const winLows = lows.filter((x) => x.index >= winStart);
  if (winHighs.length < 3 || winLows.length < 3) return out;

  const boxHigh = Math.max(...winHighs.map((x) => x.price));
  const boxLow = Math.min(...winLows.map((x) => x.price));
  const height = boxHigh - boxLow;
  const curAtr = atr(h4, 14)[last] ?? 0;
  if (curAtr <= 0 || height <= 0 || height > curAtr * 4.5 || height < curAtr * 0.5) return out;

  const cur = h4[last]!;
  const tol = height * 0.12;
  const inside = h4
    .slice(last - 4, last + 1)
    .every((b) => b.c <= boxHigh + tol && b.c >= boxLow - tol);
  if (!inside) return out;

  const buy = cur.l <= boxLow + tol && cur.c > boxLow + tol * 0.4 && cur.c < boxLow + height * 0.4;
  const sell = cur.h >= boxHigh - tol && cur.c < boxHigh - tol * 0.4 && cur.c > boxHigh - height * 0.4;
  if (!buy && !sell) return out;

  const entry = buy ? boxLow : boxHigh;
  const stop = buy ? boxLow - curAtr * 0.5 : boxHigh + curAtr * 0.5;
  const target = buy ? boxHigh : boxLow;
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  const rr = risk > 0 ? reward / risk : 0;
  if (rr < 1.3) return out;

    out.push(
      withQuality(
        {
          kind: "range",
          direction: buy ? "BUY" : "SELL",
          time: cur.t,
          barIndex: last,
          entry,
          stop,
          target,
          rr,
          reasons: [
            `Range box ${fmt(boxHigh, inst.digits)} / ${fmt(boxLow, inst.digits)} (${fmt(height, inst.digits)} tall)`,
            `${fmt(curAtr, inst.digits)} ATR compression — price respecting the box`,
            buy ? "Rejection wick at the lower edge" : "Rejection wick at the upper edge",
            `Limit fade at the edge, target the opposite edge for ${rr.toFixed(1)}:1`,
          ],
        },
        {
          h4,
          bias,
          equilibrium,
          boxVsAtr: curAtr > 0 ? height / curAtr : 0,
          touches: winHighs.length + winLows.length,
          confirmationBody: curAtr > 0 ? Math.abs(cur.c - cur.o) / curAtr : 0,
          hasFVG: fvgs?.some((f) => Math.abs(f.index - last) <= 3) ?? false,
          hasOB: obs?.some((o) => Math.abs(o.index - last) <= 3) ?? false,
          divergence: div?.kind ?? null,
          ...(daily ? { htf: daily } : {}),
          session: sessionAt(cur.t),
          candlePattern: detectCandlePattern(h4, last),
          rejectionQuality: scoreRejection(h4, last, buy ? "BUY" : "SELL"),
        },
      ),
    );
  return out;
}

/**
 * Breakouts on 1H. Finds a tight trailing consolidation box (height within
 * 2.5 × ATR, several touches), then trades a decisive close beyond an edge
 * toward a measured move equal to the box height.
 */
function detectBreakout(
  inst: Instrument,
  h1: Candle[],
  h4: Candle[],
  bias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  fvgs?: FVG[],
  obs?: OrderBlock[],
  div?: { kind: "bullish" | "bearish" } | null,
): Signal[] {
  const out: Signal[] = [];
  if (h1.length < 40) return out;
  const last = h1.length - 1;
  const cur = h1[last]!;
  const curAtr = atr(h1, 14)[last] ?? 0;
  if (curAtr <= 0) return out;

  const win = Math.min(36, last);
  let boxHigh = -Infinity;
  let boxLow = Infinity;
  for (let i = last - win; i < last; i++) {
    boxHigh = Math.max(boxHigh, h1[i]!.h);
    boxLow = Math.min(boxLow, h1[i]!.l);
  }
  const height = boxHigh - boxLow;
  if (height <= 0 || height > curAtr * 4.5) return out;

  const tol = height * 0.12;
  let touches = 0;
  for (let i = last - win; i < last; i++) {
    const b = h1[i]!;
    if (b.h >= boxHigh - tol || b.l <= boxLow + tol) touches++;
  }
  if (touches < 4) return out;

  const buy = cur.c > boxHigh && cur.c - boxHigh > curAtr * 0.35;
  const sell = cur.c < boxLow && boxLow - cur.c > curAtr * 0.35;
  if (!buy && !sell) return out;

  const entry = buy ? boxHigh : boxLow;
  const mid = (boxHigh + boxLow) / 2;
  const stop = mid;
  const target = buy ? boxHigh + height : boxLow - height;
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  const rr = risk > 0 ? reward / risk : 0;
  if (rr < 1.2) return out;

    out.push(
      withQuality(
        {
          kind: "breakout",
          direction: buy ? "BUY" : "SELL",
          time: cur.t,
          barIndex: last,
          entry,
          stop,
          target,
          rr,
          reasons: [
            `${win}-bar consolidation ${fmt(boxHigh, inst.digits)} / ${fmt(boxLow, inst.digits)} (${fmt(height, inst.digits)} tall)`,
            `${touches} edge touches — equilibrium building`,
            buy ? "Decisive close above resistance" : "Decisive close below support",
            `Break entry at the level, stop at box mid, measured-move target ${fmt(target, inst.digits)} for ${rr.toFixed(1)}:1`,
          ],
        },
        {
          h4,
          h1,
          bias,
          equilibrium,
          touches,
          decisiveness: curAtr > 0 ? (buy ? cur.c - boxHigh : boxLow - cur.c) / curAtr : 0,
          confirmationBody: curAtr > 0 ? Math.abs(cur.c - cur.o) / curAtr : 0,
          hasFVG: fvgs?.some((f) => Math.abs(f.index - last) <= 3) ?? false,
          hasOB: obs?.some((o) => Math.abs(o.index - last) <= 3) ?? false,
          divergence: div?.kind ?? null,
          ...(daily ? { htf: daily } : {}),
          session: sessionAt(cur.t),
          candlePattern: detectCandlePattern(h1, last),
          rejectionQuality: scoreRejection(h1, last, buy ? "BUY" : "SELL"),
        },
      ),
    );
  return out;
}

/**
 * Scalps on 5M, always in the 4H bias direction. Waits for a pullback that
 * dips to the fast EMA and reclaims it while the slow EMA holds — a 5M
 * micro change of character on the higher-timeframe tailwind.
 */
function detectScalp(
  inst: Instrument,
  m5: Candle[] | undefined,
  h4: Candle[],
  htfBias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  fvgs?: FVG[],
  obs?: OrderBlock[],
  div?: { kind: "bullish" | "bearish" } | null,
): Signal[] {
  const out: Signal[] = [];
  if (!m5 || m5.length < 200) return out;
  if (htfBias !== "bullish" && htfBias !== "bearish") return out;

  const last = m5.length - 1;
  const closes = m5.map((c) => c.c);
  const e20 = ema(closes, 20)[last]!;
  const e50 = ema(closes, 50)[last]!;
  const curAtr = atr(m5, 14)[last] ?? 0;
  if (curAtr <= 0) return out;

  const cur = m5[last]!;
  const prev = m5[last - 1];
  if (!prev) return out;

  const bull =
    htfBias === "bullish" &&
    e20 > e50 &&
    cur.c > e20 &&
    cur.c > prev.c &&
    prev.l <= e20 &&
    prev.c > e50 &&
    cur.l >= e50 * 0.9995;
  const bear =
    htfBias === "bearish" &&
    e20 < e50 &&
    cur.c < e20 &&
    cur.c < prev.c &&
    prev.h >= e20 &&
    prev.c < e50 &&
    cur.h <= e50 * 1.0005;
  if (!bull && !bear) return out;

  const entry = cur.c;
  const stop = bull
    ? Math.min(prev.l, e50) - curAtr * 0.1
    : Math.max(prev.h, e50) + curAtr * 0.1;
  const risk = Math.abs(entry - stop);
  const adaptiveRR = Math.max(1.5, Math.min(3.0, curAtr > 0 ? (Math.abs(e20 - e50) / curAtr) * 1.8 : 1.8));
  const reward = risk * adaptiveRR;
  const target = bull ? entry + reward : entry - reward;

  out.push(
    withQuality(
      {
        kind: "scalp",
        direction: bull ? "BUY" : "SELL",
        time: cur.t,
        barIndex: last,
        entry,
        stop,
        target,
        rr: adaptiveRR,
        reasons: [
          `${htfBias} 4H structure tailwind`,
          `5M pullback to EMA20 ${fmt(e20, inst.digits)} — EMA50 ${fmt(e50, inst.digits)} holding`,
          bull ? "Dip bought back above the fast EMA" : "Rally sold back under the fast EMA",
          `Scalp for ${adaptiveRR.toFixed(1)}:1 with a ${fmt(curAtr, inst.digits)} ATR-sized leash`,
        ],
      },
      {
        h4,
        m5,
        bias: htfBias,
        equilibrium,
        emaSpread: curAtr > 0 ? Math.abs(e20 - e50) / curAtr : 0,
        confirmationBody: curAtr > 0 ? Math.abs(cur.c - cur.o) / curAtr : 0,
        hasFVG: fvgs?.some((f) => Math.abs(f.index - last) <= 3) ?? false,
        hasOB: obs?.some((o) => Math.abs(o.index - last) <= 3) ?? false,
        divergence: div?.kind ?? null,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(cur.t),
        candlePattern: detectCandlePattern(m5, last),
        rejectionQuality: scoreRejection(m5, last, bull ? "BUY" : "SELL"),
      },
    ),
  );
  return out;
}

/**
 * Upgrades structure setups to `sniper` when a 5M liquidity sweep below/above
 * the entry was reclaimed inside the signal's 1H window, at ≥ 2:1 — the rare
 * A+ confluence setup.
 */
function upgradeToSniper(
  inst: Instrument,
  signals: Signal[],
  m5: Candle[] | undefined,
  h4: Candle[],
  bias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  crtSignals: CRTSignal[],
  eqLiquidity: EQLiquidity[],
  h4OBs: OrderBlock[],
): Signal[] {
  if (!m5 || m5.length === 0) return signals;
  return signals.map((s) => {
    if (s.kind !== "structure" || s.rr < 2) return s;
    const win = m5.filter((c) => c.t >= s.time && c.t < s.time + H1_MS);
    if (win.length < 3) return s;
    const buy = s.direction === "BUY";
    let swept = false;
    let reclaimed = false;
    for (const c of win) {
      if (buy ? c.l < s.entry : c.h > s.entry) swept = true;
      if (swept && (buy ? c.c > s.entry : c.c < s.entry)) {
        reclaimed = true;
        break;
      }
    }
    if (swept && reclaimed) {
      const hasCRT = crtSignals.some(
        (crt) =>
          Math.abs(crt.time - s.time) < 4 * H1_MS &&
          ((buy && crt.direction === "bullish") || (!buy && crt.direction === "bearish")),
      );
      const hasEQLiquidity = eqLiquidity.some(
        (eq) =>
          ((buy && eq.kind === "EQL") || (!buy && eq.kind === "EQH")) &&
          Math.abs(eq.time - s.time) < 48 * H1_MS,
      );
      const matchingOB = h4OBs.find(
        (ob) => s.zone && Math.abs(ob.index - s.zone.index) <= 2,
      );
      const obStrength = matchingOB ? classifyOBStrength(matchingOB, h4) : undefined;
      // Reject if the underlying zone is a weak OB
      if (obStrength && obStrength.label === "weak") return s;
      const upgraded: Signal = {
        ...s,
        kind: "sniper",
        reasons: [
          ...s.reasons,
          "5M sweep & reclaim at the zone — high-probability sniper entry",
          ...(hasCRT ? ["CRT / Turtle Soup HTF sweep"] : []),
          ...(hasEQLiquidity ? ["EQH/EQL liquidity target nearby"] : []),
          ...(obStrength && obStrength.label === "strong"
            ? [`Strong OB: ${obStrength.barsToRetest} bar retest, ${obStrength.baseCandles} base candles`]
            : []),
        ],
      };
      const q = computeQuality(upgraded, {
        h4,
        h1: [],
        ...(m5 ? { m5 } : {}),
        bias,
        equilibrium,
        ...(upgraded.zone ? { zone: upgraded.zone } : {}),
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(upgraded.time),
        hasCRT,
        hasEQLiquidity,
        obStrength,
      });
      return { ...upgraded, score: q.score, grade: q.grade, confidence: q.confidence, qualityFactors: q.factors };
    }
    return s;
  });
}

/* ---------- Fair Value Gap (FVG) ---------- */

export type FVG = { index: number; time: number; top: number; bottom: number; kind: "bullish" | "bearish" };

/** Detects Fair Value Gaps on a candle array. A bullish FVG exists when
 *  candle[i-1].high < candle[i+1].low (gap up); bearish when
 *  candle[i-1].low > candle[i+1].high (gap down). Only returns the most
 *  recent N gaps. */
export function detectFVGs(candles: Candle[], maxLookback = 120): FVG[] {
  const fvgs: FVG[] = [];
  const start = Math.max(2, candles.length - maxLookback);
  for (let i = start; i < candles.length - 1; i++) {
    const prev = candles[i - 1]!;
    const next = candles[i + 1]!;
    if (prev.h < next.l) {
      fvgs.push({ index: i, time: candles[i]!.t, top: next.l, bottom: prev.h, kind: "bullish" });
    } else if (prev.l > next.h) {
      fvgs.push({ index: i, time: candles[i]!.t, top: prev.l, bottom: next.h, kind: "bearish" });
    }
  }
  return fvgs.slice(-20);
}

/* ---------- Order Blocks ---------- */

export type OrderBlock = {
  index: number;
  time: number;
  top: number;
  bottom: number;
  kind: "demand" | "supply";
  displaced: boolean;
};

/** Detects order blocks: the last opposing candle before a strong displacement
 *  move (body > 1.5 × ATR). Returns up to `maxLookback` recent blocks. */
export function detectOrderBlocks(candles: Candle[], period = 14, maxLookback = 100): OrderBlock[] {
  const a = atr(candles, period);
  const obs: OrderBlock[] = [];
  const start = Math.max(period + 2, candles.length - maxLookback);
  for (let i = start; i < candles.length - 1; i++) {
    const cur = candles[i]!;
    const next = candles[i + 1]!;
    const body = Math.abs(next.c - next.o);
    const curAtr = a[i] ?? 0;
    if (curAtr <= 0 || body < curAtr * 1.5) continue;
    const bullDisp = next.c > next.o && next.c > cur.h;
    const bearDisp = next.c < next.o && next.c < cur.l;
    if (bullDisp) {
      const ob = { index: i, time: candles[i]!.t, top: Math.max(cur.o, cur.c), bottom: cur.l, kind: "demand" as const, displaced: true };
      const last = obs[obs.length - 1];
      if (!(last && last.kind === "demand" && ob.index - last.index < 3)) obs.push(ob);
    } else if (bearDisp) {
      const ob = { index: i, time: candles[i]!.t, top: cur.h, bottom: Math.min(cur.o, cur.c), kind: "supply" as const, displaced: true };
      const last = obs[obs.length - 1];
      if (!(last && last.kind === "supply" && ob.index - last.index < 3)) obs.push(ob);
    }
  }
  return obs.slice(-15);
}

/* ---------- RSI Divergence ---------- */

/** Detects bullish divergence (price makes lower low, RSI makes higher low)
 *  or bearish divergence (price makes higher high, RSI makes lower high)
 *  in a window of `lookback` bars. Returns the divergence point index or -1. */
export function detectDivergence(
  candles: Candle[],
  rsiValues: number[],
  lookback = 40,
): { kind: "bullish" | "bearish"; index: number } | null {
  if (candles.length < lookback + 2) return null;
  const end = candles.length - 1;
  const start = end - lookback;
  let priceLL = Infinity;
  let priceLH = -Infinity;
  let rsiAtPriceLL = 50;
  let rsiAtPriceLH = 50;
  for (let i = start; i <= end; i++) {
    if (candles[i]!.l < priceLL) { priceLL = candles[i]!.l; rsiAtPriceLL = rsiValues[i] ?? 50; }
    if (candles[i]!.h > priceLH) { priceLH = candles[i]!.h; rsiAtPriceLH = rsiValues[i] ?? 50; }
  }
  const prevEnd = start;
  const prevStart = Math.max(0, start - lookback);
  let prevPriceLL = Infinity;
  let prevPriceLH = -Infinity;
  let prevRsiAtLL = 50;
  let prevRsiAtLH = 50;
  for (let i = prevStart; i <= prevEnd; i++) {
    if (candles[i]!.l < prevPriceLL) { prevPriceLL = candles[i]!.l; prevRsiAtLL = rsiValues[i] ?? 50; }
    if (candles[i]!.h > prevPriceLH) { prevPriceLH = candles[i]!.h; prevRsiAtLH = rsiValues[i] ?? 50; }
  }
  // Bullish divergence: price lower low, RSI higher low
  if (priceLL < prevPriceLL && rsiAtPriceLL > prevRsiAtLL && rsiAtPriceLL < 45) {
    return { kind: "bullish", index: end };
  }
  // Bearish divergence: price higher high, RSI lower high
  if (priceLH > prevPriceLH && rsiAtPriceLH < prevRsiAtLH && rsiAtPriceLH > 55) {
    return { kind: "bearish", index: end };
  }
  return null;
}

/* ---------- Candlestick confirmation patterns ---------- */

export type CandlePattern =
  | "bullish_engulfing"
  | "bearish_engulfing"
  | "bullish_pin_bar"
  | "bearish_pin_bar"
  | "morning_star"
  | "evening_star";

/** Detects a recognizable confirmation pattern at a given candle index.
 *  Engulfing: current body fully covers previous body in the opposite direction.
 *  Pin bar: small body (< 25% of range) with a long wick (≥ 65% of range)
 *           pointing in the reversal direction.
 *  Morning/evening star: 3-candle pattern — large directional candle,
 *  small body (star), then large reversal candle closing past the midpoint. */
export function detectCandlePattern(candles: Candle[], idx: number): CandlePattern | null {
  if (idx < 2 || idx >= candles.length) return null;
  const c = candles[idx]!;
  const p = candles[idx - 1]!;
  const pp = candles[idx - 2]!;
  const range = c.h - c.l;
  if (range <= 0) return null;

  const cBody = Math.abs(c.c - c.o);
  const pBody = Math.abs(p.c - p.o);
  const cBullish = c.c > c.o;
  const pBullish = p.c > p.o;

  // Bullish engulfing
  if (!pBullish && cBullish && c.o <= p.c && c.c >= p.o && cBody > pBody) {
    return "bullish_engulfing";
  }
  // Bearish engulfing
  if (pBullish && !cBullish && c.o >= p.c && c.c <= p.o && cBody > pBody) {
    return "bearish_engulfing";
  }

  // Pin bar
  const bodyRatio = cBody / range;
  if (bodyRatio < 0.25) {
    const upperWick = c.h - Math.max(c.o, c.c);
    const lowerWick = Math.min(c.o, c.c) - c.l;
    if (lowerWick / range >= 0.65) return "bullish_pin_bar";
    if (upperWick / range >= 0.65) return "bearish_pin_bar";
  }

  // Morning star (3-candle bullish reversal)
  const ppRange = pp.h - pp.l;
  if (ppRange > 0) {
    const ppBody = Math.abs(pp.c - pp.o);
    const pBodyRatio = pBody / (p.h - p.l || 1);
    if (!pBullish && pp.c < pp.o && ppBody > ppRange * 0.5 && pBodyRatio < 0.3 && cBullish && cBody > ppRange * 0.4) {
      const mid = (pp.o + pp.c) / 2;
      if (c.c > mid) return "morning_star";
    }
    // Evening star (3-candle bearish reversal)
    if (pBullish && pp.c > pp.o && ppBody > ppRange * 0.5 && pBodyRatio < 0.3 && !cBullish && cBody > ppRange * 0.4) {
      const mid = (pp.o + pp.c) / 2;
      if (c.c < mid) return "evening_star";
    }
  }

  return null;
}

/* ---------- Candlestick rejection quality ---------- */

export type RejectionQuality = {
  /** Ratio of the candle body to its total range (0..1). Higher = more decisive. */
  bodyRatio: number;
  /** Ratio of the dominant wick to total range (0..1). Higher = stronger rejection. */
  rejectionWickRatio: number;
  /** 0-3 scale: 3 = 3+ consecutive same-direction rejection candles, 1 = single clean, 0 = no rejection. */
  consecutiveRejections: number;
  /** Overall quality label. */
  label: "strong" | "good" | "decent" | "weak" | "none";
};

/** Scores the rejection quality of a candle relative to a given level and direction.
 *  BUY signals should reject from below (long lower wick), SELL from above. */
export function scoreRejection(
  candles: Candle[],
  idx: number,
  direction: "BUY" | "SELL",
): RejectionQuality {
  const c = candles[idx]!;
  const range = c.h - c.l;
  if (range <= 0) return { bodyRatio: 0, rejectionWickRatio: 0, consecutiveRejections: 0, label: "none" };

  const body = Math.abs(c.c - c.o);
  const bodyRatio = body / range;

  const isBullRejection = direction === "BUY";
  const dominantWick = isBullRejection
    ? Math.min(c.o, c.c) - c.l  // lower wick for bullish rejection
    : c.h - Math.max(c.o, c.c);  // upper wick for bearish rejection
  const rejectionWickRatio = dominantWick / range;

  let consecutiveRejections = 0;
  for (let k = idx; k >= Math.max(0, idx - 4); k--) {
    const cc = candles[k]!;
    const rr = cc.h - cc.l;
    if (rr <= 0) break;
    const dw = isBullRejection
      ? Math.min(cc.o, cc.c) - cc.l
      : cc.h - Math.max(cc.o, cc.c);
    if (dw / rr < 0.3) break; // needs at least 30% wick rejection
    // candle should close favorably (up for bull, down for bear)
    const closesOk = isBullRejection ? cc.c >= cc.o : cc.c <= cc.o;
    if (!closesOk) break;
    consecutiveRejections++;
  }

  let label: RejectionQuality["label"];
  if (consecutiveRejections >= 3 && rejectionWickRatio >= 0.5) label = "strong";
  else if (consecutiveRejections >= 2 || (rejectionWickRatio >= 0.5 && bodyRatio < 0.4)) label = "good";
  else if (rejectionWickRatio >= 0.3) label = "decent";
  else if (rejectionWickRatio >= 0.15) label = "weak";
  else label = "none";

  return { bodyRatio, rejectionWickRatio, consecutiveRejections, label };
}

/* ---------- CRT / Turtle Soup ---------- */

export type CRTSignal = {
  /** Index of the HTF candle whose range was swept. */
  htfIndex: number;
  /** Index on the LTF where the sweep closed back inside. */
  ltfIndex: number;
  /** Sweep direction: "bullish" = price swept the low then reclaimed; "bearish" = swept the high. */
  direction: "bullish" | "bearish";
  /** The swept price level (HTF candle low for bullish, high for bearish). */
  sweepLevel: number;
  /** The 50% midpoint of the HTF candle range. */
  midpoint: number;
  time: number;
};

/**
 * Detects CRT / Turtle Soup: uses the previous HTF candle's high/low/range
 * and checks if LTF candles wick beyond it (sweep) then close back inside
 * before the midpoint. Runs on h4[] as HTF and h1[] as LTF.
 */
export function detectCRT(h4: Candle[], h1: Candle[], lookback = 80): CRTSignal[] {
  const results: CRTSignal[] = [];
  if (h4.length < 3 || h1.length < 10) return results;

  // For each recent HTF candle (skip the current forming candle)
  const h4End = h4.length - 2;
  const h4Start = Math.max(1, h4End - lookback);

  for (let hi = h4Start; hi <= h4End; hi++) {
    const htfCandle = h4[hi]!;
    const htfRange = htfCandle.h - htfCandle.l;
    if (htfRange <= 0) continue;

    const midpoint = (htfCandle.h + htfCandle.l) / 2;

    // Find the corresponding LTF window (the 4 candles after this HTF candle)
    const ltfStart = (hi + 1) * 4; // next HTF bar start in h1
    if (ltfStart >= h1.length) continue;

    // Also check the current HTF bar's LTF candles
    const ltfEnd = Math.min(h1.length - 1, hi * 4 + 8);

    for (let li = Math.max(0, ltfStart - 4); li <= ltfEnd; li++) {
      const ltfCandle = h1[li]!;
      // Skip if this LTF candle is before the HTF candle
      if (ltfCandle.t < htfCandle.t) continue;

      // Bullish turtle soup: LTF wick below HTF low, then close back inside above midpoint
      if (ltfCandle.l < htfCandle.l && ltfCandle.c > htfCandle.l && ltfCandle.c > midpoint) {
        results.push({
          htfIndex: hi,
          ltfIndex: li,
          direction: "bullish",
          sweepLevel: htfCandle.l,
          midpoint,
          time: ltfCandle.t,
        });
        break; // one signal per HTF candle
      }

      // Bearish turtle soup: LTF wick above HTF high, then close back inside below midpoint
      if (ltfCandle.h > htfCandle.h && ltfCandle.c < htfCandle.h && ltfCandle.c < midpoint) {
        results.push({
          htfIndex: hi,
          ltfIndex: li,
          direction: "bearish",
          sweepLevel: htfCandle.h,
          midpoint,
          time: ltfCandle.t,
        });
        break;
      }
    }
  }

  return results.slice(-10);
}

/* ---------- EQH / EQL liquidity targets ---------- */

export type EQLiquidity = {
  /** "EQH" = equal highs (buy-side liquidity target), "EQL" = equal lows (sell-side liquidity target). */
  kind: "EQH" | "EQL";
  /** The price level where the equal highs/lows sit. */
  level: number;
  /** Indices of the swings that form the equal level. */
  swingIndices: number[];
  /** How close the swings are to each other (max distance as fraction of ATR). Lower = cleaner. */
  tolerance: number;
  time: number;
};

/**
 * Detects equal highs (EQH) and equal lows (EQL) — the "liquidity pool" targets.
 * Two swing highs/lows within a tight tolerance (≤ 0.15 × ATR) form an EQH/EQL.
 * These are the levels price is magnetically drawn toward (buy-side / sell-side liquidity).
 */
export function detectEQLiquidity(
  candles: Candle[],
  highs: Swing[],
  lows: Swing[],
  period = 14,
  maxLookback = 100,
): EQLiquidity[] {
  const results: EQLiquidity[] = [];
  const a = atr(candles, period);
  const curAtr = a[a.length - 1] ?? 0;
  if (curAtr <= 0) return results;

  const start = Math.max(0, highs.length - maxLookback);
  const recentHighs = highs.slice(start);
  const recentLows = lows.slice(start);

  // Check for equal highs (buy-side liquidity)
  for (let i = 0; i < recentHighs.length; i++) {
    for (let j = i + 1; j < recentHighs.length; j++) {
      const tolerance = Math.abs(recentHighs[i]!.price - recentHighs[j]!.price) / curAtr;
      if (tolerance <= 0.15) {
        const level = (recentHighs[i]!.price + recentHighs[j]!.price) / 2;
        results.push({
          kind: "EQH",
          level,
          swingIndices: [recentHighs[i]!.index, recentHighs[j]!.index],
          tolerance,
          time: candles[Math.max(recentHighs[i]!.index, recentHighs[j]!.index)]?.t ?? 0,
        });
      }
    }
  }

  // Check for equal lows (sell-side liquidity)
  for (let i = 0; i < recentLows.length; i++) {
    for (let j = i + 1; j < recentLows.length; j++) {
      const tolerance = Math.abs(recentLows[i]!.price - recentLows[j]!.price) / curAtr;
      if (tolerance <= 0.15) {
        const level = (recentLows[i]!.price + recentLows[j]!.price) / 2;
        results.push({
          kind: "EQL",
          level,
          swingIndices: [recentLows[i]!.index, recentLows[j]!.index],
          tolerance,
          time: candles[Math.max(recentLows[i]!.index, recentLows[j]!.index)]?.t ?? 0,
        });
      }
    }
  }

  return results.slice(-10);
}

/* ---------- Order Block strength ---------- */

export type OrderBlockStrength = {
  /** How many bars after the OB was formed did price first return to it (1-2 = strong). */
  barsToRetest: number;
  /** How many base candles formed the OB (fewer = stronger). */
  baseCandles: number;
  /** Whether the OB has been mitigated (price traded through it). */
  mitigated: boolean;
  /** "strong" = fast retest + few base candles; "weak" = slow retest or many candles. */
  label: "strong" | "moderate" | "weak";
};

/**
 * Classifies an order block's strength based on retest speed and construction.
 * "Strong" zones return quickly (1-2 bars) and are built from few base candles.
 * "Weak" zones take many bars/swings to return or are bulky constructions.
 */
export function classifyOBStrength(
  ob: OrderBlock,
  candles: Candle[],
  period = 14,
): OrderBlockStrength {
  const a = atr(candles, period);
  if (ob.index < 0 || ob.index >= candles.length) {
    return { barsToRetest: 9, baseCandles: 1, mitigated: false, label: "weak" };
  }
  const obEnd = Math.min(ob.index + 8, candles.length - 1); // look up to 8 bars ahead for first retest

  let barsToRetest = 0;
  for (let i = ob.index + 1; i <= obEnd; i++) {
    const c = candles[i];
    if (!c) break;
    if (c.l <= ob.top && c.h >= ob.bottom) {
      barsToRetest = i - ob.index;
      break;
    }
  }
  if (barsToRetest === 0) barsToRetest = 9; // no retest found = far return

  // Count base candles: opposing candles before the displacement
  let baseCandles = 0;
  for (let i = Math.max(0, ob.index - 1); i >= Math.max(0, ob.index - 5); i--) {
    const c = candles[i];
    if (!c) break;
    if (ob.kind === "demand" && c.c < c.o) baseCandles++;
    else if (ob.kind === "supply" && c.c > c.o) baseCandles++;
    else break;
  }
  baseCandles = Math.max(1, baseCandles);

  const mitigated = ob.mitigated;

  let label: OrderBlockStrength["label"];
  if (!mitigated && barsToRetest <= 2 && baseCandles <= 2) label = "strong";
  else if (!mitigated && barsToRetest <= 4 && baseCandles <= 3) label = "moderate";
  else label = "weak";

  return { barsToRetest, baseCandles, mitigated, label };
}

/* ---------- Pullback continuation ---------- */

/**
 * Detects pullback entries in a trending market. When 4H structure is bullish
 * or bearish, waits for H1 to pull back to the EMA20/50 zone and show a
 * rejection candle (pin bar or engulfing) before continuing in the trend
 * direction. No liquidity-sweep or zone-tap required — pure trend-following.
 */
function detectPullback(
  inst: Instrument,
  h1: Candle[],
  h4: Candle[],
  htfBias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  fvgs?: FVG[],
  obs?: OrderBlock[],
  div?: { kind: "bullish" | "bearish" } | null,
): Signal[] {
  const out: Signal[] = [];
  if (h1.length < 60 || (htfBias !== "bullish" && htfBias !== "bearish")) return out;

  const closes = h1.map((c) => c.c);
  const e20 = ema(closes, 20);
  const e50 = ema(closes, 50);
  const h1a = atr(h1, 14);
  const bull = htfBias === "bullish";

  for (let i = 50; i < h1.length; i++) {
    const c1 = h1[i]!;
    const prev = h1[i - 1];
    if (!prev || !prev.c) continue;
    const curAtr = h1a[i] ?? 0;
    if (curAtr <= 0) continue;
    const e20v = e20[i]!;
    const e50v = e50[i]!;

    if (bull) {
      // EMA alignment: EMA20 > EMA50
      if (e20v <= e50v) continue;
      // Price pulled back into the EMA zone (wick touches EMA20 or dips below)
      const touched = c1.l <= e20v * 1.001;
      if (!touched) continue;
      // Bullish rejection: close above EMA20, lower wick >= 40% of range
      const range = c1.h - c1.l;
      if (range <= 0) continue;
      const lowerWick = Math.min(c1.o, c1.c) - c1.l;
      const closeAboveEma = c1.c > e20v;
      const isPin = lowerWick / range >= 0.4 && c1.c > c1.o;
      const isEngulf = prev.c < prev.o && c1.c > c1.o && Math.abs(c1.c - c1.o) > Math.abs(prev.c - prev.o);
      if (!closeAboveEma || (!isPin && !isEngulf)) continue;

      const entry = c1.c;
      const stop = Math.min(c1.l, prev.l) - curAtr * 0.05;
      const risk = Math.abs(entry - stop);
      const target = entry + risk * 2.2;
      const rr = risk > 0 ? (target - entry) / risk : 0;
      if (rr < 1.1 || risk < curAtr * 0.1) continue;

      const hasFVG = fvgs?.some((f) => Math.abs(f.index - i) <= 3 && f.kind === "bullish") ?? false;
      const hasOB = obs?.some((o) => Math.abs(o.index - i) <= 3 && o.kind === "demand") ?? false;

      out.push(withQuality({
        kind: "pullback",
        direction: "BUY",
        time: c1.t,
        barIndex: i,
        entry,
        stop,
        target,
        rr,
        reasons: [
          `Bullish 4H structure tailwind`,
          `H1 pullback to EMA20 ${fmt(e20v, inst.digits)} — EMA50 ${fmt(e50v, inst.digits)} holding`,
          isPin ? "Bullish pin bar rejection at EMA" : "Bullish engulfing at EMA",
          `Trend continuation for ${rr.toFixed(1)}:1`,
          ...(hasFVG ? ["FVG confluence"] : []),
          ...(hasOB ? ["Order block confluence"] : []),
        ],
      }, {
        h4, h1, bias: htfBias, equilibrium,
        emaSpread: curAtr > 0 ? Math.abs(e20v - e50v) / curAtr : 0,
        confirmationBody: curAtr > 0 ? Math.abs(c1.c - c1.o) / curAtr : 0,
        hasFVG, hasOB,
        divergence: div?.kind ?? null,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(c1.t),
        candlePattern: detectCandlePattern(h1, i),
        rejectionQuality: scoreRejection(h1, i, "BUY"),
      }));
    } else {
      // Bearish: EMA20 < EMA50
      if (e20v >= e50v) continue;
      const touched = c1.h >= e20v * 0.999;
      if (!touched) continue;
      const range = c1.h - c1.l;
      if (range <= 0) continue;
      const upperWick = c1.h - Math.max(c1.o, c1.c);
      const closeBelowEma = c1.c < e20v;
      const isPin = upperWick / range >= 0.4 && c1.c < c1.o;
      const isEngulf = prev.c > prev.o && c1.c < c1.o && Math.abs(c1.c - c1.o) > Math.abs(prev.c - prev.o);
      if (!closeBelowEma || (!isPin && !isEngulf)) continue;

      const entry = c1.c;
      const stop = Math.max(c1.h, prev.h) + curAtr * 0.05;
      const risk = Math.abs(stop - entry);
      const target = entry - risk * 2.2;
      const rr = risk > 0 ? (entry - target) / risk : 0;
      if (rr < 1.1 || risk < curAtr * 0.1) continue;

      const hasFVG = fvgs?.some((f) => Math.abs(f.index - i) <= 3 && f.kind === "bearish") ?? false;
      const hasOB = obs?.some((o) => Math.abs(o.index - i) <= 3 && o.kind === "supply") ?? false;

      out.push(withQuality({
        kind: "pullback",
        direction: "SELL",
        time: c1.t,
        barIndex: i,
        entry,
        stop,
        target,
        rr,
        reasons: [
          `Bearish 4H structure tailwind`,
          `H1 pullback to EMA20 ${fmt(e20v, inst.digits)} — EMA50 ${fmt(e50v, inst.digits)} holding`,
          isPin ? "Bearish pin bar rejection at EMA" : "Bearish engulfing at EMA",
          `Trend continuation for ${rr.toFixed(1)}:1`,
          ...(hasFVG ? ["FVG confluence"] : []),
          ...(hasOB ? ["Order block confluence"] : []),
        ],
      }, {
        h4, h1, bias: htfBias, equilibrium,
        emaSpread: curAtr > 0 ? Math.abs(e20v - e50v) / curAtr : 0,
        confirmationBody: curAtr > 0 ? Math.abs(c1.c - c1.o) / curAtr : 0,
        hasFVG, hasOB,
        divergence: div?.kind ?? null,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(c1.t),
        candlePattern: detectCandlePattern(h1, i),
        rejectionQuality: scoreRejection(h1, i, "SELL"),
      }));
    }
  }
  return out.slice(-6);
}

/* ---------- Momentum breakout ---------- */

/**
 * Detects strong momentum entries: a large-body candle (body > 1.5 × ATR) in
 * the 4H bias direction that closes past a swing high/low, with RSI confirming
 * direction (not overbought for buys / oversold for sells). Targets a measured
 * move equal to the candle body projected from the breakout level.
 */
function detectMomentum(
  inst: Instrument,
  h4: Candle[],
  h1: Candle[],
  htfBias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  fvgs?: FVG[],
  obs?: OrderBlock[],
  div?: { kind: "bullish" | "bearish" } | null,
): Signal[] {
  const out: Signal[] = [];
  if (h4.length < 40) return out;
  const h4a = atr(h4, 14);
  const h4Closes = h4.map((c) => c.c);
  const h4Rsi = rsi(h4Closes, 14);
  const bull = htfBias === "bullish";
  const bear = htfBias === "bearish";

  for (let i = 30; i < h4.length; i++) {
    const c1 = h4[i]!;
    const prev = h4[i - 1];
    if (!prev) continue;
    const curAtr = h4a[i] ?? 0;
    if (curAtr <= 0) continue;
    const body = Math.abs(c1.c - c1.o);
    const bodyRatio = body / curAtr;

    // Need a strong body candle (> 1.3 × ATR)
    if (bodyRatio < 1.3) continue;

    const isBullBody = c1.c > c1.o;
    const isBearBody = c1.c < c1.o;

    // Must align with HTF bias
    if (bull && isBullBody) {
      // Break above recent swing high
      let recentHigh = -Infinity;
      for (let j = Math.max(0, i - 12); j < i; j++) {
        recentHigh = Math.max(recentHigh, h4[j]!.h);
      }
      if (c1.c <= recentHigh) continue;
      // RSI not overbought
      const r = h4Rsi[i] ?? 50;
      if (r > 78) continue;

      const entry = c1.c;
      const stop = c1.l - curAtr * 0.1;
      const risk = Math.abs(entry - stop);
      const target = entry + body * 1.2;
      const rr = risk > 0 ? (target - entry) / risk : 0;
      if (rr < 1.1 || risk < curAtr * 0.1) continue;

      const hasFVG = fvgs?.some((f) => Math.abs(f.index - i) <= 3 && f.kind === "bullish") ?? false;
      const hasOB = obs?.some((o) => Math.abs(o.index - i) <= 3 && o.kind === "demand") ?? false;

      out.push(withQuality({
        kind: "momentum",
        direction: "BUY",
        time: c1.t,
        barIndex: i,
        entry,
        stop,
        target,
        rr,
        reasons: [
          `Strong bullish 4H momentum candle (${bodyRatio.toFixed(1)}× ATR)`,
          `Closed above recent swing high ${fmt(recentHigh, inst.digits)}`,
          `RSI ${Math.round(h4Rsi[i] ?? 50)} — not overbought`,
          `Measured-move target ${fmt(target, inst.digits)} for ${rr.toFixed(1)}:1`,
          ...(hasFVG ? ["FVG confluence"] : []),
          ...(hasOB ? ["Order block confluence"] : []),
        ],
      }, {
        h4, h1, bias: htfBias, equilibrium,
        confirmationBody: Math.min(1, bodyRatio / 3),
        hasFVG, hasOB,
        divergence: div?.kind ?? null,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(c1.t),
      }));
    } else if (bear && isBearBody) {
      let recentLow = Infinity;
      for (let j = Math.max(0, i - 12); j < i; j++) {
        recentLow = Math.min(recentLow, h4[j]!.l);
      }
      if (c1.c >= recentLow) continue;
      const r = h4Rsi[i] ?? 50;
      if (r < 22) continue;

      const entry = c1.c;
      const stop = c1.h + curAtr * 0.1;
      const risk = Math.abs(stop - entry);
      const target = entry - body * 1.2;
      const rr = risk > 0 ? (entry - target) / risk : 0;
      if (rr < 1.1 || risk < curAtr * 0.1) continue;

      const hasFVG = fvgs?.some((f) => Math.abs(f.index - i) <= 3 && f.kind === "bearish") ?? false;
      const hasOB = obs?.some((o) => Math.abs(o.index - i) <= 3 && o.kind === "supply") ?? false;

      out.push(withQuality({
        kind: "momentum",
        direction: "SELL",
        time: c1.t,
        barIndex: i,
        entry,
        stop,
        target,
        rr,
        reasons: [
          `Strong bearish 4H momentum candle (${bodyRatio.toFixed(1)}× ATR)`,
          `Closed below recent swing low ${fmt(recentLow, inst.digits)}`,
          `RSI ${Math.round(h4Rsi[i] ?? 50)} — not oversold`,
          `Measured-move target ${fmt(target, inst.digits)} for ${rr.toFixed(1)}:1`,
          ...(hasFVG ? ["FVG confluence"] : []),
          ...(hasOB ? ["Order block confluence"] : []),
        ],
      }, {
        h4, h1, bias: htfBias, equilibrium,
        confirmationBody: Math.min(1, bodyRatio / 3),
        hasFVG, hasOB,
        divergence: div?.kind ?? null,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(c1.t),
      }));
    }
  }
  return out.slice(-6);
}

/* ========== PENDING / PREDICTIVE SIGNALS ========== */

/**
 * Predicts the NEXT entry closest to current price — forward-looking setups
 * waiting for price to come to them. Prioritizes:
 *
 *   1. Proximity to current price (closest first)
 *   2. HTF confluence (Daily trend alignment = strong boost)
 *   3. R:R quality (higher is better)
 *
 * Only returns the top 5 highest-quality pending setups to avoid noise.
 */
function detectPendingSignals(
  inst: Instrument,
  h4: Candle[],
  h1: Candle[],
  bias: EngineResult["bias"],
  equilibrium: number | null,
  daily: DailyBias | null,
  zones: Zone[],
  fvgs: FVG[],
  obs: OrderBlock[],
  eqLiquidity: EQLiquidity[],
): Signal[] {
  const candidates: { signal: Signal; rankScore: number }[] = [];
  if (h4.length < 40 || h1.length < 20) return [];

  const lastH1 = h1[h1.length - 1]!;
  const currentPrice = lastH1.c;
  const h1AtrVal = atr(h1, 14)[h1.length - 1] ?? 0;
  const h4AtrVal = atr(h4, 14)[h4.length - 1] ?? 0;
  if (h1AtrVal <= 0) return [];

  const bull = bias === "bullish";
  const bear = bias === "bearish";
  const dailyTrend = daily?.trend ?? null;
  const dailyStrong = (daily?.strength ?? 0) >= 0.55;

  function htfConfluence(dir: "BUY" | "SELL"): number {
    if (!dailyTrend) return 0;
    const aligned = (dir === "BUY" && dailyTrend === "bullish") || (dir === "SELL" && dailyTrend === "bearish");
    if (!aligned) return -0.15;
    return dailyStrong ? 0.25 : 0.10;
  }

  function pushCandidate(sig: Signal) {
    const proximity = sig.proximity ?? 0;
    const htfBonus = htfConfluence(sig.direction);
    const rrBonus = Math.min(sig.rr / 5, 0.2);
    const rankScore = proximity + htfBonus + rrBonus;
    candidates.push({ signal: sig, rankScore });
  }

  /* ── 1. Zone-based pending signals (closest zones first) ── */
  const sortedZones = [...zones]
    .filter((z) => !z.mitigated && !z.invalidated)
    .sort((a, b) => {
      const distA = Math.abs(currentPrice - (a.top + a.bottom) / 2);
      const distB = Math.abs(currentPrice - (b.top + b.bottom) / 2);
      return distA - distB;
    });

  for (const zone of sortedZones.slice(0, 8)) {
    const isDemand = zone.kind === "demand";
    const isSupply = zone.kind === "supply";
    const zoneMid = (zone.top + zone.bottom) / 2;

    if (isDemand && currentPrice > zone.top && (bias === "range" || bull)) {
      const predictedEntry = zoneMid;
      const predictedStop = zone.bottom - h4AtrVal * 0.3;
      const risk = predictedEntry - predictedStop;
      const target = predictedEntry + risk * 2.0;
      const rr = risk > 0 ? (target - predictedEntry) / risk : 0;
      if (rr < 1.2) continue;

      const distance = currentPrice - zoneMid;
      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 4)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.5) : 24;
      const kind = detectPredictedKind(zone, h4, h1, "demand");
      const htfAlign = dailyTrend === "bullish";

      pushCandidate(withQuality({
        kind,
        direction: "BUY",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        zone,
        reasons: [
          `Pending demand zone ${fmt(zone.top, inst.digits)} / ${fmt(zone.bottom, inst.digits)}`,
          `Price ${fmt(currentPrice, inst.digits)} — ${fmt(distance, inst.digits)} to zone`,
          `Predicted entry at ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          `Zone formed ${h4.length - 1 - zone.index} bars ago — unmitigated`,
          htfAlign ? `HTF: Daily bullish trend confirms` : dailyTrend === "bearish" ? `HTF: Daily bearish — lower confidence` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        zone,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
      }));
    } else if (isSupply && currentPrice < zone.bottom && (bias === "range" || bear)) {
      const predictedEntry = zoneMid;
      const predictedStop = zone.top + h4AtrVal * 0.3;
      const risk = predictedStop - predictedEntry;
      const target = predictedEntry - risk * 2.0;
      const rr = risk > 0 ? (predictedEntry - target) / risk : 0;
      if (rr < 1.2) continue;

      const distance = zoneMid - currentPrice;
      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 4)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.5) : 24;
      const kind = detectPredictedKind(zone, h4, h1, "supply");
      const htfAlign = dailyTrend === "bearish";

      pushCandidate(withQuality({
        kind,
        direction: "SELL",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        zone,
        reasons: [
          `Pending supply zone ${fmt(zone.top, inst.digits)} / ${fmt(zone.bottom, inst.digits)}`,
          `Price ${fmt(currentPrice, inst.digits)} — ${fmt(distance, inst.digits)} to zone`,
          `Predicted entry at ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          `Zone formed ${h4.length - 1 - zone.index} bars ago — unmitigated`,
          htfAlign ? `HTF: Daily bearish trend confirms` : dailyTrend === "bullish" ? `HTF: Daily bullish — lower confidence` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        zone,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
      }));
    }
  }

  /* ── 2. FVG fill predictions (closest FVGs first) ── */
  const sortedFVGs = [...fvgs].sort((a, b) => {
    const distA = Math.abs(currentPrice - (a.top + a.bottom) / 2);
    const distB = Math.abs(currentPrice - (b.top + b.bottom) / 2);
    return distA - distB;
  });

  for (const fvg of sortedFVGs.slice(0, 6)) {
    const fvgMid = (fvg.top + fvg.bottom) / 2;
    const fvgHeight = fvg.top - fvg.bottom;

    if (fvg.kind === "bullish" && currentPrice > fvg.top) {
      const distance = currentPrice - fvgMid;
      if (distance > h4AtrVal * 3) continue;

      const predictedEntry = fvgMid;
      const predictedStop = fvg.bottom - h1AtrVal * 0.3;
      const risk = predictedEntry - predictedStop;
      const target = predictedEntry + risk * 1.8;
      const rr = risk > 0 ? (target - predictedEntry) / risk : 0;
      if (rr < 1.2) continue;

      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 3)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.4) : 12;
      const kind: SignalKind = fvgHeight > h4AtrVal * 0.5 ? "structure" : "scalp";
      const htfAlign = dailyTrend === "bullish";

      pushCandidate(withQuality({
        kind,
        direction: "BUY",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        reasons: [
          `Unfilled bullish FVG ${fmt(fvg.top, inst.digits)} / ${fmt(fvg.bottom, inst.digits)}`,
          `Price — ${fmt(distance, inst.digits)} to fill gap`,
          `Predicted entry at midpoint ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          `FVG fill is high-probability — price usually returns`,
          htfAlign ? `HTF: Daily bullish confirms` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
        hasFVG: true,
      }));
    }

    if (fvg.kind === "bearish" && currentPrice < fvg.bottom) {
      const distance = fvgMid - currentPrice;
      if (distance > h4AtrVal * 3) continue;

      const predictedEntry = fvgMid;
      const predictedStop = fvg.top + h1AtrVal * 0.3;
      const risk = predictedStop - predictedEntry;
      const target = predictedEntry - risk * 1.8;
      const rr = risk > 0 ? (predictedEntry - target) / risk : 0;
      if (rr < 1.2) continue;

      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 3)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.4) : 12;
      const kind: SignalKind = fvgHeight > h4AtrVal * 0.5 ? "structure" : "scalp";
      const htfAlign = dailyTrend === "bearish";

      pushCandidate(withQuality({
        kind,
        direction: "SELL",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        reasons: [
          `Unfilled bearish FVG ${fmt(fvg.top, inst.digits)} / ${fmt(fvg.bottom, inst.digits)}`,
          `Price — ${fmt(distance, inst.digits)} to fill gap`,
          `Predicted entry at midpoint ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          `FVG fill is high-probability — price usually returns`,
          htfAlign ? `HTF: Daily bearish confirms` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
        hasFVG: true,
      }));
    }
  }

  /* ── 3. Order Block retest predictions (closest first) ── */
  const sortedOBs = obs
    .filter((ob) => !ob.mitigated)
    .sort((a, b) => {
      const distA = Math.abs(currentPrice - (a.top + a.bottom) / 2);
      const distB = Math.abs(currentPrice - (b.top + b.bottom) / 2);
      return distA - distB;
    });

  for (const ob of sortedOBs.slice(0, 5)) {
    const isDemand = ob.kind === "demand";
    const isSupply = ob.kind === "supply";

    if (isDemand && currentPrice > ob.top && (bias === "range" || bull)) {
      const distance = currentPrice - ob.top;
      if (distance > h4AtrVal * 4) continue;

      const obStrength = classifyOBStrength(ob, h4);
      if (obStrength.label === "weak") continue;

      const predictedEntry = (ob.top + ob.bottom) / 2;
      const predictedStop = ob.bottom - h4AtrVal * 0.2;
      const risk = predictedEntry - predictedStop;
      const target = predictedEntry + risk * 2.2;
      const rr = risk > 0 ? (target - predictedEntry) / risk : 0;
      if (rr < 1.2) continue;

      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 4)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.5) : 24;
      const htfAlign = dailyTrend === "bullish";

      pushCandidate(withQuality({
        kind: "structure",
        direction: "BUY",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        reasons: [
          `Untested ${obStrength.label} demand OB ${fmt(ob.top, inst.digits)} / ${fmt(ob.bottom, inst.digits)}`,
          `Price ${fmt(currentPrice, inst.digits)} — ${fmt(distance, inst.digits)} to OB`,
          `OB: ${obStrength.barsToRetest} bar retest, ${obStrength.baseCandles} base candles`,
          `Predicted entry at ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          htfAlign ? `HTF: Daily bullish confirms` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
        hasOB: true,
        obStrength,
      }));
    } else if (isSupply && currentPrice < ob.bottom && (bias === "range" || bear)) {
      const distance = ob.bottom - currentPrice;
      if (distance > h4AtrVal * 4) continue;

      const obStrength = classifyOBStrength(ob, h4);
      if (obStrength.label === "weak") continue;

      const predictedEntry = (ob.top + ob.bottom) / 2;
      const predictedStop = ob.top + h4AtrVal * 0.2;
      const risk = predictedStop - predictedEntry;
      const target = predictedEntry - risk * 2.2;
      const rr = risk > 0 ? (predictedEntry - target) / risk : 0;
      if (rr < 1.2) continue;

      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 4)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.5) : 24;
      const htfAlign = dailyTrend === "bearish";

      pushCandidate(withQuality({
        kind: "structure",
        direction: "SELL",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        reasons: [
          `Untested ${obStrength.label} supply OB ${fmt(ob.top, inst.digits)} / ${fmt(ob.bottom, inst.digits)}`,
          `Price ${fmt(currentPrice, inst.digits)} — ${fmt(distance, inst.digits)} to OB`,
          `OB: ${obStrength.barsToRetest} bar retest, ${obStrength.baseCandles} base candles`,
          `Predicted entry at ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          htfAlign ? `HTF: Daily bearish confirms` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
        hasOB: true,
        obStrength,
      }));
    }
  }

  /* ── 4. EQH/EQL liquidity grab predictions (closest first) ── */
  const sortedEQ = [...eqLiquidity].sort((a, b) => {
    const distA = Math.abs(currentPrice - a.level);
    const distB = Math.abs(currentPrice - b.level);
    return distA - distB;
  });

  for (const eq of sortedEQ.slice(0, 4)) {
    const distance = Math.abs(currentPrice - eq.level);
    if (distance > h4AtrVal * 4) continue;

    if (eq.kind === "EQH" && currentPrice < eq.level && (bias === "range" || bear)) {
      const predictedEntry = eq.level;
      const predictedStop = eq.level + h1AtrVal * 0.5;
      const risk = predictedStop - predictedEntry;
      const target = predictedEntry - risk * 2.0;
      const rr = risk > 0 ? (predictedEntry - target) / risk : 0;
      if (rr < 1.2) continue;

      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 4)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.6) : 18;
      const htfAlign = dailyTrend === "bearish";

      pushCandidate(withQuality({
        kind: "structure",
        direction: "SELL",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        reasons: [
          `EQH liquidity pool at ${fmt(eq.level, inst.digits)} — buy-side liquidity`,
          `Expected to sweep above then reverse`,
          `Predicted entry at ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          `Liquidity grab is institutional — stop-hunt before real move`,
          htfAlign ? `HTF: Daily bearish confirms` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
        hasEQLiquidity: true,
      }));
    }

    if (eq.kind === "EQL" && currentPrice > eq.level && (bias === "range" || bull)) {
      const predictedEntry = eq.level;
      const predictedStop = eq.level - h1AtrVal * 0.5;
      const risk = predictedEntry - predictedStop;
      const target = predictedEntry + risk * 2.0;
      const rr = risk > 0 ? (target - predictedEntry) / risk : 0;
      if (rr < 1.2) continue;

      const proximity = Math.max(0, Math.min(1, 1 - distance / (h4AtrVal * 4)));
      const etaHours = h1AtrVal > 0 ? distance / (h1AtrVal * 0.6) : 18;
      const htfAlign = dailyTrend === "bullish";

      pushCandidate(withQuality({
        kind: "structure",
        direction: "BUY",
        time: lastH1.t,
        barIndex: h1.length - 1,
        entry: predictedEntry,
        stop: predictedStop,
        target,
        rr,
        status: "pending",
        predictedEntry,
        predictedStop,
        predictedTarget: target,
        proximity,
        etaHours,
        reasons: [
          `Sell-side liquidity pool (EQL) at ${fmt(eq.level, inst.digits)}`,
          `Price ${fmt(currentPrice, inst.digits)} — ${fmt(distance, inst.digits)} to EQL`,
          `Predicted entry at ${fmt(predictedEntry, inst.digits)} for ${rr.toFixed(1)}:1`,
          `Liquidity grab is institutional — stop-hunt before real move`,
          htfAlign ? `HTF: Daily bullish confirms` : "",
        ].filter(Boolean),
      }, {
        h4, h1, bias, equilibrium,
        ...(daily ? { htf: daily } : {}),
        session: sessionAt(lastH1.t),
        hasEQLiquidity: true,
      }));
    }
  }

  return candidates
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, 5)
    .map((c) => c.signal);
}

function detectPredictedKind(
  zone: Zone,
  h4: Candle[],
  h1: Candle[],
  _zoneKind: "demand" | "supply",
): SignalKind {
  const zoneHeight = zone.top - zone.bottom;
  const h4AtrVal = atr(h4, 14)[h4.length - 1] ?? 0;
  if (zoneHeight < h4AtrVal * 0.5 && h4.length - 1 - zone.index <= 6) return "sniper";
  if (zoneHeight > h4AtrVal * 1.5) return "structure";
  return "structure";
}

/* ========== PER-TIMEFRAME SIGNAL DETECTION ========== */

const TF_ORDER: TimeframeKind[] = ["1D", "4H", "1H", "15M", "5M", "1M"];
const TF_HIERARCHY: Record<TimeframeKind, TimeframeKind[]> = {
  "1D": [],
  "4H": ["1D"],
  "1H": ["4H", "1D"],
  "15M": ["1H", "4H", "1D"],
  "5M": ["15M", "1H", "4H"],
  "1M": ["5M", "15M", "1H"],
};

/**
 * Detects signals on a single timeframe using its own trend state.
 * Returns up to 3 signals per timeframe, each tagged with timeframe + trend.
 */
function detectTimeframeSignals(
  inst: Instrument,
  tf: TimeframeKind,
  candles: Candle[],
  htfBias: EngineResult["bias"],
): Signal[] {
  if (candles.length < 40) return [];

  const { bias, state } = detectTrend(candles);
  const lastCandle = candles[candles.length - 1]!;
  const currentPrice = lastCandle.c;
  const atrVal = atr(candles, 14)[candles.length - 1] ?? 0;
  if (atrVal <= 0) return [];

  const signals: Signal[] = [];

  // HTF confluence: does the higher timeframe confirm this direction?
  const htfConfluence: "confirmed" | "counter" | null =
    htfBias === "range" ? null :
    (bias === "bullish" && htfBias === "bullish") || (bias === "bearish" && htfBias === "bearish")
      ? "confirmed"
      : bias !== "range" ? "counter" : null;

  // Detect zones, FVGs, OBs on this timeframe
  const zones = detectZones(candles);
  const fvgs = detectFVGs(candles);
  const obs = detectOrderBlocks(candles);
  const closes = candles.map((c) => c.c);
  const rsiVal = rsi(closes, 14);
  const div = detectDivergence(candles, rsiVal);

  const { highs, lows } = swingsUpTo(candles, candles.length - 1);

  // ── Structure signals (zone tap + confirmation) ──
  for (const zone of zones.slice(-6)) {
    if (zone.mitigated || zone.invalidated) continue;
    const isDemand = zone.kind === "demand";
    const isSupply = zone.kind === "supply";

    // Only signals aligned with the timeframe's bias (or range = both)
    if (bias === "bullish" && !isDemand) continue;
    if (bias === "bearish" && !isSupply) continue;

    // Check if price recently tapped the zone (last 3 candles)
    for (let i = candles.length - 3; i < candles.length; i++) {
      if (i < 0) continue;
      const c = candles[i]!;
      const touched = isDemand ? c.l <= zone.top && c.l >= zone.bottom : c.h >= zone.bottom && c.h <= zone.top;
      if (!touched) continue;

      const isBull = isDemand;
      const zoneMid = (zone.top + zone.bottom) / 2;
      const entry = isBull ? Math.max(c.c, zoneMid) : Math.min(c.c, zoneMid);
      const stop = isBull ? zone.bottom - atrVal * 0.2 : zone.top + atrVal * 0.2;
      const risk = Math.abs(entry - stop);
      const target = isBull ? entry + risk * 2.0 : entry - risk * 2.0;
      const rr = risk > 0 ? Math.abs(target - entry) / risk : 0;
      if (rr < 1.2 || risk < atrVal * 0.15) continue;

      const candlePattern = detectCandlePattern(candles, i);
      const rejection = scoreRejection(candles, i, isBull ? "BUY" : "SELL");

      signals.push(withQuality({
        kind: state === "trending" ? "pullback" : "structure",
        direction: isBull ? "BUY" : "SELL",
        time: c.t,
        barIndex: i,
        entry,
        stop,
        target,
        rr,
        zone,
        timeframe: tf,
        trendState: state,
        htfConfluence,
        reasons: [
          `${tf} ${bias} ${state} — ${zone.kind} zone tap`,
          `Zone ${fmt(zone.top, inst.digits)} / ${fmt(zone.bottom, inst.digits)}`,
          `R:R ${rr.toFixed(1)}:1`,
          ...(candlePattern ? [`${candlePattern.replace(/_/g, " ")}`] : []),
          ...(rejection.label === "strong" || rejection.label === "good" ? [`Rejection: ${rejection.label}`] : []),
          ...(htfConfluence === "confirmed" ? [`HTF confirms`] : htfConfluence === "counter" ? [`HTF counters`] : []),
        ],
      }, {
        h4: candles, h1: candles, bias,
        zone,
        session: sessionAt(c.t),
        candlePattern,
        rejectionQuality: rejection,
      }));
      break;
    }
  }

  // ── FVG fill signals ──
  for (const fvg of fvgs.slice(-4)) {
    const fvgMid = (fvg.top + fvg.bottom) / 2;
    const distToMid = Math.abs(currentPrice - fvgMid);
    if (distToMid > atrVal * 3) continue;

    const isBull = fvg.kind === "bullish";
    if (bias === "bullish" && !isBull) continue;
    if (bias === "bearish" && isBull) continue;

    const entry = fvgMid;
    const stop = isBull ? fvg.bottom - atrVal * 0.2 : fvg.top + atrVal * 0.2;
    const risk = Math.abs(entry - stop);
    const target = isBull ? entry + risk * 1.8 : entry - risk * 1.8;
    const rr = risk > 0 ? Math.abs(target - entry) / risk : 0;
    if (rr < 1.2) continue;

    const distance = Math.abs(currentPrice - entry);
    const proximity = Math.max(0, Math.min(1, 1 - distance / (atrVal * 3)));

    signals.push(withQuality({
      kind: "scalp",
      direction: isBull ? "BUY" : "SELL",
      time: lastCandle.t,
      barIndex: candles.length - 1,
      entry,
      stop,
      target,
      rr,
      timeframe: tf,
      trendState: state,
      htfConfluence,
      proximity,
      reasons: [
        `${tf} ${fvg.kind} FVG ${fmt(fvg.top, inst.digits)} / ${fmt(fvg.bottom, inst.digits)}`,
        `Gap fill is high-probability`,
        `R:R ${rr.toFixed(1)}:1`,
        ...(htfConfluence === "confirmed" ? [`HTF confirms`] : htfConfluence === "counter" ? [`HTF counters`] : []),
      ],
      status: "pending",
      predictedEntry: entry,
      predictedStop: stop,
      predictedTarget: target,
    }, {
      h4: candles, h1: candles, bias,
      session: sessionAt(lastCandle.t),
      hasFVG: true,
    }));
  }

  // ── OB retest signals ──
  for (const ob of obs.slice(-4)) {
    if (ob.mitigated) continue;
    const isDemand = ob.kind === "demand";
    const isSupply = ob.kind === "supply";
    if (bias === "bullish" && !isDemand) continue;
    if (bias === "bearish" && !isSupply) continue;

    const obStrength = classifyOBStrength(ob, candles);
    if (obStrength.label === "weak") continue;

    const obMid = (ob.top + ob.bottom) / 2;
    const dist = Math.abs(currentPrice - obMid);
    if (dist > atrVal * 4) continue;

    const isBull = isDemand;
    const entry = obMid;
    const stop = isBull ? ob.bottom - atrVal * 0.15 : ob.top + atrVal * 0.15;
    const risk = Math.abs(entry - stop);
    const target = isBull ? entry + risk * 2.2 : entry - risk * 2.2;
    const rr = risk > 0 ? Math.abs(target - entry) / risk : 0;
    if (rr < 1.2) continue;

    const proximity = Math.max(0, Math.min(1, 1 - dist / (atrVal * 4)));

    signals.push(withQuality({
      kind: "structure",
      direction: isBull ? "BUY" : "SELL",
      time: lastCandle.t,
      barIndex: candles.length - 1,
      entry,
      stop,
      target,
      rr,
      timeframe: tf,
      trendState: state,
      htfConfluence,
      proximity,
      reasons: [
        `${tf} ${obStrength.label} ${ob.kind} OB ${fmt(ob.top, inst.digits)} / ${fmt(ob.bottom, inst.digits)}`,
        `OB: ${obStrength.barsToRetest} bar retest, ${obStrength.baseCandles} base`,
        `R:R ${rr.toFixed(1)}:1`,
        ...(htfConfluence === "confirmed" ? [`HTF confirms`] : htfConfluence === "counter" ? [`HTF counters`] : []),
      ],
      status: "pending",
      predictedEntry: entry,
      predictedStop: stop,
      predictedTarget: target,
    }, {
      h4: candles, h1: candles, bias,
      session: sessionAt(lastCandle.t),
      hasOB: true,
      obStrength,
    }));
  }

  return signals.slice(0, 3);
}

export function runEngine(inst: Instrument, h4: Candle[], h1: Candle[], m5?: Candle[]): EngineResult {
  const zones: Zone[] = [];
  const signals: Signal[] = [];
  const structureEvents: StructureEvent[] = [];
  let bias: EngineResult["bias"] = "range";
  let equilibrium: number | null = null;
  let liquidity: number[] = [];
  const daily = buildDailyBias(h4);
  const session = sessionAt(h4[h4.length - 1]?.t ?? Date.now());

  // pre-compute FVGs, order blocks, and RSI divergence for quality scoring
  const h4FVGs = detectFVGs(h4);
  const h1FVGs = detectFVGs(h1);
  const h4OBs = detectOrderBlocks(h4);
  const h1OBs = detectOrderBlocks(h1);
  const h1Closes = h1.map((c) => c.c);
  const h1Rsi = rsi(h1Closes, 14);
  const h1Div = detectDivergence(h1, h1Rsi);
  const h4Closes = h4.map((c) => c.c);
  const h4Rsi = rsi(h4Closes, 14);
  const h4Div = detectDivergence(h4, h4Rsi);

  // new ICT/SMC detections
  const crtSignals = detectCRT(h4, h1);
  const h4Swings = swingsUpTo(h4, h4.length - 1);
  const eqLiquidity = detectEQLiquidity(h1, h4Swings.highs, h4Swings.lows);
  const h4OBStrengths = new Map<OrderBlock, OrderBlockStrength>();
  for (const ob of h4OBs) {
    h4OBStrengths.set(ob, classifyOBStrength(ob, h4));
  }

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

  const h1Atr = atr(h1, 14);

  let prevBias: EngineResult["bias"] = "range";
  let prevHigh = 0;
  let prevLow = Infinity;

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

    // --- BOS / CHoCH detection ---
    if (prevBias !== "range" && localBias !== "range") {
      if (prevBias === "bullish" && localBias === "bearish") {
        // CHoCH: bullish → bearish
        structureEvents.push({ kind: "CHoCH", direction: "bearish", index: b, price: l1a.price, time: cur.t });
      } else if (prevBias === "bearish" && localBias === "bullish") {
        // CHoCH: bearish → bullish
        structureEvents.push({ kind: "CHoCH", direction: "bullish", index: b, price: h1a.price, time: cur.t });
      } else if (localBias === "bullish" && cur.c > prevHigh) {
        // BOS: bullish continuation — price broke above the last swing high
        structureEvents.push({ kind: "BOS", direction: "bullish", index: b, price: prevHigh, time: cur.t });
      } else if (localBias === "bearish" && cur.c < prevLow) {
        // BOS: bearish continuation — price broke below the last swing low
        structureEvents.push({ kind: "BOS", direction: "bearish", index: b, price: prevLow, time: cur.t });
      }
    } else if (prevBias === "range" && localBias !== "range") {
      // First directional bias — label as BOS
      const price = localBias === "bullish" ? h1a.price : l1a.price;
      structureEvents.push({ kind: "BOS", direction: localBias, index: b, price, time: cur.t });
    }

    prevBias = localBias;
    prevHigh = h1a.price;
    prevLow = l1a.price;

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
          zones.push({ kind: "demand", top: Math.max(h4[j]!.o, h4[j]!.c), bottom: h4[j]!.l, index: j, time: h4[j]!.t, mitigated: false, invalidated: false });
          break;
        }
      }
    } else if (localBias === "bearish" && cur.c < l1a.price) {
      for (let j = b - 1; j >= Math.max(0, b - 12); j--) {
        if (h4[j]!.c > h4[j]!.o) {
          zones.push({ kind: "supply", top: h4[j]!.h, bottom: Math.min(h4[j]!.o, h4[j]!.c), index: j, time: h4[j]!.t, mitigated: false, invalidated: false });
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
        const cur = pending;
        const pdir = cur.dir;
        const sw = swingsUpTo(h1, i - 1);
        const pool = pdir === 1 ? sw.highs : sw.lows;
        const ref =
          pool.filter((x) => x.index >= cur.sweepIdx).slice(-1)[0] ?? pool[pool.length - 1];
        const expired = i - cur.startIdx > 36;
        if (ref && ((pdir === 1 && c1.c > ref.price) || (pdir === -1 && c1.c < ref.price))) {
          const entry = c1.c;
          const stop = cur.sweepPrice;
          // Prefer EQH/EQL liquidity targets over raw swing extremes
          const eqTarget = eqLiquidity.find(
            (eq) =>
              ((pdir === 1 && eq.kind === "EQH" && eq.level > entry) ||
               (pdir === -1 && eq.kind === "EQL" && eq.level < entry)) &&
              Math.abs(eq.time - c1.t) < 96 * H1_MS,
          );
          const target = eqTarget ? eqTarget.level : cur.target;
          const risk = Math.abs(entry - stop);
          const reward = Math.abs(target - entry);
          const rr = risk > 0 ? reward / risk : 0;
          const a1 = h1Atr[i] ?? 0;
          // The stop sits below the swept liquidity for a BUY / above it for a
          // SELL. If the entry has traded through the swept level (price broke
          // it instead of reclaiming it), the stop would sit on the wrong side
          // of entry — that setup is invalid, not a signal. The stop must also
          // be a real distance away (≥ 20% of 1H ATR) and the R:R sane, or the
          // "change of character" is just bar noise.
          const validStop = pdir === 1 ? stop < entry : stop > entry;
          if (validStop && rr >= 1.1 && rr <= 10 && risk >= a1 * 0.15) {
            cur.zone.mitigated = true;
            const hasFVG = h1FVGs.some((f) => Math.abs(f.index - i) <= 2 && (((pdir === 1) && f.kind === "bullish") || ((pdir === -1) && f.kind === "bearish")));
            const hasOB = h1OBs.some((o) => Math.abs(o.index - i) <= 3 && (((pdir === 1) && o.kind === "demand") || ((pdir === -1) && o.kind === "supply")));
            const candlePattern = detectCandlePattern(h1, i);
            const rejectionQuality = scoreRejection(h1, i, pdir === 1 ? "BUY" : "SELL");
            const zoneOB = h1OBs.find((o) => Math.abs(o.index - i) <= 3);
            const obStrength = zoneOB ? classifyOBStrength(zoneOB, h1) : undefined;
            const hasCRT = crtSignals.some(
              (crt) =>
                Math.abs(crt.ltfIndex - i) <= 4 &&
                ((pdir === 1 && crt.direction === "bullish") || (pdir === -1 && crt.direction === "bearish")),
            );
            const hasEQLiquidity = eqLiquidity.some(
              (eq) =>
                ((pdir === 1 && eq.kind === "EQL") || (pdir === -1 && eq.kind === "EQH")) &&
                Math.abs(eq.time - c1.t) < 48 * H1_MS,
            );
            // Reject signals off weak OBs — don't generate the setup at all
            if (obStrength && obStrength.label === "weak") {
              pending = null;
              continue;
            }
            signals.push(
              withQuality(
                {
                  kind: "structure",
                  direction: pdir === 1 ? "BUY" : "SELL",
                  time: c1.t,
                  barIndex: i,
                  entry,
                  stop,
                  target,
                  rr,
                  zone: cur.zone,
                  reasons: [
                    ...cur.reasons,
                    "1H change of character confirmed reversal",
                    `Risk:reward ${rr.toFixed(1)}:1`,
                    ...(hasFVG ? ["FVG imbalance at entry zone"] : []),
                    ...(hasOB ? ["Order block alignment at entry"] : []),
                    ...(candlePattern ? [`Candle confirmation: ${candlePattern.replace(/_/g, " ")}`] : []),
                    ...(rejectionQuality.label === "strong" || rejectionQuality.label === "good"
                      ? [`Rejection quality: ${rejectionQuality.label}`]
                      : []),
                    ...(hasCRT ? ["CRT / Turtle Soup HTF sweep"] : []),
                    ...(hasEQLiquidity ? ["EQH/EQL liquidity target nearby"] : []),
                    ...(obStrength && obStrength.label === "strong"
                      ? [`Strong OB: ${obStrength.barsToRetest} bar retest, ${obStrength.baseCandles} base candles`]
                      : []),
                  ],
                },
                {
                  h4,
                  h1,
                  ...(m5 ? { m5 } : {}),
                  bias: localBias,
                  equilibrium: mid,
                  zone: cur.zone,
                  confirmationBody: a1 > 0 ? Math.abs(c1.c - c1.o) / a1 : 0,
                  hasFVG,
                  hasOB,
                  divergence: ((pdir === 1) && h1Div?.kind === "bullish") || ((pdir === -1) && h1Div?.kind === "bearish") ? h1Div.kind : null,
                  ...(daily ? { htf: daily } : {}),
                  session: sessionAt(c1.t),
                  candlePattern,
                  rejectionQuality,
                  hasCRT,
                  hasEQLiquidity,
                  obStrength,
                },
              ),
            );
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

      // zone tap — tolerance adapts to volatility and zone age
      const zone: Zone | undefined = zones.find(
        (z) => {
          if (z.mitigated || z.invalidated) return false;
          if (dir === 1 && z.kind !== "demand") return false;
          if (dir === -1 && z.kind !== "supply") return false;
          const zoneHeight = z.top - z.bottom;
          const age = i - z.index;
          const ageFactor = age > 20 ? 0.5 : age > 10 ? 0.7 : 1.0;
          const tol = zoneHeight * 0.5 * ageFactor;
          return c1.l <= z.top + tol && c1.h >= z.bottom - tol;
        },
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
      for (let k = Math.max(0, i - 24); k <= i; k++) {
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

  const upgraded = upgradeToSniper(inst, signals, m5, h4, bias, equilibrium, daily, crtSignals, eqLiquidity, h4OBs);
  upgraded.push(...detectRange(inst, h4, bias, equilibrium, daily, h4FVGs, h4OBs, h4Div));
  upgraded.push(...detectBreakout(inst, h1, h4, bias, equilibrium, daily, h1FVGs, h1OBs, h1Div));
  upgraded.push(...detectScalp(inst, m5, h4, bias, equilibrium, daily, undefined, undefined, h4Div));
  upgraded.push(...detectPullback(inst, h1, h4, bias, equilibrium, daily, h1FVGs, h1OBs, h1Div));
  upgraded.push(...detectMomentum(inst, h4, h1, bias, equilibrium, daily, h4FVGs, h4OBs, h4Div));
  upgraded.sort((a, b) => a.time - b.time);
  const arbitrated = arbitrateSignals(upgraded, h4);

  const pendingSignals = detectPendingSignals(inst, h4, h1, bias, equilibrium, daily, zones, h1FVGs, h1OBs, eqLiquidity);

  // Per-timeframe signal detection
  const tfTrends: Record<TimeframeKind, { bias: EngineResult["bias"]; state: TrendState }> = {
    "1D": detectTrend(h4.length > 60 ? h4.slice(-60) : h4),
    "4H": detectTrend(h4),
    "1H": detectTrend(h1),
    "15M": h1.length > 4 ? detectTrend(h1.slice(-Math.min(h1.length, 200))) : { bias: "range" as const, state: "ranging" as const },
    "5M": m5 && m5.length > 20 ? detectTrend(m5) : { bias: "range" as const, state: "ranging" as const },
    "1M": { bias: "range" as const, state: "ranging" as const },
  };

  const tfSignals: Signal[] = [];
  // Detect on each timeframe, using the next-higher TF as HTF confluence
  for (const tf of ["4H", "1H", "15M", "5M"] as TimeframeKind[]) {
    const htf = TF_HIERARCHY[tf][0];
    const htfBias = htf ? tfTrends[htf]?.bias ?? "range" : "range";
    const candles = tf === "4H" ? h4 : tf === "1H" ? h1 : m5 ?? [];
    if (candles.length >= 40) {
      tfSignals.push(...detectTimeframeSignals(inst, tf, candles, htfBias));
    }
  }

  return { bias, zones, signals: arbitrated, equilibrium, liquidity, daily, session, fvgs: h4FVGs, orderBlocks: h4OBs, divergence: h1Div, structureEvents, crtSignals, eqLiquidity, pendingSignals, tfSignals, tfTrends };
}

/* ---------- backtest & signal stats ---------- */

export type BacktestOutcome = "win" | "loss" | "open";

export type BacktestSample = {
  kind: SignalKind;
  direction: "BUY" | "SELL";
  time: number;
  outcome: BacktestOutcome;
  /** Realized R: +rr on a win, -1 on a loss, current R (0..rr) for open trades. */
  realizedR: number;
  grade: SignalGrade;
  score: number;
};

export type KindStats = {
  /** Closed samples only (win + loss). */
  n: number;
  wins: number;
  winRate: number;
  /** Mean realized R across closed samples — the expectancy per trade, in R. */
  avgR: number;
  expectancy: number;
  /** Still open / not resolved within the lookahead window. */
  open: number;
  avgScore: number;
};

export type BacktestStats = {
  samples: BacktestSample[];
  perKind: Partial<Record<SignalKind, KindStats>>;
  total: KindStats;
  period: { start: number; end: number };
};

/**
 * Walks `candles` forward from `startIdx` and resolves a signal: target touch
 * before stop = win (+rr), stop before target = loss (-1R), otherwise open —
 * reported with the current floating R so open trades still show progress.
 */
export function evaluateForward(
  sig: Signal,
  candles: Candle[],
  startIdx: number,
  lookahead: number,
): { outcome: BacktestOutcome; realizedR: number } {
  const buy = sig.direction === "BUY";
  for (let i = startIdx; i < Math.min(candles.length, startIdx + lookahead); i++) {
    const c = candles[i]!;
    if (buy) {
      if (c.l <= sig.stop) return { outcome: "loss", realizedR: -1 };
      if (c.h >= sig.target) return { outcome: "win", realizedR: sig.rr };
    } else {
      if (c.h >= sig.stop) return { outcome: "loss", realizedR: -1 };
      if (c.l <= sig.target) return { outcome: "win", realizedR: sig.rr };
    }
  }
  const last = candles[Math.min(candles.length - 1, startIdx + lookahead - 1)];
  const risk = Math.abs(sig.entry - sig.stop);
  let r = 0;
  if (risk > 0 && last) {
    r = buy ? (last.c - sig.entry) / risk : (sig.entry - last.c) / risk;
    r = Math.max(-1, Math.min(r, sig.rr));
  }
  return { outcome: "open", realizedR: r };
}

function tallyStats(samples: BacktestSample[]): KindStats {
  const closed = samples.filter((s) => s.outcome !== "open");
  const wins = closed.filter((s) => s.outcome === "win").length;
  const n = closed.length;
  return {
    n,
    wins,
    winRate: n > 0 ? wins / n : 0,
    avgR: n > 0 ? closed.reduce((a, s) => a + s.realizedR, 0) / n : 0,
    expectancy: n > 0 ? closed.reduce((a, s) => a + s.realizedR, 0) / n : 0,
    open: samples.length - n,
    avgScore: samples.length > 0 ? samples.reduce((a, s) => a + s.score, 0) / samples.length : 0,
  };
}

/**
 * Backtests every setup the engine can reconstruct across the full history:
 * structure/sniper setups come from the main pass (they form mid-history and
 * have forward data); range/breakout/scalp setups are re-detected on every
 * rolling window so they also get resolved outcomes. All samples are run
 * through the same arbitration as live signals, then evaluated forward on
 * their native timeframe (1H for structure/range/breakout, 5M for scalps).
 */
export function backtestInstrument(
  inst: Instrument,
  h4: Candle[],
  h1: Candle[],
  m5?: Candle[],
): BacktestStats {
  const detected: Signal[] = [];
  const h1Start = 0;

  const result = runEngine(inst, h4, h1, m5);
  const finalBias = result.bias;
  const finalEq = result.equilibrium;
  for (const s of result.signals) {
    if (s.kind !== "scalp") detected.push(s);
  }

  for (let b = 40; b < h4.length; b++) {
    const suffix = h4.slice(0, b + 1);
    const { highs, lows } = swingsUpTo(suffix, b - 1);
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
    detected.push(...detectRange(inst, suffix, localBias, (h1a.price + l1a.price) / 2, result.daily));
  }

  for (let i = 40; i < h1.length; i++) {
    detected.push(...detectBreakout(inst, h1.slice(0, i + 1), h4, finalBias, finalEq, result.daily));
  }

  if (m5 && m5.length > 240) {
    for (let i = 200; i < m5.length; i++) {
      detected.push(...detectScalp(inst, m5.slice(0, i + 1), h4, finalBias, finalEq, result.daily));
    }
  }

  for (let i = 50; i < h1.length; i++) {
    detected.push(...detectPullback(inst, h1.slice(0, i + 1), h4, finalBias, finalEq, result.daily));
  }

  for (let i = 30; i < h4.length; i++) {
    detected.push(...detectMomentum(inst, h4.slice(0, i + 1), h1, finalBias, finalEq, result.daily));
  }

  const kept = arbitrateSignals(detected, h4);
  const samples: BacktestSample[] = [];

  for (const s of kept) {
    let candles: Candle[];
    let startIdx: number;
    let lookahead: number;
    if (s.kind === "scalp") {
      candles = m5 ?? [];
      startIdx = s.barIndex + 1;
      lookahead = 36;
    } else if (s.kind === "range") {
      candles = h1;
      startIdx = (s.barIndex + 1) * 4;
      lookahead = 48;
    } else if (s.kind === "pullback") {
      candles = h1;
      startIdx = s.barIndex + 1;
      lookahead = 36;
    } else if (s.kind === "momentum") {
      candles = h4;
      startIdx = s.barIndex + 1;
      lookahead = 36;
    } else {
      candles = h1;
      startIdx = s.barIndex + 1;
      lookahead = 48;
    }
    if (candles.length === 0) continue;
    const ev = evaluateForward(s, candles, startIdx, lookahead);
    samples.push({
      kind: s.kind,
      direction: s.direction,
      time: s.time,
      outcome: ev.outcome,
      realizedR: ev.realizedR,
      grade: s.grade,
      score: s.score,
    });
  }

  const perKind: BacktestStats["perKind"] = {};
  for (const kind of ["structure", "sniper", "range", "breakout", "scalp", "pullback", "momentum"] as const) {
    const ofKind = samples.filter((s) => s.kind === kind);
    if (ofKind.length > 0) perKind[kind] = tallyStats(ofKind);
  }

  const period = {
    start: Math.min(...(samples.map((s) => s.time).length ? samples.map((s) => s.time) : [0])),
    end: Math.max(...(samples.map((s) => s.time).length ? samples.map((s) => s.time) : [0])),
  };

  return { samples, perKind, total: tallyStats(samples), period };
}

export type InstrumentData = {
  inst: Instrument;
  h4: Candle[];
  h1: Candle[];
  /** 5M candles for scalping (empty in the sim fallback — only live feeds provide them). */
  m5: Candle[];
  /** View-only series for the extra timeframes (empty in the sim fallback). */
  m1: Candle[];
  m15: Candle[];
  d1: Candle[];
  result: EngineResult;
};

/* ---------- trade management ---------- */

export type ManageAction = "scale" | "trail" | "target" | "stop" | "time";

export type ManageStep = {
  action: ManageAction;
  /** R level where the step triggers (null for time stops). */
  atR: number | null;
  /** Price at the trigger (null for time stops). */
  price: number | null;
  label: string;
};

export type ManagementPlan = {
  /** Bank 1R on half the position. */
  partialPrice: number;
  /** After the partial, trail the stop to breakeven. */
  trailPrice: number;
  /** Run the remainder to the original target. */
  fullTargetPrice: number;
  /** Bars before the time stop exits. */
  timeStopBars: number;
  steps: ManageStep[];
};

/** Time-stop bars per archetype: scalps are 5M bars, everything else is 1H bars. */
const TIME_STOP_BARS: Record<SignalKind, number> = {
  scalp: 12,
  breakout: 24,
  range: 24,
  structure: 48,
  sniper: 48,
  pullback: 24,
  momentum: 16,
};

/**
 * Turns a signal into a concrete exit sequence:
 *  1. Scale out half at +1R and bank it.
 *  2. Move the stop on the remainder to breakeven.
 *  3. Run to the full target.
 *  4. Hard stop / invalidation below the original stop.
 *  5. Time stop — flat if nothing has resolved inside the window.
 */
export function buildManagementPlan(sig: Signal): ManagementPlan {
  const buy = sig.direction === "BUY";
  const risk = Math.abs(sig.entry - sig.stop) || 1;
  const partial = buy ? sig.entry + risk : sig.entry - risk;
  const timeBars = TIME_STOP_BARS[sig.kind];
  const timeFrame = sig.kind === "scalp" ? "5M" : "1H";
  const invalidation = buy ? "below" : "above";

  return {
    partialPrice: partial,
    trailPrice: sig.entry,
    fullTargetPrice: sig.target,
    timeStopBars: timeBars,
    steps: [
      { action: "scale", atR: 1, price: partial, label: "Scale out 50% — bank 1R" },
      { action: "trail", atR: 0, price: sig.entry, label: "Trail stop on the remainder to breakeven" },
      { action: "target", atR: sig.rr, price: sig.target, label: `Run the remainder to ${sig.rr.toFixed(1)}R` },
      { action: "stop", atR: -1, price: sig.stop, label: `Hard invalidation ${invalidation} the original stop` },
      { action: "time", atR: null, price: null, label: `Time stop — flat if unresolved after ${timeBars} ${timeFrame} bars` },
    ],
  };
}

/* ---------- risk & position sizing ---------- */

export type PositionSize = {
  /** Risk budget in USD. */
  riskUsd: number;
  /** Stop distance in price terms. */
  stopDistance: number;
  /** Stop distance in pips (FX only, 0 for synthetics). */
  stopPips: number;
  /** USD per 1.0 price move per 1 unit (pip-adjusted for FX). */
  perPointPerUnit: number;
  /** Recommended size in units. */
  units: number;
  /** Max loss if stopped (≈ riskUsd). */
  lossUsd: number;
  /** Profit at the full target. */
  winUsd: number;
  rr: number;
};

/**
 * Sizes a signal to a fixed USD risk budget using each instrument's per-unit
 * contract value — pip value for FX, point value for synthetics. Demo
 * assumptions, configurable on the Instrument: 1 FX unit = $1/pip, 1 synthetic
 * unit = $0.10/point. `units = riskUsd ÷ (stop distance × per-point value)`.
 */
export function suggestPositionSize(sig: Signal, inst: Instrument, riskUsd: number): PositionSize {
  const stopDistance = Math.abs(sig.entry - sig.stop) || 1e-9;
  const fx = inst.category === "FX";
  const pip = inst.pip > 0 ? inst.pip : 1;
  const perPointPerUnit = fx ? inst.usdPerPip / pip : inst.usdPerPoint;
  const stopPips = fx ? stopDistance / pip : 0;
  const units = perPointPerUnit > 0 ? riskUsd / (stopDistance * perPointPerUnit) : 0;
  return {
    riskUsd,
    stopDistance,
    stopPips,
    perPointPerUnit,
    units,
    lossUsd: units * stopDistance * perPointPerUnit,
    winUsd: riskUsd * sig.rr,
    rr: sig.rr,
  };
}

let cache: Record<string, InstrumentData> | null = null;

export function getAllData(): Record<string, InstrumentData> {
  if (cache) return cache;
  const out: Record<string, InstrumentData> = {};
  for (const inst of INSTRUMENTS) {
    const h4 = build4H(inst);
    const h1 = build1H(inst, h4);
    out[inst.symbol] = {
      inst,
      h4,
      h1,
      m5: [],
      m1: [],
      m15: [],
      d1: [],
      result: runEngine(inst, h4, h1),
    };
  }
  cache = out;
  return out;
}

/* ---------- correlation awareness ---------- */

/** Maps each instrument to the currencies it exposes. Signals that buy/sell
 *  the same currency across pairs create concentrated exposure. */
const CURRENCY_EXPOSURE: Record<string, string[]> = {
  EURUSD: ["EUR", "USD"],
  GBPUSD: ["GBP", "USD"],
  USDJPY: ["USD", "JPY"],
  AUDCAD: ["AUD", "CAD"],
  AUDCHF: ["AUD", "CHF"],
  AUDJPY: ["AUD", "JPY"],
  AUDNZD: ["AUD", "NZD"],
  AUDUSD: ["AUD", "USD"],
  EURAUD: ["EUR", "AUD"],
  EURCAD: ["EUR", "CAD"],
  EURCHF: ["EUR", "CHF"],
  EURGBP: ["EUR", "GBP"],
  EURJPY: ["EUR", "JPY"],
  EURNZD: ["EUR", "NZD"],
  GBPAUD: ["GBP", "AUD"],
  GBPCAD: ["GBP", "CAD"],
  GBPCHF: ["GBP", "CHF"],
  GBPJPY: ["GBP", "JPY"],
  GBPNZD: ["GBP", "NZD"],
  NZDJPY: ["NZD", "JPY"],
  NZDUSD: ["NZD", "USD"],
  USDCAD: ["USD", "CAD"],
  USDCHF: ["USD", "CHF"],
  USDMXN: ["USD", "MXN"],
  USDPLN: ["USD", "PLN"],
  V75: [],
  BOOM500: [],
  XAUUSD: ["XAU", "USD"],
};

/** Checks if a new signal creates concentrated exposure with an existing signal.
 *  Returns true if both signals buy/sell the same base currency (e.g. two USD
 *  shorts via EURUSD + GBPUSD). */
export function hasCorrelatedExposure(
  newSig: { symbol: string; direction: "BUY" | "SELL" },
  existing: { symbol: string; direction: "BUY" | "SELL" }[],
): { correlated: boolean; currencies: string[] } {
  const newCurrencies = CURRENCY_EXPOSURE[newSig.symbol] ?? [];
  if (newCurrencies.length === 0) return { correlated: false, currencies: [] };

  const exposedCurrencies: string[] = [];
  for (const cur of newCurrencies) {
    for (const ex of existing) {
      const exCurrencies = CURRENCY_EXPOSURE[ex.symbol] ?? [];
      if (exCurrencies.includes(cur)) {
        const newLong = newSig.direction === "BUY" && cur === newCurrencies[0];
        const exLong = ex.direction === "BUY" && cur === exCurrencies[0];
        const newShort = newSig.direction === "SELL" && cur === newCurrencies[0];
        const exShort = ex.direction === "SELL" && cur === exCurrencies[0];
        if ((newLong && exLong) || (newShort && exShort)) {
          if (!exposedCurrencies.includes(cur)) exposedCurrencies.push(cur);
        }
      }
    }
  }
  return { correlated: exposedCurrencies.length > 0, currencies: exposedCurrencies };
}

export const RULES = [
  "Higher-timeframe bias from confirmed 4H swing structure",
  "Break of structure marks the originating supply / demand zone",
  "Premium / discount filter around the active range equilibrium",
  "Entry only on a tap back into an unmitigated zone",
  "Liquidity sweep of a recent 1H swing before reclaim",
  "1H change of character confirmation with minimum 1.3:1 risk:reward",
  "Sniper entries: same setup plus a 5M sweep & reclaim at the zone, ≥ 2:1",
  "Scalp setups only fire on a 5M EMA pullback-and-reclaim aligned with 4H structure",
  "Range-bound markets are faded at the box edges toward the opposite edge",
  "Breakouts trade a measured move once price decisively clears the consolidation box",
  "Conflicting setups on one symbol are arbitrated — near-identical repeats and opposite-direction signals inside a short window collapse to the highest-confluence setup",
  "Every signal is checked against the daily trend (rolled up from 4H) — aligned signals score higher, counter-trend signals are penalized",
  "Kill zone timing: London Open (02–05 UTC), NY Open (07–10 UTC), London Close (10–12 UTC) score highest — Asia and off-session setups are penalized",
  "Fair Value Gaps and Order Blocks add confluence to structure entries",
  "RSI divergence confirms or denies reversal setups",
  "Correlated currency exposure is flagged to prevent concentrated USD/EUR/GBP bets",
  "Adaptive scalp R:R based on EMA spread vs ATR — wider spreads target more",
  "Position size is fixed to a USD risk budget by the stop distance and each instrument's per-unit contract value (1 FX unit = $1/pip, 1 synthetic unit = $0.10/point — demo assumptions)",
  "Candle confirmation patterns (engulfing, pin bar, morning/evening star) at the zone add confluence — opposing patterns penalize or reject",
  "Candlestick rejection quality: 3+ consecutive rejection candles = strong, single clean wick = good, no wick = no trade — scores into quality grade",
  "CRT / Turtle Soup: HTF candle range sweep + close back inside midpoint confirms institutional reversal — adds confluence",
  "EQH/EQL liquidity targets: equal highs/lows are magnets for price — used as TP targets instead of the last swing extreme",
  "Order block strength: strong OBs (1-2 bar retest, ≤2 base candles) score higher, weak OBs (slow retest, bulky) are penalized or filtered",
  "Pullback signals: EMA20/50 aligned trend with a rejection candle at the EMA zone — trend continuation without needing a liquidity sweep",
  "Momentum signals: strong 4H body candle (>1.3 × ATR) breaking past a swing with RSI confirming — measured-move target",
];
