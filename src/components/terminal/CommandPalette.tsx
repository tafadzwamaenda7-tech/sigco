import { useEffect } from "react";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { Moon, Search, Sun } from "lucide-react";
import { type Instrument } from "@/lib/signal-engine";
import type { TerminalSettings } from "@/lib/terminal-settings";
import { type Timeframe } from "@/components/terminal/CandlestickChart";

export function CommandPalette({
  open,
  onOpenChange,
  universe,
  active,
  onSelectInstrument,
  timeframe,
  onTimeframe,
  theme,
  onTheme,
  settings,
  onSettingsChange,
  onToggleLeft,
  onToggleRight,
  onOpenShortcuts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  universe: Instrument[];
  active: string;
  onSelectInstrument: (symbol: string) => void;
  timeframe: Timeframe;
  onTimeframe: (tf: Timeframe) => void;
  theme: "light" | "dark";
  onTheme: (t: "light" | "dark") => void;
  settings: TerminalSettings;
  onSettingsChange: (patch: Partial<TerminalSettings>) => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenShortcuts: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const run = (fn: () => void) => {
    fn();
    onOpenChange(false);
  };

  const NEXT_TF: Record<Timeframe, Timeframe> = {
    "1M": "5M",
    "5M": "15M",
    "15M": "1H",
    "1H": "4H",
    "4H": "1D",
    "1D": "1M",
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <Dialog.Content
          aria-label="Command palette"
          className="fixed left-1/2 top-[16vh] z-50 w-[min(92vw,540px)] -translate-x-1/2 overflow-hidden rounded-xl border border-hairline bg-popover text-popover-foreground shadow-[var(--shadow-lg-val)] data-[state=open]:animate-rise"
        >
          <Command className="flex flex-col" label="Command palette" shouldFilter>
            <div className="flex items-center gap-2.5 border-b border-hairline px-3">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <Command.Input
                placeholder="Type a command or symbol…"
                className="h-11 w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-sm"
              />
              <kbd className="rounded border border-hairline bg-raised px-1.5 py-0.5 font-mono text-[9px] text-foreground/60">
                ESC
              </kbd>
            </div>

            <Command.List className="max-h-[320px] overflow-y-auto overscroll-contain p-1.5">
              <Command.Empty className="px-3 py-6 text-center text-xs text-muted-foreground">
                No results.
              </Command.Empty>

              <Command.Group
                heading="Instruments"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[9px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                {universe.map((inst) => (
                  <Command.Item
                    key={inst.symbol}
                    value={inst.symbol}
                    onSelect={() => run(() => onSelectInstrument(inst.symbol))}
                    className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12 data-[selected=true]:text-foreground"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] font-semibold text-[var(--tvaccent)]">
                        {inst.derivSymbol}
                      </span>
                      <span className="text-muted-foreground">{inst.label}</span>
                    </span>
                    {active === inst.symbol && (
                      <span className="font-mono text-[9px] uppercase tracking-wider text-[var(--tvaccent)]">
                        ● active
                      </span>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group
                heading="Actions"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[9px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                <Command.Item
                  value="timeframe-cycle"
                  onSelect={() => run(() => onTimeframe(NEXT_TF[timeframe]))}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  Switch to {NEXT_TF[timeframe]} timeframe
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {NEXT_TF[timeframe]}
                  </span>
                </Command.Item>
                <Command.Item
                  value="toggle-theme"
                  onSelect={() => run(() => onTheme(theme === "light" ? "dark" : "light"))}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  <span className="flex items-center gap-2">
                    {theme === "light" ? (
                      <Moon className="h-3.5 w-3.5" />
                    ) : (
                      <Sun className="h-3.5 w-3.5" />
                    )}
                    Switch to {theme === "light" ? "dark" : "light"} theme
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">T</span>
                </Command.Item>
                <Command.Item
                  value="toggle-emas"
                  onSelect={() => run(() => onSettingsChange({ showEmas: !settings.showEmas }))}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  EMA overlays: {settings.showEmas ? "On" : "Off"}
                </Command.Item>
                <Command.Item
                  value="toggle-notifications"
                  onSelect={() =>
                    run(() => onSettingsChange({ notifications: !settings.notifications }))
                  }
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  Notifications: {settings.notifications ? "On" : "Off"}
                </Command.Item>
                <Command.Item
                  value="toggle-watchlist"
                  onSelect={() => run(onToggleLeft)}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  Toggle watchlist
                  <span className="font-mono text-[10px] text-muted-foreground">W</span>
                </Command.Item>
                <Command.Item
                  value="toggle-signals"
                  onSelect={() => run(onToggleRight)}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  Toggle signals panel
                  <span className="font-mono text-[10px] text-muted-foreground">P</span>
                </Command.Item>
                <Command.Item
                  value="shortcuts"
                  onSelect={() => {
                    onOpenShortcuts();
                    onOpenChange(false);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs text-foreground data-[selected=true]:bg-[var(--tvaccent)]/12"
                >
                  Keyboard shortcuts
                  <span className="font-mono text-[10px] text-muted-foreground">?</span>
                </Command.Item>
              </Command.Group>
            </Command.List>

            <div className="flex items-center gap-3 border-t border-hairline bg-raised/40 px-3 py-1.5 font-mono text-[9px] text-muted-foreground">
              <span>
                <kbd className="text-foreground/70">↑↓</kbd> navigate
              </span>
              <span>
                <kbd className="text-foreground/70">↵</kbd> select
              </span>
              <span>
                <kbd className="text-foreground/70">esc</kbd> close
              </span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
