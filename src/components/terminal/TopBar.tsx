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
        : { c: "var(--muted-foreground)", t: "Simulated" };
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-panel px-1.5 py-1 sm:px-2"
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
  "flex h-11 w-11 items-center justify-center rounded-md border border-hairline bg-background/60 text-muted-foreground transition-all duration-fast hover:border-foreground/30 hover:text-foreground hover:shadow-sm sm:h-7 sm:w-7";

const iconSize = "h-4 w-4 sm:h-3.5 sm:w-3.5";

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
          className="z-50 w-64 rounded-xl border border-hairline bg-popover p-3 text-popover-foreground shadow-lg data-[state=open]:animate-rise"
        >
          <p className="mb-2 px-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Preferences
          </p>
          <div className="space-y-1">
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
            <ToggleRow
              label="EMA overlays"
              hint={settings.showEmas ? "On" : "Off"}
              onClick={() => onChange({ showEmas: !settings.showEmas })}
              active={settings.showEmas}
            />
          </div>
          <div className="mt-2 border-t border-hairline px-1 pt-2">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Default risk</span>
              <span className="font-mono font-semibold text-foreground">
                ${settings.defaultRisk}
              </span>
            </div>
            <div className="mt-1 flex gap-1">
              {[25, 50, 100, 250].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChange({ defaultRisk: r })}
                  className={`flex-1 rounded-md border px-1 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    settings.defaultRisk === r
                      ? "border-[var(--tvaccent)] bg-[var(--tvaccent)]/10 text-[var(--tvaccent)]"
                      : "border-hairline text-muted-foreground hover:text-foreground"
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
      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-raised/70"
    >
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-muted-foreground">{hint}</span>
        <span
          className={`relative h-4 w-7 rounded-full transition-colors duration-fast ${
            active ? "bg-[var(--tvaccent)]" : "bg-raised"
          }`}
          aria-hidden="true"
        >
          <span
            className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-fast ${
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
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-hairline bg-panel px-2 sm:gap-3 sm:px-3">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-hairline bg-background/60">
          <BrandMark />
        </span>
        <div className="flex flex-col leading-none">
          <span className="text-[14px] font-bold tracking-tight text-foreground">
            sigco<span className="text-[var(--tvaccent)]">.</span>
          </span>
          <span className="mt-0.5 hidden text-[9px] uppercase tracking-widest text-muted-foreground sm:block">
            Smart-money terminal
          </span>
        </div>
      </div>

      <div className="mx-1 hidden h-6 w-px bg-hairline sm:block" />

      <button
        type="button"
        onClick={onOpenCommand}
        className="hidden h-7 items-center gap-2 rounded-md border border-hairline bg-background/60 px-2.5 font-mono text-[10px] text-muted-foreground transition-colors hover:border-foreground/30 md:flex"
        aria-label="Open command palette"
      >
        <Search className="h-3 w-3" />
        Search
        <kbd className="ml-1 rounded border border-hairline bg-raised px-1 text-[9px] text-foreground/70">
          ⌘K
        </kbd>
      </button>

      <div className="flex-1" />

      <div className="hidden items-center gap-1.5 lg:flex">
        <button
          type="button"
          onClick={onToggleLeft}
          className={`${iconBtn} ${leftOpen ? "border-[var(--tvaccent)]/50 bg-[var(--tvaccent)]/10 text-[var(--tvaccent)]" : ""}`}
          aria-label="Toggle watchlist"
          title="Watchlist (W)"
          aria-pressed={leftOpen}
        >
          <List className={iconSize} />
        </button>
        <button
          type="button"
          onClick={onToggleRight}
          className={`${iconBtn} ${rightOpen ? "border-[var(--tvaccent)]/50 bg-[var(--tvaccent)]/10 text-[var(--tvaccent)]" : ""}`}
          aria-label="Toggle signals panel"
          title="Signals (P)"
          aria-pressed={rightOpen}
        >
          <Layers className={iconSize} />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenShortcuts}
        className="hidden h-7 items-center gap-1.5 rounded-md border border-hairline bg-background/60 px-2 font-mono text-[10px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground sm:flex"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
      >
        <Keyboard className="h-3.5 w-3.5" />
        <kbd className="rounded border border-hairline bg-raised px-1 text-[9px] text-foreground/70">
          ?
        </kbd>
      </button>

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
