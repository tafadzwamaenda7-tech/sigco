import { memo, useMemo } from "react";
import type { EngineResult, SignalGrade } from "@/lib/signal-engine";
import { fmtSignalTime } from "@/lib/format";
import { GREEN, RED, SIGNAL_KIND_META, SIGNAL_GRADE_META } from "@/components/terminal/primitives";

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
}: {
  result: EngineResult;
  symbol: string;
}) {
  const entries = useMemo(() => {
    const all: FeedEntry[] = result.signals.map((s) => ({
      time: s.time,
      kind: SIGNAL_KIND_META[s.kind]?.label ?? s.kind.toUpperCase(),
      direction: s.direction,
      grade: s.grade,
      symbol,
    }));
    return all.slice(-4).reverse();
  }, [result.signals, symbol]);

  if (entries.length === 0) return null;

  return (
    <div className="glass rounded-lg px-2.5 py-2 font-mono text-[10px]">
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: GREEN }} />
        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
          Live Feed
        </span>
      </div>
      <div className="space-y-1">
        {entries.map((e, i) => {
          const isBuy = e.direction === "BUY";
          const col = isBuy ? GREEN : RED;
          const rowOpacity = i === 0 ? 1 : i === 1 ? 0.7 : i === 2 ? 0.5 : 0.35;
          return (
            <div
              key={`${e.time}-${i}`}
              className="flex items-center gap-1.5 text-muted-foreground/60"
              style={{ opacity: rowOpacity }}
            >
              <span className="text-muted-foreground/50 tabular-nums">
                {fmtSignalTime(e.time)}
              </span>
              <span
                className="rounded px-1 py-px text-[9px] font-bold uppercase"
                style={{
                  color: col,
                  background: `color-mix(in srgb, ${col} 10%, transparent)`,
                }}
              >
                {e.direction}
              </span>
              <span className="text-muted-foreground/50">{e.kind}</span>
              <span style={{ color: SIGNAL_GRADE_META[e.grade as SignalGrade]?.color ?? "var(--muted-foreground)" }}>
                ({e.grade})
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const LiveSignalFeed = memo(LiveSignalFeedInner);
