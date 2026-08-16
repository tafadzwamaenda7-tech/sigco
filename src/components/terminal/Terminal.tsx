import { useCallback, useEffect, useRef, useState } from "react";
import { INSTRUMENTS, type EngineResult } from "@/lib/signal-engine";
import { useLiveInstruments, type LiveInstrumentData } from "@/lib/live-data";
import { useTerminalSettings, useFavorites, type TerminalSettings } from "@/lib/terminal-settings";
import { useSignalToasts } from "@/lib/use-signal-toasts";
import { TopBar } from "@/components/terminal/TopBar";
import { Watchlist, WatchlistStrip } from "@/components/terminal/Watchlist";
import { ChartToolbar } from "@/components/terminal/ChartToolbar";
import { MobileInstrumentBar } from "@/components/terminal/MobileInstrumentBar";
import CandlestickChart, { type Timeframe } from "@/components/terminal/CandlestickChart";
import { PanelsDrawer } from "@/components/terminal/PanelsDrawer";
import { CommandPalette } from "@/components/terminal/CommandPalette";
import { KeyboardHelp } from "@/components/terminal/KeyboardHelp";
import { StatusBar } from "@/components/terminal/StatusBar";
import { BEAR, Triangle } from "@/components/terminal/primitives";

const EMPTY_RESULT: EngineResult = {
  bias: "range",
  zones: [],
  signals: [],
  equilibrium: null,
  liquidity: [],
  daily: null,
  session: "asia",
};

/** Placeholder instrument view while its live history is still loading. */
function makePending(inst: (typeof INSTRUMENTS)[number]): LiveInstrumentData {
  return {
    inst,
    h4: [],
    h1: [],
    m5: [],
    m1: [],
    m15: [],
    d1: [],
    result: EMPTY_RESULT,
    feed: "sim",
    quote: 0,
    bid: 0,
    ask: 0,
    lastTick: 0,
  };
}

function ErrorBanner({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-3 border-b border-hairline bg-panel px-4 py-2">
      <span
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
        style={{ background: `color-mix(in srgb, ${BEAR} 10%, transparent)` }}
      >
        <Triangle dir="down" color="var(--bear)" size={7} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-foreground">
          Feed unavailable
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{error}</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground/80">
          Simulated candles shown while offline. Confirm the browser can reach wss://api.derivws.com
          — corporate proxies, VPNs and strict firewalls can block it — then retry.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 rounded-md border border-hairline bg-raised px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground transition-colors hover:border-foreground/40"
      >
        Retry
      </button>
    </div>
  );
}

