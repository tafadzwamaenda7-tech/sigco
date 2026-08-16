import { memo, useMemo } from "react";
import type { LiveInstrumentData } from "@/lib/live-data";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import type { SignalGrade, SignalKind } from "@/lib/signal-engine";
import {
  BEAR,
  BULL,
  SignalGradeBadge,
  SignalKindBadge,
  Triangle,
} from "@/components/terminal/primitives";

/**
 * Latest setups across every instrument, newest first. Lets the trader spot
 * what the engine flagged elsewhere without switching symbols.
 */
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
    return all.sort((a, b) => b.time - a.time).slice(0, 8);
  }, [data]);

  return (
    <section className="rounded-lg border border-hairline bg-panel">
      <header className="flex items-center justify-between border-b border-hairline px-3 py-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--bull)] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--bull)]" />
          </span>
          Market feed
        </h2>
        <span className="rounded-full border border-hairline px-2 font-mono text-[10px] font-semibold text-foreground">
          {entries.length}
        </span>
      </header>
      <ul className="divide-y divide-hairline/60 px-1 py-1">
        {entries.length === 0 ? (
          <li className="px-2 py-2 text-[11px] text-muted-foreground">
            No setups yet — the engine flags structure, range, breakout and scalp setups the moment
            they align.
          </li>
        ) : (
          entries.map((e) => {
            const buy = e.direction === "BUY";
            const tone = buy ? BULL : BEAR;
            return (
              <li key={`${e.symbol}-${e.time}`}>
                <button
                  type="button"
                  onClick={() => onSelect(e.symbol)}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised/70"
                >
                  <span
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-[9px] font-bold uppercase"
                    style={{ color: tone, borderColor: `${tone}55`, background: `${tone}14` }}
                  >
                    {buy ? "B" : "S"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-medium text-foreground">
                        {e.label}
                      </span>
                      <SignalKindBadge kind={e.kind} />
                      <SignalGradeBadge
                        grade={e.grade}
                        score={e.score}
                        title={`${e.score}% confidence — ${e.qualityFactors.join(" · ")}`}
                      />
                    </span>
                    <span className="block font-mono text-[9px] uppercase text-muted-foreground">
                      {e.derivSymbol}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-mono text-[11px] font-semibold tabular-nums text-foreground">
                      {fmtPrice(e.entry, e.digits)}
                    </span>
                    <span className="block font-mono text-[9px] text-muted-foreground">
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
