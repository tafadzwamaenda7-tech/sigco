import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  INSTRUMENTS,
  RULES,
  getAllData,
  type Candle,
  type EngineResult,
  type Instrument,
  type Signal,
} from "@/lib/signal-engine";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Signal Engine — Smart-Money Trading Signals" },
      {
        name: "description",
        content:
          "Signal Engine reads 4H market structure, premium/discount, supply & demand and liquidity sweeps to surface 1H-confirmed buy and sell setups.",
      },
      { property: "og:title", content: "Signal Engine — Smart-Money Trading Signals" },
      {
        property: "og:description",
        content:
          "A trading-desk dashboard generating structure-based buy/sell signals for FX pairs and Deriv synthetic indices.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const VISIBLE = 130;

function fmtPrice(v: number, digits: number) {
  return v.toFixed(digits);
}

function fmtTime(t: number) {
  const d = new Date(t);
  return `${d.toISOString().slice(0, 10)} ${String(d.getUTCHours()).padStart(2, "0")}:00 UTC`;
}

function Chart({
  inst,
  h1,
  result,
}: {
  inst: Instrument;
  h1: Candle[];
  result: EngineResult;
}) {
  // Keep the newest window, but pan back if the latest signal fired outside it
  const last = result.signals[result.signals.length - 1];
  let end = h1.length;
  if (last && last.barIndex < h1.length - VISIBLE) {
    end = Math.min(h1.length, last.barIndex + Math.floor(VISIBLE * 0.35));
  }
  const start = Math.max(0, end - VISIBLE);
  const slice = h1.slice(start, end);
  const W = 1000;
  const H = 460;
  const padR = 74;
  const padB = 26;
  const padT = 12;

  let min = Infinity;
  let max = -Infinity;
  for (const c of slice) {
    min = Math.min(min, c.l);
    max = Math.max(max, c.h);
  }
  for (const l of result.liquidity) {
    min = Math.min(min, l);
    max = Math.max(max, l);
  }
  const span0 = max - min || 1;
  min -= span0 * 0.06;
  max += span0 * 0.06;
  const zonesVisible = result.zones
    .filter((z) => !z.invalidated && z.bottom > min && z.top < max && z.top - z.bottom < (max - min) * 0.28)
    .slice(-4);

  const y = (p: number) => padT + ((max - p) / (max - min)) * (H - padT - padB);
  const cw = (W - padR) / slice.length;
  const x = (i: number) => i * cw + cw / 2;

  const ticks = Array.from({ length: 6 }, (_, i) => min + ((max - min) * i) / 5);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${inst.label} 1H candles`}>
      {ticks.map((p) => (
        <g key={p}>
          <line x1={0} x2={W - padR} y1={y(p)} y2={y(p)} stroke="var(--hairline)" strokeWidth={1} />
          <text
            x={W - padR + 8}
            y={y(p) + 4}
            className="font-mono"
            fontSize={11}
            fill="var(--muted-foreground)"
          >
            {fmtPrice(p, inst.digits)}
          </text>
        </g>
      ))}

      {zonesVisible.map((z, i) => (
        <g key={`z${i}`}>
          <rect
            x={0}
            y={y(z.top)}
            width={W - padR}
            height={Math.max(2, y(z.bottom) - y(z.top))}
            fill={z.kind === "demand" ? "var(--bull)" : "var(--bear)"}
            fillOpacity={z.mitigated ? 0.06 : 0.12}
            stroke={z.kind === "demand" ? "var(--bull)" : "var(--bear)"}
            strokeOpacity={0.5}
            strokeDasharray="4 4"
          />
          <text
            x={W - padR - 8}
            textAnchor="end"
            y={y(z.top) - 4}
            fontSize={10}
            letterSpacing={1}
            fill={z.kind === "demand" ? "var(--bull)" : "var(--bear)"}
            className="font-mono"
          >
            {z.kind === "demand" ? "DEMAND" : "SUPPLY"}
            {z.mitigated ? " · tapped" : ""}
          </text>
        </g>
      ))}

      {result.liquidity.map((l, i) => (
        <g key={`l${i}`}>
          <line
            x1={0}
            x2={W - padR}
            y1={y(l)}
            y2={y(l)}
            stroke="var(--liquidity)"
            strokeDasharray="6 5"
            strokeWidth={1}
          />
          <text x={8} y={y(l) - 5} fontSize={10} fill="var(--liquidity)" className="font-mono">
            LIQ {fmtPrice(l, inst.digits)}
          </text>
        </g>
      ))}

      {result.equilibrium !== null && (
        <g>
          <line
            x1={0}
            x2={W - padR}
            y1={y(result.equilibrium)}
            y2={y(result.equilibrium)}
            stroke="var(--muted-foreground)"
            strokeDasharray="2 6"
          />
          <text
            x={W - padR - 8}
            y={y(result.equilibrium) - 5}
            fontSize={10}
            textAnchor="end"
            fill="var(--muted-foreground)"
            className="font-mono"
          >
            EQ {fmtPrice(result.equilibrium, inst.digits)}
          </text>
        </g>
      )}

      {slice.map((c, i) => {
        const up = c.c >= c.o;
        const col = up ? "var(--bull)" : "var(--bear)";
        const bodyTop = y(Math.max(c.o, c.c));
        const bodyH = Math.max(1, y(Math.min(c.o, c.c)) - bodyTop);
        return (
          <g key={c.t}>
            <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth={1} />
            <rect x={x(i) - cw * 0.3} y={bodyTop} width={cw * 0.6} height={bodyH} fill={col} />
          </g>
        );
      })}

      {result.signals
        .filter((s) => s.barIndex >= start && s.barIndex < end)
        .map((s) => {
          const i = s.barIndex - start;
          const buy = s.direction === "BUY";
          const py = buy ? y(h1[s.barIndex]!.l) + 15 : y(h1[s.barIndex]!.h) - 7;
          return (
            <text
              key={s.time}
              x={x(i)}
              y={py}
              fontSize={13}
              textAnchor="middle"
              fill={buy ? "var(--bull)" : "var(--bear)"}
            >
              {buy ? "▲" : "▼"}
            </text>
          );
        })}
    </svg>
  );
}

function Chip({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline gap-2 rounded-md border border-hairline bg-panel px-3 py-1.5">
      <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      <span className="font-mono text-xs" style={tone ? { color: tone } : undefined}>
        {value}
      </span>
    </div>
  );
}

function SignalCard({ s, inst }: { s: Signal; inst: Instrument }) {
  const buy = s.direction === "BUY";
  const tone = buy ? "var(--bull)" : "var(--bear)";
  return (
    <article
      className="rounded-md border border-hairline bg-panel p-3.5 pl-4"
      style={{ borderLeft: `2px solid ${tone}` }}
    >
      <header className="flex items-center justify-between">
        <span className="font-mono text-xs font-semibold tracking-[0.12em]" style={{ color: tone }}>
          {s.direction}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">{fmtTime(s.time)}</span>
      </header>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["Entry", s.entry],
          ["Stop", s.stop],
          ["Target", s.target],
        ].map(([k, v]) => (
          <div key={k as string}>
            <div className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{k}</div>
            <div className="font-mono text-xs">{fmtPrice(v as number, inst.digits)}</div>
          </div>
        ))}
      </div>
      <ul className="mt-3 space-y-1 border-t border-hairline pt-3">
        {s.reasons.map((r) => (
          <li key={r} className="flex gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <span style={{ color: tone }}>·</span>
            <span>{r}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function Index() {
  const data = useMemo(() => getAllData(), []);
  const [active, setActive] = useState(INSTRUMENTS[0]!.symbol);
  const current = data[active]!;
  const { inst, h1, result } = current;

  const biasTone =
    result.bias === "bullish" ? "var(--bull)" : result.bias === "bearish" ? "var(--bear)" : "var(--liquidity)";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 opacity-[0.55] [background:radial-gradient(60%_50%_at_0%_0%,color-mix(in_oklab,var(--bull)_18%,transparent),transparent_70%),radial-gradient(55%_45%_at_100%_0%,color-mix(in_oklab,var(--bear)_14%,transparent),transparent_70%)]" />

      <div className="relative mx-auto max-w-[1440px] px-4 py-8 sm:px-8">
        <header className="flex flex-col gap-5 border-b border-hairline pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="relative flex h-1.5 w-1.5">
                <span
                  className="absolute inline-flex h-full w-full animate-ping rounded-full"
                  style={{ background: "var(--bull)" }}
                />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: "var(--bull)" }} />
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                live
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Signal Engine</h1>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Market-structure signal layer: higher-timeframe bias, premium/discount, supply &amp; demand,
              liquidity sweeps and lower-timeframe confirmation.
            </p>
          </div>
          <dl className="flex gap-6 font-mono text-xs">
            <div>
              <dt className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Bias TF</dt>
              <dd className="mt-1">4H</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Entry TF</dt>
              <dd className="mt-1">1H</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Feed</dt>
              <dd className="mt-1 text-muted-foreground">simulated</dd>
            </div>
          </dl>
        </header>

        <nav className="mt-6 flex flex-wrap gap-2">
          {INSTRUMENTS.map((i) => {
            const isActive = i.symbol === active;
            const count = data[i.symbol]!.result.signals.length;
            return (
              <button
                key={i.symbol}
                onClick={() => setActive(i.symbol)}
                className={`group flex items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-colors ${
                  isActive
                    ? "border-foreground/25 bg-panel"
                    : "border-hairline bg-transparent hover:bg-panel/60"
                }`}
              >
                <span className="text-xs font-medium">{i.label}</span>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  {i.category}
                </span>
                <span
                  className="rounded-sm border border-hairline px-1.5 font-mono text-[10px]"
                  style={count ? { color: "var(--bull)" } : undefined}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </nav>

        <main className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
          <section className="rounded-lg border border-hairline bg-panel/70 p-4">
            <div className="flex flex-wrap gap-2">
              <Chip label="4H bias" value={result.bias} tone={biasTone} />
              <Chip label="Zones live" value={String(result.zones.filter((z) => !z.mitigated && !z.invalidated).length)} />
              <Chip label="Signals" value={String(result.signals.length)} />
              <Chip
                label="Equilibrium"
                value={result.equilibrium !== null ? fmtPrice(result.equilibrium, inst.digits) : "—"}
              />
            </div>

            <div className="mt-4 overflow-hidden rounded-md border border-hairline bg-background/40">
              <Chart inst={inst} h1={h1} result={result} />
            </div>

            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-2">
                <span className="h-2 w-2" style={{ background: "var(--bull)" }} /> bullish candle / demand
              </li>
              <li className="flex items-center gap-2">
                <span className="h-2 w-2" style={{ background: "var(--bear)" }} /> bearish candle / supply
              </li>
              <li className="flex items-center gap-2">
                <span className="h-0 w-4 border-t border-dashed" style={{ borderColor: "var(--liquidity)" }} />{" "}
                liquidity level
              </li>
              <li className="flex items-center gap-2">
                <span className="h-0 w-4 border-t border-dotted border-muted-foreground" /> equilibrium
              </li>
              <li className="flex items-center gap-2">
                <span style={{ color: "var(--bull)" }}>▲</span>/
                <span style={{ color: "var(--bear)" }}>▼</span> fired signal
              </li>
            </ul>
          </section>

          <aside className="flex flex-col gap-6">
            <section>
              <h2 className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Live signals</h2>
              <div className="mt-3 space-y-3">
                {result.signals.length === 0 ? (
                  <p className="rounded-md border border-dashed border-hairline p-4 text-xs leading-relaxed text-muted-foreground">
                    No qualifying setup on {inst.label} right now. The rule set stays flat until structure,
                    zone, sweep and confirmation all align.
                  </p>
                ) : (
                  result.signals
                    .slice()
                    .reverse()
                    .map((s) => <SignalCard key={s.time} s={s} inst={inst} />)
                )}
              </div>
            </section>

            <section>
              <h2 className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Rule set</h2>
              <ol className="mt-3 space-y-2.5">
                {RULES.map((r, i) => (
                  <li key={r} className="flex gap-3 text-xs leading-relaxed text-muted-foreground">
                    <span className="font-mono text-[10px] text-foreground/50">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>{r}</span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </main>

        <footer className="mt-10 border-t border-hairline pt-5 text-[11px] leading-relaxed text-muted-foreground">
          Prototype using simulated candle data. Not connected to any live market feed, carries no predictive
          value, and places no trades — this is a signal layer only. Connect a real data source, backtest the
          rule set, and paper-trade it before risking capital.
        </footer>
      </div>
    </div>
  );
}
