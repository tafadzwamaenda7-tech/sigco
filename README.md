# sigco

sigco is a smart-money trading terminal. It streams live candles for forex pairs and
Deriv synthetic indices, runs a market-structure engine (higher-timeframe bias,
premium/discount, order blocks & supply/demand zones, liquidity sweeps, lower-timeframe
confirmation), and draws the result on a chart-first, TradingView/MT5-inspired interface —
candles, order blocks, supply & demand, liquidity, and every signal's entry, stop and target.

Layout: persistent watchlist (left), chart-first main column with a slim instrument/timeframe
toolbar, signal & trade-plan panel (right), and a status bar with the live feed connection
controls. Fully responsive — on narrow screens the chart keeps the viewport and the signal
drawer becomes a bottom sheet.

## Instruments

Support 5 instruments, switchable via the watchlist:

- EUR/USD, GBP/USD, USD/JPY (forex)
- Volatility 75, Boom 500 (Deriv synthetic indices)

The watchlist groups them under **Forex** / **Synthetic indices** headers, supports pinning favorites to the top, shows a `●` live indicator per row, and renders each row's sparkline plus live price and day change.

## Data layer (start with mock data)

Generate realistic OHLC candle data client-side (no backend needed yet):

- 4H candles (~300-350 candles) built from alternating "impulse" and "pullback" legs (impulse legs ~6-12 candles strongly trending, pullback legs ~3-6 candles moving the opposite way at ~55% the magnitude), grouped into macro trend regimes that flip direction every ~45-80 candles. This produces realistic higher-high/higher-low or lower-high/lower-low sequences, not pure random noise.
- 1H candles derived by subdividing each 4H candle into 4 sub-candles that interpolate from its open to its close with small added noise, so 1H stays consistent with its parent 4H candle.
- Use a seeded PRNG (e.g. mulberry32 keyed off the instrument symbol) so each instrument's data is stable across reloads, not different every refresh.
- Each instrument needs its own base price, volatility, and trend-strength parameters tuned to realistic scale (e.g. EURUSD base ~1.085 with tiny decimal moves, Volatility 75 base ~250000 with large point moves).

## Signal engine (the core logic — must run causally, no lookahead)

1. **Swing detection**: fractal method — a candle is a swing high if its high is greater than the 2 candles on either side (swing low = symmetric on lows). A swing is only "confirmed" once those following candles exist (causal lag of k candles).
2. **4H structure/bias**: using the last 2 confirmed swing highs and last 2 confirmed swing lows — bullish if both are rising, bearish if both are falling, otherwise "range" (and range instruments are skipped for signals).
3. **Zone formation**: whenever 4H price closes beyond the most recent confirmed swing high (in a bullish trend) or swing low (in a bearish trend) — that's a break of structure. Mark the last opposite-colored candle before that break as a demand zone (bullish) or supply zone (bearish).
4. **Premium/discount filter**: compute the midpoint between the most recent confirmed swing high and low. Only allow long setups when price is below the midpoint (discount), only allow short setups above it (premium).
5. **Zone tap**: a signal can only be considered when current price actually trades back into an unmitigated zone matching the bias direction.
6. **Liquidity sweep**: within a lookback window of ~10 1H candles, a wick must pierce a recent 1H swing high/low (the "liquidity") before price reclaims the zone.
7. **1H change of character (CHoCH)**: after a sweep, queue the setup as "pending" and wait (up to ~20 candles) for 1H to close back beyond its own recent swing point in the bias direction — that's the confirmation trigger.
8. **Risk:reward filter**: compute reward (target = the 4H swing extreme the trend is pushing toward) vs risk (stop = the sweep extreme). Discard any setup with risk:reward below 1.3:1.
9. Only fire one signal per zone (mark it "mitigated" once used) so the same setup doesn't repeat.
10. Each fired signal should store: direction (BUY/SELL), timestamp, entry price, stop price, target price, risk:reward ratio, and a plain-English list of which rule conditions were satisfied (e.g. "4H structure: bullish", "Price traded into discount of active range", "Liquidity swept at 1.07631", "1H change of character confirmed reversal", "Risk:reward 2.4:1").

Important: it's normal and expected for some instruments to have zero active signals at a given time — don't force every instrument to always show a signal, that would misrepresent how the strategy works.

## UI / Design direction

Dark, functional "trading desk" aesthetic — not a generic AI-template look. Near-black background (not pure black) with very subtle radial color bleed (a hint of teal top-left, a hint of red top-right). Panels in a slightly lighter charcoal with hairline borders. Monospace font (e.g. JetBrains Mono) for all numbers/prices/timestamps; a clean geometric sans (e.g. Manrope) for headings and labels. Bullish/buy color: a muted teal-green. Bearish/sell color: a muted red. Liquidity levels/highlights: a muted gold. Avoid pure neon or cliché "AI slop" accent colors.

