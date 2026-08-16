import { memo, useMemo, useRef, useState } from "react";
import type { BacktestStats, Instrument, SignalKind } from "@/lib/signal-engine";
import { backtestInstrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { SIGNAL_KIND_META } from "@/components/terminal/primitives";

const KINDS: SignalKind[] = ["structure", "sniper", "range", "breakout", "scalp"];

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
    <tr className="border-b border-hairline/40">
      <td className="py-1.5 pr-2">
        <span
          className="rounded border px-1 py-px font-mono text-[9px] font-bold uppercase tracking-wider"
          style={{ color, borderColor: `${color}55`, background: `${color}14` }}
        >
          {label}
        </span>
      </td>
      <td className="px-2 text-right font-mono text-[11px] tabular-nums">{st.n}</td>
      <td
        className="px-2 text-right font-mono text-[11px] tabular-nums"
        style={{ color: wr >= 50 ? "var(--bull)" : "var(--bear)" }}
      >
        {st.n > 0 ? `${wr.toFixed(0)}%` : "—"}
      </td>
      <td className="px-2 text-right font-mono text-[11px] tabular-nums">
        {st.n > 0 ? `${st.avgR > 0 ? "+" : ""}${st.avgR.toFixed(2)}` : "—"}
      </td>
      <td
        className="px-2 text-right font-mono text-[11px] tabular-nums"
        style={{
          color:
            st.expectancy > 0 ? "var(--bull)" : st.expectancy < 0 ? "var(--bear)" : "var(--muted-foreground)",
        }}
      >
        {st.n > 0 ? `${st.expectancy > 0 ? "+" : ""}${st.expectancy.toFixed(2)}` : "—"}
      </td>
      <td className="px-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
        {st.open}
      </td>
      <td className="pl-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
        {st.n > 0 ? st.avgScore.toFixed(0) : "—"}
      </td>
    </tr>
  );
}

/**
 * Backtest summary for the active instrument. Runs the engine over the full
 * loaded history and resolves every setup against forward candles — did the
 * target touch before the stop? Results are per archetype: trade count, win
 * rate, average R, expectancy (mean realized R) and open/score context.
 * Computed once per symbol (refresh button re-runs it) so ticks don't churn it.
 */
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

  const kindsPresent = KINDS.filter((k) => stats?.perKind[k]);

  return (
    <section className="rounded-lg border border-hairline bg-panel">
      <header className="flex items-center justify-between border-b border-hairline px-3 py-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--tvaccent)] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--tvaccent)]" />
          </span>
          Backtest
        </h2>
        <div className="flex items-center gap-2">
          {stats && (
            <span className="rounded-full border border-hairline px-2 font-mono text-[9px] font-semibold text-muted-foreground">
              {stats.samples.length} setups
            </span>
          )}
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            className="rounded border border-hairline px-1.5 py-px font-mono text-[9px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
            title="Re-run the backtest on the latest data"
          >
            RE-RUN
          </button>
        </div>
      </header>

      {!stats ? (
        <p className="px-3 py-3 text-[11px] leading-relaxed text-muted-foreground">
          Backtest needs history to be loaded. Switch to a live feed first.
        </p>
      ) : stats.total.n === 0 ? (
        <p className="px-3 py-3 text-[11px] leading-relaxed text-muted-foreground">
          No closed setups in the loaded history yet — open ones are excluded
          from the win-rate / expectancy math but still tracked.
        </p>
      ) : (
        <>
          <div className="px-3 pt-3">
            <div className="flex h-2 w-full overflow-hidden rounded-full" role="img" aria-label="Overall win rate">
              <div
                className="h-full"
                style={{ width: `${stats.total.winRate * 100}%`, background: "var(--bull)" }}
              />
              <div
                className="h-full flex-1"
                style={{ background: "var(--bear)" }}
              />
            </div>
            <div className="mt-1 flex justify-between font-mono text-[9px] text-muted-foreground">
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
                <tr className="text-left font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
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
                  <td className="py-2 pr-2 text-[10px] font-semibold text-foreground">All</td>
                  <td className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums">
                    {stats.total.n}
                  </td>
                  <td
                    className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums"
                    style={{ color: stats.total.winRate >= 0.5 ? "var(--bull)" : "var(--bear)" }}
                  >
                    {Math.round(stats.total.winRate * 100)}%
                  </td>
                  <td className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums">
                    {stats.total.avgR > 0 ? "+" : ""}
                    {stats.total.avgR.toFixed(2)}
                  </td>
                  <td
                    className="px-2 text-right font-mono text-[11px] font-semibold tabular-nums"
                    style={{
                      color:
                        stats.total.expectancy > 0
                          ? "var(--bull)"
                          : stats.total.expectancy < 0
                            ? "var(--bear)"
                            : "var(--muted-foreground)",
                    }}
                  >
                    {stats.total.expectancy > 0 ? "+" : ""}
                    {stats.total.expectancy.toFixed(2)}
                  </td>
                  <td className="px-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
                    {stats.total.open}
                  </td>
                  <td className="pl-2 text-right font-mono text-[10px] tabular-nums text-muted-foreground">
                    {stats.total.avgScore.toFixed(0)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="border-t border-hairline/60 px-3 py-2 text-[9px] leading-relaxed text-muted-foreground">
            Outcome = target touched before stop on the native timeframe (1H for
            structure / range / breakout, 5M for scalps). EV is mean realized R per
            closed trade — losses count as −1R.
          </p>
        </>
      )}
    </section>
  );
}

export const StatsPanel = memo(StatsPanelInner);
