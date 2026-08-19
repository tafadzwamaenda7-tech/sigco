/**
 * Live data layer for the Signal Engine.
 *
 * Seeds the app with the existing simulated candles so the first paint (and
 * SSR) stays deterministic, then upgrades instruments to a live Deriv feed as
 * history + ticks arrive over WebSockets.
 *
 * The instrument universe is discovered live from Deriv's `active_symbols`
 * response (every forex pair + synthetic index) instead of a hardcoded list.
 * A small set of favorites streams immediately; any other symbol is upgraded
 * on demand the first time it is selected. History loads are staggered to stay
 * within Deriv's request limits.
 *
 * The signal engine consumes `h4` candles plus a 1H series aligned four bars
 * per 4H bar (`h1[b * 4 + s]`). Buffers are fed by `ticks_history`, kept fresh
 * by a `ticks` subscription, and re-aligned + re-run on a 1s cadence (with a
 * dirty-check so the engine only runs when a tick actually lands).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  INSTRUMENTS,
  build1H,
  build4H,
  getAllData,
  runEngine,
  type Candle,
  type Instrument,
  type InstrumentData,
} from "@/lib/signal-engine";
import { buildUniverse } from "@/lib/instruments";
import { applyLiveIntelligence, refineResult } from "@/lib/signal-intel";
import {
  DEFAULT_DERIV_APP_ID,
  DERIV_GRANULARITY,
  DerivClient,
  type DerivActiveSymbol,
  type DerivCandle,
  type DerivTick,
} from "@/lib/deriv";

const H4_COUNT = 320;
const H1_COUNT = H4_COUNT * 4; // 4 hourly candles inside every 4H bar
const H1_MS = 60 * 60 * 1000;
const H4_MS = 4 * H1_MS;
/** 5M candles for scalping — ~42h of coverage with a shallow boot-fetch. */
const M5_MS = 5 * 60 * 1000;
const M5_COUNT = 500;
/** View-only timeframes (1M / 15M / 1D) — fetched best-effort so the engine
 *  feed never blocks on them. */
const M1_MS = 60 * 1000;
const M1_COUNT = 1000;
const M15_MS = 15 * 60 * 1000;
const M15_COUNT = 500;
const D1_MS = 24 * 60 * 60 * 1000;
const D1_COUNT = 150;
const TOKEN_KEY = "deriv_api_token";
const HISTORY_CONCURRENCY = 3;
/** Global spacing between history requests (~2.5 symbols/s). Each symbol's
 *  history requests are fetched sequentially, so in-flight load stays gentle
 *  enough for the Deriv public app id's rate limit while a 70+ symbol universe
 *  boots (leftover failures are retried by `loadStreaming`). */
const HISTORY_PACING_MS = 400;

const rawAppId = import.meta.env["VITE_DERIV_APP_ID"];
const APP_ID =
  typeof rawAppId === "string" && rawAppId.trim() !== "" ? Number(rawAppId) : DEFAULT_DERIV_APP_ID;

export type LiveFeed = "live" | "sim";
export type LiveStatus = "connecting" | "live" | "sim";
export type LiveInstrumentData = InstrumentData & {
  feed: LiveFeed;
  /** Epoch ms of the last tick / history candle. */
  lastTick: number;
  /** Last mid price from the live tick stream (0 until a tick lands). */
  quote: number;
  /** Last best bid from the live tick stream (0 until a tick lands). */
  bid: number;
  /** Last best ask from the live tick stream (0 until a tick lands). */
  ask: number;
};

type CandleBuffer = {
  h4: Candle[];
  h1: Candle[];
  m5: Candle[];
  m1: Candle[];
  m15: Candle[];
  d1: Candle[];
  lastTick: number;
  quote: number;
  bid: number;
  ask: number;
};

