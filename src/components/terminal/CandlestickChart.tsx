import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Candle, EngineResult, Instrument, SignalKind } from "@/lib/signal-engine";
import { fmtAxis, fmtPrice } from "@/lib/format";
import { emaLines } from "@/lib/indicators";
import { AXIS, BEAR, BULL, GRID, LIQ, LiveDot, Triangle } from "@/components/terminal/primitives";

export type Timeframe = "1M" | "5M" | "15M" | "1H" | "4H" | "1D";

/** Which signal kinds can be drawn on each timeframe — each detector indexes
 *  its own series, so a mismatched barIndex must never be plotted. */
const TF_SIGNAL_KINDS: Partial<Record<Timeframe, SignalKind[]>> = {
  "1H": ["structure", "sniper", "breakout"],
  "4H": ["range"],
  "5M": ["scalp"],
};

const padB = 24;
const padT = 12;
const MIN_CANDLES = 24;
const MAX_CANDLES = 160;
/** On-screen target width per candle (CSS px) — the MT5/TradingView zoom feel. */
const CANDLE_W_NARROW = 7;
const CANDLE_W_DESKTOP = 9;

type Hover = { x: number; y: number; idx: number };

/**
 * TradingView-style candlestick chart in a permanent dark "well". Renders
 * supply/demand zones, liquidity, equilibrium, signal markers and the live
 * price, with a crosshair + OHLC readout and a right-hand price scale.
 */
