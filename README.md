# Signal Genesis

please the design has to be like a senior developer and app store level and no ai blend design and no ai sloth Here's a prompt you can paste directly into Lovable. It describes the full app — data layer, signal logic, and UI — in enough detail for it to build something close to what you just saw.

Build a "Signal Engine" web app — a live-style trading dashboard that generates buy/sell signals for forex pairs and Deriv synthetic indices using a smart-money / market-structure strategy (higher-timeframe bias, premium/discount, supply & demand zones, liquidity sweeps, lower-timeframe confirmation).

## Instruments
Support 5 instruments, switchable via tabs:
- EUR/USD, GBP/USD, USD/JPY (forex)
- Volatility 75, Boom 500 (Deriv synthetic indices)
Tag each tab with its category (FX / SYN) and show a small badge with the count of currently active signals for that instrument.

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

Layout:
- Header: small pulsing "live" indicator, title "Signal Engine", one-line description, and a small metadata block (bias timeframe = 4H, entry timeframe = 1H).
- Instrument tabs row below the header.
- Main content: two-column grid (chart panel ~70% width, sidebar ~30%).
- Chart panel: a candlestick chart (SVG, custom-drawn, not a generic charting library) showing the last ~130 1H candles, with:
  - Colored candle bodies/wicks (bull/bear)
  - Semi-transparent dashed rectangles overlaying active demand/supply zones, labeled "DEMAND"/"SUPPLY" (and "· tapped" once mitigated)
  - Dashed gold horizontal lines marking current liquidity levels (recent swing highs/lows)
  - A dashed neutral line marking the equilibrium (premium/discount midpoint)
  - Small triangle markers (▲ buy / ▼ sell) at the candle where each signal fired
  - Y-axis price labels formatted to the instrument's correct decimal precision
- A "bias strip" above the chart showing chips for: current 4H bias (bullish/bearish/range, color-coded), number of zones tracked, number of active signals, and the current equilibrium price.
- A legend row below the chart explaining each visual element.
- Sidebar: a "Live signals" section showing a card per fired signal (direction, timestamp, entry/stop/target in a 3-column row, and the bulleted list of matched reasons, with a colored left-edge accent per direction) — plus a "Rule set" section listing the 6 rules above as a clean numbered list.
- Footer disclaimer: clearly state this is a prototype using simulated data, not connected to any live market feed, carries no predictive value, and does not place trades — it's a signal layer only. Recommend connecting to a real data source, backtesting, and paper-trading before using it with real money.

## Behavior
- Clicking an instrument tab switches all panels (bias strip, chart, signal list) to that instrument's data instantly, client-side.
- Everything computes once on load per instrument (deterministic mock data + engine run), no need for real-time updates yet — this is a prototype to validate the rules visually.

Keep it a single cohesive page, fully responsive down to mobile (stack the two-column grid into one column on narrow screens).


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
