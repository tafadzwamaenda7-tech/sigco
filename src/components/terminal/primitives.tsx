import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EngineResult, SignalGrade, SignalKind, TimeframeKind, TrendState } from "@/lib/signal-engine";

export const BULL = "var(--bull)";
export const BEAR = "var(--bear)";
export const LIQ = "var(--liquidity)";
export const ACCENT = "var(--tvaccent)";
export const NEON = "var(--neon)";
export const PURPLE = "var(--purple-accent)";
export const CYAN = "var(--cyan-accent)";
export const AXIS = "rgba(255,255,255,0.18)";
export const GRID = "rgba(255,255,255,0.025)";

// Unified direction colors — single source of truth
export const GREEN = "#22c55e";
export const RED = "#ef4444";

// Shared constants — single source of truth
export const TIMEFRAMES = ["1M", "5M", "15M", "1H", "4H", "1D"] as const;
export type TimeframeOption = (typeof TIMEFRAMES)[number];
export const RISK_PRESETS = [25, 50, 100, 250] as const;

const badge =
  "inline-flex items-center rounded-md border px-1.5 py-px font-mono text-[9px] font-bold uppercase tracking-wider";

export const SIGNAL_KIND_META: Record<SignalKind, { label: string; color: string }> = {
  structure: { label: "STRUCT", color: PURPLE },
  sniper: { label: "SNIPER", color: "#F472B6" },
  range: { label: "RANGE", color: CYAN },
  breakout: { label: "BO", color: "#22D3EE" },
  scalp: { label: "SCALP", color: "#A78BFA" },
  pullback: { label: "PB", color: GREEN },
  momentum: { label: "MOM", color: "#FB923C" },
};

export function SignalKindBadge({ kind }: { kind: SignalKind }) {
  const meta = SIGNAL_KIND_META[kind];
  return (
    <span
      className={badge}
      style={{
        color: meta.color,
        borderColor: `color-mix(in srgb, ${meta.color} 20%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
      }}
    >
      {meta.label}
    </span>
  );
}

export const SIGNAL_GRADE_META: Record<SignalGrade, { color: string; label: string }> = {
  "A+": { color: "#f59e0b", label: "A+" },
  A: { color: GREEN, label: "A" },
  B: { color: CYAN, label: "B" },
  C: { color: "var(--muted-foreground)", label: "C" },
};

export function SignalGradeBadge({
  grade,
  score,
  title,
}: {
  grade: SignalGrade;
  score: number;
  title?: string;
}) {
  const meta = SIGNAL_GRADE_META[grade];
  return (
    <span
      title={title}
      className={badge}
      style={{
        color: meta.color,
        borderColor: `color-mix(in srgb, ${meta.color} 20%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
      }}
    >
      {meta.label}
      <span className="font-semibold opacity-60">{score}</span>
    </span>
  );
}

export function PendingSignalBadge({ proximity }: { proximity?: number }) {
  const pct = Math.round((proximity ?? 0) * 100);
  const pulseColor = pct > 80 ? GREEN : pct > 50 ? "#f59e0b" : "var(--muted-foreground)";
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border border-dashed px-1.5 py-px font-mono text-[9px] font-bold uppercase tracking-wider"
      style={{
        color: pulseColor,
        borderColor: `color-mix(in srgb, ${pulseColor} 30%, transparent)`,
        background: `color-mix(in srgb, ${pulseColor} 8%, transparent)`,
      }}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{
          background: pulseColor,
          animation: pct > 50 ? "pending-pulse 1.2s ease-in-out infinite" : "pending-pulse 2s ease-in-out infinite",
        }}
      />
      PENDING{pct > 0 ? ` ${pct}%` : ""}
    </span>
  );
}

export function ProximityBar({ proximity }: { proximity?: number }) {
  const pct = Math.round((proximity ?? 0) * 100);
  const barColor = pct > 80 ? GREEN : pct > 50 ? "#f59e0b" : "var(--muted-foreground)";
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted/30">
      <div
        className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
        style={{
          width: `${pct}%`,
          background: `linear-gradient(90deg, color-mix(in srgb, ${barColor} 40%, transparent), ${barColor})`,
          boxShadow: pct > 50 ? `0 0 6px ${barColor}40` : "none",
        }}
      />
    </div>
  );
}

export function EtaBadge({ etaHours }: { etaHours?: number }) {
  if (etaHours == null || etaHours <= 0) return <span className="text-[10px] text-muted-foreground font-mono">NOW</span>;
  const label = etaHours < 1 ? `${Math.round(etaHours * 60)}m` : `${etaHours.toFixed(1)}h`;
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-muted-foreground/70">
      <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
      {label}
    </span>
  );
}

const TF_COLORS: Record<TimeframeKind, string> = {
  "1D": "#f59e0b",
  "4H": "#8B5CF6",
  "1H": "#3B82F6",
  "15M": "#06B6D4",
  "5M": "#10B981",
  "1M": "#6B7280",
};

