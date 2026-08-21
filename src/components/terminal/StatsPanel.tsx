import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { BacktestStats, Instrument, SignalKind } from "@/lib/signal-engine";
import { backtestInstrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { primeBacktestPrior } from "@/lib/signal-intel";
import { BULL, BEAR, SIGNAL_KIND_META } from "@/components/terminal/primitives";

function KindRow({
  label,
  color,
  st,
}: {
  label: string;
  color: string;
  st: NonNullable<BacktestStats["perKind"][SignalKind]>;
}) {
  const wr = st.n > 0 ? st.winRate * 100 : 0;
  return (
    <tr className="border-b border-border/30">
      <td className="py-1.5 pr-2">
        <span
          className="rounded-lg border px-1.5 py-px font-mono text-[10px] font-bold uppercase tracking-wider"
          style={{ color, borderColor: `color-mix(in srgb, ${color} 20%, transparent)`, background: `color-mix(in srgb, ${color} 8%, transparent)` }}
        >
          {label}
        </span>
      </td>
      <td className="px-2 text-right font-mono text-[11px] tabular-nums text-foreground/60">{st.n}</td>
      <td
        className="px-2 text-right font-mono text-[11px] tabular-nums"
        style={{ color: wr >= 50 ? BULL : BEAR }}
      >
        {st.n > 0 ? `${wr.toFixed(0)}%` : "—"}
      </td>
      <td className="px-2 text-right font-mono text-[11px] tabular-nums text-foreground/60">
        {st.n > 0 ? `${st.avgR > 0 ? "+" : ""}${st.avgR.toFixed(2)}` : "—"}
      </td>
      <td
        className="px-2 text-right font-mono text-[11px] tabular-nums"
        style={{
          color: st.expectancy > 0 ? BULL : st.expectancy < 0 ? BEAR : "var(--muted-foreground)",
        }}
      >
        {st.n > 0 ? `${st.expectancy > 0 ? "+" : ""}${st.expectancy.toFixed(2)}` : "—"}
      </td>
      <td className="px-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground/50">
        {st.open}
      </td>
      <td className="pl-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground/50">
        {st.n > 0 ? st.avgScore.toFixed(0) : "—"}
      </td>
    </tr>
  );
}

function StatsPanelInner({ inst, live }: { inst: Instrument; live?: LiveInstrumentData }) {
  const [nonce, setNonce] = useState(0);
  const cache = useRef(new Map<string, BacktestStats | null>());
  const feed = live?.feed ?? "sim";

  const stats = useMemo(() => {
    const key = `${inst.symbol}:${feed}:${nonce}`;
    if (!cache.current.has(key)) {
      cache.current.set(key, live ? backtestInstrument(inst, live.h4, live.h1, live.m5) : null);
      if (cache.current.size > 32) cache.current.delete(cache.current.keys().next().value as string);
    }
    return cache.current.get(key) ?? null;
  }, [inst, live, feed, nonce]);

  useEffect(() => {
    if (inst && stats) primeBacktestPrior(inst.symbol, stats);
  }, [inst, stats]);

  const kindsPresent = (Object.keys(SIGNAL_KIND_META) as SignalKind[]).filter((k) => stats?.perKind[k]);

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Backtest
        </h2>
        <div className="flex items-center gap-2">
          {stats && (
            <span className="rounded-full border border-border bg-surface px-2 font-mono text-[10px] font-semibold text-muted-foreground/60">
              {stats.samples.length} setups
            </span>
          )}
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            className="rounded-lg border border-border bg-surface px-1.5 py-px font-mono text-[10px] font-semibold text-muted-foreground/60 transition-colors hover:text-foreground/70"
            title="Re-run the backtest on the latest data"
          >
            RE-RUN
          </button>
        </div>
      </header>

      {!stats ? (
        <p className="px-3 py-3 text-[11px] leading-relaxed text-muted-foreground/50">
          Backtest needs history to be loaded. Switch to a live feed first.
        </p>
      ) : stats.total.n === 0 ? (
        <p className="px-3 py-3 text-[11px] leading-relaxed text-muted-foreground/50">
          No closed setups in the loaded history yet.
        </p>
      ) : (
        <>
          <div className="px-3 pt-3">
            <div className="flex h-2 w-full overflow-hidden rounded-full" role="img" aria-label="Overall win rate">
              <div
                className="h-full"
                style={{ width: `${stats.total.winRate * 100}%`, background: BULL }}
              />
              <div
                className="h-full flex-1"
                style={{ background: BEAR }}
              />
            </div>
            <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground/60">
              <span>{Math.round(stats.total.winRate * 100)}% WIN</span>
              <span>
                EV {stats.total.expectancy > 0 ? "+" : ""}
                {stats.total.expectancy.toFixed(2)}R / trade
              </span>
              <span>{100 - Math.round(stats.total.winRate * 100)}% LOSS</span>
            </div>
          </div>

          <div className="overflow-x-auto px-3 pb-3 pt-2">
            <table className="w-full">
              <thead>
                <tr className="text-left font-mono text-[10px] uppercase tracking-wider text-muted-foreground/50">
                  <th className="py-1 pr-2 font-semibold">Setup</th>
                  <th className="px-2 text-right font-semibold">Trades</th>
                  <th className="px-2 text-right font-semibold">Win%</th>
                  <th className="px-2 text-right font-semibold">Avg R</th>
                  <th className="px-2 text-right font-semibold">EV</th>
                  <th className="px-2 text-right font-semibold">Open</th>
                  <th className="pl-2 text-right font-semibold">Score</th>
                </tr>
              </thead>
              <tbody>
                {kindsPresent.map((k) => (
                  <KindRow
                    key={k}
                    label={SIGNAL_KIND_META[k].label}
                    color={SIGNAL_KIND_META[k].color}
                    st={stats.perKind[k]!}
                  />
                ))}
                <tr>
                  <td className="py-2 pr-2 text-[10px] font-semibold text-foreground/60">All</td>
                  <td className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums text-foreground/60">
                    {stats.total.n}
                  </td>
                  <td
                    className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums"
                    style={{ color: stats.total.winRate >= 0.5 ? BULL : BEAR }}
                  >
                    {Math.round(stats.total.winRate * 100)}%
                  </td>
                  <td className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums text-foreground/60">
                    {stats.total.avgR > 0 ? "+" : ""}
                    {stats.total.avgR.toFixed(2)}
                  </td>
                  <td
                    className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums"
                    style={{
                      color: stats.total.expectancy > 0 ? BULL : stats.total.expectancy < 0 ? BEAR : "var(--muted-foreground)",
                    }}
                  >
                    {stats.total.expectancy > 0 ? "+" : ""}
                    {stats.total.expectancy.toFixed(2)}
                  </td>
                  <td className="px-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground/50">
                    {stats.total.open}
                  </td>
                  <td className="pl-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground/50">
                    {stats.total.avgScore.toFixed(0)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-muted-foreground/50">
            Outcome = target touched before stop on the native timeframe. EV is mean realized R per
            closed trade — losses count as -1R.
          </p>
        </>
      )}
    </section>
  );
}

export const StatsPanel = memo(StatsPanelInner);
