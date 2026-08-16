import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EngineResult, SignalGrade, SignalKind } from "@/lib/signal-engine";

export const BULL = "var(--bull)";
export const BEAR = "var(--bear)";
export const LIQ = "var(--liquidity)";
export const ACCENT = "var(--tvaccent)";
export const AXIS = "var(--chart-axis)";
export const GRID = "var(--chart-grid)";

/** Label + accent color per signal archetype. Hex (not CSS vars) so the
 *  `${color}55`-style alpha suffixes below stay valid CSS. */
export const SIGNAL_KIND_META: Record<SignalKind, { label: string; color: string }> = {
  structure: { label: "STRUCT", color: "#5b8def" },
  sniper: { label: "SNIPER", color: "#f472b6" },
  range: { label: "RANGE", color: "#fbbf24" },
  breakout: { label: "BO", color: "#22d3ee" },
  scalp: { label: "SCALP", color: "#a78bfa" },
};

/** Shared badge shell — tiny mono tag with a tinted fill + hairline outline. */
const badge =
  "inline-flex items-center rounded border px-1.5 py-px font-mono text-[9px] font-bold uppercase tracking-wider";

export function SignalKindBadge({ kind }: { kind: SignalKind }) {
  const meta = SIGNAL_KIND_META[kind];
  return (
    <span
      className={badge}
      style={{
        color: meta.color,
        borderColor: `color-mix(in srgb, ${meta.color} 45%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
      }}
    >
      {meta.label}
    </span>
  );
}

/** Confluence grade accent per grade tier. */
export const SIGNAL_GRADE_META: Record<SignalGrade, { color: string; label: string }> = {
  "A+": { color: "#34d399", label: "A+" },
  A: { color: "#6ee7b7", label: "A" },
  B: { color: "#fbbf24", label: "B" },
  C: { color: "#94a3b8", label: "C" },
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
        borderColor: `color-mix(in srgb, ${meta.color} 45%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
      }}
    >
      {meta.label}
      <span className="font-semibold opacity-70">{score}</span>
    </span>
  );
}

/**
 * One segmented control, used everywhere a pill + sliding segment is needed:
 * the timeframe switch and the drawer tab bar. The sliding thumb is measured
 * from the active button and animates across the rail.
 */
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

  // The thumb is positioned against the rail's padding box (the buttons'
  // offset parent), so it is measured from the rail's inner border edge.
  const measure = useCallback(() => {
    const el = btnRefs.current.get(valueRef.current);
    const rail = railRef.current;
    if (!el || !rail) return;
    const railRect = rail.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (railRect.width === 0 || elRect.width === 0) return; // hidden — re-measure on resize
    const borderLeft = parseFloat(getComputedStyle(rail).borderLeftWidth) || 0;
    const next = { left: elRect.left - railRect.left - borderLeft, width: elRect.width };
    setThumb((prev) =>
      prev && prev.left === next.left && prev.width === next.width ? prev : next,
    );
  }, []);

  // Re-measure on every render so the thumb tracks value/size changes, and
  // again whenever the rail resizes (fonts load, container shown/hidden, etc.).
  useLayoutEffect(() => {
    measure();
  });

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
      className={`relative flex items-center gap-0.5 rounded-md border border-hairline bg-panel p-0.5 ${
        className ?? ""
      }`}
    >
      {thumb && (
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 top-0.5 rounded-[5px] bg-raised shadow-[inset_0_0_0_1px_var(--hairline)] transition-[left,width] duration-med ease-out"
          style={{ left: thumb.left, width: thumb.width }}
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
            aria-pressed={active}
            className={`relative z-10 whitespace-nowrap font-mono font-semibold uppercase transition-colors duration-fast ${
              size === "sm"
                ? "px-1.5 py-2.5 min-h-10 text-[10px] lg:py-1 lg:min-h-0"
                : "px-1.5 py-2.5 min-h-10 text-[10px] lg:px-1.5 lg:py-1.5 lg:min-h-0"
            } ${active ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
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
  const h = size;
  const w = size * 0.9;
  const d = dir === "up" ? `M ${h} 0 L ${w} ${h} L 0 ${h} Z` : `M ${h} ${h} L ${w} 0 L 0 0 Z`;
  return (
    <svg width={h} height={h} viewBox={`0 0 ${h} ${h}`} className="shrink-0">
      <path d={d} fill={color} />
    </svg>
  );
}

export function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" aria-hidden="true">
      <line x1="7" x2="7" y1="3" y2="21" stroke={BULL} strokeWidth="1.5" />
      <rect x="3.5" y="9" width="7" height="7" fill={BULL} />
      <line x1="17" x2="17" y1="4" y2="20" stroke={BEAR} strokeWidth="1.5" />
      <rect x="13.5" y="5" width="7" height="7" fill={BEAR} />
    </svg>
  );
}

export function BiasChip({ bias }: { bias: EngineResult["bias"] }) {
  const tone = bias === "bullish" ? BULL : bias === "bearish" ? BEAR : "var(--muted-foreground)";
  const label = bias === "bullish" ? "Bullish" : bias === "bearish" ? "Bearish" : "Range";
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider"
      style={{
        borderColor: `color-mix(in srgb, ${tone} 45%, transparent)`,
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
