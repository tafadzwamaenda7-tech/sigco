import { useEffect } from "react";
import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import { Moon, Search, Sun, Clock, Eye, EyeOff } from "lucide-react";
import { type Instrument } from "@/lib/signal-engine";
import type { TerminalSettings } from "@/lib/terminal-settings";
import { type Timeframe } from "@/components/terminal/CandlestickChart";

const TIMEFRAMES: Timeframe[] = ["1M", "5M", "15M", "1H", "4H", "1D"];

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

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-fade-in" />
        <Dialog.Content
          aria-label="Command palette"
          className="fixed left-1/2 top-[16vh] z-50 w-[min(92vw,540px)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-card/95 backdrop-blur-xl shadow-2xl data-[state=open]:animate-rise"
        >
          <Command className="flex flex-col" label="Command palette" shouldFilter>
            <div className="flex items-center gap-3 border-b border-border px-4">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground/40" />
              <Command.Input
                placeholder="Search instruments, commands..."
                className="h-12 w-full bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground/30 sm:text-sm"
              />
              <kbd className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[9px] text-muted-foreground/50">
                ESC
              </kbd>
            </div>

            <Command.List className="max-h-[360px] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="px-3 py-8 text-center text-xs text-muted-foreground/50">
                No results found.
              </Command.Empty>

              <Command.Group
                heading="Quick Actions"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[9px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted-foreground/40"
              >
                <Command.Item
                  value="timeframe-cycle"
                  onSelect={() => run(() => onTimeframe(TIMEFRAMES[(TIMEFRAMES.indexOf(timeframe) + 1) % TIMEFRAMES.length]))}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10 data-[selected=true]:text-foreground"
                >
                  <span className="flex items-center gap-2.5">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground/40" />
                    Switch timeframe
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground/40">
                    {TIMEFRAMES[(TIMEFRAMES.indexOf(timeframe) + 1) % TIMEFRAMES.length]}
                  </span>
                </Command.Item>
                <Command.Item
                  value="toggle-theme"
                  onSelect={() => run(() => onTheme(theme === "light" ? "dark" : "light"))}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10"
                >
                  <span className="flex items-center gap-2.5">
                    {theme === "light" ? (
                      <Moon className="h-3.5 w-3.5 text-muted-foreground/40" />
                    ) : (
                      <Sun className="h-3.5 w-3.5 text-muted-foreground/40" />
                    )}
                    Switch to {theme === "light" ? "dark" : "light"} theme
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground/40">T</span>
                </Command.Item>
                <Command.Item
                  value="toggle-emas"
                  onSelect={() => run(() => onSettingsChange({ showEmas: !settings.showEmas }))}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10"
                >
                  <span className="flex items-center gap-2.5">
                    {settings.showEmas ? (
                      <Eye className="h-3.5 w-3.5 text-muted-foreground/40" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-muted-foreground/40" />
                    )}
                    EMAs: {settings.showEmas ? "On" : "Off"}
                  </span>
                </Command.Item>
                <Command.Item
                  value="toggle-notifications"
                  onSelect={() =>
                    run(() => onSettingsChange({ notifications: !settings.notifications }))
                  }
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10"
                >
                  Notifications: {settings.notifications ? "On" : "Off"}
                </Command.Item>
              </Command.Group>

              <div className="my-1 h-px bg-border/50" />

              <Command.Group
                heading="Instruments"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[9px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted-foreground/40"
              >
                {universe.map((inst) => (
                  <Command.Item
                    key={inst.symbol}
                    value={inst.symbol}
                    onSelect={() => run(() => onSelectInstrument(inst.symbol))}
                    className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10 data-[selected=true]:text-foreground"
                  >
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-[11px] font-semibold text-primary">
                        {inst.derivSymbol}
                      </span>
                      <span className="text-muted-foreground/50">{inst.label}</span>
                    </span>
                    {active === inst.symbol && (
                      <span className="font-mono text-[9px] uppercase tracking-wider text-primary">
                        active
                      </span>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>

              <div className="my-1 h-px bg-border/50" />

              <Command.Group
                heading="Panels"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[9px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-widest [&_[cmdk-group-heading]]:text-muted-foreground/40"
              >
                <Command.Item
                  value="toggle-watchlist"
                  onSelect={() => run(onToggleLeft)}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10"
                >
                  Toggle watchlist
                  <span className="font-mono text-[10px] text-muted-foreground/40">W</span>
                </Command.Item>
                <Command.Item
                  value="toggle-signals"
                  onSelect={() => run(onToggleRight)}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10"
                >
                  Toggle signals panel
                  <span className="font-mono text-[10px] text-muted-foreground/40">P</span>
                </Command.Item>
                <Command.Item
                  value="shortcuts"
                  onSelect={() => {
                    onOpenShortcuts();
                    onOpenChange(false);
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs text-foreground/60 data-[selected=true]:bg-primary/10"
                >
                  Keyboard shortcuts
                  <span className="font-mono text-[10px] text-muted-foreground/40">?</span>
                </Command.Item>
              </Command.Group>
            </Command.List>

            <div className="flex items-center gap-4 border-t border-border bg-surface px-4 py-2 font-mono text-[9px] text-muted-foreground/40">
              <span>
                <kbd className="text-foreground/50">↑↓</kbd> navigate
              </span>
              <span>
                <kbd className="text-foreground/50">↵</kbd> select
              </span>
              <span>
                <kbd className="text-foreground/50">esc</kbd> close
              </span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