function buildSimData(): Record<string, LiveInstrumentData> {
  const base = getAllData();
  const out: Record<string, LiveInstrumentData> = {};
  for (const key of Object.keys(base)) {
    const item = base[key]!;
    const quote = item.h1[item.h1.length - 1]?.c ?? item.inst.base;
    // Annotate simulated signals with expected levels + learned edge (no
    // recording — the live learner only ever learns from real outcomes).
    const result = refineResult(item.inst.symbol, item.inst, item.result);
    out[key] = { ...item, result, feed: "sim", lastTick: 0, quote, bid: quote, ask: quote };
  }
  return out;
}

/** Builds sim-mode data for an arbitrary instrument list — used once the live
 *  universe arrives so every pair renders a chart + a price immediately instead
 *  of showing a pending placeholder until its history streams in. Live data
 *  replaces these entries as it loads. */
function buildSimDataFor(instruments: Instrument[]): Record<string, LiveInstrumentData> {
  const out: Record<string, LiveInstrumentData> = {};
  for (const inst of instruments) {
    const h4 = build4H(inst);
    const h1 = build1H(inst, h4);
    const quote = h1[h1.length - 1]?.c ?? inst.base;
    out[inst.symbol] = {
      inst,
      h4,
      h1,
      m5: [],
      m1: [],
      m15: [],
      d1: [],
      result: refineResult(inst.symbol, inst, runEngine(inst, h4, h1)),
      feed: "sim",
      quote,
      bid: quote,
      ask: quote,
      lastTick: 0,
    };
  }
  return out;
}

function readToken(): string {
  const envToken = import.meta.env["VITE_DERIV_TOKEN"];
  if (typeof envToken === "string" && envToken.trim() !== "") return envToken;
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function toCandles(rows: DerivCandle[]): Candle[] {
  const out: Candle[] = new Array<Candle>(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i]!;
    out[i] = { t: c.epoch * 1000, o: c.open, h: c.high, l: c.low, c: c.close };
  }
  return out;
}

/** Streams a tick into the rolling buffer, rolling to a new bar at timeframe boundaries.
 *  Mutates the last bar in-place for the common same-boundary case (no array copy),
 *  only allocates when creating a new bar or trimming length. Returns true if a new
 *  bar was created (caller should rebuild), false if only OHLC updated (cheap). */
function pushOrUpdate(
  bars: Candle[],
  epochSec: number,
  quote: number,
  barMs: number,
  maxLen: number,
): boolean {
  const boundaryMs = Math.floor(epochSec / (barMs / 1000)) * barMs;
  const last = bars[bars.length - 1];
  if (!last) {
    bars.push({ t: boundaryMs, o: quote, h: quote, l: quote, c: quote });
    return true;
  }
  if (boundaryMs === last.t) {
    if (quote > last.h) last.h = quote;
    if (quote < last.l) last.l = quote;
    last.c = quote;
    return false;
  }
  if (boundaryMs > last.t) {
    bars.push({ t: boundaryMs, o: quote, h: quote, l: quote, c: quote });
    if (bars.length > maxLen) bars.splice(0, bars.length - maxLen);
    return true;
  }
  return false;
}

/**
 * Aligns the engine's 4H / 1H pair: exactly four 1H candles in time order
 * inside every 4H bar (`h1[b * 4 + s]`).
 *
 * Live Deriv history is NOT a clean hourly grid: the first 1H candle can be a
 * partial (off-boundary start), and both series skip weekends (52h gaps), so
 * index arithmetic on raw lengths is unsafe. Instead each 4H bar is matched
 * against h1 by exact boundary timestamps; bars whose four 1H sub-bars are not
 * all present (partial current bar, series not long enough) are dropped rather
 * than padded — so h1 has no duplicated/fabricated candles and never breaks
 * the engine's `h1[b * 4 + s]` indexing or React's keyed rendering.
 */
