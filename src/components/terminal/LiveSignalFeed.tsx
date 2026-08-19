import { memo, useMemo } from "react";
import type { EngineResult, Signal } from "@/lib/signal-engine";
import { fmtSignalTime } from "@/lib/format";

type FeedEntry = {
  time: number;
  kind: string;
  direction: "BUY" | "SELL";
  grade: string;
  symbol: string;
};

function LiveSignalFeedInner({
  result,
  symbol,
  latestSignal,
}: {
  result: EngineResult;
  symbol: string;
  latestSignal: Signal | null;
}) {
  const entries = useMemo(() => {
    const all: FeedEntry[] = result.signals.map((s) => ({
      time: s.time,
      kind: s.kind.toUpperCase(),
      direction: s.direction,
      grade: s.grade,
      symbol,
    }));
    return all.slice(-4).reverse();
  }, [result.signals, symbol]);

  if (entries.length === 0) return null;

  return (
    <div className="glass rounded-lg px-2.5 py-2 font-mono text-[9px]">
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--neon)" }} />
        <span className="text-[8px] font-bold uppercase tracking-widest text-muted-foreground/40">
          Live Feed
        </span>
      </div>
      <div className="space-y-1">
        {entries.map((e, i) => {
          const isBuy = e.direction === "BUY";
          const col = isBuy ? "var(--neon)" : "var(--purple-accent)";
          return (
            <div
              key={`${e.time}-${i}`}
              className="flex items-center gap-1.5 text-muted-foreground/50"
              style={{ opacity: 1 - i * 0.2 }}
            >
              <span className="text-muted-foreground/25 tabular-nums">
                {fmtSignalTime(e.time)}
              </span>
              <span
                className="rounded px-1 py-px text-[8px] font-bold uppercase"
                style={{
                  color: col,
                  background: `color-mix(in srgb, ${col} 10%, transparent)`,
                }}
              >
                {e.direction}
              </span>
              <span className="text-muted-foreground/30">{e.kind}</span>
              <span className="text-muted-foreground/20">({e.grade})</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const LiveSignalFeed = memo(LiveSignalFeedInner);
