import { memo, useState } from "react";
import type { EngineResult, Instrument, Signal } from "@/lib/signal-engine";
import { fmtPrice, fmtSignalTime } from "@/lib/format";
import { SignalGradeBadge, SignalKindBadge, Triangle, PendingSignalBadge, ProximityBar, EtaBadge, TimeframeBadge, TrendStateBadge, HtfConfluenceBadge } from "@/components/terminal/primitives";

function ConfidenceBar({ score, grade }: { score: number; grade: string }) {
  const color =
    grade === "A+" ? "#FFE600" : grade === "A" ? "#34D399" : grade === "B" ? "#06B6D4" : "#5A5A66";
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

export function SignalTicket({ s, inst, defaultOpen = false, onSelectSignal }: { s: Signal; inst: Instrument; defaultOpen?: boolean; onSelectSignal?: (signal: Signal | null) => void }) {
  const [open, setOpen] = useState(defaultOpen);
  const buy = s.direction === "BUY";
  const tone = buy ? "var(--neon)" : "var(--purple-accent)";
  const isPending = s.status === "pending";

  return (
    <article className={`overflow-hidden rounded-lg border border-border/40 bg-card/80 backdrop-blur-sm ${isPending ? "border-dashed" : ""}`}>
      {/* Compact header : always visible */}
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); onSelectSignal?.(open ? null : s); }}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-surface/40"
      >
        {/* Direction badge : the primary visual element */}
        <span
          className="flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-black uppercase tracking-wider"
          style={{
            color: isPending ? `color-mix(in srgb, ${tone} 60%, transparent)` : tone,
            background: `color-mix(in srgb, ${tone} ${isPending ? "5%" : "12%"}, transparent)`,
            boxShadow: isPending ? "none" : `0 0 12px color-mix(in srgb, ${tone} 15%, transparent)`,
          }}
        >
          <Triangle dir={buy ? "up" : "down"} color={tone} size={8} />
          {s.direction}
        </span>

        {isPending ? (
          <PendingSignalBadge proximity={s.proximity} />
        ) : (
          <>
            <SignalKindBadge kind={s.kind} />
            <SignalGradeBadge grade={s.grade} score={s.score} />
            <TimeframeBadge tf={s.timeframe} />
            <TrendStateBadge state={s.trendState} />
            <HtfConfluenceBadge confluence={s.htfConfluence} />
          </>
        )}

        <div className="flex-1" />

        {isPending ? (
          <div className="flex items-center gap-2">
            <EtaBadge etaHours={s.etaHours} />
            <span className="font-mono text-[10px] font-semibold tabular-nums" style={{ color: `color-mix(in srgb, ${tone} 60%, transparent)` }}>
              {s.rr.toFixed(1)}:1
            </span>
          </div>
        ) : (
          <span className="font-mono text-[10px] font-semibold tabular-nums" style={{ color: tone }}>
            {s.rr.toFixed(1)}:1
          </span>
        )}

        <span className="font-mono text-[9px] text-muted-foreground/30">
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

      {/* Expanded details : entry, SL, TP, reasons, ICT confluences */}
      {open && (
        <div className="border-t border-border/30 px-3 pb-3 pt-2 animate-rise">
          {/* Pending signal proximity bar */}
          {isPending && (
            <div className="mb-2.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground/50">
                  Proximity to Entry
                </span>
                <span className="font-mono text-[9px] font-bold tabular-nums" style={{ color: "var(--neon)" }}>
                  {Math.round((s.proximity ?? 0) * 100)}%
                </span>
              </div>
              <ProximityBar proximity={s.proximity} />
            </div>
          )}

          {/* Confidence bar */}
          <div className="mb-2.5">
            <ConfidenceBar score={s.score} grade={s.grade} />
          </div>

          {/* Entry / SL / TP row : pill bar */}
          <div className="mb-2.5 flex items-center gap-1 rounded-lg bg-surface/60 p-1.5">
            {(
              [
                ["ENTRY", isPending ? (s.predictedEntry ?? s.entry) : s.entry, tone],
                ["SL", isPending ? (s.predictedStop ?? s.stop) : s.stop, "#F87171"],
                ["TP", isPending ? (s.predictedTarget ?? s.target) : s.target, "#34D399"],
              ] as const
            ).map(([label, price, col]) => (
              <div key={label} className="flex flex-1 flex-col items-center gap-0.5">
                <span className="font-mono text-[8px] font-bold uppercase tracking-widest" style={{ color: col, opacity: 0.6 }}>
                  {label}
                </span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-foreground">
                  {fmtPrice(price, inst.digits)}
                </span>
              </div>
            ))}
            <div className="flex flex-col items-center gap-0.5 border-l border-border/30 pl-2">
              <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-muted-foreground/40">
                R:R
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums" style={{ color: tone }}>
                {s.rr.toFixed(1)}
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
                <span className="shrink-0 text-muted-foreground/20">—</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function SignalsPanelInner({ inst, result, onSelectSignal }: { inst: Instrument; result: EngineResult; onSelectSignal?: (signal: Signal | null) => void }) {
  const sigs = result.signals;
  const pendingSigs = result.pendingSignals.filter((p) => p.status === "pending");
  const tfSigs = result.tfSignals ?? [];
  const tfTrends = result.tfTrends ?? {};
  
  const tfOrder = ["4H", "1H", "15M", "5M"] as const;
  
  return (
    <section className="flex min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between border-b border-border/30 pb-2">
        <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/60">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: "var(--neon)" }} />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: "var(--neon)" }} />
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
          const color = t.bias === "bullish" ? "#22c55e" : t.bias === "bearish" ? "#ef4444" : "#6B7280";
          const label = t.state === "trending" ? `${tf}↑` : t.state === "ranging" ? `${tf}—` : `${tf}`;
          return (
            <span
              key={tf}
              className="rounded px-1 py-px font-mono text-[8px] font-bold uppercase"
              style={{ color, background: `color-mix(in srgb, ${color} 10%, transparent)` }}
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
              <span className="font-mono text-lg text-muted-foreground/20">0</span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-foreground/40">No signals</p>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground/40">
                Waiting for structure, zone, sweep and confirmation to align.
              </p>
            </div>
          </div>
        ) : (
          <>
            {sigs
              .slice()
              .reverse()
              .map((s) => <SignalTicket key={s.time} s={s} inst={inst} onSelectSignal={onSelectSignal} />)}
            
            {tfSigs.length > 0 && (
              <>
                <div className="flex items-center gap-2 pt-2">
                  <div className="h-px flex-1 bg-border/30" />
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-muted-foreground/40">
                    Multi-TF
                  </span>
                  <span className="rounded-md border border-border/40 bg-surface/60 px-1.5 font-mono text-[10px] font-bold text-foreground/40">
                    {tfSigs.length}
                  </span>
                  <div className="h-px flex-1 bg-border/30" />
                </div>
                {tfSigs
                  .slice()
                  .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
                  .map((s) => <SignalTicket key={`tf-${s.timeframe}-${s.time}`} s={s} inst={inst} onSelectSignal={onSelectSignal} />)}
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
                  .map((s) => <SignalTicket key={`pending-${s.time}`} s={s} inst={inst} onSelectSignal={onSelectSignal} />)}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export const SignalsPanel = memo(SignalsPanelInner);
