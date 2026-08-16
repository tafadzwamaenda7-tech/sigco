import { usePersistentState } from "@/lib/hooks";

export type TerminalSettings = {
  theme: "light" | "dark";
  defaultTimeframe: "1M" | "5M" | "15M" | "1H" | "4H" | "1D";
  defaultRisk: number;
  notifications: boolean;
  showEmas: boolean;
};

export const DEFAULT_SETTINGS: TerminalSettings = {
  theme: "dark",
  defaultTimeframe: "1H",
  defaultRisk: 50,
  notifications: true,
  showEmas: true,
};

export function useTerminalSettings() {
  return usePersistentState<TerminalSettings>("settings", DEFAULT_SETTINGS);
}

/** Pinned favorites (app symbols), newest pin last. */
export function useFavorites() {
  const [favorites, setFavorites] = usePersistentState<string[]>("favorites", []);
  const toggleFavorite = (symbol: string) => {
    setFavorites((prev) =>
      prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol],
    );
  };
  return { favorites, toggleFavorite } as const;
}
