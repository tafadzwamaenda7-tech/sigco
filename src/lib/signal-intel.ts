/**
 * Signal Intelligence — adaptive learning layer on top of the signal engine.
 *
 * This module does NOT change how setups are detected, scored or arbitrated,
 * and it adds no new strategies. It sits AFTER the engine runs and:
 *
 *  1. keeps a persistent per-instrument outcome ledger for every live signal
 *     (which strategy won/lost and the realized R), so the system literally
 *     learns from every strategy and every failure across sessions;
 *  2. blends that live record with the offline backtest prior (fed in by the
 *     stats panel) into a per-strategy edge — win rate and expectancy in R;
 *  3. improves the placement of each new buy/sell: widens stops that get taken
 *     too often, pulls targets in that rarely get reached, and adjusts the
 *     confidence score by the strategy's proven expectancy — all bounded so a
 *     setup can never be wrecked;
 *  4. tags every signal with an expected trigger level plus the strategy's
 *     past track record, so "past signal" and "current signal" live together.
 *
 * All state is client-side only (SSR-safe) and persisted to localStorage.
 */

import {
  evaluateForward,
  type BacktestStats,
  type Candle,
  type EngineResult,
  type Instrument,
  type Signal,
  type SignalGrade,
  type SignalKind,
  type SignalStrategyStats,
} from "@/lib/signal-engine";

/* ---------- types ---------- */

export type SignalOutcome = "win" | "loss" | "open";

export type LedgerEntry = {
  id: string;
  symbol: string;
  kind: SignalKind;
  direction: "BUY" | "SELL";
  time: number;
  entry: number;
  stop: number;
  target: number;
  rr: number;
  score: number;
  outcome: SignalOutcome;
  realizedR: number;
};

export type StrategyEdge = {
  winRate: number;
  expectancy: number;
  /** Total samples behind the estimate (backtest + live). */
  samples: number;
  /** Live-tracked closed samples. */
  liveSamples: number;
};

export type LiveKindStats = { n: number; wins: number; winRate: number };

/* ---------- constants ---------- */

const STORAGE_PREFIX = "sg.signal-intel.v1.";
const MAX_ENTRIES_PER_SYMBOL = 250;

/** Native timeframe + forward lookahead used to resolve each strategy's outcome,
 *  mirroring the engine's own backtest so live outcomes match backtest outcomes. */
const RESOLVE: Record<SignalKind, { tf: "h1" | "h4" | "m5"; lookahead: number }> = {
  scalp: { tf: "m5", lookahead: 36 },
  range: { tf: "h1", lookahead: 48 },
  pullback: { tf: "h1", lookahead: 36 },
  momentum: { tf: "h4", lookahead: 36 },
  structure: { tf: "h1", lookahead: 48 },
  sniper: { tf: "h1", lookahead: 48 },
  breakout: { tf: "h1", lookahead: 48 },
};

/** Maximum placement nudges — deliberately conservative. */
const STOP_WIDEN_MAX = 0.12; // widen a losing strategy's stop by at most 12%
const TARGET_PULL_MAX = 0.18; // pull an unreachable target in by at most 18%
const SCORE_DELTA_MAX = 10; // +/-10 confidence points from learned expectancy

/* ---------- ledger state (module-level, SSR-safe) ---------- */

type SymbolLedger = { closed: LedgerEntry[]; open: Map<string, LedgerEntry> };

const ledger = new Map<string, SymbolLedger>();

/** Backtest priors fed in opportunistically (StatsPanel already computes them). */
const backtestPriors = new Map<string, BacktestStats>();

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function storageKey(symbol: string): string {
  return `${STORAGE_PREFIX}${symbol}`;
}

function ensureLedger(symbol: string): SymbolLedger {
  let l = ledger.get(symbol);
  if (!l) {
    l = { closed: [], open: new Map() };
    ledger.set(symbol, l);
    if (isBrowser()) {
      try {
        const raw = window.localStorage.getItem(storageKey(symbol));
        if (raw) {
          const parsed = JSON.parse(raw) as LedgerEntry[];
          if (Array.isArray(parsed)) l.closed = parsed.filter((e) => e.outcome !== "open");
        }
      } catch {
        /* private browsing / quota — start fresh */
      }
    }
  }
  return l;
}

function persist(symbol: string): void {
  if (!isBrowser()) return;
  const l = ensureLedger(symbol);
  try {
    window.localStorage.setItem(storageKey(symbol), JSON.stringify(l.closed.slice(-MAX_ENTRIES_PER_SYMBOL)));
  } catch {
    /* quota exceeded — ignore, memory ledger still works this session */
  }
}

function closedEntries(symbol: string): LedgerEntry[] {
  return ensureLedger(symbol).closed;
}

/** Records a resolved outcome (win/loss) into the persistent ledger. Dedupes by
 *  signal id so the same setup emitted across rebuilds is only counted once. */
