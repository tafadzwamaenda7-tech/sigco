import { useEffect, useState } from "react";
import type { LiveStatus } from "@/lib/live-data";
import { pad } from "@/lib/format";
import { ACCENT, BEAR, BULL, LiveDot } from "@/components/terminal/primitives";

function UtcClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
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
  hasToken,
  tokenDraft,
  setTokenDraft,
  saveToken,
}: {
  status: LiveStatus;
  liveCount: number;
  total: number;
  error: string | null;
  retry: () => void;
  hasToken: boolean;
  tokenDraft: string;
  setTokenDraft: (v: string) => void;
  saveToken: (v: string) => void;
}) {
  const feedLabel =
    status === "live" ? "LIVE" : status === "connecting" ? "CONNECTING" : "SIMULATED";
  const feedColor =
    status === "live" ? BULL : status === "connecting" ? ACCENT : "var(--muted-foreground)";
  return (
    <footer className="shrink-0 border-t border-hairline bg-panel">
      {error && (
        <div
          className="flex items-center gap-2 border-b border-hairline px-3 py-1.5 font-mono text-[10px]"
          style={{
            color: "var(--bear)",
            background: `color-mix(in srgb, ${BEAR} 7%, transparent)`,
          }}
        >
          <span className="min-w-0 truncate">{error}</span>
          <button
            type="button"
            onClick={retry}
            className="ml-auto shrink-0 font-semibold uppercase tracking-wider hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-3 py-1.5 font-mono text-[10px] tabular-nums text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <LiveDot color={feedColor} />
          <span className="font-semibold" style={{ color: feedColor }}>
            {feedLabel}
          </span>
        </span>
        <span className="hidden md:inline">WSS api.derivws.com</span>
        <span>
          {liveCount}/{total} STREAMING
        </span>
        <span className="hidden lg:inline">FX + SYNTHETICS</span>

        <span className="ml-auto hidden sm:inline">
          <UtcClock />
        </span>

        <form
          className="flex items-center overflow-hidden rounded-md border border-hairline bg-background/60 focus-within:border-foreground/30"
          onSubmit={(event) => {
            event.preventDefault();
            saveToken(tokenDraft);
          }}
        >
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={tokenDraft}
            onChange={(event) => setTokenDraft(event.target.value)}
            placeholder="API token"
            aria-label="API token"
            className="h-9 w-32 bg-transparent px-2 text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:h-6 sm:w-40 sm:text-[10px]"
          />
          <button
            type="submit"
            className="h-9 border-l border-hairline bg-raised px-2.5 font-semibold uppercase tracking-wider text-foreground transition-colors hover:bg-raised/70 sm:h-6 sm:text-[9px]"
          >
            {hasToken ? "Reconnect" : "Connect"}
          </button>
        </form>
      </div>
    </footer>
  );
}
