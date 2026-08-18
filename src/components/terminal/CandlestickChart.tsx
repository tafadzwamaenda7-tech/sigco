import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Candle, EngineResult, Instrument, SignalKind } from "@/lib/signal-engine";
import { fmtAxis, fmtPrice } from "@/lib/format";

export type Timeframe = "1M" | "5M" | "15M" | "1H" | "4H" | "1D";

const TF_SIGNAL_KINDS: Partial<Record<Timeframe, SignalKind[]>> = {
  "1H": ["structure", "sniper", "breakout"],
  "4H": ["range"],
  "5M": ["scalp"],
};

const PAD_T = 12;
const PAD_R_BASE = 60;
const MIN_CANDLES = 24;
const MAX_CANDLES = 160;
const CW_NARROW = 7;
const CW_DESKTOP = 9;

type Hover = { x: number; y: number; idx: number };

const C = {
  bull: "var(--bull)",
  bear: "var(--bear)",
  grid: "rgba(255,255,255,0.04)",
  axis: "rgba(255,255,255,0.28)",
  bsl: "var(--liquidity)",
  ssl: "#a78bfa",
  bos: "var(--tvaccent)",
  choch: "#f472b6",
  mss: "#fb923c",
  eq: "var(--muted-foreground)",
  accent: "var(--tvaccent)",
  panel: "color-mix(in srgb, var(--card) 92%, transparent)",
  panelBorder: "rgba(255,255,255,0.08)",
};

/* ────────── helpers ────────── */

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
   Component
   ════════════════════════════════════════════════════════════════════════ */

