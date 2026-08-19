import { useEffect, useState } from "react";
import type { LiveStatus } from "@/lib/live-data";
import { pad } from "@/lib/format";
import { ACCENT, BEAR, BULL, LiveDot } from "@/components/terminal/primitives";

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
    status === "live" ? "LIVE" : status === "connecting" ? "CONNECTING" : "SIM";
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
          <span className="min-w-0 truncate">{error}</span>
          <button
            type="button"
            onClick={retry}
            className="ml-auto shrink-0 rounded border border-border/50 px-2 py-0.5 font-semibold uppercase tracking-wider hover:bg-border/30"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1 font-mono text-[10px] tabular-nums text-muted-foreground/50">
        <span className="flex items-center gap-1.5">
          <LiveDot color={feedColor} />
          <span className="font-semibold" style={{ color: feedColor }}>
            {feedLabel}
          </span>
        </span>
        <span className="hidden md:inline text-muted-foreground/30">WSS api.derivws.com</span>
        <span>
          {liveCount}/{total}
        </span>
        <span className="hidden lg:inline text-muted-foreground/30">FX + SYNTHETICS</span>

        <span className="ml-auto text-muted-foreground/40">
          <UtcClock />
        </span>
      </div>
    </footer>
  );
}