export function Terminal() {
  const { data, universe, status, hasToken, saveToken, error, retry, ensureStreamed } =
    useLiveInstruments();
  const [settings, setSettings] = useTerminalSettings();
  const { favorites, toggleFavorite } = useFavorites();
  const [active, setActive] = useState(INSTRUMENTS[0]!.symbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(settings.defaultTimeframe);
  const [tokenDraft, setTokenDraft] = useState("");
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const { theme, notifications, showEmas, defaultRisk } = settings;

  const updateSettings = useCallback(
    (patch: Partial<TerminalSettings>) => setSettings((prev) => ({ ...prev, ...patch })),
    [setSettings],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useSignalToasts(data, notifications);

  /** Selects an instrument and kicks off its live stream if it hasn't started yet. */
  const selectInstrument = useCallback(
    (symbol: string) => {
      ensureStreamed(symbol);
      setActive(symbol);
    },
    [ensureStreamed],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const inField =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

      // Global: ⌘K / Ctrl+K opens the palette from anywhere.
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen(true);
        return;
      }

      if (inField) {
        if (e.key === "Escape") target.blur();
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === "/") {
        e.preventDefault();
        setLeftOpen(true);
        // Watchlist needs a frame to mount before the input can take focus.
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (e.key === "t" || e.key === "T") {
        updateSettings({ theme: theme === "light" ? "dark" : "light" });
      } else if (e.key === "p" || e.key === "P") {
        setRightOpen((o) => !o);
      } else if (e.key === "w" || e.key === "W") {
        setLeftOpen((o) => !o);
      } else if (/^[1-5]$/.test(e.key)) {
        const inst = INSTRUMENTS[Number(e.key) - 1];
        if (inst) selectInstrument(inst.symbol);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectInstrument, updateSettings, theme]);

  const activeInst = universe.find((i) => i.symbol === active) ?? INSTRUMENTS[0]!;
  const current = data[active] ?? makePending(activeInst);
  const { inst, h1, h4, m5, m1, m15, d1, result, quote, bid, ask } = current;
  const liveCount = Object.values(data).filter((d) => d.feed === "live").length;
  // New view-only timeframes fall back to a populated series (h1 / h4) when
  // their live history hasn't arrived yet (sim mode / still streaming), so the
  // chart never goes empty.
  const series =
    timeframe === "1H"
      ? h1
      : timeframe === "5M"
        ? m5.length > 0
          ? m5
          : h1
        : timeframe === "1M"
          ? m1.length > 0
            ? m1
            : h1
          : timeframe === "15M"
            ? m15.length > 0
              ? m15
              : h1
            : timeframe === "1D"
              ? d1.length > 0
                ? d1
                : h4
              : h4;
  const latestSignal = result.signals[result.signals.length - 1] ?? null;

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <TopBar
        status={status}
        theme={theme}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        settings={settings}
        onSettingsChange={updateSettings}
        onToggleLeft={() => setLeftOpen((o) => !o)}
        onToggleRight={() => setRightOpen((o) => !o)}
        onOpenCommand={() => setCommandOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {error && <ErrorBanner error={error} onRetry={retry} />}

      {/* Desktop: chart-first. Side drawers push in from the edges when toggled. */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        {leftOpen && (
          <div className="w-72 shrink-0 border-r border-hairline bg-panel">
            <Watchlist
              universe={universe}
              data={data}
              active={active}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              onSelect={selectInstrument}
              searchRef={searchRef}
            />
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col">
          <ChartToolbar
            inst={inst}
            data={current}
            quote={quote}
            bid={bid}
            ask={ask}
            timeframe={timeframe}
            onTimeframe={setTimeframe}
          />
          <div className="min-h-0 flex-1 bg-background p-2 lg:p-3">
            <CandlestickChart
              candles={series}
              result={result}
              inst={inst}
              livePrice={quote}
              timeframe={timeframe}
              showEmas={showEmas}
            />
          </div>
        </main>

        {rightOpen && (
          <div className="w-80 shrink-0 border-l border-hairline bg-panel2">
            <PanelsDrawer
              inst={inst}
              signal={latestSignal}
              result={result}
              data={data}
              defaultRisk={defaultRisk}
              onSelect={selectInstrument}
              className="h-full"
            />
          </div>
        )}
      </div>

      {/* Mobile / narrow: chart fills the whole width; the signal drawer is a
          floating bottom sheet over the chart. */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:hidden">
        <WatchlistStrip
          universe={universe}
          data={data}
          active={active}
          onSelect={selectInstrument}
        />
        <main className="flex min-h-0 flex-1 flex-col">
          <MobileInstrumentBar
            inst={inst}
            data={current}
            quote={quote}
            timeframe={timeframe}
            onTimeframe={setTimeframe}
          />
          <div className="relative min-h-0 flex-1 bg-background p-2">
            <CandlestickChart
              candles={series}
              result={result}
              inst={inst}
              livePrice={quote}
              timeframe={timeframe}
              showEmas={showEmas}
            />
            <PanelsDrawer
              inst={inst}
              signal={latestSignal}
              result={result}
              data={data}
              defaultRisk={defaultRisk}
              onSelect={selectInstrument}
              sheet
              className="absolute inset-x-0 bottom-0 z-20 max-h-[92%] overflow-hidden rounded-t-xl border-t border-hairline bg-panel shadow-[0_-10px_30px_oklch(0_0_0/12%)]"
            />
          </div>
        </main>
      </div>

      <StatusBar
        status={status}
        liveCount={liveCount}
        total={universe.length}
        error={error}
        retry={retry}
        hasToken={hasToken}
        tokenDraft={tokenDraft}
        setTokenDraft={setTokenDraft}
        saveToken={saveToken}
      />

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        universe={universe}
        active={active}
        onSelectInstrument={selectInstrument}
        timeframe={timeframe}
        onTimeframe={setTimeframe}
        theme={theme}
        onTheme={(t) => updateSettings({ theme: t })}
        settings={settings}
        onSettingsChange={updateSettings}
        onToggleLeft={() => setLeftOpen((o) => !o)}
        onToggleRight={() => setRightOpen((o) => !o)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <KeyboardHelp open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
