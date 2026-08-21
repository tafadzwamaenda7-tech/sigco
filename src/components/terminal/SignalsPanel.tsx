import { memo, useMemo, useState } from "react";
import type { EngineResult, Instrument, Signal, SignalTier } from "@/lib/signal-engine";
import { getSignalTier, atr } from "@/lib/signal-engine";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import { SignalGradeBadge, SignalKindBadge, Triangle, PendingSignalBadge, ProximityBar, EtaBadge, TimeframeBadge, TrendStateBadge, HtfConfluenceBadge, GREEN, RED } from "@/components/terminal/primitives";

const TIER_ORDER: Record<SignalTier, number> = { live: 0, pending: 1, stale: 2, dead: 3 };

function ConfidenceBar({ score, grade }: { score: number; grade: string }) {
  const color =
    grade === "A+" ? "#f59e0b" : grade === "A" ? GREEN : grade === "B" ? "#06B6D4" : "var(--muted-foreground)";
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface/80">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${score}%`,
            background: `linear-gradient(90deg, ${color}80, ${color})`,
          }}
        />
      </div>
      <span className="font-mono text-[9px] font-bold tabular-nums" style={{ color }}>
        {score}%
      </span>
    </div>
  );
}

function TierBadge({ tier }: { tier: SignalTier }) {
  const meta: Record<SignalTier, { label: string; color: string; bg: string }> = {
    live: { label: "LIVE", color: GREEN, bg: `${GREEN}18` },
    pending: { label: "PENDING", color: "#f59e0b", bg: "rgba(245,158,11,0.12)" },
    stale: { label: "STALE", color: "var(--muted-foreground)", bg: "rgba(255,255,255,0.04)" },
    dead: { label: "EXPIRED", color: "var(--muted-foreground)", bg: "rgba(255,255,255,0.02)" },
  };
  const m = meta[tier];
  return (
    <span
      className="rounded px-1 py-px font-mono text-[8px] font-black uppercase tracking-wider"
      style={{ color: m.color, background: m.bg }}
    >
      {m.label}
    </span>
  );
}

