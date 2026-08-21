import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { INSTRUMENTS, type EngineResult, type Signal } from "@/lib/signal-engine";
import { useLiveInstruments, type LiveInstrumentData } from "@/lib/live-data";
import { useTerminalSettings, useFavorites, type TerminalSettings } from "@/lib/terminal-settings";
import { useSignalToasts } from "@/lib/use-signal-toasts";
import { TopBar } from "@/components/terminal/TopBar";
import { Watchlist, WatchlistStrip } from "@/components/terminal/Watchlist";
import { ChartToolbar } from "@/components/terminal/ChartToolbar";
import { MobileInstrumentBar } from "@/components/terminal/MobileInstrumentBar";
import CandlestickChart, { type Timeframe } from "@/components/terminal/CandlestickChart";
import { PanelsDrawer } from "@/components/terminal/PanelsDrawer";
import { SignalStrip } from "@/components/terminal/SignalStrip";
import { SignalPanel } from "@/components/terminal/SignalPanel";
import { CommandPalette } from "@/components/terminal/CommandPalette";
import { KeyboardHelp } from "@/components/terminal/KeyboardHelp";
import { StatusBar } from "@/components/terminal/StatusBar";
import { Triangle } from "@/components/terminal/primitives";

type TerminalCtx = {
  active: string;
  selectInstrument: (symbol: string) => void;
  theme: "light" | "dark";
  status: "connecting" | "live" | "sim";
  universe: import("@/lib/signal-engine").Instrument[];
  data: Record<string, LiveInstrumentData>;
};

const TerminalContext = createContext<TerminalCtx | null>(null);

export function useTerminalContext() {
  return useContext(TerminalContext);
}

function useDesktop() {
  const [desktop, setDesktop] = useState(true);
  useLayoutEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setDesktop(window.innerWidth >= 1024);
    setDesktop(window.innerWidth >= 1024);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function useKeyboardShortcuts({
  selectInstrument,
  updateSettings,
  theme,
  setCommandOpen,
  setShortcutsOpen,
  setLeftOpen,
  setRightOpen,
  searchRef,
}: {
  selectInstrument: (symbol: string) => void;
  updateSettings: (patch: Partial<TerminalSettings>) => void;
  theme: "light" | "dark";
  setCommandOpen: (v: boolean) => void;
  setShortcutsOpen: (v: boolean) => void;
  setLeftOpen: (fn: (o: boolean) => boolean) => void;
  setRightOpen: (fn: (o: boolean) => boolean) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const inField =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;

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
        setLeftOpen(() => true);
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
  }, [selectInstrument, updateSettings, theme, setCommandOpen, setShortcutsOpen, setLeftOpen, setRightOpen, searchRef]);
}

const SERIES_MAP: Record<Timeframe, (d: LiveInstrumentData) => import("@/lib/signal-engine").Candle[]> = {
  "1H": (d) => d.h1,
  "5M": (d) => (d.m5.length > 0 ? d.m5 : d.h1),
  "1M": (d) => (d.m1.length > 0 ? d.m1 : d.h1),
  "15M": (d) => (d.m15.length > 0 ? d.m15 : d.h1),
  "1D": (d) => (d.d1.length > 0 ? d.d1 : d.h4),
  "4H": (d) => d.h4,
};

const EMPTY_RESULT: EngineResult = {
  bias: "range",
  zones: [],
  signals: [],
  equilibrium: null,
  liquidity: [],
  daily: null,
  session: "asia",
  fvgs: [],
  orderBlocks: [],
  divergence: null,
  structureEvents: [],
  crtSignals: [],
  eqLiquidity: [],
  pendingSignals: [],
  tfSignals: [],
  tfTrends: {
    "1M": { bias: "range", state: "ranging" },
    "5M": { bias: "range", state: "ranging" },
    "15M": { bias: "range", state: "ranging" },
    "1H": { bias: "range", state: "ranging" },
    "4H": { bias: "range", state: "ranging" },
    "1D": { bias: "range", state: "ranging" },
  },
};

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
    <div className="flex items-start gap-3 border-b border-destructive/20 bg-destructive/5 px-4 py-2.5">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-destructive/10">
        <Triangle dir="down" color="var(--destructive)" size={7} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-destructive">
          Feed unavailable
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{error}</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground/60">
          Simulated candles shown while offline. Confirm the browser can reach wss://api.derivws.com
          — corporate proxies, VPNs and strict firewalls can block it — then retry.
        </p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-destructive transition-colors hover:bg-destructive/20"
      >
        Retry
      </button>
    </div>
  );
}