function CandlestickChart({
  candles,
  result,
  inst,
  livePrice = 0,
  timeframe,
  showEmas = true,
}: {
  candles: Candle[];
  result: EngineResult;
  inst: Instrument;
  livePrice?: number;
  timeframe: Timeframe;
  showEmas?: boolean;
}) {
  const prevPrice = useRef(livePrice);
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  useEffect(() => {
    if (livePrice === 0 || livePrice === prevPrice.current) return;
    setDir(livePrice > prevPrice.current ? 1 : -1);
    prevPrice.current = livePrice;
    const t = setTimeout(() => setDir(0), 500);
    return () => clearTimeout(t);
  }, [livePrice]);

  // The chart draws in real CSS pixels: the viewBox mirrors the container so
  // candles, labels and wicks render at their intended size on every screen
  // instead of being scaled down on small viewports.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 470 });
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padR = size.w < 520 ? 68 : 78;
  const targetCw = size.w < 640 ? CANDLE_W_NARROW : CANDLE_W_DESKTOP;
  const visibleCount = Math.max(
    MIN_CANDLES,
    Math.min(MAX_CANDLES, Math.floor((size.w - padR) / targetCw)),
  );

  const { start, slice } = useMemo(() => {
    let end = candles.length;
    if (timeframe === "1H") {
      const last = result.signals[result.signals.length - 1];
      if (last && last.barIndex < candles.length - visibleCount) {
        end = Math.min(candles.length, last.barIndex + Math.floor(visibleCount * 0.35));
      }
    }
    const s = Math.max(0, end - visibleCount);
    return { start: s, slice: candles.slice(s, end) };
  }, [candles, result, timeframe, visibleCount]);

  const axisStyle: "hour" | "minute" | "day" =
    timeframe === "1M" || timeframe === "15M" ? "minute" : timeframe === "1D" ? "day" : "hour";

  const latestSignal = result.signals[result.signals.length - 1] ?? null;

  const geom = useMemo(() => {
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
    // Keep the full active trade in view so entry, stop and target are always
    // visible on the chart, not clipped off-screen.
    if (latestSignal) {
      min = Math.min(min, latestSignal.stop, latestSignal.entry, latestSignal.target);
      max = Math.max(max, latestSignal.stop, latestSignal.entry, latestSignal.target);
    }
    const span0 = max - min || 1;
    min -= span0 * 0.06;
    max += span0 * 0.06;

    const zonesVisible = result.zones
      .filter(
        (z) =>
          !z.invalidated && z.bottom > min && z.top < max && z.top - z.bottom < (max - min) * 0.28,
      )
      .slice(-4);

    const plotW = Math.max(1, size.w - padR);
    const plotH = Math.max(1, size.h - padT - padB);
    const y = (p: number) => padT + ((max - p) / (max - min)) * plotH;
    const cw = plotW / slice.length;
    const x = (i: number) => i * cw + cw / 2;

    const ticks = Array.from({ length: 6 }, (_, i) => min + ((max - min) * i) / 5);

    const axisEvery = Math.max(1, Math.ceil(slice.length / 6));
    const axisLabels: { i: number; label: string }[] = [];
    for (let i = 0; i < slice.length; i += axisEvery) {
      axisLabels.push({ i, label: fmtAxis(slice[i]!.t, axisStyle) });
    }
    const lastIdx = slice.length - 1;
    if (axisLabels.length > 0 && axisLabels[axisLabels.length - 1]!.i !== lastIdx) {
      axisLabels.push({ i: lastIdx, label: fmtAxis(slice[lastIdx]!.t, axisStyle) });
    }

    return { min, max, y, cw, x, ticks, axisLabels, zonesVisible, plotW, plotH };
  }, [slice, result, axisStyle, latestSignal, size, padR]);

  const { y, cw, x, ticks, axisLabels, zonesVisible, plotW, plotH } = geom;

  const emas = useMemo(
    () => (showEmas && slice.length > 0 ? emaLines(slice, [20, 50]) : null),
    [slice, showEmas],
  );
  const emaPath = (period: 20 | 50) =>
    emas ? emas[period]!.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ") : "";

  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  function handleMoveAt(clientX: number, clientY: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * size.w;
    const py = ((clientY - rect.top) / rect.height) * size.h;
    if (px < 0 || px > size.w - padR || py < padT || py > size.h - padB) {
      setHover(null);
      return;
    }
    const idx = Math.max(0, Math.min(slice.length - 1, Math.round((px - cw / 2) / cw)));
    setHover({ x: x(idx), y: py, idx });
  }

  function handleMove(e: React.MouseEvent) {
    handleMoveAt(e.clientX, e.clientY);
  }

  const touchStart = useRef<{ x: number; y: number } | null>(null);

  function handleTouchStart(e: React.TouchEvent) {
    if (e.touches.length === 0) return;
    touchStart.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY };
    handleMoveAt(e.touches[0]!.clientX, e.touches[0]!.clientY);
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (e.touches.length === 0) return;
    const t = e.touches[0]!;
    handleMoveAt(t.clientX, t.clientY);
    const s = touchStart.current;
    if (s && Math.abs(t.clientX - s.x) > Math.abs(t.clientY - s.y)) {
      e.preventDefault();
    }
  }

  const hovered = hover !== null ? slice[hover.idx] : null;
  const liveColor = dir === 1 ? BULL : dir === -1 ? BEAR : "var(--tvaccent)";
  const orderColor = latestSignal
    ? latestSignal.direction === "BUY"
      ? BULL
      : BEAR
    : "var(--tvaccent)";

  // Translucent reward/loss bands between the active trade's levels — the MT5
  // "position box" look that makes entry, stop and target legible at a glance.
  const bands = latestSignal
    ? {
        loss: bandRect(y(latestSignal.entry), y(latestSignal.stop), padT, size.h - padB),
        reward: bandRect(y(latestSignal.entry), y(latestSignal.target), padT, size.h - padB),
      }
    : null;

  return (
    <div
      ref={wrapRef}
      className="relative h-full touch-pan-y overflow-hidden rounded-lg border border-hairline bg-[var(--chart-well)] shadow-[inset_0_1px_0_oklch(1_0_0/4%)]"
      onMouseMove={handleMove}
      onMouseLeave={() => setHover(null)}
      onTouchMove={handleTouchMove}
      onTouchStart={handleTouchStart}
    >
      <div className="pointer-events-none absolute left-2 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-white/10 bg-[var(--chart-panel)]/90 px-2 py-1 font-mono text-[10px] text-[var(--chart-axis)] backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-1.5 rounded-[1px]" style={{ background: BULL }} />
          OB · Demand
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-1.5 rounded-[1px]" style={{ background: BEAR }} />
          OB · Supply
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0 w-4 border-t border-dashed" style={{ borderColor: LIQ }} />
          Liquidity
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0 w-4 border-t border-dotted" style={{ borderColor: AXIS }} />
          Equilibrium
        </span>
        <span className="flex items-center gap-1">
          <Triangle dir="up" color={BULL} size={7} />
          Signal
        </span>
        {showEmas && (
          <>
            <span className="flex items-center gap-1.5">
              <span
                className="h-0 w-4 border-t-[1.5px]"
                style={{ borderColor: "var(--ema-fast)" }}
              />
              EMA 20
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="h-0 w-4 border-t-[1.5px]"
                style={{ borderColor: "var(--ema-slow)" }}
              />
              EMA 50
            </span>
          </>
        )}
      </div>

      {hovered && (
        <div className="pointer-events-none absolute right-2 top-2 z-10 flex gap-3 rounded-md border border-white/10 bg-[var(--chart-panel)]/90 px-2 py-1 font-mono text-[10px] tabular-nums backdrop-blur-sm">
          <span className="text-[var(--chart-axis)]">{fmtAxis(hovered.t, axisStyle)}</span>
          <span>
            O <span className="text-white">{fmtPrice(hovered.o, inst.digits)}</span>
          </span>
          <span>
            H <span style={{ color: BULL }}>{fmtPrice(hovered.h, inst.digits)}</span>
          </span>
          <span>
            L <span style={{ color: BEAR }}>{fmtPrice(hovered.l, inst.digits)}</span>
          </span>
          <span>
            C{" "}
            <span style={{ color: hovered.c >= hovered.o ? BULL : BEAR }}>
              {fmtPrice(hovered.c, inst.digits)}
            </span>
          </span>
        </div>
      )}

      {latestSignal && (
        <div className="pointer-events-none absolute bottom-9 left-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border border-white/10 bg-[var(--chart-panel)]/90 px-2.5 py-1 font-mono text-[10px] tabular-nums backdrop-blur-sm">
          <span className="flex items-center gap-1.5 font-bold" style={{ color: orderColor }}>
            <Triangle
              dir={latestSignal.direction === "BUY" ? "up" : "down"}
              color={orderColor}
              size={7}
            />
            {latestSignal.direction}
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[var(--chart-axis)]">ENTRY</span>
            <span className="text-white">{fmtPrice(latestSignal.entry, inst.digits)}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[var(--chart-axis)]">SL</span>
            <span style={{ color: BEAR }}>{fmtPrice(latestSignal.stop, inst.digits)}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="text-[var(--chart-axis)]">TP</span>
            <span style={{ color: BULL }}>{fmtPrice(latestSignal.target, inst.digits)}</span>
          </span>
          <span
            className="rounded border px-1 py-px text-[9px] font-semibold"
            style={{
              color: orderColor,
              borderColor: `color-mix(in srgb, ${orderColor} 45%, transparent)`,
            }}
          >
            {latestSignal.rr.toFixed(1)}:1
          </span>
        </div>
      )}

      {slice.length === 0 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
          <div className="relative flex h-12 w-12 items-center justify-center rounded-lg border border-white/10 bg-[var(--chart-panel)]/70">
            <svg viewBox="0 0 24 24" className="h-6 w-6 opacity-60" aria-hidden="true">
              <line x1="7" x2="7" y1="3" y2="21" stroke={BULL} strokeWidth="1.5" />
              <rect x="3.5" y="9" width="7" height="7" fill={BULL} />
              <line x1="17" x2="17" y1="4" y2="20" stroke={BEAR} strokeWidth="1.5" />
              <rect x="13.5" y="5" width="7" height="7" fill={BEAR} />
            </svg>
            <span className="absolute -right-1 -top-1">
              <LiveDot color="var(--tvaccent)" size={7} />
            </span>
          </div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-[var(--chart-axis)]">
            Awaiting live data
          </p>
          <p className="max-w-60 text-[11px] leading-relaxed text-[var(--chart-axis)]/70">
            Connecting to {inst.label} — history and ticks are loading over the websocket.
          </p>
        </div>
      ) : (
        <svg
          ref={svgRef}
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="block h-full w-full"
          role="img"
          aria-label={`${inst.label} ${timeframe} candles`}
          preserveAspectRatio="none"
          style={{ width: "100%", height: "100%" }}
        >
          {ticks.map((p) => (
            <g key={p}>
              <line x1={0} x2={size.w - padR} y1={y(p)} y2={y(p)} stroke={GRID} strokeWidth={1} />
              <text
                x={size.w - padR + 8}
                y={y(p) + 4}
                fontSize={11}
                fill={AXIS}
                className="font-mono tabular-nums"
              >
                {fmtPrice(p, inst.digits)}
              </text>
            </g>
          ))}

          {bands && (
            <g>
              {bands.loss && (
                <>
                  <rect
                    x={0}
                    y={bands.loss.y}
                    width={size.w - padR}
                    height={bands.loss.h}
                    fill={BEAR}
                    opacity={0.07}
                  />
                  <text
                    x={8}
                    y={bands.loss.y + 10}
                    fontSize={9}
                    fill={BEAR}
                    opacity={0.85}
                    className="font-mono font-semibold"
                  >
                    LOSS
                  </text>
                </>
              )}
              {bands.reward && (
                <>
                  <rect
                    x={0}
                    y={bands.reward.y}
                    width={size.w - padR}
                    height={bands.reward.h}
                    fill={BULL}
                    opacity={0.08}
                  />
                  <text
                    x={8}
                    y={bands.reward.y - 5}
                    fontSize={9}
                    fill={BULL}
                    opacity={0.85}
                    className="font-mono font-semibold"
                  >
                    PROFIT
                  </text>
                </>
              )}
            </g>
          )}

          {zonesVisible.map((z, i) => (
            <g key={`z${i}`}>
              <rect
                x={0}
                y={y(z.top)}
                width={size.w - padR}
                height={Math.max(2, y(z.bottom) - y(z.top))}
                fill={z.kind === "demand" ? BULL : BEAR}
                fillOpacity={z.mitigated ? 0.05 : 0.1}
                stroke={z.kind === "demand" ? BULL : BEAR}
                strokeOpacity={0.45}
                strokeDasharray="4 4"
              />
              <text
                x={size.w - padR - 6}
                textAnchor="end"
                y={y(z.top) - 4}
                fontSize={10}
                letterSpacing={0.5}
                fill={z.kind === "demand" ? BULL : BEAR}
                className="font-mono"
              >
                {z.kind === "demand" ? "OB · DEMAND" : "OB · SUPPLY"}
                {z.mitigated ? " ·TAPPED" : ""}
              </text>
            </g>
          ))}

          {result.liquidity.map((l, i) => (
            <g key={`l${i}`}>
              <line
                x1={0}
                x2={size.w - padR}
                y1={y(l)}
                y2={y(l)}
                stroke={LIQ}
                strokeDasharray="6 5"
                strokeWidth={1}
              />
              <text x={8} y={y(l) - 5} fontSize={10} fill={LIQ} className="font-mono tabular-nums">
                LIQ {fmtPrice(l, inst.digits)}
              </text>
            </g>
          ))}

          {result.equilibrium !== null && (
            <g>
              <line
                x1={0}
                x2={size.w - padR}
                y1={y(result.equilibrium)}
                y2={y(result.equilibrium)}
                stroke={AXIS}
                strokeDasharray="2 6"
              />
              <text
                x={size.w - padR - 6}
                y={y(result.equilibrium) - 5}
                fontSize={10}
                textAnchor="end"
                fill={AXIS}
                className="font-mono tabular-nums"
              >
                EQ {fmtPrice(result.equilibrium, inst.digits)}
              </text>
            </g>
          )}

          <g shapeRendering="crispEdges">
            {slice.map((c, i) => {
              const up = c.c >= c.o;
              const col = up ? BULL : BEAR;
              const bodyTop = y(Math.max(c.o, c.c));
              const bodyH = Math.max(1, y(Math.min(c.o, c.c)) - bodyTop);
              return (
                <g key={c.t}>
                  <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth={1} />
                  <rect
                    x={x(i) - cw * 0.3}
                    y={bodyTop}
                    width={cw * 0.6}
                    height={bodyH}
                    fill={col}
                  />
                </g>
              );
            })}
          </g>

          {showEmas && emas && (
            <>
              <polyline
                points={emaPath(20)}
                fill="none"
                stroke="var(--ema-fast)"
                strokeWidth={1.3}
                strokeLinejoin="round"
                opacity={0.9}
              />
              <polyline
                points={emaPath(50)}
                fill="none"
                stroke="var(--ema-slow)"
                strokeWidth={1.3}
                strokeLinejoin="round"
                opacity={0.9}
              />
            </>
          )}

          {result.signals
            .filter(
              (s) =>
                (TF_SIGNAL_KINDS[timeframe] ?? []).includes(s.kind) &&
                s.barIndex >= start &&
                s.barIndex < start + slice.length,
            )
            .map((s) => {
              const i = s.barIndex - start;
              const buy = s.direction === "BUY";
              const col = buy ? BULL : BEAR;
              const py = buy ? y(candles[s.barIndex]!.l) + 14 : y(candles[s.barIndex]!.h) - 14;
              const d = buy
                ? `M ${x(i)} ${py - 9} L ${x(i) - 6} ${py} L ${x(i) + 6} ${py} Z`
                : `M ${x(i)} ${py + 9} L ${x(i) - 6} ${py} L ${x(i) + 6} ${py} Z`;
              return <path key={s.time} d={d} fill={col} />;
            })}

          {latestSignal &&
            (
              [
                ["ENTRY", latestSignal.entry, orderColor],
                ["SL", latestSignal.stop, BEAR],
                ["TP", latestSignal.target, BULL],
              ] as const
            ).map(([label, price, color]) => {
              const py = y(price);
              if (py < padT || py > size.h - padB) return null;
              const rectW = 62;
              return (
                <g key={label}>
                  <line
                    x1={0}
                    x2={size.w - padR}
                    y1={py}
                    y2={py}
                    stroke={color}
                    strokeWidth={1}
                    strokeDasharray="5 4"
                    opacity={0.85}
                  />
                  <text
                    x={4}
                    y={py + 3}
                    fontSize={9}
                    fill={color}
                    className="font-mono font-semibold"
                  >
                    {label}
                  </text>
                  <rect
                    x={size.w - padR - rectW}
                    y={py - 9}
                    width={rectW}
                    height={18}
                    rx={2}
                    fill={color}
                  />
                  <text
                    x={size.w - padR - rectW / 2}
                    y={py + 4}
                    fontSize={10}
                    textAnchor="middle"
                    className="font-mono tabular-nums"
                    fill="white"
                  >
                    {fmtPrice(price, inst.digits)}
                  </text>
                </g>
              );
            })}

          {livePrice > 0 && (
            <g>
              <line
                x1={0}
                x2={size.w - padR}
                y1={y(livePrice)}
                y2={y(livePrice)}
                stroke={liveColor}
                strokeWidth={1.25}
                strokeDasharray="3 3"
                opacity={0.9}
              />
              <rect
                x={size.w - padR - 62}
                y={y(livePrice) - 9}
                width={62}
                height={18}
                rx={2}
                fill={liveColor}
              />
              <text
                x={size.w - padR - 31}
                y={y(livePrice) + 4}
                fontSize={11}
                textAnchor="middle"
                className="font-mono tabular-nums"
                fill="var(--background)"
              >
                {fmtPrice(livePrice, inst.digits)}
              </text>
            </g>
          )}

          {hover && (
            <g pointerEvents="none">
              <line
                x1={hover.x}
                x2={hover.x}
                y1={padT}
                y2={size.h - padB}
                stroke={AXIS}
                strokeOpacity={0.5}
                strokeWidth={1}
              />
              <line
                x1={0}
                x2={size.w - padR}
                y1={hover.y}
                y2={hover.y}
                stroke={AXIS}
                strokeOpacity={0.35}
                strokeWidth={1}
              />
              <rect
                x={size.w - padR - 62}
                y={hover.y - 9}
                width={62}
                height={18}
                rx={2}
                fill="var(--chart-panel, #1e222d)"
              />
              <text
                x={size.w - padR - 31}
                y={hover.y + 4}
                fontSize={11}
                textAnchor="middle"
                className="font-mono tabular-nums"
                fill="white"
              >
                {fmtPrice(y2price(hover.y, geom.min, geom.max, padT, geom.plotH), inst.digits)}
              </text>
            </g>
          )}

          {axisLabels.map(({ i, label }) => (
            <text
              key={`${i}-${label}`}
              x={x(i)}
              y={size.h - 8}
              fontSize={10}
              textAnchor={i === 0 ? "start" : i === slice.length - 1 ? "end" : "middle"}
              fill={AXIS}
              className="font-mono tabular-nums"
            >
              {label}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}

/** Clamps a horizontal band between two price rows to the visible plot area. */
function bandRect(
  a: number,
  b: number,
  top0: number,
  bottom0: number,
): { y: number; h: number } | null {
  const top = Math.max(top0, Math.min(a, b));
  const bottom = Math.min(bottom0, Math.max(a, b));
  return top < bottom ? { y: top, h: bottom - top } : null;
}

/** Inverts the y scale — used to label the crosshair price. */
function y2price(y: number, min: number, max: number, top: number, h: number): number {
  return max - ((y - top) / Math.max(1, h)) * (max - min);
}

export default memo(CandlestickChart);
