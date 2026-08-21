/**
 * Minimal Deriv API WebSocket client (https://api.deriv.com).
 *
 * Implements just enough of the protocol for the Signal Engine:
 *   - `authorize`      (API token — required for financial instruments such as forex)
 *   - `ticks_history`  (candle history for the 1H / 4H timeframes)
 *   - `ticks`          (live price subscription)
 *   - `ping` / `pong`  (keepalive) plus automatic reconnection with backoff
 *
 * The app_id is public (not a secret); the API token stays in the browser.
 */

export type DerivCandle = {
  epoch: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type DerivTick = {
  symbol: string;
  epoch: number;
  /** Mid price. */
  quote: number;
  /** Best bid (present on live ticks). */
  bid?: number;
  /** Best ask (present on live ticks). */
  ask?: number;
};

export type DerivActiveSymbol = {
  symbol: string;
  displayName: string;
  market: string;
  /** Price digits used for display (e.g. 5 for EUR/USD, 2 for R_75). */
  digits: number;
  isTradingSuspended: boolean;
  isOpen: boolean;
};

export const DERIV_GRANULARITY = {
  M1: 60,
  M5: 300,
  M15: 900,
  H1: 3600,
  H4: 14400,
  D1: 86400,
} as const;

/** App instrument key -> Deriv symbol. */
export const DERIV_SYMBOLS: Record<string, string> = {
  EURUSD: "frxEURUSD",
  GBPUSD: "frxGBPUSD",
  USDJPY: "frxUSDJPY",
  V75: "R_75",
  BOOM500: "BOOM500",
};

/**
 * Financial instruments (forex, stocks, …) normally require the connection to
 * be authorized before market data streams. NOTE: the `api.derivws.com` public
 * endpoint this client connects to happily serves forex history + ticks without
 * a token, so this map is informational only — the app no longer hard-blocks
 * instruments on it. A token is still sent via `authorize` when one is provided
 * (needed for stricter endpoints / other markets).
 */
export const DERIV_REQUIRES_AUTH: Record<string, boolean> = {
  EURUSD: true,
  GBPUSD: true,
  USDJPY: true,
  V75: false,
  BOOM500: false,
};

/**
 * Deriv's public/demo app id used in their docs & examples. Register your own
 * app (https://api.deriv.com) for anything real and pass it via
 * `VITE_DERIV_APP_ID` — you get much higher rate limits.
 */
export const DEFAULT_DERIV_APP_ID = 1089;

export type DerivConnectionStatus = "connecting" | "connected" | "disconnected" | "error";

export type DerivClientOptions = {
  onStatus: (status: DerivConnectionStatus, message?: string) => void;
  onReconnect?: () => void;
};

type PendingRequest = {
  resolve: (message: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type TickListener = (tick: DerivTick) => void;

const REQUEST_TIMEOUT_MS = 15_000;
const PING_INTERVAL_MS = 30_000;
const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class DerivClient {
  private ws: WebSocket | null = null;
  private readonly wsUrl: string;
  private token: string;
  private readonly options: DerivClientOptions;

  private requestSeq = 0;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly tickListeners = new Map<string, Set<TickListener>>();
  private readonly subscriptionIds = new Map<string, string>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private reconnecting = false;
  private closedByUser = false;
  /** Serializes subscription requests so a 70+ symbol reconnect doesn't slam
   *  the server with a burst of `ticks` subscribe messages at once. */
  private subscribeQueue: Promise<void> = Promise.resolve();

  constructor(appId: number, token: string | null, options: DerivClientOptions) {
    this.token = token ?? "";
    this.options = options;
    this.wsUrl = `wss://api.derivws.com/trading/v1/options/ws/public?app_id=${appId}`;
  }

  private get isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /** Opens the socket. Rejects if the connection dies before opening. */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof WebSocket === "undefined") {
        reject(new Error("WebSocket is not available in this environment"));
        return;
      }

      this.closedByUser = false;
      this.options.onStatus("connecting");

      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      let opened = false;

      ws.onopen = () => {
        const wasReconnect = this.reconnecting;
        this.reconnecting = false;
        this.retries = 0;
        opened = true;
        this.startPing();
        this.options.onStatus("connected");
        resolve();
        if (this.token) void this.authorize(this.token).catch(() => undefined);
        this.resubscribeAll();
        if (wasReconnect) this.options.onReconnect?.();
      };

      ws.onmessage = (event) => {
        let msg: unknown;
        try {
          msg = JSON.parse(String(event.data)) as unknown;
        } catch {
          return;
        }
        this.handleMessage(msg);
      };

      ws.onclose = (event) => {
        this.stopPing();
        this.ws = null;
        if (!opened) reject(new Error(`WebSocket closed before opening (code ${event.code})`));
        if (this.closedByUser) return;
        this.options.onStatus("disconnected");
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        if (!opened) this.options.onStatus("error", "WebSocket error");
      };
    });
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPing();
    this.ws?.close();
    this.ws = null;
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error("Deriv client closed"));
    }
    this.pending.clear();
  }

  /** Authorizes the connection with an API token (required for forex). */
  async authorize(token: string): Promise<void> {
    if (!token) return;
    await this.request({ authorize: token });
    this.token = token;
  }

  /**
   * Fetches every currently-tradable market symbol (forex, synthetic indices,
   * etc.). Used to build the instrument universe instead of a hardcoded list.
   *
   * The public v1 endpoint returns `underlying_symbol` / `underlying_symbol_name`
   * / `pip_size` (the classic API used `symbol` / `display_name` /
   * `decimal_places`) — both shapes are handled here so the universe stays
   * populated on either API version.
   */
  async getActiveSymbols(): Promise<DerivActiveSymbol[]> {
    const res = (await this.request({ active_symbols: "full" })) as {
      active_symbols?: unknown;
    };
    if (!Array.isArray(res.active_symbols)) {
      throw new Error("Deriv active_symbols returned no data");
    }
    const out: DerivActiveSymbol[] = [];
    for (const raw of res.active_symbols) {
      if (typeof raw !== "object" || raw === null) continue;
      const r = raw as {
        symbol?: unknown;
        display_name?: unknown;
        underlying_symbol?: unknown;
        underlying_symbol_name?: unknown;
        market?: unknown;
        decimal_places?: unknown;
        pip_size?: unknown;
        is_trading_suspended?: unknown;
        exchange_is_open?: unknown;
      };
      const symbol = typeof r.symbol === "string" ? r.symbol : r.underlying_symbol;
      if (typeof symbol !== "string") continue;
      const name =
        typeof r.display_name === "string"
          ? r.display_name
          : typeof r.underlying_symbol_name === "string"
            ? r.underlying_symbol_name
            : symbol;

      // Digits from `decimal_places` (classic) or pip_size (v1): the number of
      // decimal places in the pip, e.g. 0.00001 -> 5, 0.01 -> 2.
      let digits = 2;
      if (typeof r.decimal_places === "number") digits = r.decimal_places;
      else if (typeof r.decimal_places === "string") digits = Number(r.decimal_places) || 2;
      else if (typeof r.pip_size === "number") {
        const pipStr = String(r.pip_size);
        const frac = pipStr.includes(".") ? pipStr.split(".")[1]! : "";
        digits = frac.replace(/0+$/, "").length || 2;
      }

      out.push({
        symbol,
        displayName: name,
        market: typeof r.market === "string" ? r.market : "",
        digits,
        isTradingSuspended: r.is_trading_suspended === 1 || r.is_trading_suspended === true,
        isOpen: r.exchange_is_open === 1 || r.exchange_is_open === true,
      });
    }
    return out;
  }

  /** Fetches up to `count` most recent candles for `symbol` at the given granularity (seconds). */
  async getCandles(symbol: string, granularity: number, count: number): Promise<DerivCandle[]> {
    const res = (await this.request({
      ticks_history: symbol,
      adjust_start_time: 1,
      count,
      end: "latest",
      granularity,
      style: "candles",
    })) as { candles?: unknown };
    if (!Array.isArray(res.candles)) {
      throw new Error(`Deriv ticks_history returned no candles for ${symbol}`);
    }
    const candles: DerivCandle[] = [];
    for (const raw of res.candles) {
      if (typeof raw !== "object" || raw === null) continue;
      const c = raw as {
        epoch?: unknown;
        open?: unknown;
        high?: unknown;
        low?: unknown;
        close?: unknown;
      };
      if (
        typeof c.epoch === "number" &&
        typeof c.open === "number" &&
        typeof c.high === "number" &&
        typeof c.low === "number" &&
        typeof c.close === "number"
      ) {
        candles.push({ epoch: c.epoch, open: c.open, high: c.high, low: c.low, close: c.close });
      }
    }
    return candles;
  }

  /** Subscribes to live ticks for `symbol`. Returns an unsubscribe function. */
  subscribeTicks(symbol: string, listener: TickListener): () => void {
    const listeners = this.tickListeners.get(symbol) ?? new Set<TickListener>();
    listeners.add(listener);
    this.tickListeners.set(symbol, listeners);
    if (listeners.size === 1) void this.requestSubscribe(symbol);
    return () => {
      const current = this.tickListeners.get(symbol);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.tickListeners.delete(symbol);
        const id = this.subscriptionIds.get(symbol);
        this.subscriptionIds.delete(symbol);
        if (id) this.send({ forget: id });
      }
    };
  }

  private requestSubscribe(symbol: string): void {
    this.subscribeQueue = this.subscribeQueue
      .then(async () => {
        try {
          await this.request({ ticks: symbol, subscribe: 1 });
        } catch (error) {
          console.error(`deriv subscribe failed for ${symbol}`, error);
        }
        await sleep(130);
      })
      .catch(() => undefined);
  }

  private resubscribeAll(): void {
    for (const symbol of this.tickListeners.keys()) void this.requestSubscribe(symbol);
  }

  private request(payload: Record<string, unknown>): Promise<unknown> {
    const reqId = ++this.requestSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error(`Deriv request timed out: ${String(payload)}`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(reqId, { resolve, reject, timer });
      this.send({ ...payload, req_id: reqId });
    });
  }

  private send(payload: Record<string, unknown>): void {
    if (this.isOpen) this.ws?.send(JSON.stringify(payload));
  }

  private handleMessage(msg: unknown): void {
    if (typeof msg !== "object" || msg === null) return;
    const m = msg as {
      msg_type?: unknown;
      req_id?: unknown;
      error?: unknown;
      tick?: unknown;
      ping?: unknown;
      subscription?: unknown;
    };

    // Respond to server-initiated pings immediately. Our own `ping` requests
    // echo back as msg_type "ping" WITH a req_id — those must fall through to
    // the request/response resolver below instead of being treated as a
    // server keepalive (replying `pong` to them just errors).
    if (m.msg_type === "ping" && typeof m.req_id !== "number") {
      this.send({ pong: m.ping });
      return;
    }

    // Real-time ticks and the first message of a `ticks` subscription share
    // the same shape — dispatch to listeners either way.
    if (m.msg_type === "tick" && typeof m.tick === "object" && m.tick !== null) {
      const t = m.tick as {
        symbol?: unknown;
        epoch?: unknown;
        quote?: unknown;
        bid?: unknown;
        ask?: unknown;
      };
      if (
        typeof t.symbol === "string" &&
        typeof t.epoch === "number" &&
        typeof t.quote === "number"
      ) {
        const listeners = this.tickListeners.get(t.symbol);
        if (listeners) {
          const tick: DerivTick = {
            symbol: t.symbol,
            epoch: t.epoch,
            quote: t.quote,
            ...(typeof t.bid === "number" ? { bid: t.bid } : {}),
            ...(typeof t.ask === "number" ? { ask: t.ask } : {}),
          };
          for (const listener of listeners) {
            try {
              listener(tick);
            } catch (error) {
              console.error("deriv tick listener error", error);
            }
          }
        }
        // Some servers send the subscription ack as a tick message without
        // a matching req_id. Capture the subscription id here too.
        if (
          typeof m.subscription === "object" &&
          m.subscription !== null &&
          typeof t.symbol === "string"
        ) {
          const s = m.subscription as { id?: unknown };
          if (typeof s.id === "string") {
            this.subscriptionIds.set(t.symbol, s.id);
          }
        }
      }
    }

    const reqId = typeof m.req_id === "number" ? m.req_id : null;
    if (reqId !== null) {
      const pending = this.pending.get(reqId);
      if (pending) {
        this.pending.delete(reqId);
        clearTimeout(pending.timer);
        if (m.msg_type === "error" && typeof m.error === "object" && m.error !== null) {
          const e = m.error as { code?: unknown; message?: unknown };
          pending.reject(
            new Error(`Deriv error ${String(e.code ?? "")}: ${String(e.message ?? "")}`),
          );
        } else {
          // Subscription ack — remember the subscription id so we can `forget` it.
          if (
            m.msg_type === "tick" &&
            typeof m.subscription === "object" &&
            m.subscription !== null &&
            typeof m.tick === "object" &&
            m.tick !== null
          ) {
            const s = m.subscription as { id?: unknown };
            const t = m.tick as { symbol?: unknown };
            if (typeof s.id === "string" && typeof t.symbol === "string") {
              this.subscriptionIds.set(t.symbol, s.id);
            }
          }
          pending.resolve(m);
        }
      }
    } else if (m.msg_type === "error") {
      // This endpoint replies to the classic `pong` heartbeat with
      // `UnrecognisedRequest` — expected and harmless, so don't spam the
      // console with it. Everything else is a genuine API error.
      const echo = (m as { echo_req?: unknown }).echo_req;
      if (echo && typeof echo === "object" && "pong" in (echo as object)) return;
      console.error("deriv api error", m.error);
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.isOpen) void this.request({ ping: 1 }).catch(() => undefined);
    }, PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    if (this.retries >= 20) {
      console.warn("deriv reconnect giving up after 20 attempts");
      this.onStatus?.("disconnected");
      return;
    }
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** this.retries, RECONNECT_MAX_MS);
    this.retries += 1;
    this.reconnecting = true;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect().catch((error) => console.error("deriv reconnect failed", error));
    }, delay);
  }
}
