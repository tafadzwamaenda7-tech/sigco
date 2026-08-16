import { memo, useMemo } from "react";

/**
 * Minimal inline sparkline (SVG polyline) rendered from a price series.
 * Used in watchlist rows and the market feed for at-a-glance momentum.
 */
function SparklineInner({
  values,
  width = 64,
  height = 18,
  tone,
  className,
}: {
  values: number[];
  width?: number;
  height?: number;
  tone: "up" | "down" | "flat";
  className?: string;
}) {
  const points = useMemo(() => {
    if (values.length < 2) return "";
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const step = width / (values.length - 1);
    return values
      .map(
        (v, i) =>
          `${(i * step).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`,
      )
      .join(" ");
  }, [values, width, height]);

  if (values.length < 2) return <span className={className} aria-hidden="true" />;

  const color =
    tone === "up" ? "var(--bull)" : tone === "down" ? "var(--bear)" : "var(--muted-foreground)";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
    </svg>
  );
}

export const Sparkline = memo(SparklineInner);
