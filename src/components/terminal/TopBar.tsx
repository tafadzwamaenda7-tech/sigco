import { Keyboard, Layers, List, Moon, Search, Settings2, Sun } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import type { LiveStatus } from "@/lib/live-data";
import type { TerminalSettings } from "@/lib/terminal-settings";
import { ACCENT, BULL, BrandMark, LiveDot } from "@/components/terminal/primitives";

function FeedPill({ status }: { status: LiveStatus }) {
  const cfg =
    status === "live"
      ? { c: BULL, t: "Live" }
      : status === "connecting"
        ? { c: ACCENT, t: "Connecting" }
        : { c: "var(--muted-foreground)", t: "Sim" };
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2 py-1"
      title={cfg.t}
    >
      <LiveDot color={cfg.c} />
      <span
        className="hidden font-mono text-[10px] font-semibold uppercase tracking-wider sm:block"
        style={{ color: cfg.c }}
      >
        {cfg.t}
      </span>
    </span>
  );
}

const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-all duration-200 hover:border-border hover:bg-surface2 hover:text-foreground";

const iconSize = "h-4 w-4";

function SettingsPopover({
  settings,
  onChange,
}: {
  settings: TerminalSettings;
  onChange: (patch: Partial<TerminalSettings>) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={iconBtn} aria-label="Settings" title="Settings">
          <Settings2 className={iconSize} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-60 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-2xl data-[state=open]:animate-rise"
        >
          <p className="mb-2 px-1 font-mono text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">
            Preferences
          </p>
          <div className="space-y-0.5">
            <ToggleRow
              label="Theme"
              hint={settings.theme === "dark" ? "Dark" : "Light"}
              onClick={() => onChange({ theme: settings.theme === "dark" ? "light" : "dark" })}
              active
            />
            <ToggleRow
              label="Notifications"
              hint={settings.notifications ? "On" : "Off"}
              onClick={() => onChange({ notifications: !settings.notifications })}
              active={settings.notifications}
            />
          </div>
          <div className="mt-2 border-t border-border px-1 pt-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Default risk</span>
              <span className="font-mono font-semibold text-foreground">
                ${settings.defaultRisk}
              </span>
            </div>
            <div className="mt-1.5 flex gap-1">
              {[25, 50, 100, 250].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChange({ defaultRisk: r })}
                  className={`flex-1 rounded-lg border px-1 py-1.5 font-mono text-[10px] font-semibold transition-all duration-200 ${
                    settings.defaultRisk === r
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ${r}
                </button>
              ))}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ToggleRow({
  label,
  hint,
  active,
  onClick,
}: {
  label: string;
  hint: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-surface"
    >
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-muted-foreground/60">{hint}</span>
        <span
          className={`relative h-4 w-7 rounded-full transition-colors duration-200 ${
            active ? "bg-primary" : "bg-surface2"
          }`}
          aria-hidden="true"
        >
          <span
            className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-200 ${
              active ? "translate-x-3.5" : "translate-x-0.5"
            }`}
          />
        </span>
      </span>
    </button>
  );
}

export function TopBar({
  status,
  theme,
  leftOpen,
  rightOpen,
  settings,
  onSettingsChange,
  onToggleLeft,
  onToggleRight,
  onOpenCommand,
  onOpenShortcuts,
}: {
  status: LiveStatus;
  theme: "light" | "dark";
  leftOpen: boolean;
  rightOpen: boolean;
  settings: TerminalSettings;
  onSettingsChange: (patch: Partial<TerminalSettings>) => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onOpenCommand: () => void;
  onOpenShortcuts: () => void;
}) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-panel px-4 sm:gap-4">
      {/* Brand */}
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface">
          <BrandMark />
        </span>
        <div className="flex flex-col leading-none">
          <span className="text-sm font-bold tracking-tight text-foreground">
            sigco<span className="text-primary">.</span>
          </span>
          <span className="mt-0.5 hidden text-[8px] uppercase tracking-[0.15em] text-muted-foreground/50 sm:block">
            Smart-money terminal
          </span>
        </div>
      </div>

      {/* Divider */}
      <div className="mx-1 hidden h-5 w-px bg-border sm:block" />

      {/* Search */}
      <button
        type="button"
        onClick={onOpenCommand}
        className="hidden h-8 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 font-mono text-[10px] text-muted-foreground transition-all duration-200 hover:border-border hover:bg-surface2 hover:text-foreground md:flex"
        aria-label="Open command palette"
      >
        <Search className="h-3 w-3" />
        Search
        <kbd className="ml-1 rounded border border-border bg-surface2 px-1 py-px text-[8px] text-muted-foreground/50">
          ⌘K
        </kbd>
      </button>

      <div className="flex-1" />

      {/* Panel toggles */}
      <div className="hidden items-center gap-1.5 lg:flex">
        <button
          type="button"
          onClick={onToggleLeft}
          className={`${iconBtn} ${leftOpen ? "!border-primary/40 !bg-primary/10 !text-primary" : ""}`}
          aria-label="Toggle watchlist"
          title="Watchlist (W)"
          aria-pressed={leftOpen}
        >
          <List className={iconSize} />
        </button>
        <button
          type="button"
          onClick={onToggleRight}
          className={`${iconBtn} ${rightOpen ? "!border-primary/40 !bg-primary/10 !text-primary" : ""}`}
          aria-label="Toggle signals panel"
          title="Signals (P)"
          aria-pressed={rightOpen}
        >
          <Layers className={iconSize} />
        </button>
      </div>

      {/* Shortcuts */}
      <button
        type="button"
        onClick={onOpenShortcuts}
        className="hidden h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2 font-mono text-[10px] text-muted-foreground transition-all duration-200 hover:border-border hover:text-foreground sm:flex"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
      >
        <Keyboard className="h-3.5 w-3.5" />
        <kbd className="rounded border border-border bg-surface2 px-1 py-px text-[8px] text-muted-foreground/50">
          ?
        </kbd>
      </button>

      {/* Theme */}
      <button
        type="button"
        onClick={() => onSettingsChange({ theme: theme === "light" ? "dark" : "light" })}
        className={`${iconBtn} hidden sm:flex`}
        aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
        title="Theme (T)"
      >
        {theme === "light" ? <Moon className={iconSize} /> : <Sun className={iconSize} />}
      </button>

      <SettingsPopover settings={settings} onChange={onSettingsChange} />
      <FeedPill status={status} />
    </header>
  );
}