function recordClosed(entry: LedgerEntry): void {
  const l = ensureLedger(entry.symbol);
  const idx = l.closed.findIndex((e) => e.id === entry.id);
  if (idx >= 0) l.closed[idx] = entry;
  else l.closed.push(entry);
  if (l.closed.length > MAX_ENTRIES_PER_SYMBOL) {
    l.closed.splice(0, l.closed.length - MAX_ENTRIES_PER_SYMBOL);
  }
  l.open.delete(entry.id);
  persist(entry.symbol);
}

/** Tracks still-resolving signals in memory only (not persisted). */
function upsertOpen(entry: LedgerEntry): void {
  const l = ensureLedger(entry.symbol);
  l.open.set(entry.id, entry);
}

/* ---------- live stats + edge ---------- */

function liveStats(symbol: string, kind: SignalKind): { n: number; wins: number; winRate: number; avgR: number } {
  const closed = closedEntries(symbol).filter((e) => e.kind === kind);
  const n = closed.length;
  if (n === 0) return { n: 0, wins: 0, winRate: 0, avgR: 0 };
  const wins = closed.filter((e) => e.outcome === "win").length;
  const avgR = closed.reduce((a, e) => a + e.realizedR, 0) / n;
  return { n, wins, winRate: wins / n, avgR };
}

function lastClosed(symbol: string, kind: SignalKind): LedgerEntry | undefined {
  const closed = closedEntries(symbol).filter((e) => e.kind === kind);
  return closed.length > 0 ? closed[closed.length - 1] : undefined;
}

/**
 * Blends the live-tracked outcomes with the offline backtest prior into a
 * single edge estimate, shrinking toward a neutral 50%/0R prior when samples
 * are scarce so a handful of trades can't dominate.
 */
function edgeFor(symbol: string, kind: SignalKind): StrategyEdge {
  const live = liveStats(symbol, kind);
  const prior = backtestPriors.get(symbol)?.perKind[kind];

  const wLive = live.n / (live.n + 8);
  const wPrior = prior ? 0.85 * (1 - wLive) * (prior.n / (prior.n + 8)) : 0;
  const wNeutral = Math.max(0, 1 - wLive - wPrior);

  const winRate = wLive * live.winRate + wPrior * (prior?.winRate ?? 0.5) + wNeutral * 0.5;
  const expectancy = wLive * live.avgR + wPrior * (prior?.expectancy ?? 0);

  return {
    winRate,
    expectancy,
    samples: live.n + (prior?.n ?? 0),
    liveSamples: live.n,
  };
}

/* ---------- public API ---------- */

/** Feeds the offline backtest prior for a symbol into the edge estimate. */
export function primeBacktestPrior(symbol: string, stats: BacktestStats | null): void {
  if (!stats) return;
  backtestPriors.set(symbol, stats);
}

/** Live-tracked closed samples for one strategy on one instrument (UI display). */
export function getLiveKindStats(symbol: string, kind: SignalKind): LiveKindStats | null {
  const { n, wins, winRate } = liveStats(symbol, kind);
  return n > 0 ? { n, wins, winRate } : null;
}

/** Live-tracked closed samples across all strategies on one instrument. */
export function getLiveTotal(symbol: string): { n: number; wins: number } {
  const closed = closedEntries(symbol);
  const wins = closed.filter((e) => e.outcome === "win").length;
  return { n: closed.length, wins };
}


/**
 * Applies the learned edge to a single signal: bounded stop/target placement
 * tuning plus a confidence adjustment, and tags the signal with its expected
 * trigger level and the strategy's past track record. Pure — never records.
 */