export function Terminal() {
  const { data, universe, status, error, retry, ensureStreamed } =
    useLiveInstruments();
  const [settings, setSettings] = useTerminalSettings();
  const { favorites, toggleFavorite } = useFavorites();
  const [active, setActive] = useState(INSTRUMENTS[0]!.symbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(settings.defaultTimeframe);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [selectedSignal, setSelectedSignal] = useState<Signal | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const isDesktop = useDesktop();

  const { theme, notifications, defaultRisk } = settings;

  const updateSettings = useCallback(
    (patch: Partial<TerminalSettings>) => setSettings((prev) => ({ ...prev, ...patch })),
    [setSettings],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useSignalToasts(data, notifications);

  const selectInstrument = useCallback(
    (symbol: string) => {
      ensureStreamed(symbol);
      setActive(symbol);
    },
    [ensureStreamed],
  );

  useKeyboardShortcuts({
    selectInstrument,
    updateSettings,
    theme,
    setCommandOpen,
    setShortcutsOpen,
    setLeftOpen,
    setRightOpen,
    searchRef,
  });

  const activeInst = universe.find((i) => i.symbol === active) ?? INSTRUMENTS[0]!;
  const current = data[active] ?? makePending(activeInst);
  const { inst, result, quote, bid, ask } = current;
  const liveCount = Object.values(data).filter((d) => d.feed === "live").length;
  const series = SERIES_MAP[timeframe](current);
  const latestSignal = result.signals[result.signals.length - 1] ?? null;

  const ctxValue: TerminalCtx = { active, selectInstrument, theme, status, universe, data };

  return (
    <TerminalContext.Provider value={ctxValue}>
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

      {isDesktop ? (
        <div className="min-h-0 flex-1 lg:flex">
          {leftOpen && (
            <div className="w-72 shrink-0 border-r border-border bg-panel">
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
            <div className="min-h-0 flex-1 p-2 lg:p-3">
              <CandlestickChart
                candles={series}
                result={result}
                inst={inst}
                livePrice={current.feed === "live" ? quote : 0}
                timeframe={timeframe}
                selectedSignal={selectedSignal}
                onSelectSignal={setSelectedSignal}
              />
            </div>
          </main>

          {rightOpen && (
            <div className="w-80 shrink-0 border-l border-border bg-panel">
              <PanelsDrawer
                inst={inst}
                signal={latestSignal}
                result={result}
                data={data}
                candles={series}
                defaultRisk={defaultRisk}
                onSelect={selectInstrument}
                onSelectSignal={setSelectedSignal}
                className="h-full"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <WatchlistStrip
            universe={universe}
            data={data}
            active={active}
            onSelect={selectInstrument}
          />
          <MobileInstrumentBar
            inst={inst}
            data={current}
            quote={quote}
            timeframe={timeframe}
            onTimeframe={setTimeframe}
          />
          <div className="min-h-0 flex-1 p-2">
            <CandlestickChart
              candles={series}
              result={result}
              inst={inst}
              livePrice={current.feed === "live" ? quote : 0}
              timeframe={timeframe}
              selectedSignal={selectedSignal}
              onSelectSignal={setSelectedSignal}
            />
          </div>
          <SignalStrip
            signal={latestSignal}
            inst={inst}
            result={result}
            onTap={() => setPanelOpen(true)}
          />
        </div>
      )}

      <SignalPanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        inst={inst}
        signal={latestSignal}
        result={result}
        data={data}
        candles={series}
        defaultRisk={defaultRisk}
        onSelect={selectInstrument}
      />

      <StatusBar
        status={status}
        liveCount={liveCount}
        total={universe.length}
        error={error}
        retry={retry}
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
    </TerminalContext.Provider>
  );
}
