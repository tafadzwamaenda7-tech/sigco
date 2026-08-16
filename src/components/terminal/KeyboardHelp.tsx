import * as Dialog from "@radix-ui/react-dialog";
import { Keyboard, X } from "lucide-react";

const GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: "Navigation",
    rows: [
      ["1 – 5", "Switch instrument"],
      ["W", "Toggle watchlist"],
      ["P", "Toggle signals panel"],
    ],
  },
  {
    title: "Chart & search",
    rows: [
      ["T", "Cycle theme"],
      ["/", "Focus symbol filter"],
      ["↑ / ↓", "Move through filtered symbols"],
      ["Enter", "Open highlighted symbol"],
    ],
  },
  {
    title: "Commands",
    rows: [
      ["⌘K", "Command palette"],
      ["?", "This help"],
      ["Esc", "Close overlays / blur field"],
    ],
  },
];

export function KeyboardHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <Dialog.Content
          aria-label="Keyboard shortcuts"
          className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-hairline bg-popover p-4 text-popover-foreground shadow-[var(--shadow-lg-val)] data-[state=open]:animate-rise"
        >
          <header className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-foreground">
              <Keyboard className="h-4 w-4 text-[var(--tvaccent)]" />
              Shortcuts
            </h2>
            <Dialog.Close
              className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </Dialog.Close>
          </header>
          <div className="space-y-3">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <p className="mb-1 font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                  {g.title}
                </p>
                <div className="space-y-1">
                  {g.rows.map(([keys, label]) => (
                    <div
                      key={`${keys}-${label}`}
                      className="flex items-center justify-between rounded-md px-1.5 py-1 hover:bg-raised/60"
                    >
                      <span className="text-[11px] text-muted-foreground">{label}</span>
                      <kbd className="rounded border border-hairline bg-raised px-1.5 py-0.5 font-mono text-[9px] text-foreground/80">
                        {keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