function CandlestickChart({
  candles,
  result,
  inst,
  livePrice = 0,
  timeframe,
}: {
  candles: Candle[];
  result: EngineResult;
  inst: Instrument;
  livePrice?: number;
  timeframe: Timeframe;
}) {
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

  /* snap to live when new candles arrive (if we were live before) */
  const wasLiveRef = useRef(true);
  useEffect(() => {
    if (wasLiveRef.current && clampedOffset === 0 && candles.length > 0) {
      /* already at live — no-op */
    }
    wasLiveRef.current = clampedOffset === 0;
  }, [clampedOffset, candles.length]);

  /* wheel pan — native listener to allow preventDefault */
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

  /* mouse drag pan */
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

  /* touch swipe */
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
    /* also update crosshair */
    handleMoveAt(e.touches[0]!.clientX, e.touches[0]!.clientY);
  }, [candles.length, visibleCount, targetCw]);

  /* ── candle slice (using scroll offset) ── */
  const { start, slice } = useMemo(() => {
    const end = candles.length - clampedOffset;
    const s = Math.max(0, end - visibleCount);
    return { start: s, slice: candles.slice(s, end) };
  }, [candles, visibleCount, clampedOffset]);

  const axisStyle: "hour" | "minute" | "day" =
    timeframe === "1M" || timeframe === "15M" ? "minute" : timeframe === "1D" ? "day" : "hour";

  const latestSignal = result.signals[result.signals.length - 1] ?? null;

  /* ── geometry ── */
  const geom = useMemo(() => {
    let min = Infinity, max = -Infinity;
    for (const c of slice) { min = Math.min(min, c.l); max = Math.max(max, c.h); }
    if (slice.length === 0) { min = 0; max = 1; }
    const span0 = max - min || 1;
    const fitLo = min - span0 * 1.5, fitHi = max + span0 * 1.5;
    for (const l of result.liquidity) { if (l >= fitLo && l <= fitHi) { min = Math.min(min, l); max = Math.max(max, l); } }
    if (latestSignal) {
      for (const p of [latestSignal.entry, latestSignal.stop, latestSignal.target]) {
        if (p >= fitLo && p <= fitHi) { min = Math.min(min, p); max = Math.max(max, p); }
      }
    }
    const span1 = max - min || 1;
    min -= span1 * 0.06; max += span1 * 0.06;
    const zonesVisible = result.zones.filter((z) => !z.invalidated && z.bottom > min && z.top < max && z.top - z.bottom < (max - min) * 0.25).slice(-4);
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
  }, [slice, result, axisStyle, latestSignal, size, padR, size.h]);

  const { min: gMin, max: gMax, y, cw, x, ticks, axisLabels, zonesVisible, plotW, plotH } = geom;

  /* ── timestamp → chart index ── */
  const tsIndex = useTimestampIndex(candles);
  const ci = (ts: number) => {
    const global = tsIndex.find(ts);
    const local = global - start;
    return local >= 0 && local < slice.length ? local : -1;
  };

  /* ── session dividers ── */
  const sessionDividers = useMemo(() => {
    const divs: { i: number; label: string }[] = [];
    for (let i = 1; i < slice.length; i++) {
      const prev = new Date(slice[i - 1]!.t);
      const cur = new Date(slice[i]!.t);
      if (prev.getUTCDate() !== cur.getUTCDate()) divs.push({ i, label: cur.toISOString().slice(5, 10) });
      else {
        const pH = prev.getUTCHours(), cH = cur.getUTCHours();
        if (pH < 2 && cH >= 2) divs.push({ i, label: "LON" });
        else if (pH < 7 && cH >= 7) divs.push({ i, label: "NY" });
      }
    }
    return divs;
  }, [slice]);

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

  const hovered = hover !== null ? slice[hover.idx] : null;
  const liveColor = dir === 1 ? C.bull : dir === -1 ? C.bear : C.accent;
  const orderColor = latestSignal ? (latestSignal.direction === "BUY" ? C.bull : C.bear) : C.accent;

  const bands = latestSignal
    ? { loss: bandRect(y(latestSignal.entry), y(latestSignal.stop), PAD_T, size.h - 18), reward: bandRect(y(latestSignal.entry), y(latestSignal.target), PAD_T, size.h - 18) }
    : null;

  /* ── latest marker ── */
  const latestMarker = useMemo(() => {
    if (!latestSignal) return null;
    const sIdx = ci(latestSignal.time);
    if (sIdx >= 0) return { i: sIdx, s: latestSignal };
    for (let k = slice.length - 1; k >= 0; k--) { if (slice[k]!.t <= latestSignal.time) return { i: k, s: latestSignal }; }
    return null;
  }, [latestSignal, start, slice]);

  /* ── visible elements (time-based mapping) ── */
  const visFVGs = useMemo(() => result.fvgs.map((f) => ({ ...f, _ci: ci(f.time) })).filter((f) => f._ci >= 0).slice(-8), [result.fvgs, start, slice.length]);
  const visOBs = useMemo(() => result.orderBlocks.map((ob) => ({ ...ob, _ci: ci(ob.time) })).filter((ob) => ob._ci >= 0 && !ob.displaced).slice(-6), [result.orderBlocks, start, slice.length]);
  const visStruct = useMemo(() => result.structureEvents.map((e) => ({ ...e, _ci: ci(e.time) })).filter((e) => e._ci >= 0), [result.structureEvents, start, slice.length]);
  const visZones = useMemo(() => zonesVisible.map((z) => ({ ...z, _ci: ci(z.time) })).filter((z) => z._ci >= 0), [zonesVisible, start, slice.length]);
  const visSignals = useMemo(() => result.signals.filter((s) => (TF_SIGNAL_KINDS[timeframe] ?? []).includes(s.kind) && s.time !== latestSignal?.time).map((s) => ({ ...s, _ci: ci(s.time) })).filter((s) => s._ci >= 0), [result.signals, timeframe, latestSignal, start, slice.length]);

  /* ── scroll info ── */
  const scrollPct = maxOffset > 0 ? Math.round((clampedOffset / maxOffset) * 100) : 0;
  const [legendOpen, setLegendOpen] = useState(false);

  return (
    <div ref={wrapRef} className="relative h-full overflow-hidden rounded-xl border border-border bg-background"
      onMouseMove={handleMove} onMouseLeave={() => setHover(null)}>

      {/* ═══ TOP BAR ═══ */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between px-3 pt-2">
        {/* OHLC Tooltip */}
        {hovered ? (
          <div className="pointer-events-none flex items-center gap-3 rounded-lg border border-border px-3 py-1 font-mono text-[10px] tabular-nums backdrop-blur-md" style={{ background: C.panel }}>
            <span className="text-muted-foreground/50">{fmtAxis(hovered.t, axisStyle)}</span>
            <span className="text-muted-foreground/60">O<span className="ml-1 text-foreground">{fmtPrice(hovered.o, inst.digits)}</span></span>
            <span className="text-muted-foreground/60">H<span className="ml-1 text-bull">{fmtPrice(hovered.h, inst.digits)}</span></span>
            <span className="text-muted-foreground/60">L<span className="ml-1 text-bear">{fmtPrice(hovered.l, inst.digits)}</span></span>
            <span className="text-muted-foreground/60">C<span className={`ml-1 ${hovered.c >= hovered.o ? "text-bull" : "text-bear"}`}>{fmtPrice(hovered.c, inst.digits)}</span></span>
          </div>
        ) : <div />}

        {/* Right cluster: bias + legend toggle */}
        <div className="flex items-center gap-2">
          {/* Legend toggle */}
          <button onClick={() => setLegendOpen((v) => !v)} className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-md border border-border bg-card/90 text-muted-foreground/50 transition-colors hover:text-foreground/60" title="Chart legend">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="3" width="4" height="2" rx="0.5" /><line x1="7" x2="14" y1="4" y2="4" />
              <rect x="2" y="7" width="4" height="2" rx="0.5" /><line x1="7" x2="14" y1="8" y2="8" />
              <rect x="2" y="11" width="4" height="2" rx="0.5" /><line x1="7" x2="14" y1="12" y2="12" />
            </svg>
          </button>
          {/* Bias badge */}
          <div className="rounded-md border border-border px-2 py-0.5 font-mono text-[8px] font-bold uppercase tracking-wider backdrop-blur-md"
            style={{ background: C.panel, color: result.bias === "bullish" ? C.bull : result.bias === "bearish" ? C.bear : C.eq }}>
            {result.bias === "bullish" ? "BULLISH" : result.bias === "bearish" ? "BEARISH" : "RANGE"}
          </div>
        </div>
      </div>

      {/* ═══ LEGEND PANEL ═══ */}
      {legendOpen && (
        <div className="pointer-events-auto absolute right-3 top-10 z-30 w-48 rounded-lg border border-border p-2.5 font-mono text-[9px] backdrop-blur-md" style={{ background: C.panel }}>
          <p className="mb-2 text-[8px] font-bold uppercase tracking-widest text-muted-foreground/60">Chart Legend</p>
          {[
            { col: C.bull, label: "Bullish FVG / Demand / OB" },
            { col: C.bear, label: "Bearish FVG / Supply / OB" },
            { col: C.bsl, label: "BSL — Buy-side Liquidity" },
            { col: C.ssl, label: "SSL — Sell-side Liquidity" },
            { col: C.bos, label: "BOS — Break of Structure" },
            { col: C.choch, label: "CHoCH — Change of Character" },
            { col: C.mss, label: "MSS — Market Structure Shift" },
            { col: C.eq, label: "EQ — Equilibrium" },
          ].map(({ col, label }) => (
            <div key={label} className="flex items-center gap-2 py-0.5">
              <span className="inline-block h-2 w-2 rounded-sm" style={{ background: col }} />
              <span className="text-muted-foreground/60">{label}</span>
            </div>
          ))}
        </div>
      )}

      {/* ═══ BOTTOM BAR ═══ */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 pb-2">
        {/* Signal strip */}
        {latestSignal && (
          <div className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1 font-mono text-[10px] tabular-nums backdrop-blur-md" style={{ background: C.panel }}>
            <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase" style={{ color: orderColor, background: `color-mix(in srgb, ${orderColor} 12%, transparent)`, border: `1px solid color-mix(in srgb, ${orderColor} 20%, transparent)` }}>
              {latestSignal.direction}
            </span>
            <span className="text-muted-foreground/50">E</span><span className="text-foreground">{fmtPrice(latestSignal.entry, inst.digits)}</span>
            <span className="text-muted-foreground/50">SL</span><span className="text-bear">{fmtPrice(latestSignal.stop, inst.digits)}</span>
            <span className="text-muted-foreground/50">TP</span><span className="text-bull">{fmtPrice(latestSignal.target, inst.digits)}</span>
            <span className="h-2.5 w-px bg-border" />
            <span className="rounded px-1 text-[9px] font-semibold" style={{ color: orderColor }}>{latestSignal.rr.toFixed(1)}R</span>
          </div>
        )}

        {/* Scroll controls */}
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

      {/* ═══ LIVE DOT ═══ */}
      {isLive && livePrice > 0 && (
        <div className="pointer-events-none absolute left-3 bottom-10 z-20 flex items-center gap-1.5 rounded-md border border-border bg-card/85 px-2 py-0.5 backdrop-blur-md">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ background: liveColor }} />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: liveColor }} />
          </span>
          <span className="font-mono text-[8px] font-bold uppercase tracking-wider" style={{ color: liveColor }}>LIVE</span>
        </div>
      )}

      {/* ═══ EMPTY ═══ */}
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
        <svg ref={svgRef} viewBox={`0 0 ${size.w} ${size.h}`} className="block h-full w-full cursor-crosshair" role="img" aria-label={`${inst.label} ${timeframe} chart`} preserveAspectRatio="none" style={{ width: "100%", height: "100%" }}
          onMouseDown={handleMouseDown} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchMove={handleTouchMove}>

          {/* ═══ LAYER 0 — Grid ═══ */}
          {ticks.map((p) => (
            <g key={p}>
              <line x1={0} x2={plotW} y1={y(p)} y2={y(p)} stroke={C.grid} strokeWidth={0.5} />
              <text x={plotW + 10} y={y(p) + 3.5} fontSize={10} fill={C.axis} className="font-mono tabular-nums">{fmtPrice(p, inst.digits)}</text>
            </g>
          ))}
          {sessionDividers.map(({ i: si, label: lbl }) => (
            <g key={`sd-${si}`}>
              <line x1={x(si)} x2={x(si)} y1={PAD_T} y2={size.h - 18} stroke="rgba(255,255,255,0.03)" strokeWidth={1} />
              <rect x={x(si) - 12} y={PAD_T + 2} width={24} height={14} rx={4} fill={C.panel} stroke={C.panelBorder} strokeWidth={0.5} />
              <text x={x(si)} y={PAD_T + 11} fontSize={8} textAnchor="middle" fill="rgba(255,255,255,0.25)" className="font-mono font-semibold tracking-wider">{lbl}</text>
            </g>
          ))}

          {/* ═══ LAYER 1 — Zones, FVGs, OBs (behind candles) ═══ */}

          {/* Supply / Demand zones */}
          {visZones.map((z, i) => {
            const isD = z.kind === "demand";
            const col = isD ? C.bull : C.bear;
            const yT = y(z.top), yB = y(z.bottom);
            const zLeft = clamp(x(z._ci) - cw * 0.5, 0, plotW);
            return (
              <g key={`z${i}`}>
                <rect x={zLeft} y={yT} width={plotW - zLeft} height={Math.max(1, yB - yT)} fill={col} fillOpacity={0.07} />
                <line x1={zLeft} x2={zLeft} y1={yT} y2={yB} stroke={col} strokeWidth={1} strokeOpacity={0.35} />
                <line x1={zLeft} x2={plotW} y1={yT} y2={yT} stroke={col} strokeWidth={0.7} strokeOpacity={0.3} strokeDasharray="2 3" />
                <line x1={zLeft} x2={plotW} y1={yB} y2={yB} stroke={col} strokeWidth={0.7} strokeOpacity={0.3} strokeDasharray="2 3" />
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
                <rect x={fLeft} y={fyT} width={plotW - fLeft} height={Math.max(2, fyB - fyT)} fill={col} fillOpacity={0.08} />
                <line x1={fLeft} x2={plotW} y1={fyT} y2={fyT} stroke={col} strokeWidth={0.8} strokeOpacity={0.35} />
                <line x1={fLeft} x2={plotW} y1={fyB} y2={fyB} stroke={col} strokeWidth={0.8} strokeOpacity={0.35} />
              </g>
            );
          })}

          {/* Order Blocks */}
          {visOBs.map((ob, i) => {
            const col = ob.kind === "demand" ? C.bull : C.bear;
            const obyT = y(ob.top), obyB = y(ob.bottom);
            const obLeft = clamp(x(ob._ci) - cw * 0.5, 0, plotW);
            return (
              <g key={`ob-${i}`}>
                <rect x={obLeft} y={obyT} width={plotW - obLeft} height={Math.max(2, obyB - obyT)} fill={col} fillOpacity={0.06} />
                <line x1={obLeft} x2={obLeft} y1={obyT} y2={obyB} stroke={col} strokeWidth={1.2} strokeOpacity={0.4} />
                <line x1={obLeft} x2={plotW} y1={obyT} y2={obyT} stroke={col} strokeWidth={0.7} strokeOpacity={0.3} strokeDasharray="3 3" />
                <line x1={obLeft} x2={plotW} y1={obyB} y2={obyB} stroke={col} strokeWidth={0.7} strokeOpacity={0.3} strokeDasharray="3 3" />
              </g>
            );
          })}

          {/* Equilibrium */}
          {result.equilibrium !== null && (() => {
            const ey = y(result.equilibrium);
            if (ey < PAD_T || ey > size.h - 18) return null;
            return <line x1={0} x2={plotW} y1={ey} y2={ey} stroke={C.eq} strokeWidth={0.7} strokeOpacity={0.35} strokeDasharray="1 6" />;
          })()}

          {/* Signal bands */}
          {bands?.loss && <rect x={0} y={bands.loss.y} width={plotW} height={bands.loss.h} fill={C.bear} opacity={0.04} />}
          {bands?.reward && <rect x={0} y={bands.reward.y} width={plotW} height={bands.reward.h} fill={C.bull} opacity={0.04} />}

          {/* ═══ LAYER 2 — Candles ═══ */}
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

          {/* ═══ LAYER 3 — Annotations ═══ */}

          {/* FVG / OB / Zone labels — right edge */}
          {(() => {
            const labels: { y: number; text: string; col: string }[] = [];
            for (const f of visFVGs) { const fy = y((f.top + f.bottom) / 2); if (fy >= PAD_T && fy <= size.h - 18) labels.push({ y: fy, text: `FVG ${fmtPrice(f.top, inst.digits)}`, col: f.kind === "bullish" ? C.bull : C.bear }); }
            for (const ob of visOBs) { const oby = y((ob.top + ob.bottom) / 2); if (oby >= PAD_T && oby <= size.h - 18) labels.push({ y: oby, text: ob.kind === "demand" ? "OB ▲" : "OB ▼", col: ob.kind === "demand" ? C.bull : C.bear }); }
            for (const z of visZones) { const zy = y((z.top + z.bottom) / 2); if (zy >= PAD_T && zy <= size.h - 18) labels.push({ y: zy, text: z.kind === "demand" ? "DEMAND" : "SUPPLY", col: z.kind === "demand" ? C.bull : C.bear }); }
            labels.sort((a, b) => a.y - b.y);
            for (let i = 1; i < labels.length; i++) { if (Math.abs(labels[i]!.y - labels[i - 1]!.y) < 14) labels[i]!.y = labels[i - 1]!.y + 14; }
            return labels.map((l, i) => {
              const chipW = l.text.length * 5.5 + 10;
              return (
                <g key={`lbl-${i}`}>
                  <rect x={plotW - chipW - 2} y={l.y - 7} width={chipW} height={14} rx={3} fill={l.col} fillOpacity={0.85} />
                  <text x={plotW - chipW / 2 - 2} y={l.y + 4} fontSize={7} fontWeight={700} textAnchor="middle" fill="var(--background)" className="font-mono">{l.text}</text>
                </g>
              );
            });
          })()}

          {/* BOS / CHoCH / MSS */}
          {visStruct.map((ev, i) => {
            const si = ev._ci;
            const py = y(ev.price);
            if (py < PAD_T || py > size.h - 18) return null;
            const isBOS = ev.kind === "BOS";
            const isBull = ev.direction === "bullish";
            const col = isBOS ? C.bos : C.choch;
            /* label: BOS stays BOS; CHoCH gets "MSS" alias */
            const label = isBOS ? "BOS" : "CHoCH / MSS";
            const cx = x(si), sz = 5;
            const tri = isBull
              ? `M ${cx} ${py - sz * 1.5} L ${cx - sz} ${py - sz * 0.3} L ${cx + sz} ${py - sz * 0.3} Z`
              : `M ${cx} ${py + sz * 1.5} L ${cx - sz} ${py + sz * 0.3} L ${cx + sz} ${py + sz * 0.3} Z`;
            return (
              <g key={`st-${i}`}>
                <path d={tri} fill={col} fillOpacity={0.9} />
                <text x={cx + sz + 3} y={py + 3} fontSize={7} fontWeight={700} fill={col} className="font-mono">{label}</text>
              </g>
            );
          })}

          {/* Liquidity — BSL / SSL badges */}
          {result.liquidity.map((l, i) => {
            const ly = y(l);
            if (ly < PAD_T || ly > size.h - 18) return null;
            const mid = result.equilibrium ?? (gMin + gMax) / 2;
            const isAbove = l > mid;
            const label = isAbove ? "BSL" : "SSL";
            const col = isAbove ? C.bsl : C.ssl;
            return (
              <g key={`lq-${i}`}>
                <line x1={plotW - 20} x2={plotW} y1={ly} y2={ly} stroke={col} strokeWidth={1.5} strokeOpacity={0.7} />
                <rect x={plotW - 50} y={ly - 7} width={28} height={14} rx={3} fill={col} fillOpacity={0.9} />
                <text x={plotW - 36} y={ly + 4} fontSize={7} fontWeight={700} textAnchor="middle" fill="var(--background)" className="font-mono">{label}</text>
              </g>
            );
          })}

          {/* Entry / SL / TP */}
          {latestSignal && (["ENTRY", "SL", "TP"] as const).map((label) => {
            const price = label === "ENTRY" ? latestSignal.entry : label === "SL" ? latestSignal.stop : latestSignal.target;
            const color = label === "ENTRY" ? orderColor : label === "SL" ? C.bear : C.bull;
            const py = y(price);
            if (py < PAD_T || py > size.h - 18) return null;
            const sigIdx = ci(latestSignal.time);
            const lineStart = sigIdx >= 0 ? clamp(x(sigIdx) + cw * 0.5, 0, plotW) : 0;
            return (
              <g key={label}>
                <line x1={lineStart} x2={plotW} y1={py} y2={py} stroke={color} strokeWidth={1} strokeDasharray="4 3" strokeOpacity={0.6} />
                <rect x={plotW - 70} y={py - 8} width={70} height={16} rx={3} fill={color} fillOpacity={0.9} />
                <text x={plotW - 35} y={py + 4} fontSize={8} fontWeight={600} textAnchor="middle" className="font-mono tabular-nums" fill="white">
                  {label} {fmtPrice(price, inst.digits)}
                </text>
              </g>
            );
          })}

          {/* Old signal arrows */}
          {visSignals.map((s) => {
            const si = s._ci;
            const buy = s.direction === "BUY";
            const col = buy ? C.bull : C.bear;
            const py = buy ? y(slice[si]!.l) + 16 : y(slice[si]!.h) - 16;
            const d = buy ? `M ${x(si)} ${py - 8} L ${x(si) - 5} ${py} L ${x(si) + 5} ${py} Z` : `M ${x(si)} ${py + 8} L ${x(si) - 5} ${py} L ${x(si) + 5} ${py} Z`;
            return <path key={s.time} d={d} fill={col} opacity={0.4} />;
          })}

          {/* Latest signal arrow + R:R */}
          {latestMarker && (() => {
            const { s, i: mIdx } = latestMarker;
            const buy = s.direction === "BUY";
            const col = buy ? C.bull : C.bear;
            const bar = slice[mIdx]!;
            const py = buy ? y(bar.l) + 20 : y(bar.h) - 20;
            const apex = buy ? py - 8 : py + 8;
            const d = `M ${x(mIdx)} ${apex} L ${x(mIdx) - 5} ${py} L ${x(mIdx) + 5} ${py} Z`;
            const chipW = 44;
            const chipX = clamp(x(mIdx) - chipW / 2, 0, plotW - chipW);
            const chipY = buy ? py - 26 : py + 10;
            return (
              <g key={`sig-${s.time}`}>
                <path d={d} fill={col} opacity={0.8} />
                <rect x={chipX} y={chipY} width={chipW} height={15} rx={4} fill={col} />
                <text x={chipX + chipW / 2} y={chipY + 11} fontSize={8} fontWeight={700} textAnchor="middle" className="font-mono" fill="white">{s.rr.toFixed(1)}R</text>
              </g>
            );
          })()}

          {/* ═══ LAYER 4 — Live price + crosshair ═══ */}
          {livePrice > 0 && isLive && (
            <g aria-live="polite" aria-atomic="true">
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
          {result.equilibrium !== null && (() => {
            const ey = y(result.equilibrium);
            if (ey < PAD_T || ey > size.h - 18) return null;
            return (
              <g>
                <rect x={plotW - 28} y={ey - 7} width={28} height={14} rx={3} fill={C.panel} stroke={C.panelBorder} strokeWidth={0.5} />
                <text x={plotW - 14} y={ey + 3} fontSize={7} textAnchor="middle" fill={C.eq} fillOpacity={0.7} className="font-mono font-medium">EQ</text>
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
