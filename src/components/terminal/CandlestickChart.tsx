import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Candle, EngineResult, Instrument, Signal, SignalTier } from "@/lib/signal-engine";
import { getSignalTier, atr } from "@/lib/signal-engine";
import { fmtAxis, fmtPrice } from "@/lib/format";
import { LiveSignalFeed } from "@/components/terminal/LiveSignalFeed";
import { ExecutionHUD } from "@/components/terminal/ExecutionHUD";
import { GREEN, RED, BiasChip } from "@/components/terminal/primitives";

export type Timeframe = "1M" | "5M" | "15M" | "1H" | "4H" | "1D";

const PAD_T = 12;
const PAD_R_BASE = 60;
const MIN_CANDLES = 24;
const MAX_CANDLES = 160;
const CW_NARROW = 7;
const CW_DESKTOP = 9;

type Hover = { x: number; y: number; idx: number };

const C = {
  bull: "#26a69a",
  bear: "#ef5350",
  chartBg: "#131722",
  grid: "rgba(255,255,255,0.04)",
  axis: "rgba(255,255,255,0.22)",
  bsl: "#2962FF",
  ssl: "#E040FB",
  bos: "#AB47BC",
  choch: "#FF7043",
  mss: "#FFA726",
  eq: "rgba(255,255,255,0.15)",
  accent: "#2962FF",
  neon: "#26a69a",
  panel: "rgba(19, 23, 34, 0.92)",
  panelBorder: "rgba(255,255,255,0.06)",
};

function bandRect(a: number, b: number, top0: number, bottom0: number): { y: number; h: number } | null {
  const top = Math.max(top0, Math.min(a, b));
  const bottom = Math.min(bottom0, Math.max(a, b));
  return top < bottom ? { y: top, h: bottom - top } : null;
}

function y2price(py: number, min: number, max: number, top: number, h: number): number {
  return max - ((py - top) / Math.max(1, h)) * (max - min);
}

function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

function useTimestampIndex(candles: Candle[]) {
  return useMemo(() => {
    const times = candles.map((c) => c.t);
    return {
      find(ts: number): number {
        if (times.length === 0) return -1;
        let lo = 0, hi = times.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (times[mid]! < ts) lo = mid + 1; else hi = mid;
        }
        if (lo > 0 && Math.abs(times[lo - 1]! - ts) < Math.abs(times[lo]! - ts)) lo--;
        return lo;
      },
      times,
    };
  }, [candles]);
}

/* ════════════════════════════════════════════════════════════════════════
   Chart component — signal-driven overlays
   ════════════════════════════════════════════════════════════════════════ */