function alignPair(h4: Candle[], h1: Candle[]): { h4: Candle[]; h1: Candle[] } {
  if (h4.length === 0 || h1.length === 0) return { h4: [], h1: [] };

  const h1ByBoundary = new Map<number, number>();
  for (let i = 0; i < h1.length; i++) {
    h1ByBoundary.set(h1[i]!.t, i);
  }

  const aligned4: Candle[] = [];
  const aligned1: Candle[] = [];
  for (const bar of h4) {
    const subs: Candle[] = [];
    let complete = true;
    for (let s = 0; s < 4; s++) {
      const index = h1ByBoundary.get(bar.t + s * H1_MS);
      if (index === undefined) {
        complete = false;
        break;
      }
      subs.push(h1[index]!);
    }
    if (complete) {
      aligned4.push(bar);
      for (const sub of subs) aligned1.push(sub);
    }
  }
  return { h4: aligned4, h1: aligned1 };
}

function buildInstrumentData(
  inst: Instrument,
  h4: Candle[],
  h1: Candle[],
  m5: Candle[],
  m1: Candle[],
  m15: Candle[],
  d1: Candle[],
  feed: LiveFeed,
  last: { quote: number; bid: number; ask: number; lastTick: number },
): LiveInstrumentData {
  const aligned = alignPair(h4, h1);
  return {
    inst,
    h4: aligned.h4,
    h1: aligned.h1,
    m5,
    m1,
    m15,
    d1,
    result: runEngine(inst, aligned.h4, aligned.h1, m5),
    feed,
    quote: last.quote,
    bid: last.bid,
    ask: last.ask,
    lastTick: last.lastTick,
  };
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A history request failed because the symbol genuinely has no candles (new,
 *  delisted or non-traded instruments, granularities the street doesn't serve).
 *  This is informational — not a real feed problem — so it must not be logged
 *  as a warning or treated as a connection failure. */
function isNoDataError(reason: unknown): boolean {
  const msg = (reason instanceof Error ? reason.message : String(reason)).toLowerCase();
  return (
    msg.includes("no candles") ||
    msg.includes("unrecognised request") ||
    msg.includes("unrecognized request") ||
    msg.includes("no data") ||
    msg.includes("symbol not found") ||
    msg.includes("invalid symbol")
  );
}

/** Runs `fn` over `items` with at most `limit` concurrent promises, starting a
 *  new request at most every `intervalMs` globally. Keeps the Deriv public app
 *  id comfortably under its request rate limit when a large universe loads. */
async function mapPool<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
  intervalMs = 0,
): Promise<void> {
  let i = 0;
  let nextAt = Date.now();
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const item = items[i++]!;
        const wait = Math.max(0, nextAt - Date.now());
        nextAt += intervalMs;
        if (wait > 0) await sleep(wait);
        await fn(item);
      }
    }),
  );
}

