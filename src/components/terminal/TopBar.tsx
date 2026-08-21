import { Keyboard, Layers, List, Moon, Search, Settings2, Sun, Wifi, WifiOff } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import type { LiveStatus } from "@/lib/live-data";
import type { TerminalSettings } from "@/lib/terminal-settings";
import { ACCENT, BrandMark, LiveDot, NEON } from "@/components/terminal/primitives";

function ConnectionBadge({ status }: { status: LiveStatus }) {
  const cfg =
    status === "live"
      ? { c: NEON, t: "LIVE", icon: Wifi }
      : status === "connecting"
        ? { c: ACCENT, t: "CONNECTING", icon: Wifi }
        : { c: "#5A5A66", t: "SIM", icon: WifiOff };
  const Icon = cfg.icon;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors"
      style={{
        borderColor: `color-mix(in srgb, ${cfg.c} 25%, transparent)`,
        background: `color-mix(in srgb, ${cfg.c} 8%, transparent)`,
      }}
      title={`Feed: ${cfg.t}`}
    >
      <span className="relative flex h-2 w-2">
        {status === "live" && (
          <span
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
            style={{ background: cfg.c }}
          />
        )}
        <span
          className="relative inline-flex h-2 w-2 rounded-full"
          style={{ background: cfg.c }}
        />
      </span>
      <Icon className="h-3 w-3" style={{ color: cfg.c }} />
      <span
        className="hidden font-mono text-[9px] font-bold uppercase tracking-widest sm:block"
        style={{ color: cfg.c }}
      >
        {cfg.t}
      </span>
    </span>
  );
}

const iconBtn =
  "flex h-8 w-8 items-center justify-center rounded-lg border border-border/50 bg-surface/60 text-muted-foreground transition-all duration-200 hover:border-border hover:bg-surface hover:text-foreground backdrop-blur-sm";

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
          className="z-50 w-64 rounded-xl border border-border/50 bg-card/95 p-4 text-card-foreground shadow-2xl backdrop-blur-md data-[state=open]:animate-rise"
        >
          <p className="mb-3 px-1 font-mono text-[9px] font-bold uppercase tracking-widest text-muted-foreground/60">
            Terminal Settings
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
              label="Show EMAs"
              hint={settings.showEmas ? "On" : "Off"}
              onClick={() => onChange({ showEmas: !settings.showEmas })}
              active={settings.showEmas}
            />
          </div>
          <div className="mt-3 border-t border-border/50 px-1 pt-3">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>Risk budget</span>
              <span className="font-mono font-semibold text-foreground">
                ${settings.defaultRisk}
              </span>
            </div>
            <div className="mt-2 flex gap-1.5">
              {[25, 50, 100, 250].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChange({ defaultRisk: r })}
                  className={`flex-1 rounded-lg border px-1.5 py-1.5 font-mono text-[10px] font-semibold transition-all duration-200 ${
                    settings.defaultRisk === r
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border/40 bg-surface/60 text-muted-foreground hover:text-foreground"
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
      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-surface"
    >
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] text-muted-foreground/50">{hint}</span>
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
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border/50 bg-panel/80 px-3 backdrop-blur-md sm:gap-3">
      {/* Brand */}
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface/80 border border-border/30">
          <BrandMark />
        </span>
        <span className="text-sm font-bold tracking-tight text-foreground">
          sigco<span style={{ color: NEON }}>.</span>
        </span>
      </div>

      <div className="mx-1 hidden h-5 w-px bg-border/40 sm:block" />

      {/* Search : glassmorphism pill */}
      <button
        type="button"
        onClick={onOpenCommand}
        className="hidden h-8 items-center gap-2 rounded-lg border border-border/40 bg-surface/50 px-3 font-mono text-[10px] text-muted-foreground/50 transition-all duration-200 hover:border-border hover:bg-surface hover:text-foreground md:flex backdrop-blur-sm"
        aria-label="Open command palette"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Search instruments...</span>
        <kbd className="ml-1 rounded border border-border/40 bg-surface2/60 px-1.5 py-0.5 text-[8px] text-muted-foreground/40">
          ⌘K
        </kbd>
      </button>
      {/* Mobile search icon : always accessible */}
      <button
        type="button"
        onClick={onOpenCommand}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/50 bg-surface/60 text-muted-foreground transition-all duration-200 hover:border-border hover:bg-surface hover:text-foreground backdrop-blur-sm md:hidden"
        aria-label="Search instruments"
      >
        <Search className={iconSize} />
      </button>

      <div className="flex-1" />

      {/* Panel toggles : compact */}
      <div className="hidden items-center gap-1.5 lg:flex">
        <button
          type="button"
          onClick={onToggleLeft}
          className={`${iconBtn} ${leftOpen ? "!border-primary/30 !bg-primary/10 !text-primary" : ""}`}
          aria-label="Toggle watchlist"
          title="Watchlist (W)"
          aria-pressed={leftOpen}
        >
          <List className={iconSize} />
        </button>
        <button
          type="button"
          onClick={onToggleRight}
          className={`${iconBtn} ${rightOpen ? "!border-primary/30 !bg-primary/10 !text-primary" : ""}`}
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
        className="hidden h-8 items-center gap-1.5 rounded-lg border border-border/40 bg-surface/50 px-2 font-mono text-[10px] text-muted-foreground/50 transition-all duration-200 hover:border-border hover:text-foreground sm:flex backdrop-blur-sm"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
      >
        <Keyboard className="h-3.5 w-3.5" />
        <kbd className="rounded border border-border/40 bg-surface2/60 px-1.5 py-0.5 text-[8px] text-muted-foreground/40">
          ?
        </kbd>
      </button>

      {/* Theme */}
      <button
        type="button"
        onClick={() => onSettingsChange({ theme: theme === "light" ? "dark" : "light" })}
        className={iconBtn}
        aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
        title="Theme (T)"
      >
        {theme === "light" ? <Moon className={iconSize} /> : <Sun className={iconSize} />}
      </button>

      <SettingsPopover settings={settings} onChange={onSettingsChange} />
      <ConnectionBadge status={status} />
    </header>
  );
}
