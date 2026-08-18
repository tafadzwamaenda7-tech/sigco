import { ema, rsi } from "@/lib/indicators";

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
};

/** Signal archetype. `structure` = classic 1H ICT setup; `sniper` = the same
 *  setup upgraded by a 5M sweep-and-reclaim at the zone. */
export type SignalKind = "structure" | "sniper" | "range" | "breakout" | "scalp";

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
};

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
      const upgraded: Signal = {
        ...s,
        kind: "sniper",
        reasons: [...s.reasons, "5M sweep & reclaim at the zone — high-probability sniper entry"],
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
        const expired = i - cur.startIdx > 24;
        if (ref && ((pdir === 1 && c1.c > ref.price) || (pdir === -1 && c1.c < ref.price))) {
          const entry = c1.c;
          const stop = cur.sweepPrice;
          const target = cur.target;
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
          if (validStop && rr >= 1.3 && rr <= 10 && risk >= a1 * 0.2) {
            cur.zone.mitigated = true;
            const hasFVG = h1FVGs.some((f) => Math.abs(f.index - i) <= 2 && (((pdir === 1) && f.kind === "bullish") || ((pdir === -1) && f.kind === "bearish")));
            const hasOB = h1OBs.some((o) => Math.abs(o.index - i) <= 3 && (((pdir === 1) && o.kind === "demand") || ((pdir === -1) && o.kind === "supply")));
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
          const tol = zoneHeight * 0.35 * ageFactor;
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

  const upgraded = upgradeToSniper(inst, signals, m5, h4, bias, equilibrium, daily);
  upgraded.push(...detectRange(inst, h4, bias, equilibrium, daily, h4FVGs, h4OBs, h4Div));
  upgraded.push(...detectBreakout(inst, h1, h4, bias, equilibrium, daily, h1FVGs, h1OBs, h1Div));
  upgraded.push(...detectScalp(inst, m5, h4, bias, equilibrium, daily, undefined, undefined, h4Div));
  upgraded.sort((a, b) => a.time - b.time);
  const arbitrated = arbitrateSignals(upgraded, h4);

  return { bias, zones, signals: arbitrated, equilibrium, liquidity, daily, session, fvgs: h4FVGs, orderBlocks: h4OBs, divergence: h1Div, structureEvents };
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
function evaluateForward(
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
  for (const kind of ["structure", "sniper", "range", "breakout", "scalp"] as const) {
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
];
