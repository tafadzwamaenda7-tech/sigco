import { memo, useMemo } from "react";
import type { LiveInstrumentData } from "@/lib/live-data";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import type { SignalGrade, SignalKind } from "@/lib/signal-engine";
import { SignalGradeBadge, SignalKindBadge, BULL, BEAR, Triangle } from "@/components/terminal/primitives";

function GlobalFeedInner({
  data,
  onSelect,
}: {
  data: Record<string, LiveInstrumentData>;
  onSelect: (symbol: string) => void;
}) {
  const entries = useMemo(() => {
    const all: {
      symbol: string;
      derivSymbol: string;
      label: string;
      digits: number;
      time: number;
      direction: "BUY" | "SELL";
      kind: SignalKind;
      grade: SignalGrade;
      score: number;
      qualityFactors: string[];
      entry: number;
    }[] = [];
    for (const d of Object.values(data)) {
      for (const s of d.result.signals) {
        all.push({
          symbol: d.inst.symbol,
          derivSymbol: d.inst.derivSymbol,
          label: d.inst.label,
          digits: d.inst.digits,
          time: s.time,
          direction: s.direction,
          kind: s.kind,
          grade: s.grade,
          score: s.score,
          qualityFactors: s.qualityFactors,
          entry: s.entry,
        });
      }
    }
    return all.sort((a, b) => b.time - a.time);
  }, [data]);

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Market feed
        </h2>
        <span className="rounded-full border border-border bg-surface px-2 font-mono text-[10px] font-semibold text-foreground/60">
          {entries.length}
        </span>
      </header>
      <ul className="divide-y divide-border/50 px-1 py-1">
        {entries.length === 0 ? (
          <li className="px-2 py-2 text-[11px] text-muted-foreground/50">
            No setups yet — the engine flags them as they align.
          </li>
        ) : (
          entries.map((e, i) => {
            const buy = e.direction === "BUY";
            const tone = buy ? BULL : BEAR;
            return (
              <li key={`${e.symbol}-${e.time}-${i}`}>
                <button
                  type="button"
                  onClick={() => onSelect(e.symbol)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface"
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border"
                    style={{ color: tone, borderColor: `color-mix(in srgb, ${tone} 20%, transparent)`, background: `color-mix(in srgb, ${tone} 8%, transparent)` }}
                  >
                    <Triangle dir={buy ? "up" : "down"} color={tone} size={7} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-medium text-foreground/70">
                        {e.label}
                      </span>
                      <SignalKindBadge kind={e.kind} />
                      <SignalGradeBadge
                        grade={e.grade}
                        score={e.score}
                        title={`${e.score}% confidence — ${e.qualityFactors.join(" · ")}`}
                      />
                    </span>
                    <span className="block font-mono text-[10px] uppercase text-muted-foreground/50">
                      {e.derivSymbol}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-mono text-[11px] font-semibold tabular-nums text-foreground/70">
                      {fmtPrice(e.entry, e.digits)}
                    </span>
                    <span className="block font-mono text-[10px] text-muted-foreground/50">
                      {fmtSignalTime(e.time)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}

export const GlobalFeed = memo(GlobalFeedInner);
