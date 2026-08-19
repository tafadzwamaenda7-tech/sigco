/**
 * Builds the instrument universe for the Signal Engine.
 *
 * The engine used to work off a hardcoded 5-symbol list. Now the universe is
 * discovered live from Deriv's `active_symbols` response (every forex pair +
 * synthetic index), with a few hand-picked favorites pinned to the top for the
 * initial sim seed and immediate streaming.
 *
 * Non-favorite instruments get reasonable sim parameters derived from their
 * category so they can render synthetic charts and generate signals even before
 * live data arrives.
 */

import { INSTRUMENTS, type Instrument } from "@/lib/signal-engine";
import type { DerivActiveSymbol } from "@/lib/deriv";

const FAVORITES = INSTRUMENTS;

/** App symbol key for a Deriv symbol. */
function appKey(derivSymbol: string, market: string): string {
  if (market === "forex" && derivSymbol.startsWith("frx")) return derivSymbol.slice(3);
  if (market === "commodities" && derivSymbol.startsWith("frx")) return derivSymbol.slice(3);
  return derivSymbol;
}

/** Human label: "EUR/USD", "Gold", "Volatility 75 Index". */
function labelFor(displayName: string, market: string, symbol: string): string {
  if (market === "forex") return symbol.replace("frx", "").replace(/(.{3})(.*)/, "$1/$2");
  if (market === "commodities") return displayName;
  return displayName;
}

/**
 * Derives sim-mode base/vol/trend for a non-favorite instrument from its
 * category, digits, and Deriv symbol name. These are used by `build4H` /
 * `build1H` to generate plausible synthetic candles — the values don't need
 * to be exact, just realistic enough that swings, zones and signals form.
 */
function deriveSimParams(
  market: string,
  digits: number,
  derivSymbol: string,
): { base: number; vol: number; trend: number } {
  const isJPY = derivSymbol.includes("JPY");
  const isGold = /XAU/i.test(derivSymbol);
  const isSynthetic = market === "synthetic_index";

  if (isSynthetic) {
    // Synthetic indices — Deriv volatility-style products
    const num = derivSymbol.replace(/\D/g, "");
    const size = Number(num) || 75;
    // Larger index numbers → higher base, scale vol proportionally
    const base = size > 200 ? size * 100 : size > 50 ? size * 1000 : 50000;
    const vol = base * 0.0035 + (size > 100 ? 200 : 0);
    const trend = 0.9 + (size % 7) * 0.05;
    return { base, vol, trend: Math.min(trend, 1.4) };
  }

  if (isGold) {
    return { base: 2350 + Math.random() * 80, vol: 10, trend: 1.0 };
  }

  if (isJPY) {
    // JPY pairs: 100-160 range
    return { base: 110 + Math.random() * 50, vol: 0.12 + Math.random() * 0.12, trend: 0.85 + Math.random() * 0.3 };
  }

  // Standard FX pair
  const base = digits === 3 ? 100 + Math.random() * 80 : 0.6 + Math.random() * 1.0;
  const vol = digits === 3 ? 0.08 + Math.random() * 0.14 : 0.0006 + Math.random() * 0.0014;
  return { base, vol, trend: 0.8 + Math.random() * 0.4 };
}

/**
 * Converts the Deriv `active_symbols` payload into app instruments.
 * Filters to tradable forex + synthetic indices (the pairs the signal engine
 * understands) and keeps favorites pinned first, deduplicated by deriv symbol.
 */
export function buildUniverse(activeSymbols: DerivActiveSymbol[]): Instrument[] {
  const byDeriv = new Map<string, Instrument>();

  // Clone the favorites so refreshing digits/labels below never mutates the
  // shared INSTRUMENTS singletons.
  for (const fav of FAVORITES) {
    byDeriv.set(fav.derivSymbol, { ...fav });
  }

  for (const s of activeSymbols) {
    const market = s.market;
    if (market !== "forex" && market !== "synthetic_index" && market !== "commodities") continue;
    if (s.isTradingSuspended) continue;
    const key = appKey(s.symbol, market);
    if (!key || key.length > 16) continue;
    if (byDeriv.has(s.symbol)) {
      // Keep the favorite but refresh digits + display name from the API so
      // the pinned rows match the Deriv platform exactly.
      const fav = byDeriv.get(s.symbol)!;
      if (fav.digits === 2 && s.digits !== 2) fav.digits = s.digits;
      fav.label = s.displayName;
      continue;
    }
    const sim = deriveSimParams(market, s.digits, s.symbol);
    byDeriv.set(s.symbol, {
      symbol: key,
      label: labelFor(s.displayName, market, key),
      category: market === "forex" || market === "commodities" ? "FX" : "SYN",
      derivSymbol: s.symbol,
      base: sim.base,
      vol: sim.vol,
      trend: sim.trend,
      digits: s.digits,
      pip: market === "forex" ? (s.digits === 3 ? 0.01 : 0.0001) : 0,
      usdPerPip: market === "forex" ? 1 : 0,
      usdPerPoint: market === "synthetic_index" ? 0.1 : 0,
    });
  }

  const favorites: Instrument[] = [];
  const rest: Instrument[] = [];
  for (const inst of byDeriv.values()) {
    if (inst.trend > 0) favorites.push(inst);
    else rest.push(inst);
  }
  return [...favorites, ...rest.sort((a, b) => a.label.localeCompare(b.label))];
}