export function useLiveInstruments() {
  const [data, setData] = useState<Record<string, LiveInstrumentData>>(() => buildSimData());
  const [universe, setUniverse] = useState<Instrument[]>(INSTRUMENTS);
  const [status, setStatus] = useState<LiveStatus>("sim");
  // Deliberately NOT initialised from localStorage: reading it during the first
  // render breaks SSR hydration whenever a token is stored. The stored token is
  // loaded right after hydration (below) and fed to authorize inside the
  // connection effect, which re-runs on `token` change just like before.
  const [token, setToken] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const buffersRef = useRef<Map<string, CandleBuffer>>(new Map());
  const universeRef = useRef<Instrument[]>(INSTRUMENTS);
  const streamingRef = useRef<Set<string>>(new Set(INSTRUMENTS.map((i) => i.symbol)));
  const clientRef = useRef<DerivClient | null>(null);
  const streamHandlerRef = useRef<(appSymbol: string) => void>(() => undefined);

  const saveToken = useCallback((value: string) => {
    const trimmed = value.trim();
    setToken(trimmed);
    try {
      if (trimmed) window.localStorage.setItem(TOKEN_KEY, trimmed);
      else window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* private browsing / quota — ignore */
    }
  }, []);

  const retry = useCallback(() => {
    setError(null);
    setStatus("sim");
    setAttempt((n) => n + 1);
  }, []);

  /** Starts live history + ticks for a symbol the first time it is selected. */
  const ensureStreamed = useCallback((appSymbol: string) => {
    streamHandlerRef.current(appSymbol);
  }, []);

  const prevTokenRef = useRef(token);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let alive = true;
    let wsConnected = false;
    const unsubs = new Map<string, () => void>();
    // Instruments that returned no candle history this session — silently
    // skipped from streaming instead of failing loudly on every retry.
    const noData = new Set<string>();
    // Tracks the lastTick each symbol was built from so the engine only
    // re-runs when new data actually arrived.
    const lastBuiltTick = new Map<string, number>();

    const client = new DerivClient(APP_ID, token, {
      onStatus: (next) => {
        if (!alive) return;
        wsConnected = next === "connected";
        if (next === "connected") {
          setStatus("connecting");
        } else if (next === "disconnected" || next === "error") {
          setStatus(buffersRef.current.size > 0 ? "live" : "sim");
          setError(next === "disconnected" ? "Connection lost after 20 retries" : "WebSocket error");
        } else {
          setStatus(buffersRef.current.size > 0 ? "live" : "sim");
        }
      },
      onReconnect: () => {
        if (!alive) return;
        const targets = [...streamingRef.current];
        for (const symbol of targets) streamSymbol(symbol).catch(() => undefined);
      },
    });
    clientRef.current = client;

    function refreshSymbol(symbol: string): void {
      const inst = universeRef.current.find((i) => i.symbol === symbol);
      const buffer = buffersRef.current.get(symbol);
      if (
        !inst ||
        !buffer ||
        buffer.h4.length < 24 ||
        buffer.h1.length < 96
      )
        return;
      // Nothing new since the last build — skip the engine entirely and keep
      // the existing data reference stable so memoized consumers don't re-render.
      if (lastBuiltTick.get(symbol) === buffer.lastTick) return;
      lastBuiltTick.set(symbol, buffer.lastTick);
      const item = buildInstrumentData(
        inst,
        buffer.h4,
        buffer.h1,
        buffer.m5,
        buffer.m1,
        buffer.m15,
        buffer.d1,
        "live",
        {
          quote: buffer.quote,
          bid: buffer.bid,
          ask: buffer.ask,
          lastTick: buffer.lastTick,
        },
      );
      // Learning overlay: resolve + record live outcomes, then refine the
      // signals' placement/confidence with the learned edge.
      const result = applyLiveIntelligence(inst.symbol, inst, item.result, buffer.h4, buffer.h1, buffer.m5);
      setData((prev) => ({ ...prev, [symbol]: result === item.result ? item : { ...item, result } }));
    }

    function pushTick(symbol: string, tick: DerivTick): void {
      const buffer = buffersRef.current.get(symbol);
      if (!buffer) return;
      let needRebuild = false;
      needRebuild = pushOrUpdate(buffer.m5, tick.epoch, tick.quote, M5_MS, M5_COUNT) || needRebuild;
      pushOrUpdate(buffer.m1, tick.epoch, tick.quote, M1_MS, M1_COUNT);
      pushOrUpdate(buffer.m15, tick.epoch, tick.quote, M15_MS, M15_COUNT);
      needRebuild = pushOrUpdate(buffer.h1, tick.epoch, tick.quote, H1_MS, H1_COUNT) || needRebuild;
      needRebuild = pushOrUpdate(buffer.h4, tick.epoch, tick.quote, H4_MS, H4_COUNT) || needRebuild;
      pushOrUpdate(buffer.d1, tick.epoch, tick.quote, D1_MS, D1_COUNT);
      buffer.lastTick = tick.epoch * 1000;
      buffer.quote = tick.quote;
      buffer.bid = tick.bid ?? buffer.bid;
      buffer.ask = tick.ask ?? buffer.ask;
      // Only rebuild engine when a new bar boundary is crossed (cheap on same-bar ticks)
      if (needRebuild) refreshSymbol(symbol);
    }

    /** Fetches history for one instrument, seeds its buffer + subscribes to ticks.
     *  Rate-limited / timed-out requests are retried with backoff so a cold start
     *  of the full universe eventually fills in rather than failing hard. */
    async function fetchBestEffort(
      symbol: string,
      granularity: number,
      count: number,
    ): Promise<DerivCandle[]> {
      try {
        return await client.getCandles(symbol, granularity, count);
      } catch (reason) {
        // Symbols with no candle history are expected — fail quietly, never spam
        // the console with a stack trace for every unsupported granularity.
        if (!isNoDataError(reason)) {
          console.warn(`deriv ${symbol} ${granularity}s history unavailable`, reason);
        }
        return [];
      }
    }

    async function streamSymbol(appSymbol: string): Promise<void> {
      const inst = universeRef.current.find((i) => i.symbol === appSymbol);
      if (!inst || buffersRef.current.has(appSymbol)) return;

      let h4: DerivCandle[] = [];
      let h1: DerivCandle[] = [];
      let m5: DerivCandle[] = [];
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          // Sequential (not a parallel Promise.all): the 70+ symbol boot fires
          // several requests per symbol, and even a small concurrency over a
          // parallel batch blows past the Deriv public app id's rate limit.
          h4 = await client.getCandles(inst.derivSymbol, DERIV_GRANULARITY.H4, H4_COUNT);
          h1 = await client.getCandles(inst.derivSymbol, DERIV_GRANULARITY.H1, H1_COUNT);
          m5 = await client.getCandles(inst.derivSymbol, DERIV_GRANULARITY.M5, M5_COUNT);
          break;
        } catch (reason) {
          const msg = reason instanceof Error ? reason.message : String(reason);
          // Retry transient failures (rate limits, timeouts, socket hiccups);
          // anything else (invalid symbol, unrecognised request) is permanent.
          const retriable = /rate limit|rate_limit|throttl|too many|timed out|unavailable|timeout|socket|closed|network|connection/i.test(
            msg,
          );
          if (!retriable || attempt === 3) throw reason;
          await sleep(900 * (attempt + 1));
        }
      }

      // View-only series (1M / 15M / 1D) — best-effort, never block the live
      // feed, and only fetched when the base feed actually returned candles
      // (avoids throwing requests at symbols that have no history at all).
      const hasBase = h1.length > 0 || h4.length > 0 || m5.length > 0;
      const m1 = hasBase
        ? await fetchBestEffort(inst.derivSymbol, DERIV_GRANULARITY.M1, M1_COUNT)
        : [];
      const m15 = hasBase
        ? await fetchBestEffort(inst.derivSymbol, DERIV_GRANULARITY.M15, M15_COUNT)
        : [];
      const d1 = hasBase
        ? await fetchBestEffort(inst.derivSymbol, DERIV_GRANULARITY.D1, D1_COUNT)
        : [];

      if (!alive) return;
      const candles1 = toCandles(h1);
      const lastClose = candles1[candles1.length - 1]?.c ?? 0;
      buffersRef.current.set(appSymbol, {
        h4: toCandles(h4),
        h1: candles1,
        m5: toCandles(m5),
        m1: toCandles(m1),
        m15: toCandles(m15),
        d1: toCandles(d1),
        lastTick: candles1[candles1.length - 1]?.t ?? 0,
        quote: lastClose,
        bid: lastClose,
        ask: lastClose,
      });
      refreshSymbol(appSymbol);

      unsubs.get(appSymbol)?.();
      unsubs.set(
        appSymbol,
        client.subscribeTicks(inst.derivSymbol, (tick) => pushTick(appSymbol, tick)),
      );
    }

    async function loadStreaming(): Promise<void> {
      let liveCount = 0;
      const failures: string[] = [];
      // A few retry passes: symbols that hit transient rate-limit / socket
      // errors during the cold-start burst get their history reloaded without
      // requiring a manual click on each stuck row.
      for (let pass = 0; pass < 3; pass++) {
        const targets = [...streamingRef.current].filter((symbol) => !buffersRef.current.has(symbol));
        if (targets.length === 0) break;

        await mapPool(
          targets,
          HISTORY_CONCURRENCY,
          async (symbol) => {
            try {
              await streamSymbol(symbol);
              if (buffersRef.current.has(symbol)) liveCount += 1;
            } catch (reason) {
              // No candle history is expected for some instruments — drop it
              // quietly for this session instead of spamming the console or
              // counting it as a feed failure.
              if (isNoDataError(reason)) {
                noData.add(symbol);
                streamingRef.current.delete(symbol);
                return;
              }
              console.warn(`deriv history unavailable (pass ${pass + 1})`, reason);
              failures.push(reason instanceof Error ? reason.message : String(reason));
            }
          },
          HISTORY_PACING_MS,
        );

        if (!alive) return;
        if (targets.every((symbol) => buffersRef.current.has(symbol))) break; // all loaded
        // Let the rate-limit window clear before the next pass.
        if (pass < 2) await sleep(2500);
      }

      if (!alive) return;
      if (liveCount > 0) setError(null);
      else if (failures.length > 0) setError(`Deriv history unavailable: ${failures[0]}`);
      if (alive) setStatus(wsConnected && liveCount > 0 ? "live" : "sim");
    }

    // On-demand streaming for symbols selected after the initial load. Also
    // re-attempts symbols whose first history load failed (they're already in
    // streamingRef but have no buffer yet), so clicking a stuck row retries it.
    streamHandlerRef.current = (appSymbol: string) => {
      const inst = universeRef.current.find((i) => i.symbol === appSymbol);
      if (!inst || buffersRef.current.has(appSymbol) || noData.has(appSymbol)) return;
      streamingRef.current.add(appSymbol);
      void streamSymbol(appSymbol).catch(() => undefined);
    };

    async function init(): Promise<void> {
      try {
        await client.connect();
      } catch (error) {
        console.error("deriv connection failed", error);
        if (alive) {
          setStatus("sim");
          setError(error instanceof Error ? error.message : String(error));
        }
        return;
      }
      if (!alive) return;
      if (token) {
        try {
          await client.authorize(token);
        } catch (error) {
          console.warn("deriv authorize failed", error);
          if (alive) {
            setError(
              `Authorize failed (${error instanceof Error ? error.message : String(error)}) — data will stream without it.`,
            );
          }
        }
      }

      // Discover the full instrument universe (all deriv pairs) over the socket,
      // then stream every one of them — not just the favorites — so the whole
      // watchlist fills in with live prices.
      try {
        const symbols: DerivActiveSymbol[] = await client.getActiveSymbols();
        if (!alive) return;
        const built = buildUniverse(symbols);
        universeRef.current = built;
        setUniverse(built);
        streamingRef.current = new Set(built.map((i) => i.symbol));
        // Seed sim data for the whole universe so every pair shows a chart +
        // price immediately; live history/ticks replace these as they stream in.
        const seeded = buildSimDataFor(built);
        setData((prev) => {
          const next = { ...prev };
          for (const [symbol, item] of Object.entries(seeded)) {
            if (!next[symbol]) next[symbol] = item;
          }
          return next;
        });
      } catch (symbolError) {
        console.warn("deriv active_symbols unavailable, keeping favorites", symbolError);
      }

      await loadStreaming();
    }

    void init();

    return () => {
      alive = false;
      for (const unsubscribe of unsubs.values()) unsubscribe();
      client.close();
      clientRef.current = null;
    };
  }, [token, attempt]);

  // When the token changes (e.g. user edits API key), re-authorize on the
  // existing connection instead of tearing down the entire WebSocket + history.
  useEffect(() => {
    const client = clientRef.current;
    if (!client || !token || token === prevTokenRef.current) {
      prevTokenRef.current = token;
      return;
    }
    prevTokenRef.current = token;
    void client.authorize(token).catch((error) => {
      console.warn("deriv re-authorize failed", error);
      setError(
        `Authorize failed (${error instanceof Error ? error.message : String(error)}) — data will stream without it.`,
      );
    });
  }, [token]);

  return {
    data,
    universe,
    status,
    token,
    hasToken: token !== "",
    saveToken,
    error,
    retry,
    ensureStreamed,
  };
}