Layout (chart-first, MT5/TradingView-inspired):

- Top bar: the `sigco.` brand mark, a `⌘K` command palette trigger, watchlist / signals-panel toggles, keyboard-shortcuts help, theme toggle, a settings popover (theme, notifications, EMA overlays, default risk), and a live feed pill (`Live` / `Connecting` / `Simulated`). No price here — the quote lives in the chart toolbar.
- Chart toolbar (desktop): instrument symbol + human label + 4H bias chip on the left, a `1M / 5M / 15M / 1H / 4H / 1D` timeframe segmented control in the middle, and the live price (with up/down flash on ticks), day change, bid/ask, and `ZONES` / `SIGNALS` engine counts on the right.
- Main content: three columns — persistent watchlist (left, toggleable with `W`), the chart-first main column, and the signal panel (right, toggleable with `P`).
- Chart panel: a candlestick chart (SVG, custom-drawn, not a generic charting library) showing the last ~130 candles of the active timeframe, with:
  - Colored candle bodies/wicks (bull/bear), plus optional EMA overlays
  - Semi-transparent rectangles overlaying active demand/supply zones, labeled `DEMAND` / `SUPPLY`, and order blocks labeled `OB · DEMAND` / `OB · SUPPLY` (zones fade once mitigated/invalidated)
  - Dashed gold horizontal lines marking current liquidity levels (recent swing highs/lows) and a dashed neutral line marking the equilibrium (premium/discount midpoint)
  - Entry / stop / target horizontal lines with right-edge pills, and a `PROFIT` / `LOSS` risk band on the opposing side of entry
  - An active-signal card at the bottom-left (direction, entry, stop, target, risk:reward) whenever the engine is holding a live signal
  - Y-axis price labels formatted to the instrument's correct decimal precision
- Right panel: tabbed `PLAN / SIGNALS / POSITIONS / FEED / STATS / RULES` — the plan shows the active signal's risk/size/management (or "No active signal on this instrument yet"), signals lists every fired signal with the matched-rule reasons, and rules enumerates the engine rules.
- Status bar: live-feed connection controls and the prototype disclaimer (simulated/sim-fallback data, no predictive value, does not place trades).

## Behavior

- Clicking an instrument row switches all panels (chart, plan, signals) to that instrument's data instantly, client-side.
- Data streams live over WebSocket (see below) and the engine re-runs on a 1-second cadence; any instrument that can't reach the API quietly falls back to the seeded simulated series and is tagged `sim` in the watchlist.
- Fully responsive: on narrow screens the watchlist becomes a horizontal strip, a slim instrument bar (price + timeframe + stats) sits between it and the chart, the chart keeps the viewport, and the right panel becomes a bottom sheet with a drag handle.

## Live Deriv data

Every instrument streams real candles straight from the Deriv API over a WebSocket as soon as the page loads — including forex (EUR/USD, GBP/USD, USD/JPY) and the synthetic indices (Volatility 75, Boom 500). The `api.derivws.com` public endpoint serves forex history and ticks even without a token, so there is no setup at all. If an instrument ever can't reach the API it quietly falls back to the simulated series and is tagged `sim` in the watchlist.

If you want the connection `authorize`d (required on stricter endpoints or for other market types), paste an **API token** with the "Read" scope into the _API token_ field in the status bar — it is stored in `localStorage` and never leaves the browser. The same token can be pre-seeded with `VITE_DERIV_TOKEN` in `.env`.

Optionally register your own app at https://api.deriv.com and set `VITE_DERIV_APP_ID` in `.env` (defaults to Deriv's public demo id `1089`).

Implementation: the browser opens `wss://api.derivws.com/trading/v1/options/ws/public` and uses `ticks_history` (H1 + H4), one `ticks` subscription per instrument, `authorize` when a token is present, `ping` keepalive and automatic reconnect with backoff. History is buffered and re-aligned into the engine's `h1[b * 4 + s]` shape (the server caps history at 1000 candles, so the 4H window is trimmed to stay dense), then re-run on a 1-second cadence. All of this lives in `src/lib/deriv.ts` and `src/lib/live-data.ts`.

A couple of things worth knowing about handing this to Lovable specifically: it'll rebuild the logic itself from this description rather than copying code, so the exact numbers (which candles get zones, when signals fire) may come out slightly differently than what you saw here — the rules are the same, but two independent implementations of "pick the last counter-trend candle before a break" can diverge on edge cases. If you want an exact match instead of a reimplementation, it's usually more reliable to just upload the HTML file itself and ask Lovable to port it, rather than regenerate from a prompt.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/baf6c66c-a07f-44ca-aeae-92ae5ac40d45).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