export function TimeframeBadge({ tf }: { tf?: TimeframeKind }) {
  if (!tf) return null;
  const color = TF_COLORS[tf] ?? "#6B7280";
  return (
    <span
      className={badge}
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 20%, transparent)`,
        background: `color-mix(in srgb, ${color} 10%, transparent)`,
      }}
    >
      {tf}
    </span>
  );
}

const TREND_META: Record<TrendState, { label: string; color: string }> = {
  bullish: { label: "BULL", color: GREEN },
  bearish: { label: "BEAR", color: RED },
  ranging: { label: "RANGE", color: "#6B7280" },
  trending: { label: "TREND", color: "#f59e0b" },
};

export function TrendStateBadge({ state }: { state?: TrendState }) {
  if (!state) return null;
  const meta = TREND_META[state];
  return (
    <span
      className={badge}
      style={{
        color: meta.color,
        borderColor: `color-mix(in srgb, ${meta.color} 20%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
      }}
    >
      {meta.label}
    </span>
  );
}

export function HtfConfluenceBadge({ confluence }: { confluence?: "confirmed" | "counter" | null }) {
  if (confluence == null) return null;
  const isConfirmed = confluence === "confirmed";
  const color = isConfirmed ? GREEN : RED;
  return (
    <span
      className={badge}
      style={{
        color,
        borderColor: `color-mix(in srgb, ${color} 20%, transparent)`,
        background: `color-mix(in srgb, ${color} 10%, transparent)`,
      }}
    >
      {isConfirmed ? "HTF OK" : "HTF X"}
    </span>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  items,
  size = "md",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly T[];
  size?: "sm" | "md";
  className?: string;
}) {
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef(new Map<string, HTMLButtonElement>());
  const valueRef = useRef(value);
  valueRef.current = value;

  const measure = useCallback(() => {
    const el = btnRefs.current.get(valueRef.current);
    const rail = railRef.current;
    if (!el || !rail) return;
    const railRect = rail.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (railRect.width === 0 || elRect.width === 0) return;
    const borderLeft = parseFloat(getComputedStyle(rail).borderLeftWidth) || 0;
    const next = { left: elRect.left - railRect.left - borderLeft, width: elRect.width };
    setThumb((prev) =>
      prev && prev.left === next.left && prev.width === next.width ? prev : next,
    );
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, value]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(rail);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div
      ref={railRef}
      className={`relative flex items-center gap-0.5 rounded-lg border border-border/50 bg-surface/80 p-0.5 backdrop-blur-sm ${
        className ?? ""
      }`}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 top-0.5 rounded-md"
          style={{ left: thumb.left, width: thumb.width, background: `color-mix(in srgb, var(--accent) 40%, transparent)` }}
        />
      )}
      {items.map((item) => {
        const active = item === value;
        return (
          <button
            key={item}
            ref={(el) => {
              if (el) btnRefs.current.set(item, el);
            }}
            type="button"
            onClick={() => onChange(item)}
            role="radio"
            aria-checked={active}
            className={`relative z-10 whitespace-nowrap font-mono font-semibold uppercase transition-colors duration-fast ${
              size === "sm"
                ? "px-1.5 py-2.5 min-h-10 text-[10px] lg:py-1 lg:min-h-0"
                : "px-1.5 py-2.5 min-h-10 text-[10px] lg:px-1.5 lg:py-1.5 lg:min-h-0"
            } ${active ? "text-foreground" : "text-muted-foreground/50 hover:text-muted-foreground"}`}
          >
            {item}
          </button>
        );
      })}
    </div>
  );
}

export function Triangle({
  dir,
  color,
  size = 8,
}: {
  dir: "up" | "down";
  color: string;
  size?: number;
}) {
  const w = size;
  const h = size;
  const cx = w / 2;
  const d = dir === "up"
    ? `M ${cx} 0 L ${w} ${h} L 0 ${h} Z`
    : `M ${cx} ${h} L ${w} 0 L 0 0 Z`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0">
      <path d={d} fill={color} />
    </svg>
  );
}

export function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <line x1="7" x2="7" y1="3" y2="21" stroke={NEON} strokeWidth="2" />
      <rect x="3.5" y="9" width="7" height="7" fill={NEON} rx="1" />
      <line x1="17" x2="17" y1="4" y2="20" stroke={PURPLE} strokeWidth="2" />
      <rect x="13.5" y="5" width="7" height="7" fill={PURPLE} rx="1" />
    </svg>
  );
}

export function BiasChip({ bias }: { bias: EngineResult["bias"] }) {
  const tone = bias === "bullish" ? GREEN : bias === "bearish" ? RED : "var(--muted-foreground)";
  const label = bias === "bullish" ? "BULLISH" : bias === "bearish" ? "BEARISH" : "RANGE";
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
      style={{
        borderColor: `color-mix(in srgb, ${tone} 25%, transparent)`,
        color: tone,
        background: `color-mix(in srgb, ${tone} 10%, transparent)`,
      }}
    >
      {bias !== "range" && (
        <Triangle dir={bias === "bullish" ? "up" : "down"} color={tone} size={6} />
      )}
      {label}
    </span>
  );
}

export function LiveDot({ color, size = 6 }: { color: string; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span
        className="absolute inset-0 rounded-full opacity-40"
        style={{ background: color, animation: "pulse-ring 1.8s ease-out infinite" }}
      />
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: color,
          boxShadow: `0 0 0 2px color-mix(in srgb, ${color} 25%, transparent)`,
        }}
      />
    </span>
  );
}