export function SignalTicket({ s, inst, tier, defaultOpen = false, onSelectSignal }: { s: Signal; inst: Instrument; tier?: SignalTier; defaultOpen?: boolean; onSelectSignal?: (signal: Signal | null) => void }) {
  const [open, setOpen] = useState(defaultOpen);
  const buy = s.direction === "BUY";
  const dirColor = buy ? GREEN : RED;
  const isPending = s.status === "pending" || tier === "pending";
  const effectiveTier = tier ?? (isPending ? "pending" : "stale");

  return (
    <article className={`overflow-hidden rounded-lg border border-border/40 bg-card/80 backdrop-blur-sm ${isPending ? "border-dashed" : ""} ${effectiveTier === "dead" ? "opacity-50" : ""}`}>
      {/* Compact header */}
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); onSelectSignal?.(open ? null : s); }}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-surface/40"
      >
        {/* Direction badge */}
        <span
          className="flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-black uppercase tracking-wider"
          style={{
            color: isPending ? `${dirColor}90` : dirColor,
            background: `${dirColor}${isPending ? "08" : "14"}`,
            boxShadow: effectiveTier === "live" ? `0 0 12px ${dirColor}20` : "none",
          }}
        >
          <Triangle dir={buy ? "up" : "down"} color={dirColor} size={8} />
          {s.direction}
        </span>

        <TierBadge tier={effectiveTier} />

        {isPending ? (
          s.proximity != null ? <PendingSignalBadge proximity={s.proximity} /> : <PendingSignalBadge />
        ) : (
          <>
            <SignalKindBadge kind={s.kind} />
            <SignalGradeBadge grade={s.grade} score={s.score} />
          </>
        )}

        <div className="flex-1" />

        {isPending ? (
          <div className="flex items-center gap-2">
            {s.etaHours != null ? <EtaBadge etaHours={s.etaHours} /> : <EtaBadge />}
            <span className="font-mono text-[10px] font-semibold tabular-nums" style={{ color: `${dirColor}90` }}>
              {s.rr.toFixed(1)}:1
            </span>
          </div>
        ) : (
          <span className="font-mono text-[10px] font-semibold tabular-nums" style={{ color: dirColor }}>
            {s.rr.toFixed(1)}:1
          </span>
        )}

        <span className="font-mono text-[9px] text-muted-foreground/40">
          {fmtSignalTime(s.time)}
        </span>

        {/* Chevron */}
        <svg
          viewBox="0 0 16 16"
          className="h-3 w-3 shrink-0 text-muted-foreground/30 transition-transform duration-150"
          style={{ transform: open ? "rotate(90deg)" : "rotate(0deg)" }}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 4l4 4-4 4" />
        </svg>
      </button>

      {/* Expanded details */}
      {open && (
        <div className="border-t border-border/30 px-3 pb-3 pt-2 animate-rise">
          {/* Pending signal proximity bar */}
          {isPending && (
            <div className="mb-2.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground/50">
                  Proximity to Entry
                </span>
                <span className="font-mono text-[9px] font-bold tabular-nums" style={{ color: dirColor }}>
                  {Math.round((s.proximity ?? 0) * 100)}%
                </span>
              </div>
              {s.proximity != null && <ProximityBar proximity={s.proximity} />}
            </div>
          )}

          {/* Confidence bar */}
          <div className="mb-2.5">
            <ConfidenceBar score={s.score} grade={s.grade} />
          </div>

          {/* Entry / SL / TP row */}
          <div className="mb-2.5 flex items-center gap-1 rounded-lg bg-surface/60 p-1.5">
            {(
              [
                ["ENTRY", isPending ? (s.predictedEntry ?? s.entry) : s.entry, dirColor],
                ["SL", isPending ? (s.predictedStop ?? s.stop) : s.stop, RED],
                ["TP", isPending ? (s.predictedTarget ?? s.target) : s.target, GREEN],
              ] as const
            ).map(([label, price, col]) => (
              <div key={label} className="flex flex-1 flex-col items-center gap-0.5">
                <span className="font-mono text-[8px] font-bold uppercase tracking-widest" style={{ color: `${col}80` }}>
                  {label}
                </span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-foreground">
                  {fmtPrice(price, inst.digits)}
                </span>
              </div>
            ))}
            <div className="flex flex-col items-center gap-0.5 border-l border-border/30 pl-2">
              <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-muted-foreground/50">
                R:R
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums" style={{ color: dirColor }}>
                {s.rr.toFixed(1)}:1
              </span>
            </div>
          </div>

          {/* Quality factors */}
          {s.qualityFactors.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-1">
              {s.qualityFactors.map((f) => (
                <span
                  key={f}
                  className="rounded-md border border-border/30 bg-surface/40 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground/60"
                >
                  {f}
                </span>
              ))}
            </div>
          )}

          {/* Reasons */}
          <ul className="space-y-0.5">
            {s.reasons.map((r) => (
              <li key={r} className="flex gap-1.5 text-[10px] leading-relaxed text-muted-foreground/50">
                <span className="shrink-0 text-muted-foreground/20">\u2014</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function SignalsPanelInner({ inst, result, candles, onSelectSignal }: { inst: Instrument; result: EngineResult; candles?: import("@/lib/signal-engine").Candle[]; onSelectSignal?: (signal: Signal | null) => void }) {
  const sigs = result.signals;
  const pendingSigs = result.pendingSignals.filter((p) => p.status === "pending");
  const tfSigs = result.tfSignals ?? [];
  const tfTrends = result.tfTrends ?? {};

  // Compute current price and ATR for tier classification
  const currentPrice = candles && candles.length > 0 ? candles[candles.length - 1]!.c : 0;
  const atrVal = useMemo(() => {
    if (!candles || candles.length === 0) return 1;
    const a = atr(candles, 14);
    return a[a.length - 1] ?? 1;
  }, [candles]);

  // Compute tiers for all signals
  const sigTiers = useMemo(() => {
    const lastBar = candles ? candles.length - 1 : 0;
    const tiers = new Map<string, SignalTier>();
    for (const s of sigs) tiers.set(String(s.time), getSignalTier(s, currentPrice, atrVal, lastBar));
    for (const s of tfSigs) tiers.set(String(s.time), getSignalTier(s, currentPrice, atrVal, lastBar));
    return tiers;
  }, [sigs, tfSigs, currentPrice, atrVal, candles]);

  // Sort signals by tier (live first, then pending, stale, dead)
  const sortedSigs = useMemo(() =>
    sigs.slice().sort((a, b) => {
      const ta = TIER_ORDER[sigTiers.get(String(a.time)) ?? "stale"];
      const tb = TIER_ORDER[sigTiers.get(String(b.time)) ?? "stale"];
      return ta - tb;
    }),
  [sigs, sigTiers]);

  const sortedTfSigs = useMemo(() =>
    tfSigs.slice().sort((a, b) => {
      const ta = TIER_ORDER[sigTiers.get(String(a.time)) ?? "stale"];
      const tb = TIER_ORDER[sigTiers.get(String(b.time)) ?? "stale"];
      return ta - tb;
    }),
  [tfSigs, sigTiers]);

  const tfOrder = ["4H", "1H", "15M", "5M"] as const;

  return (
    <section className="flex min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-border/30 pb-2">
        <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/60">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: GREEN }} />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: GREEN }} />
          </span>
          Signals
        </h2>
        <span className="rounded-md border border-border/40 bg-surface/60 px-2 font-mono text-[10px] font-bold text-foreground/50">
          {sigs.length + tfSigs.length}
        </span>
      </header>

      {/* Timeframe trend overview */}
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border/20 py-1.5">
        {tfOrder.map((tf) => {
          const t = tfTrends[tf];
          if (!t) return null;
          const color = t.bias === "bullish" ? GREEN : t.bias === "bearish" ? RED : "#6B7280";
          const label = t.state === "trending" ? `${tf}\u2191` : t.state === "ranging" ? `${tf}\u2014` : `${tf}`;
          return (
            <span
              key={tf}
              className="rounded px-1 py-px font-mono text-[8px] font-bold uppercase"
              style={{ color, background: `${color}14` }}
              title={`${tf}: ${t.bias} / ${t.state}`}
            >
              {label}
            </span>
          );
        })}
      </div>

      <div className="min-h-0 space-y-1.5 overflow-y-auto pt-2.5">
        {sigs.length === 0 && pendingSigs.length === 0 && tfSigs.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border/30 p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface/60">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-muted-foreground/20" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
              </svg>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-foreground/40">No signals yet</p>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground/40">
                Waiting for structure, zone, sweep and confirmation to align.
              </p>
            </div>
          </div>
        ) : (
          <>
            {sortedSigs.map((s) => {
              const tier = sigTiers.get(String(s.time));
              return (
                <SignalTicket
                  key={s.time}
                  s={s}
                  inst={inst}
                  {...(tier != null ? { tier } : {})}
                  {...(onSelectSignal != null ? { onSelectSignal } : {})}
                />
              );
            })}

            {sortedTfSigs.length > 0 && (
              <>
                <div className="flex items-center gap-2 pt-2">
                  <div className="h-px flex-1 bg-border/30" />
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground/40">
                    Multi-TF
                  </span>
                  <span className="rounded-md border border-border/40 bg-surface/60 px-1.5 font-mono text-[10px] font-bold text-foreground/40">
                    {sortedTfSigs.length}
                  </span>
                  <div className="h-px flex-1 bg-border/30" />
                </div>
                {sortedTfSigs.map((s) => {
                  const tier = sigTiers.get(String(s.time));
                  return (
                    <SignalTicket
                      key={`tf-${s.timeframe}-${s.time}`}
                      s={s}
                      inst={inst}
                      {...(tier != null ? { tier } : {})}
                      {...(onSelectSignal != null ? { onSelectSignal } : {})}
                    />
                  );
                })}
              </>
            )}

            {pendingSigs.length > 0 && (
              <>
                <div className="flex items-center gap-2 pt-2">
                  <div className="h-px flex-1 bg-border/30" />
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground/40">
                    Pending Setups
                  </span>
                  <span className="rounded-md border border-dashed border-border/40 bg-surface/60 px-1.5 font-mono text-[10px] font-bold text-foreground/40">
                    {pendingSigs.length}
                  </span>
                  <div className="h-px flex-1 bg-border/30" />
                </div>
                {pendingSigs
                  .slice()
                  .sort((a, b) => (b.proximity ?? 0) - (a.proximity ?? 0))
                  .map((s) => (
                    <SignalTicket
                      key={`pending-${s.time}`}
                      s={s}
                      inst={inst}
                      tier="pending"
                      {...(onSelectSignal != null ? { onSelectSignal } : {})}
                    />
                  ))}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export const SignalsPanel = memo(SignalsPanelInner);