export function refineSignal(signal: Signal, inst: Instrument, symbol: string): Signal {
  const edge = edgeFor(symbol, signal.kind);
  const notes: string[] = [];

  const risk = Math.abs(signal.entry - signal.stop) || 1;
  const reward = Math.abs(signal.target - signal.entry);
  const buy = signal.direction === "BUY";

  // 1) Stop placement: strategies that lose more than they win are getting
  //    stopped out on noise — give price a little more room.
  const lossBias = Math.max(0, 1 - edge.winRate - 0.5);
  const stopWiden = Math.min(STOP_WIDEN_MAX, lossBias * 0.24);
  let stop = buy ? signal.stop - risk * stopWiden : signal.stop + risk * stopWiden;

  // 2) Target placement: if the strategy's realized expectancy sits well below
  //    the stated R:R, targets are rarely reached — pull the target in.
  const rrGap = Math.max(0, signal.rr - Math.max(0.25, edge.expectancy));
  const targetPull = Math.min(TARGET_PULL_MAX, (rrGap / Math.max(1, signal.rr)) * 0.4);
  let target = buy ? signal.target - reward * targetPull : signal.target + reward * targetPull;

  // Never let the tuning wreck the setup: keep R:R >= 0.8, else back off.
  const newRisk = Math.abs(signal.entry - stop);
  let rr = newRisk > 0 ? Math.abs(target - signal.entry) / newRisk : signal.rr;
  if (rr < 0.8 && targetPull > 0) {
    target = signal.target;
    rr = newRisk > 0 ? Math.abs(target - signal.entry) / newRisk : signal.rr;
    if (rr < 0.8) stop = signal.stop;
  }
  rr = Math.round(Math.max(0.1, rr) * 100) / 100;

  // 3) Confidence: proven expectancy moves the score (bounded), so strategies
  //    that keep failing surface lower and proven ones surface higher.
  const scoreDelta = Math.round(Math.max(-SCORE_DELTA_MAX, Math.min(SCORE_DELTA_MAX, edge.expectancy * 6)));
  const score = Math.max(0, Math.min(100, signal.score + scoreDelta));
  const grade: SignalGrade = score >= 85 ? "A+" : score >= 70 ? "A" : score >= 55 ? "B" : "C";

  if (stopWiden > 0) notes.push(`Stop widened +${(stopWiden * 100).toFixed(0)}% — ${Math.round((1 - edge.winRate) * 100)}% loss rate`);
  if (targetPull > 0) notes.push(`Target pulled in −${(targetPull * 100).toFixed(0)}% — realized ${edge.expectancy.toFixed(2)}R vs ${signal.rr.toFixed(1)}R setup`);
  if (edge.liveSamples > 0) notes.push(`Learned edge: ${Math.round(edge.winRate * 100)}% WR, ${edge.expectancy > 0 ? "+" : ""}${edge.expectancy.toFixed(2)}R (${edge.liveSamples} live)`);
  else if (edge.samples > 0) notes.push(`Backtest edge: ${Math.round(edge.winRate * 100)}% WR, ${edge.expectancy > 0 ? "+" : ""}${edge.expectancy.toFixed(2)}R`);

  const last = lastClosed(symbol, signal.kind);
  const strategyStats: SignalStrategyStats = {
    winRate: Math.round(edge.winRate * 1000) / 1000,
    expectancy: Math.round(edge.expectancy * 100) / 100,
    samples: edge.samples,
    liveSamples: edge.liveSamples,
    ...(last ? { last: { time: last.time, outcome: last.outcome as "win" | "loss", realizedR: last.realizedR } } : {}),
  };

  return {
    ...signal,
    stop: Math.round(stop * 100) / 100,
    target: Math.round(target * 100) / 100,
    rr,
    score,
    grade,
    confidence: score,
    expectedLevel: signal.entry,
    strategyStats,
    reasons: notes.length > 0 ? [...signal.reasons, ...notes] : signal.reasons,
    qualityFactors: notes.length > 0 ? [...signal.qualityFactors, ...notes] : signal.qualityFactors,
  };
}


/** Annotates (refines) every signal of a result without touching the ledger —
 *  used for simulated data so the live learner only ever sees real outcomes. */
export function refineResult(symbol: string, inst: Instrument, result: EngineResult): EngineResult {
  if (result.signals.length === 0) return result;
  return { ...result, signals: result.signals.map((s) => refineSignal(s, inst, symbol)) };
}

function firstIndexAfter(candles: Candle[], time: number): number {
  let lo = 0;
  let hi = candles.length - 1;
  let ans = candles.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid]!.t > time) {
      ans = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return ans;
}

/**
 * Live feed integration: resolves every emitted signal against the latest
 * candle series, records closed outcomes into the persistent ledger (learning
 * from wins AND failures), and returns the refined result.
 */
export function applyLiveIntelligence(
  symbol: string,
  inst: Instrument,
  result: EngineResult,
  h4: Candle[],
  h1: Candle[],
  m5: Candle[],
): EngineResult {
  if (result.signals.length === 0) return result;

  const series: Record<"h1" | "h4" | "m5", Candle[]> = { h1, h4, m5 };
  const signals = result.signals.map((s) => {
    const cfg = RESOLVE[s.kind];
    const candles = series[cfg.tf];
    if (candles && candles.length > 0) {
      const startIdx = firstIndexAfter(candles, s.time);
      if (startIdx < candles.length) {
        const ev = evaluateForward(s, candles, startIdx, cfg.lookahead);
        const entry: LedgerEntry = {
          id: `${symbol}:${s.kind}:${s.time}:${s.direction}`,
          symbol,
          kind: s.kind,
          direction: s.direction,
          time: s.time,
          entry: s.entry,
          stop: s.stop,
          target: s.target,
          rr: s.rr,
          score: s.score,
          outcome: ev.outcome,
          realizedR: ev.realizedR,
        };
        if (ev.outcome === "open") upsertOpen(entry);
        else recordClosed(entry);
      }
    }
    return refineSignal(s, inst, symbol);
  });

  return { ...result, signals };
}

/** Debug/verification helper: how many live outcomes are being tracked. */
export function signalIntelStats(): { symbols: number; entries: number } {
  let entries = 0;
  for (const l of ledger.values()) entries += l.closed.length;
  return { symbols: ledger.size, entries };
}