function CandlestickChart({
  candles,
  result,
  inst,
  livePrice = 0,
  timeframe,
  selectedSignal,
  onSelectSignal,
}: {
  candles: Candle[];
  result: EngineResult;
  inst: Instrument;
  livePrice?: number;
  timeframe: Timeframe;
  selectedSignal?: Signal | null;
  onSelectSignal?: (signal: Signal | null) => void;
}) {
  const hasSelection = selectedSignal != null;

  /* ── drawing tools ── */
  type DrawTool = "none" | "trendline" | "measure";
  type Trendline = { x1: number; y1: number; x2: number; y2: number; p1: number; p2: number };
  type Measurement = { entry: number; stop: number; target: number; entryX: number };
  const [drawTool, setDrawTool] = useState<DrawTool>("none");
  const [trendlines, setTrendlines] = useState<Trendline[]>([]);
  const [drawStep, setDrawStep] = useState(0);
  const [drawStart, setDrawStart] = useState<{ px: number; py: number; price: number } | null>(null);
  const [measurement, setMeasurement] = useState<Measurement | null>(null);
  const [measureStep, setMeasureStep] = useState(0);

  const isDrawing = drawTool !== "none";

  // Escape clears signal selection
  useEffect(() => {
    if (!selectedSignal) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onSelectSignal?.(null); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedSignal, onSelectSignal]);

  /* ── price flash ── */
  const prevPrice = useRef(livePrice);
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const dirTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    if (livePrice === 0 || livePrice === prevPrice.current) return;
    setDir(livePrice > prevPrice.current ? 1 : -1);
    prevPrice.current = livePrice;
    if (dirTimer.current) clearTimeout(dirTimer.current);
    dirTimer.current = setTimeout(() => setDir(0), 600);
    return () => { if (dirTimer.current) clearTimeout(dirTimer.current); };
  }, [livePrice]);

  /* ── sizing ── */
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 600 });
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setSize({ w: Math.max(120, el.clientWidth), h: Math.max(100, el.clientHeight) });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const widestPrice = Math.max(6, fmtPrice(candles[candles.length - 1]?.c ?? 0, inst.digits).length);
  const padR = Math.min(size.w - 80, Math.max(PAD_R_BASE, Math.round(size.w * 0.28)), Math.max(68, Math.round(widestPrice * 6.3) + 14));
  const targetCw = size.w < 640 ? CW_NARROW : CW_DESKTOP;
  const visibleCount = Math.max(MIN_CANDLES, Math.min(MAX_CANDLES, Math.floor(Math.max(1, size.w - padR) / targetCw)));

  /* ── scroll state ── */
  const [scrollOffset, setScrollOffset] = useState(0);
  const isLive = scrollOffset === 0;
  const maxOffset = Math.max(0, candles.length - visibleCount);
  const clampedOffset = clamp(scrollOffset, 0, maxOffset);
  const dragRef = useRef<{ startX: number; startOffset: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      setScrollOffset((prev) => clamp(prev + Math.round(delta * 0.5), 0, Math.max(0, candles.length - visibleCount)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [candles.length, visibleCount]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    dragRef.current = { startX: e.clientX, startOffset: clampedOffset };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = dragRef.current.startX - ev.clientX;
      const candleShift = Math.round(dx / targetCw);
      setScrollOffset(clamp(dragRef.current.startOffset + candleShift, 0, Math.max(0, candles.length - visibleCount)));
    };
    const onUp = () => { dragRef.current = null; window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [clampedOffset, candles.length, visibleCount, targetCw]);

  const touchRef = useRef<{ startX: number; startOffset: number } | null>(null);
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchRef.current = { startX: e.touches[0]!.clientX, startOffset: clampedOffset };
  }, [clampedOffset]);
  const handleTouchEnd = useCallback(() => { touchRef.current = null; }, []);
  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchRef.current || e.touches.length !== 1) return;
    const dx = touchRef.current.startX - e.touches[0]!.clientX;
    const candleShift = Math.round(dx / targetCw);
    setScrollOffset(clamp(touchRef.current.startOffset + candleShift, 0, Math.max(0, candles.length - visibleCount)));
    handleMoveAt(e.touches[0]!.clientX, e.touches[0]!.clientY);
  }, [candles.length, visibleCount, targetCw]);

  /* ── candle slice ── */
  const { start, slice } = useMemo(() => {
    const end = candles.length - clampedOffset;
    const s = Math.max(0, end - visibleCount);
    return { start: s, slice: candles.slice(s, end) };
  }, [candles, visibleCount, clampedOffset]);

  const axisStyle: "hour" | "minute" | "day" =
    timeframe === "1M" || timeframe === "15M" ? "minute" : timeframe === "1D" ? "day" : "hour";

  /* ── timestamp → chart index ── */
  const tsIndex = useTimestampIndex(candles);
  const ci = (ts: number) => {
    const global = tsIndex.find(ts);
    const local = global - start;
    return local >= 0 && local < slice.length ? local : -1;
  };

  /* ── current price & ATR for tier computation ── */
  const currentPrice = livePrice > 0 ? livePrice : (slice[slice.length - 1]?.c ?? 0);
  const atrVal = useMemo(() => {
    const a = atr(candles, 14);
    return a[a.length - 1] ?? 1;
  }, [candles]);

  /* ── signal tiers ── */
  const signalTiers = useMemo(() => {
    const lastGlobal = start + slice.length - 1;
    const tiers = new Map<string, SignalTier>();
    for (const s of result.signals) {
      tiers.set(String(s.time), getSignalTier(s, currentPrice, atrVal, lastGlobal));
    }
    return tiers;
  }, [result.signals, currentPrice, atrVal, start, slice.length]);

  /* ── signal-selected time window for filtering overlays ── */
  const signalWindow = useMemo(() => {
    const anchor = selectedSignal ?? result.signals.find((s) => signalTiers.get(String(s.time)) === "live");
    if (!anchor) return null;
    const H1 = 60 * 60 * 1000;
    return { start: anchor.time - 48 * H1, end: anchor.time + 12 * H1 };
  }, [selectedSignal, result.signals, signalTiers]);

  const inWindow = useCallback((t: number) => !signalWindow || (t >= signalWindow.start && t <= signalWindow.end), [signalWindow]);

  /* ── geometry ── */
  const geom = useMemo(() => {
    let min = Infinity, max = -Infinity;
    for (const c of slice) { min = Math.min(min, c.l); max = Math.max(max, c.h); }
    if (slice.length === 0) { min = 0; max = 1; }
    const span0 = max - min || 1;
    const fitLo = min - span0 * 1.5, fitHi = max + span0 * 1.5;

    // Expand range for selected signal's overlays AND live signal levels
    if (hasSelection && selectedSignal) {
      for (const l of result.liquidity) { if (l >= fitLo && l <= fitHi) { min = Math.min(min, l); max = Math.max(max, l); } }
      for (const p of [selectedSignal.entry, selectedSignal.stop, selectedSignal.target]) {
        if (p >= fitLo && p <= fitHi) { min = Math.min(min, p); max = Math.max(max, p); }
      }
    }
    // Also expand for live signals so their ENTRY/SL/TP lines are visible
    for (const s of result.signals) {
      const tier = signalTiers.get(String(s.time));
      if (tier === "live") {
        for (const p of [s.entry, s.stop, s.target]) {
          if (p >= fitLo && p <= fitHi) { min = Math.min(min, p); max = Math.max(max, p); }
        }
      }
    }

    const span1 = max - min || 1;
    min -= span1 * 0.06; max += span1 * 0.06;

    const zonesVisible = (hasSelection || result.signals.some((s) => signalTiers.get(String(s.time)) === "live"))
      ? result.zones
          .filter((z) => !z.invalidated && z.bottom > min && z.top < max && z.top - z.bottom < (max - min) * 0.25 && inWindow(z.time))
          .map((z) => ({ ...z, _ci: ci(z.time) }))
          .filter((z) => z._ci >= 0)
          .slice(-4)
      : [];
    const plotW = Math.max(1, size.w - padR);
    const plotH = Math.max(1, size.h - PAD_T - 18);
    const yScale = (p: number) => PAD_T + ((max - p) / (max - min)) * plotH;
    const cw = plotW / slice.length;
    const xScale = (i: number) => i * cw + cw / 2;
    const ticks = Array.from({ length: 7 }, (_, i) => min + ((max - min) * i) / 6);
    const axisEvery = Math.max(1, Math.ceil(slice.length / 7));
    const axisLabels: { i: number; label: string }[] = [];
    for (let i = 0; i < slice.length; i += axisEvery) axisLabels.push({ i, label: fmtAxis(slice[i]!.t, axisStyle) });
    const lastIdx = slice.length - 1;
    if (axisLabels.length > 0 && axisLabels[axisLabels.length - 1]!.i !== lastIdx) axisLabels.push({ i: lastIdx, label: fmtAxis(slice[lastIdx]!.t, axisStyle) });
    return { min, max, y: yScale, cw, x: xScale, ticks, axisLabels, zonesVisible, plotW, plotH };
  }, [slice, result, axisStyle, size, padR, size.h, hasSelection, selectedSignal, inWindow, start, signalTiers]);

  const { min: gMin, max: gMax, y, cw, x, ticks, axisLabels, zonesVisible, plotW, plotH } = geom;

  /* ── visible overlay elements (when signal selected OR live signals exist) ── */
  const showOverlays = hasSelection || result.signals.some((s) => signalTiers.get(String(s.time)) === "live");
  const visFVGs = useMemo(() => showOverlays ? result.fvgs.filter((f) => inWindow(f.time)).map((f) => ({ ...f, _ci: ci(f.time) })).filter((f) => f._ci >= 0).slice(-8) : [], [result.fvgs, start, slice.length, showOverlays, inWindow]);
  const visOBs = useMemo(() => showOverlays ? result.orderBlocks.filter((ob) => inWindow(ob.time)).map((ob) => ({ ...ob, _ci: ci(ob.time) })).filter((ob) => ob._ci >= 0 && !ob.displaced).slice(-6) : [], [result.orderBlocks, start, slice.length, showOverlays, inWindow]);
  const visStruct = useMemo(() => showOverlays ? result.structureEvents.filter((e) => inWindow(e.time)).map((e) => ({ ...e, _ci: ci(e.time) })).filter((e) => e._ci >= 0) : [], [result.structureEvents, start, slice.length, showOverlays, inWindow]);
  const visCRT = useMemo(() => showOverlays ? result.crtSignals.filter((c) => inWindow(c.time)).map((c) => ({ ...c, _ci: ci(c.time) })).filter((c) => c._ci >= 0) : [], [result.crtSignals, start, slice.length, showOverlays, inWindow]);
  const visEQL = useMemo(() => showOverlays ? result.eqLiquidity.filter((e) => inWindow(e.time)).map((e) => ({ ...e, _ci: ci(e.time) })).filter((e) => e._ci >= 0) : [], [result.eqLiquidity, start, slice.length, showOverlays, inWindow]);

  /* ── all signals as clickable pins ── */
  const allSignalPins = useMemo(() => {
    return result.signals.map((s) => {
      const global = tsIndex.find(s.time);
      const local = global - start;
      const inView = local >= 0 && local < slice.length;
      const tier = signalTiers.get(String(s.time)) ?? "stale";
      return { ...s, _ci: inView ? local : -1, _inView: inView, _tier: tier };
    });
  }, [result.signals, start, slice.length, tsIndex, signalTiers]);

  /* ── pending signal pins (forward-looking) ── */
  const pendingPins = useMemo(() => {
    return result.pendingSignals.map((s) => {
      const lastBar = slice[slice.length - 1];
      if (!lastBar) return { ...s, _px: 0, _py: 0, _visible: false };
      const px = plotW - 30;
      const buy = s.direction === "BUY";
      const entry = s.predictedEntry ?? s.entry;
      const rawPy = buy ? y(entry) - 14 : y(entry) + 14;
      const py = clamp(rawPy, PAD_T + 10, size.h - 30);
      return { ...s, _px: px, _py: py, _visible: true };
    });
  }, [result.pendingSignals, slice.length, plotW, y, size.h]);

  /* ── hover ── */
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const rafRef = useRef<number>(0);
  function handleMoveAt(clientX: number, clientY: number) {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const py = ((clientY - rect.top) / rect.height) * size.h;
      const px = ((clientX - rect.left) / rect.width) * size.w;
      if (px < 0 || px > size.w - padR || py < PAD_T || py > size.h) { setHover(null); return; }
      const idx = Math.max(0, Math.min(slice.length - 1, Math.round((px - cw / 2) / cw)));
      setHover({ x: x(idx), y: py, idx });
    });
  }
  function handleMove(e: React.MouseEvent) { handleMoveAt(e.clientX, e.clientY); }

  // Keyboard navigation: arrow keys move crosshair, Enter selects signal
  const svgWrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = svgWrapRef.current;
    if (!el) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const idx = hover?.idx ?? (e.key === "ArrowLeft" ? 0 : slice.length - 1);
        const newIdx = clamp(
          idx + (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0),
          0,
          slice.length - 1,
        );
        const c = slice[newIdx];
        if (c) setHover({ x: x(newIdx), y: y((c.h + c.l) / 2), idx: newIdx });
      } else if (e.key === "Enter" && allSignalPins.length > 0) {
        // Select the nearest visible signal
        const visPins = allSignalPins.filter((p) => p._inView);
        if (visPins.length > 0) {
          const curIdx = hover?.idx ?? slice.length - 1;
          const nearest = visPins.reduce((best, p) => Math.abs(p._ci - curIdx) < Math.abs(best._ci - curIdx) ? p : best);
          onSelectSignal?.(selectedSignal?.time === nearest.time ? null : nearest);
        }
      }
    };
    el.addEventListener("keydown", handler);
    return () => el.removeEventListener("keydown", handler);
  }, [hover, slice, x, y, allSignalPins, selectedSignal, onSelectSignal]);

  const hovered = hover !== null ? slice[hover.idx] : null;
  const liveColor = dir === 1 ? C.bull : dir === -1 ? C.bear : C.accent;

  // Bands for selected signal OR first live signal
  const activeForBands = (hasSelection && selectedSignal) ? selectedSignal : result.signals.find((s) => signalTiers.get(String(s.time)) === "live") ?? null;
  const bands = activeForBands
    ? { loss: bandRect(y(activeForBands.entry), y(activeForBands.stop), PAD_T, size.h - 18), reward: bandRect(y(activeForBands.entry), y(activeForBands.target), PAD_T, size.h - 18) }
    : null;

  const [legendOpen, setLegendOpen] = useState(false);

  return (
    <div ref={(el) => { wrapRef.current = el; (svgWrapRef as React.MutableRefObject<HTMLDivElement | null>).current = el; }} className="relative h-full overflow-hidden rounded-xl border border-border/50 outline-none focus-within:ring-1 focus-within:ring-accent/30"
      style={{ background: C.chartBg }}
      onMouseMove={handleMove} onMouseLeave={() => setHover(null)}>

      {/* TOP BAR */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1 px-3 pt-2">
        <div className="flex items-start justify-between">
          {hovered ? (
            <div className="pointer-events-none flex items-center gap-3 rounded-lg border border-border/40 px-3 py-1 font-mono text-[10px] tabular-nums backdrop-blur-md" style={{ background: C.panel }}>
              <span className="text-muted-foreground/40">{fmtAxis(hovered.t, axisStyle)}</span>
              <span className="text-muted-foreground/50">O<span className="ml-1 text-foreground/80">{fmtPrice(hovered.o, inst.digits)}</span></span>
              <span className="text-muted-foreground/50">H<span className="ml-1" style={{ color: C.bull }}>{fmtPrice(hovered.h, inst.digits)}</span></span>
              <span className="text-muted-foreground/50">L<span className="ml-1" style={{ color: C.bear }}>{fmtPrice(hovered.l, inst.digits)}</span></span>
              <span className="text-muted-foreground/50">C<span className="ml-1" style={{ color: hovered.c >= hovered.o ? C.bull : C.bear }}>{fmtPrice(hovered.c, inst.digits)}</span></span>
            </div>
          ) : (
            <div className="pointer-events-auto">
              <LiveSignalFeed result={result} symbol={inst.symbol} />
            </div>
          )}

          <div className="flex items-center gap-2">
            <button onClick={() => setLegendOpen((v) => !v)} className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-md border border-border bg-card/90 text-muted-foreground/50 transition-colors hover:text-foreground/60" title="Chart legend">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="2" y="3" width="4" height="2" rx="0.5" /><line x1="7" x2="14" y1="4" y2="4" />
                <rect x="2" y="7" width="4" height="2" rx="0.5" /><line x1="7" x2="14" y1="8" y2="8" />
                <rect x="2" y="11" width="4" height="2" rx="0.5" /><line x1="7" x2="14" y1="12" y2="12" />
              </svg>
            </button>
            <div className="pointer-events-auto backdrop-blur-md" style={{ background: C.panel }}>
              <BiasChip bias={result.bias} />
            </div>
          </div>
        </div>
      </div>

      {/* LEGEND PANEL */}
      {legendOpen && (
        <div className="pointer-events-auto absolute right-3 top-12 z-30 w-48 rounded-lg border border-border p-2.5 font-mono text-[9px] backdrop-blur-md" style={{ background: C.panel }}>
          <p className="mb-2 text-[8px] font-bold uppercase tracking-widest text-muted-foreground/60">Chart Legend</p>
          {[
            { col: GREEN, label: "BUY signal" },
            { col: RED, label: "SELL signal" },
            { col: C.bull, label: "Bullish FVG / Demand / OB" },
            { col: C.bear, label: "Bearish FVG / Supply / OB" },
            { col: C.bsl, label: "BSL - Buy-side Liquidity" },
            { col: C.ssl, label: "SSL - Sell-side Liquidity" },
            { col: C.bos, label: "BOS - Break of Structure" },
            { col: C.choch, label: "CHoCH - Change of Character" },
            { col: "#fb923c", label: "CRT - Turtle Soup" },
            { col: "#a78bfa", label: "EQH/EQL - Equal H/L" },
            { col: C.eq, label: "EQ - Equilibrium" },
          ].map(({ col, label }) => (
            <div key={label} className="flex items-center gap-2 py-0.5">
              <span className="inline-block h-2 w-2 rounded-sm" style={{ background: col }} />
              <span className="text-muted-foreground/60">{label}</span>
            </div>
          ))}
        </div>
      )}

      {/* BOTTOM BAR */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 pb-2">
        {(() => {
          // Show HUD for selected signal OR first live signal
          const hudSignal = hasSelection && selectedSignal ? selectedSignal : result.signals.find((s) => signalTiers.get(String(s.time)) === "live") ?? null;
          if (!hudSignal) return null;
          const tier = signalTiers.get(String(hudSignal.time));
          return (
            <div className="pointer-events-auto">
              <ExecutionHUD signal={hudSignal} inst={inst} {...(tier != null ? { tier } : {})} />
            </div>
          );
        })()}

        {/* Signal count indicator */}
        {!hasSelection && result.signals.length > 0 && (
          <div className="pointer-events-auto rounded-md border border-border bg-card/85 px-2 py-0.5 font-mono text-[8px] tabular-nums backdrop-blur-md">
            {(() => {
              const liveCount = allSignalPins.filter((p) => p._tier === "live").length;
              const buyCount = result.signals.filter((s) => s.direction === "BUY").length;
              const sellCount = result.signals.filter((s) => s.direction === "SELL").length;
              return (
                <>
                  {liveCount > 0 && (
                    <span style={{ color: GREEN }} className="font-bold">{liveCount} LIVE</span>
                  )}
                  {liveCount > 0 && <span className="text-muted-foreground/40 mx-1"> </span>}
                  <span style={{ color: GREEN }}>B</span>
                  <span className="text-foreground/60">{buyCount}</span>
                  <span className="text-muted-foreground/40 mx-1">/</span>
                  <span style={{ color: RED }}>S</span>
                  <span className="text-foreground/60">{sellCount}</span>
                </>
              );
            })()}
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-1.5">
          {!isLive && (
            <button onClick={() => setScrollOffset(0)} className="rounded-md border border-border bg-card/90 px-2 py-0.5 font-mono text-[8px] font-bold uppercase tracking-wider text-bull backdrop-blur-md transition hover:bg-bull/10">
              GO LIVE
            </button>
          )}
          {clampedOffset > 0 && (
            <div className="rounded-md border border-border bg-card/85 px-2 py-0.5 font-mono text-[8px] tabular-nums text-muted-foreground/50 backdrop-blur-md">
              {candles.length - clampedOffset - visibleCount + 1}–{candles.length - clampedOffset} of {candles.length}
            </div>
          )}
        </div>
      </div>

      {/* DRAWING TOOL PALETTE */}
      <div className="pointer-events-auto absolute left-2 top-1/2 z-20 -translate-y-1/2 flex flex-col gap-1 rounded-lg border border-border bg-card/90 p-1 backdrop-blur-md sm:left-3">
        {([
          { tool: "none" as const, icon: "\u2316", tip: "Cursor" },
          { tool: "trendline" as const, icon: "\u2571", tip: "Trendline" },
          { tool: "measure" as const, icon: "\u25E7", tip: "R:R Measure" },
        ]).map(({ tool, icon, tip }) => (
          <button
            key={tool}
            onClick={(e) => {
              e.stopPropagation();
              setDrawTool(tool);
              setDrawStep(0);
              setDrawStart(null);
              setMeasureStep(0);
              if (tool === "none") setMeasurement(null);
            }}
            title={tip}
            className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors sm:h-8 sm:w-8 ${
              drawTool === tool ? "bg-accent/20 text-accent" : "text-muted-foreground/50 hover:text-foreground/70"
            }`}
          >
            <span className="text-sm leading-none">{icon}</span>
          </button>
        ))}
        {trendlines.length > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); setTrendlines([]); }}
            title="Clear lines"
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground/40 hover:text-destructive"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <line x1="4" y1="4" x2="12" y2="12" />
              <line x1="12" y1="4" x2="4" y2="12" />
            </svg>
          </button>
        )}
      </div>

      {/* Drawing tool hint */}
      {drawTool === "trendline" && drawStep === 1 && (
        <div className="pointer-events-none absolute left-10 top-1/2 z-20 -translate-y-1/2 rounded-md border border-border bg-card/90 px-2 py-1 font-mono text-[8px] text-amber-400 backdrop-blur-md sm:left-14">
          Click to set end point
        </div>
      )}
      {drawTool === "measure" && measureStep > 0 && (
        <div className="pointer-events-none absolute left-10 top-1/2 z-20 -translate-y-1/2 rounded-md border border-border bg-card/90 px-2 py-1 font-mono text-[8px] text-accent backdrop-blur-md sm:left-14">
          {measureStep === 1 ? "Click for SL level" : "Click for TP level"}
        </div>
      )}

      {/* LIVE DOT */}
      {isLive && livePrice > 0 && (
        <div className="pointer-events-none absolute left-3 bottom-10 z-20 flex items-center gap-1.5 rounded-md border border-border bg-card/85 px-2 py-0.5 backdrop-blur-md">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: liveColor }} />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: liveColor }} />
          </span>
          <span className="font-mono text-[8px] font-bold uppercase tracking-wider" style={{ color: liveColor }}>LIVE</span>
        </div>
      )}

      {/* EMPTY */}
      {slice.length === 0 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center">
          <div className="relative">
            <div className="h-14 w-14 rounded-2xl border border-border bg-surface" />
            <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto h-6 w-6 text-muted-foreground/30">
              <line x1="7" x2="7" y1="4" y2="20" stroke="currentColor" strokeWidth="1.5" />
              <rect x="4" y="9" width="6" height="6" rx="1" fill="currentColor" />
              <line x1="17" x2="17" y1="5" y2="19" stroke="currentColor" strokeWidth="1.5" />
              <rect x="14" y="6" width="6" height="6" rx="1" fill="currentColor" />
            </svg>
          </div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground/40">Waiting for data</p>
        </div>
      ) : (
        <svg ref={svgRef} viewBox={`0 0 ${size.w} ${size.h}`} tabIndex={0} className={`block h-full w-full ${isDrawing ? "cursor-crosshair" : "cursor-default"}`} role="img" aria-label={`${inst.label} ${timeframe} chart. Use arrow keys to navigate, Enter to select signals.`} preserveAspectRatio="none" style={{ width: "100%", height: "100%" }}
          onMouseDown={handleMouseDown} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchMove={handleTouchMove}
          onClick={(e) => {
            if (drawTool === "none") return;
            const svg = svgRef.current;
            if (!svg) return;
            const rect = svg.getBoundingClientRect();
            const px = ((e.clientX - rect.left) / rect.width) * size.w;
            const py = ((e.clientY - rect.top) / rect.height) * size.h;
            if (px < 0 || px > plotW || py < PAD_T || py > size.h - 18) return;
            const price = y2price(py, gMin, gMax, PAD_T, plotH);

            if (drawTool === "trendline") {
              if (drawStep === 0) {
                setDrawStart({ px, py, price });
                setDrawStep(1);
              } else {
                if (drawStart) {
                  setTrendlines((prev) => [...prev, { x1: drawStart.px, y1: drawStart.py, x2: px, y2: py, p1: drawStart.price, p2: price }]);
                }
                setDrawStep(0);
                setDrawStart(null);
                setDrawTool("none");
              }
            } else if (drawTool === "measure") {
              if (measureStep === 0) {
                setMeasurement({ entry: price, stop: price, target: price, entryX: px });
                setMeasureStep(1);
              } else if (measureStep === 1) {
                setMeasurement((prev) => prev ? { ...prev, stop: price } : null);
                setMeasureStep(2);
              } else {
                setMeasurement((prev) => prev ? { ...prev, target: price } : null);
                setMeasureStep(0);
                setDrawTool("none");
              }
            }
          }}>

          {ticks.map((p) => (
            <g key={p}>
              <line x1={0} x2={plotW} y1={y(p)} y2={y(p)} stroke={C.grid} strokeWidth={0.5} />
              <text x={plotW + 10} y={y(p) + 3.5} fontSize={10} fill={C.axis} className="font-mono tabular-nums">{fmtPrice(p, inst.digits)}</text>
            </g>
          ))}

          {/* LAYER 1 : Overlays (only when signal selected) */}

          {/* Zones */}
          {zonesVisible.map((z, i) => {
            const isD = z.kind === "demand";
            const col = isD ? C.bull : C.bear;
            const yT = y(z.top), yB = y(z.bottom);
            const zLeft = clamp(x(z._ci) - cw * 0.5, 0, plotW);
            return (
              <g key={`z${i}`}>
                <rect x={zLeft} y={yT} width={plotW - zLeft} height={Math.max(1, yB - yT)} fill={col} fillOpacity={0.06} />
                <line x1={zLeft} x2={zLeft} y1={yT} y2={yB} stroke={col} strokeWidth={1} strokeOpacity={0.3} />
                <line x1={zLeft} x2={plotW} y1={yT} y2={yT} stroke={col} strokeWidth={0.5} strokeOpacity={0.2} strokeDasharray="2 3" />
                <line x1={zLeft} x2={plotW} y1={yB} y2={yB} stroke={col} strokeWidth={0.5} strokeOpacity={0.2} strokeDasharray="2 3" />
              </g>
            );
          })}

          {/* FVGs */}
          {visFVGs.map((f, i) => {
            const col = f.kind === "bullish" ? C.bull : C.bear;
            const fyT = y(f.top), fyB = y(f.bottom);
            const fLeft = clamp(x(f._ci) - cw * 0.5, 0, plotW);
            return (
              <g key={`fvg-${i}`}>
                <rect x={fLeft} y={fyT} width={plotW - fLeft} height={Math.max(2, fyB - fyT)} fill={col} fillOpacity={0.07} />
                <line x1={fLeft} x2={plotW} y1={fyT} y2={fyT} stroke={col} strokeWidth={0.6} strokeOpacity={0.3} />
                <line x1={fLeft} x2={plotW} y1={fyB} y2={fyB} stroke={col} strokeWidth={0.6} strokeOpacity={0.3} />
              </g>
            );
          })}

          {/* OBs */}
          {visOBs.map((ob, i) => {
            const col = ob.kind === "demand" ? C.bull : C.bear;
            const obyT = y(ob.top), obyB = y(ob.bottom);
            const obLeft = clamp(x(ob._ci) - cw * 0.5, 0, plotW);
            return (
              <g key={`ob-${i}`}>
                <rect x={obLeft} y={obyT} width={plotW - obLeft} height={Math.max(2, obyB - obyT)} fill={col} fillOpacity={0.05} />
                <line x1={obLeft} x2={obLeft} y1={obyT} y2={obyB} stroke={col} strokeWidth={1} strokeOpacity={0.35} />
                <line x1={obLeft} x2={plotW} y1={obyT} y2={obyT} stroke={col} strokeWidth={0.5} strokeOpacity={0.2} strokeDasharray="3 3" />
                <line x1={obLeft} x2={plotW} y1={obyB} y2={obyB} stroke={col} strokeWidth={0.5} strokeOpacity={0.2} strokeDasharray="3 3" />
              </g>
            );
          })}

          {/* Equilibrium */}
          {showOverlays && result.equilibrium !== null && (() => {
            const ey = y(result.equilibrium);
            if (ey < PAD_T || ey > size.h - 18) return null;
            return <line x1={0} x2={plotW} y1={ey} y2={ey} stroke={C.eq} strokeWidth={0.7} strokeOpacity={0.35} strokeDasharray="1 6" />;
          })()}

          {/* Signal bands (loss/reward zones) */}
          {bands?.loss && <rect x={0} y={bands.loss.y} width={plotW} height={bands.loss.h} fill={C.bear} opacity={0.03} />}
          {bands?.reward && <rect x={0} y={bands.reward.y} width={plotW} height={bands.reward.h} fill={C.bull} opacity={0.03} />}

          {/* LAYER 2 : Candles */}
          <g shapeRendering="crispEdges">
            {slice.map((c, i) => {
              const up = c.c >= c.o;
              const col = up ? C.bull : C.bear;
              const bodyTop = y(Math.max(c.o, c.c));
              const bodyH = Math.max(1, y(Math.min(c.o, c.c)) - bodyTop);
              const live = i === slice.length - 1 && isLive;
              const bodyW = cw * 0.55;
              return (
                <g key={c.t}>
                  <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} stroke={live ? C.accent : col} strokeWidth={live ? 1.5 : 0.8} />
                  {!live && cw > 6 && (
                    <>
                      <line x1={x(i) - cw * 0.15} x2={x(i) + cw * 0.15} y1={y(c.h)} y2={y(c.h)} stroke={col} strokeWidth={0.6} />
                      <line x1={x(i) - cw * 0.15} x2={x(i) + cw * 0.15} y1={y(c.l)} y2={y(c.l)} stroke={col} strokeWidth={0.6} />
                    </>
                  )}
                  <rect x={x(i) - bodyW / 2} y={bodyTop} width={bodyW} height={bodyH} fill={live ? "var(--background)" : col} stroke={live ? C.accent : col} strokeWidth={live ? 1.2 : 0.7} rx={cw > 10 ? 1 : 0} />
                </g>
              );
            })}
          </g>

          {/* LAYER 2B : User Drawings */}

          {/* Trendlines */}
          {trendlines.map((tl, i) => (
            <g key={`tl-${i}`}>
              <line x1={tl.x1} y1={tl.y1} x2={tl.x2} y2={tl.y2} stroke="#f59e0b" strokeWidth={1.2} strokeOpacity={0.8} />
              {/* Extend line to edges */}
              {(() => {
                const dx = tl.x2 - tl.x1;
                const dy = tl.y2 - tl.y1;
                if (Math.abs(dx) < 0.01) return null;
                const slope = dy / dx;
                const extX1 = 0;
                const extY1 = tl.y1 + slope * (extX1 - tl.x1);
                const extX2 = plotW;
                const extY2 = tl.y1 + slope * (extX2 - tl.x1);
                return <line x1={extX1} y1={extY1} x2={extX2} y2={extY2} stroke="#f59e0b" strokeWidth={0.6} strokeOpacity={0.3} strokeDasharray="4 4" />;
              })()}
            </g>
          ))}

          {/* Trendline drawing in progress */}
          {drawTool === "trendline" && drawStep === 1 && drawStart && (
            <line x1={drawStart.px} y1={drawStart.py} x2={drawStart.px} y2={drawStart.py} stroke="#f59e0b" strokeWidth={1} strokeOpacity={0.5} strokeDasharray="3 3" />
          )}

          {/* Measurement */}
          {measurement && (() => {
            const eY = y(measurement.entry);
            const sY = y(measurement.stop);
            const tY = y(measurement.target);
            const risk = Math.abs(measurement.entry - measurement.stop);
            const reward = Math.abs(measurement.target - measurement.entry);
            const rr = risk > 0 ? reward / risk : 0;
            const isBuy = measurement.target > measurement.entry;
            const lossCol = C.bear;
            const winCol = C.bull;
            return (
              <g>
                {/* Loss zone */}
                <rect x={0} y={Math.min(eY, sY)} width={plotW} height={Math.abs(sY - eY)} fill={lossCol} fillOpacity={0.04} />
                {/* Win zone */}
                <rect x={0} y={Math.min(eY, tY)} width={plotW} height={Math.abs(tY - eY)} fill={winCol} fillOpacity={0.04} />
                {/* Entry line */}
                <line x1={measurement.entryX} x2={plotW} y1={eY} y2={eY} stroke={C.accent} strokeWidth={0.8} strokeDasharray="4 3" strokeOpacity={0.6} />
                <rect x={plotW - 68} y={eY - 7} width={68} height={14} rx={3} fill={C.accent} fillOpacity={0.9} />
                <text x={plotW - 34} y={eY + 3.5} fontSize={7} fontWeight={600} textAnchor="middle" className="font-mono" fill="white">ENTRY {fmtPrice(measurement.entry, inst.digits)}</text>
                {/* SL line */}
                <line x1={measurement.entryX} x2={plotW} y1={sY} y2={sY} stroke={lossCol} strokeWidth={0.8} strokeDasharray="4 3" strokeOpacity={0.6} />
                <rect x={plotW - 60} y={sY - 7} width={60} height={14} rx={3} fill={lossCol} fillOpacity={0.9} />
                <text x={plotW - 30} y={sY + 3.5} fontSize={7} fontWeight={600} textAnchor="middle" className="font-mono" fill="white">SL {fmtPrice(measurement.stop, inst.digits)}</text>
                {/* TP line */}
                <line x1={measurement.entryX} x2={plotW} y1={tY} y2={tY} stroke={winCol} strokeWidth={0.8} strokeDasharray="4 3" strokeOpacity={0.6} />
                <rect x={plotW - 60} y={tY - 7} width={60} height={14} rx={3} fill={winCol} fillOpacity={0.9} />
                <text x={plotW - 30} y={tY + 3.5} fontSize={7} fontWeight={600} textAnchor="middle" className="font-mono" fill="white">TP {fmtPrice(measurement.target, inst.digits)}</text>
                {/* R:R badge */}
                <rect x={measurement.entryX + 4} y={Math.min(eY, sY, tY) - 16} width={56} height={14} rx={3} fill={C.panel} stroke={rr >= 1.5 ? winCol : lossCol} strokeWidth={0.7} />
                <text x={measurement.entryX + 32} y={Math.min(eY, sY, tY) - 6} fontSize={8} fontWeight={700} textAnchor="middle" className="font-mono" fill={rr >= 1.5 ? winCol : lossCol}>{rr.toFixed(1)}R</text>
              </g>
            );
          })()}

          {/* LAYER 3 : Annotations (only when signal selected) */}

          {/* FVG / OB / Zone labels - right edge */}
          {showOverlays && (() => {
            const labels: { y: number; text: string; col: string }[] = [];
            for (const f of visFVGs) { const fy = y((f.top + f.bottom) / 2); if (fy >= PAD_T && fy <= size.h - 18) labels.push({ y: fy, text: `FVG ${fmtPrice(f.top, inst.digits)}`, col: f.kind === "bullish" ? C.bull : C.bear }); }
            for (const ob of visOBs) { const oby = y((ob.top + ob.bottom) / 2); if (oby >= PAD_T && oby <= size.h - 18) labels.push({ y: oby, text: ob.kind === "demand" ? "OB ▲" : "OB ▼", col: ob.kind === "demand" ? C.bull : C.bear }); }
            for (const z of zonesVisible) { const zy = y((z.top + z.bottom) / 2); if (zy >= PAD_T && zy <= size.h - 18) labels.push({ y: zy, text: z.kind === "demand" ? "DMN" : "SUP", col: z.kind === "demand" ? C.bull : C.bear }); }
            labels.sort((a, b) => a.y - b.y);
            for (let i = 1; i < labels.length; i++) { if (Math.abs(labels[i]!.y - labels[i - 1]!.y) < 14) labels[i]!.y = labels[i - 1]!.y + 14; }
            return labels.map((l, i) => {
              const chipW = l.text.length * 5.5 + 10;
              return (
                <g key={`lbl-${i}`}>
                  <rect x={plotW - chipW - 2} y={l.y - 5} width={chipW} height={10} rx={2} fill={l.col} fillOpacity={0.15} stroke={l.col} strokeWidth={0.5} strokeOpacity={0.3} />
                  <text x={plotW - chipW / 2 - 2} y={l.y + 3} fontSize={6} fontWeight={600} textAnchor="middle" fill={l.col} className="font-mono">{l.text}</text>
                </g>
              );
            });
          })()}

          {/* BOS / CHoCH */}
          {visStruct.map((ev, i) => {
            const si = ev._ci;
            const py = y(ev.price);
            if (py < PAD_T || py > size.h - 18) return null;
            const isBOS = ev.kind === "BOS";
            const isBull = ev.direction === "bullish";
            const col = isBOS ? C.bos : C.choch;
            const label = isBOS ? "BOS" : "CHoCH";
            const cx = x(si), sz = 4;
            const tri = isBull
              ? `M ${cx} ${py - sz * 1.5} L ${cx - sz} ${py - sz * 0.3} L ${cx + sz} ${py - sz * 0.3} Z`
              : `M ${cx} ${py + sz * 1.5} L ${cx - sz} ${py + sz * 0.3} L ${cx + sz} ${py + sz * 0.3} Z`;
            return (
              <g key={`st-${i}`}>
                <path d={tri} fill={col} fillOpacity={0.85} />
                <text x={cx + sz + 2} y={py + 3} fontSize={6} fontWeight={700} fill={col} className="font-mono">{label}</text>
              </g>
            );
          })}

          {/* Liquidity - BSL / SSL */}
          {showOverlays && result.liquidity.map((l, i) => {
            const ly = y(l);
            if (ly < PAD_T || ly > size.h - 18) return null;
            const mid = result.equilibrium ?? (gMin + gMax) / 2;
            const isAbove = l > mid;
            const label = isAbove ? "BSL" : "SSL";
            const col = isAbove ? C.bsl : C.ssl;
            return (
              <g key={`lq-${i}`}>
                <line x1={plotW - 16} x2={plotW} y1={ly} y2={ly} stroke={col} strokeWidth={1.5} strokeOpacity={0.7} />
                <rect x={plotW - 44} y={ly - 6} width={24} height={12} rx={3} fill={col} fillOpacity={0.85} />
                <text x={plotW - 32} y={ly + 3.5} fontSize={6.5} fontWeight={700} textAnchor="middle" fill="var(--background)" className="font-mono">{label}</text>
              </g>
            );
          })}

          {/* CRT / Turtle Soup */}
          {visCRT.map((crt, i) => {
            const ci2 = crt._ci;
            const sy = y(crt.sweepLevel);
            const my = y(crt.midpoint);
            if (sy < PAD_T || sy > size.h - 18) return null;
            const col = crt.direction === "bullish" ? C.bull : C.bear;
            const cx2 = x(ci2);
            const sz = 3.5;
            const tri = crt.direction === "bullish"
              ? `M ${cx2} ${sy + sz * 1.5} L ${cx2 - sz} ${sy + sz * 0.3} L ${cx2 + sz} ${sy + sz * 0.3} Z`
              : `M ${cx2} ${sy - sz * 1.5} L ${cx2 - sz} ${sy - sz * 0.3} L ${cx2 + sz} ${sy - sz * 0.3} Z`;
            return (
              <g key={`crt-${i}`}>
                <line x1={x(Math.max(0, ci2 - 3))} x2={cx2} y1={sy} y2={sy} stroke={col} strokeWidth={0.6} strokeDasharray="2 2" strokeOpacity={0.5} />
                <line x1={cx2} x2={cx2} y1={sy} y2={my} stroke={col} strokeWidth={0.5} strokeDasharray="1 2" strokeOpacity={0.35} />
                <path d={tri} fill={col} fillOpacity={0.85} />
                <rect x={cx2 + sz + 2} y={sy - 6} width={26} height={12} rx={3} fill={col} fillOpacity={0.85} />
                <text x={cx2 + sz + 15} y={sy + 3.5} fontSize={6} fontWeight={700} textAnchor="middle" fill="var(--background)" className="font-mono">CRT</text>
              </g>
            );
          })}

          {/* EQH / EQL */}
          {visEQL.map((eq, i) => {
            const ey = y(eq.level);
            if (ey < PAD_T || ey > size.h - 18) return null;
            const col = "#a78bfa";
            const label = eq.kind;
            return (
              <g key={`eql-${i}`}>
                <line x1={0} x2={plotW} y1={ey} y2={ey} stroke={col} strokeWidth={0.7} strokeDasharray="6 4" strokeOpacity={0.5} />
                <rect x={2} y={ey - 6} width={28} height={12} rx={3} fill={col} fillOpacity={0.85} />
                <text x={16} y={ey + 3.5} fontSize={6} fontWeight={700} textAnchor="middle" fill="var(--background)" className="font-mono">{label}</text>
              </g>
            );
          })}

          {/* Entry / SL / TP lines — for live signals + selected */}
          {(() => {
            const labels: { y: number; text: string; col: string; price: number; sigTime: number }[] = [];
            const rendered = new Set<string>();

            // Collect from live signals
            for (const s of allSignalPins) {
              if (s._tier !== "live") continue;
              const key = `etp-${s.time}`;
              if (rendered.has(key)) continue;
              rendered.add(key);
              const buy = s.direction === "BUY";
              const entryCol = buy ? GREEN : RED;
              labels.push({ y: y(s.entry), text: `ENTRY ${fmtPrice(s.entry, inst.digits)}`, col: entryCol, price: s.entry, sigTime: s.time });
              labels.push({ y: y(s.stop), text: `SL ${fmtPrice(s.stop, inst.digits)}`, col: C.bear, price: s.stop, sigTime: s.time });
              labels.push({ y: y(s.target), text: `TP ${fmtPrice(s.target, inst.digits)}`, col: C.bull, price: s.target, sigTime: s.time });
            }

            // Also add from selected signal (if not already live)
            if (hasSelection && selectedSignal) {
              const tier = signalTiers.get(String(selectedSignal.time));
              if (tier !== "live") {
                const buy = selectedSignal.direction === "BUY";
                const entryCol = buy ? GREEN : RED;
                labels.push({ y: y(selectedSignal.entry), text: `ENTRY ${fmtPrice(selectedSignal.entry, inst.digits)}`, col: entryCol, price: selectedSignal.entry, sigTime: selectedSignal.time });
                labels.push({ y: y(selectedSignal.stop), text: `SL ${fmtPrice(selectedSignal.stop, inst.digits)}`, col: C.bear, price: selectedSignal.stop, sigTime: selectedSignal.time });
                labels.push({ y: y(selectedSignal.target), text: `TP ${fmtPrice(selectedSignal.target, inst.digits)}`, col: C.bull, price: selectedSignal.target, sigTime: selectedSignal.time });
              }
            }

            // Collision avoidance: sort by y, push apart if too close
            labels.sort((a, b) => a.y - b.y);
            for (let i = 1; i < labels.length; i++) {
              if (Math.abs(labels[i]!.y - labels[i - 1]!.y) < 16) {
                labels[i]!.y = labels[i - 1]!.y + 16;
              }
            }

            return labels.map((l, i) => {
              if (l.y < PAD_T || l.y > size.h - 18) return null;
              const sigIdx = ci(l.sigTime);
              const lineStart = sigIdx >= 0 ? clamp(x(sigIdx) + cw * 0.5, 0, plotW) : 0;
              const chipW = l.text.length * 5.5 + 10;
              return (
                <g key={`etp-${i}`}>
                  <line x1={lineStart} x2={plotW} y1={l.y} y2={l.y} stroke={l.col} strokeWidth={0.8} strokeDasharray="4 3" strokeOpacity={0.5} />
                  <rect x={plotW - chipW - 2} y={l.y - 7} width={chipW} height={14} rx={3} fill={l.col} fillOpacity={0.9} />
                  <text x={plotW - chipW / 2 - 2} y={l.y + 3.5} fontSize={7} fontWeight={600} textAnchor="middle" className="font-mono tabular-nums" fill="white">
                    {l.text}
                  </text>
                </g>
              );
            });
          })()}

          {/* LAYER 4 : Signal pins (BUY / SELL) — tier-based opacity */}
          {allSignalPins.map((s) => {
            const buy = s.direction === "BUY";
            const col = buy ? GREEN : RED;
            const isSelected = selectedSignal?.time === s.time;
            const text = buy ? "BUY" : "SELL";
            const textW = text.length * 6 + 12;

            // Tier-based opacity
            let opacity: number;
            if (isSelected) opacity = 1;
            else if (s._tier === "live") opacity = 0.95;
            else if (s._tier === "pending") opacity = 0.7;
            else if (s._tier === "stale") opacity = 0.35;
            else opacity = 0.12; // dead

            let px: number, py: number;
            if (s._inView && s._ci >= 0) {
              px = x(s._ci);
              // Pin at ENTRY level (the actionable price)
              py = clamp(y(s.entry), PAD_T + 20, size.h - 36);
            } else {
              const globalIdx = tsIndex.find(s.time);
              px = globalIdx < start ? 20 : plotW - 20;
              py = clamp(y(s.entry), PAD_T + 20, size.h - 36);
            }

            const apex = buy ? py - 10 : py + 10;
            const d = `M ${px} ${apex} L ${px - 7} ${py} L ${px + 7} ${py} Z`;
            const textX = clamp(px - textW / 2, 2, plotW - textW - 2);
            const textY = buy ? apex - 8 : apex + 14;
            return (
              <g
                key={s.time}
                style={{ cursor: "pointer" }}
                onClick={(e) => { e.stopPropagation(); onSelectSignal?.(isSelected ? null : s); }}
                opacity={opacity}
              >
                {isSelected && <circle cx={px} cy={py} r={18} fill={col} fillOpacity={0.08} stroke={col} strokeWidth={1.5} strokeOpacity={0.4} />}
                <path d={d} fill={col} opacity={isSelected ? 1 : 0.85} />
                <rect x={textX} y={textY - 8} width={textW} height={16} rx={4} fill={col} fillOpacity={isSelected ? 0.95 : 0.85} />
                <text x={textX + textW / 2} y={textY + 4} fontSize={9} fontWeight={900} textAnchor="middle" fill="var(--background)" className="font-mono">{text}</text>
                {/* R:R chip — always visible for live signals, only on selection for others */}
                {(isSelected || s._tier === "live") && (() => {
                  const chipW = 40;
                  const chipX = clamp(px - chipW / 2, 0, plotW - chipW);
                  const chipY = buy ? textY - 20 : textY + 16;
                  return (
                    <>
                      <rect x={chipX} y={chipY} width={chipW} height={13} rx={3} fill={C.panel} stroke={col} strokeWidth={0.7} />
                      <text x={chipX + chipW / 2} y={chipY + 10} fontSize={7} fontWeight={700} textAnchor="middle" className="font-mono" fill={col}>{s.rr.toFixed(1)}R</text>
                    </>
                  );
                })()}
              </g>
            );
          })}

          {/* LAYER 4b : Pending signal pins (dashed, dimmer) */}
          {pendingPins.map((s, i) => {
            const buy = s.direction === "BUY";
            const col = buy ? GREEN : RED;
            const dimCol = `color-mix(in srgb, ${col} 55%, transparent)`;
            const text = buy ? "PENDING BUY" : "PENDING SELL";
            const textW = text.length * 5.5 + 12;
            const textX = clamp(s._px - textW / 2, 2, plotW - textW - 2);
            const textY = buy ? s._py - 18 : s._py + 12;

            return (
              <g
                key={`pending-${s.time}-${i}`}
                style={{ cursor: "pointer" }}
                onClick={(e) => { e.stopPropagation(); onSelectSignal?.(selectedSignal?.time === s.time ? null : s); }}
                opacity={selectedSignal && selectedSignal.time !== s.time ? 0.15 : 0.7}
              >
                {/* Dashed predicted entry line */}
                <line x1={0} x2={plotW} y1={s._py} y2={s._py} stroke={col} strokeWidth={0.6} strokeDasharray="4 4" strokeOpacity={0.3} />
                {/* Dashed triangle */}
                <path
                  d={buy ? `M ${s._px} ${s._py - 10} L ${s._px - 6} ${s._py} L ${s._px + 6} ${s._py} Z` : `M ${s._px} ${s._py + 10} L ${s._px - 6} ${s._py} L ${s._px + 6} ${s._py} Z`}
                  fill="none"
                  stroke={col}
                  strokeWidth={1.2}
                  strokeDasharray="3 2"
                  strokeOpacity={0.6}
                />
                {/* Label background */}
                <rect x={textX} y={textY - 7} width={textW} height={14} rx={3} fill={C.panel} stroke={col} strokeWidth={0.5} strokeDasharray="3 2" strokeOpacity={0.4} />
                <text x={textX + textW / 2} y={textY + 4} fontSize={7.5} fontWeight={700} textAnchor="middle" fill={dimCol} className="font-mono">{text}</text>
                {/* Proximity chip */}
                {s.proximity != null && s.proximity > 0 && (() => {
                  const pct = Math.round(s.proximity * 100);
                  const chipW = 28;
                  const chipX = clamp(s._px - chipW / 2, 0, plotW - chipW);
                  const chipY = buy ? textY - 16 : textY + 12;
                  return (
                    <>
                      <rect x={chipX} y={chipY} width={chipW} height={10} rx={2} fill={C.panel} stroke={col} strokeWidth={0.4} strokeOpacity={0.3} />
                      <text x={chipX + chipW / 2} y={chipY + 7.5} fontSize={6} fontWeight={600} textAnchor="middle" className="font-mono" fill={dimCol}>{pct}%</text>
                    </>
                  );
                })()}
              </g>
            );
          })}

          {/* LAYER 5 : Live price + crosshair */}
          {livePrice > 0 && isLive && (
            <g aria-hidden="true">
              <line x1={0} x2={plotW} y1={y(livePrice)} y2={y(livePrice)} stroke={liveColor} strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.8} />
              <rect x={plotW - 56} y={y(livePrice) - 9} width={56} height={18} rx={4} fill={liveColor} />
              <text x={plotW - 28} y={y(livePrice) + 4} fontSize={10} textAnchor="middle" className="font-mono tabular-nums" fill="var(--background)" fontWeight={600}>{fmtPrice(livePrice, inst.digits)}</text>
            </g>
          )}

          {hover && (
            <g pointerEvents="none">
              <line x1={hover.x} x2={hover.x} y1={PAD_T} y2={size.h - 18} stroke="rgba(255,255,255,0.08)" strokeWidth={0.7} />
              <line x1={0} x2={plotW} y1={hover.y} y2={hover.y} stroke="rgba(255,255,255,0.06)" strokeWidth={0.7} />
              <rect x={plotW - 56} y={hover.y - 8} width={56} height={16} rx={4} fill={C.panel} stroke={C.panelBorder} strokeWidth={0.5} />
              <text x={plotW - 28} y={hover.y + 4} fontSize={10} textAnchor="middle" className="font-mono tabular-nums" fill="rgba(255,255,255,0.9)">
                {fmtPrice(y2price(hover.y, gMin, gMax, PAD_T, plotH), inst.digits)}
              </text>
            </g>
          )}

          {/* EQ badge */}
          {showOverlays && result.equilibrium !== null && (() => {
            const ey = y(result.equilibrium);
            if (ey < PAD_T || ey > size.h - 18) return null;
            return (
              <g>
                <rect x={plotW - 24} y={ey - 6} width={24} height={12} rx={3} fill={C.panel} stroke={C.panelBorder} strokeWidth={0.5} />
                <text x={plotW - 12} y={ey + 3} fontSize={6.5} textAnchor="middle" fill={C.eq} fillOpacity={0.7} className="font-mono font-medium">EQ</text>
              </g>
            );
          })()}

          {/* Time axis */}
          {axisLabels.map(({ i: idx, label: lbl }) => (
            <text key={`${idx}-${lbl}`} x={x(idx)} y={size.h - 4} fontSize={9} textAnchor={idx === 0 ? "start" : idx === slice.length - 1 ? "end" : "middle"} fill={C.axis} className="font-mono tabular-nums">{lbl}</text>
          ))}
        </svg>
      )}
    </div>
  );
}

export default memo(CandlestickChart);
