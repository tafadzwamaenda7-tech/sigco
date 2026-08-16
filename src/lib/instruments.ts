/**
 * Builds the instrument universe for the Signal Engine.
 *
 * The engine used to work off a hardcoded 5-symbol list. Now the universe is
 * discovered live from Deriv's `active_symbols` response (every forex pair +
 * synthetic index), with a few hand-picked favorites pinned to the top for the
 * initial sim seed and immediate streaming.
 */

import { INSTRUMENTS, type Instrument } from "@/lib/signal-engine";
import type { DerivActiveSymbol } from "@/lib/deriv";

const FAVORITES = INSTRUMENTS;

/** App symbol key for a Deriv symbol. */
function appKey(derivSymbol: string, market: string): string {
  if (market === "forex" && derivSymbol.startsWith("frx")) return derivSymbol.slice(3);
  return derivSymbol;
}

/** Human label: "EUR/USD", "Volatility 75 Index". */
function labelFor(displayName: string, market: string, symbol: string): string {
  if (market === "forex") return symbol.replace("frx", "").replace(/(.{3})(.*)/, "$1/$2");
  return displayName;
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
    if (market !== "forex" && market !== "synthetic_index") continue;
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
    byDeriv.set(s.symbol, {
      symbol: key,
      label: labelFor(s.displayName, market, key),
      category: market === "forex" ? "FX" : "SYN",
      derivSymbol: s.symbol,
      // Sim-only params — unused once live data lands; neutral placeholder.
      base: 0,
      vol: 0,
      trend: 0,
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
