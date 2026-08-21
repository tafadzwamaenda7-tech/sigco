import { useEffect, useState } from "react";
import type { LiveStatus } from "@/lib/live-data";
import { pad } from "@/lib/format";
import { ACCENT, BULL, LiveDot } from "@/components/terminal/primitives";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";

function UtcClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <span>&nbsp;</span>;
  return (
    <span>
      {pad(now.getUTCHours())}:{pad(now.getUTCMinutes())}:{pad(now.getUTCSeconds())} UTC
    </span>
  );
}

function ConnectionIcon({ status }: { status: LiveStatus }) {
  if (status === "live") return <CheckCircle2 className="h-3 w-3" />;
  if (status === "connecting") return <Loader2 className="h-3 w-3 animate-spin" />;
  return <XCircle className="h-3 w-3" />;
}

export function StatusBar({
  status,
  liveCount,
  total,
  error,
  retry,
}: {
  status: LiveStatus;
  liveCount: number;
  total: number;
  error: string | null;
  retry: () => void;
}) {
  const feedLabel =
    status === "live" ? "CONNECTED" : status === "connecting" ? "CONNECTING" : "SIMULATION";
  const feedColor =
    status === "live" ? BULL : status === "connecting" ? ACCENT : "var(--muted-foreground)";
  return (
    <footer className="shrink-0 border-t border-border bg-panel">
      {error && (
        <div
          className="flex items-center gap-2 border-b border-border px-3 py-1.5 font-mono text-[10px]"
          style={{
            color: "var(--bear)",
            background: `color-mix(in srgb, var(--bear) 5%, transparent)`,
          }}
        >
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span className="min-w-0 truncate">{error}</span>
          <button
            type="button"
            onClick={retry}
            className="ml-auto shrink-0 flex items-center gap-1.5 rounded border border-border/50 px-2 py-0.5 font-semibold uppercase tracking-wider hover:bg-border/30"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 font-mono text-[10px] tabular-nums text-muted-foreground/50">
        <span className="flex items-center gap-1.5">
          <ConnectionIcon status={status} />
          <LiveDot color={feedColor} />
          <span className="font-semibold" style={{ color: feedColor }}>
            {feedLabel}
          </span>
        </span>
        <span className="hidden text-muted-foreground/30 sm:inline">WSS api.derivws.com</span>
        <span className="flex items-center gap-1">
          <span className="text-muted-foreground/30">Instruments:</span>
          <span className="font-semibold text-foreground/70">{liveCount}/{total}</span>
        </span>
        <span className="hidden text-muted-foreground/30 lg:inline">FX + SYNTHETICS</span>

        <span className="ml-auto text-muted-foreground/40">
          <UtcClock />
        </span>
      </div>
    </footer>
  );
}
