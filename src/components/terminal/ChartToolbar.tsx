import { useEffect, useRef, useState } from "react";
import type { Instrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { changeSince, fmtPrice } from "@/lib/format";
import type { Timeframe } from "@/components/terminal/CandlestickChart";
import { BEAR, BULL, BiasChip, SegmentedControl } from "@/components/terminal/primitives";

const TIMEFRAMES = ["1M", "5M", "15M", "1H", "4H", "1D"] as const;

function PriceFlash({ value, digits }: { value: number; digits: number }) {
  const prev = useRef(value);
  const [dir, setDir] = useState<1 | -1 | 0>(0);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (value === 0 || value === prev.current) return;
    setDir(value > prev.current ? 1 : -1);
    prev.current = value;
    setFlash(true);
    const t = setTimeout(() => {
      setDir(0);
      setFlash(false);
    }, 480);
    return () => clearTimeout(t);
  }, [value]);
  const color = dir === 1 ? BULL : dir === -1 ? BEAR : "var(--foreground)";
  return (
    <span
      className={`rounded-lg px-2 py-0.5 font-mono text-lg font-semibold leading-none tabular-nums transition-colors duration-200 ${
        flash ? "price-flash" : ""
      }`}
      style={{ color, "--flash-color": color } as React.CSSProperties}
    >
      {fmtPrice(value, digits)}
    </span>
  );
}

export function ChartToolbar({
  inst,
  data,
  quote,
  bid,
  ask,
  timeframe,
  onTimeframe,
}: {
  inst: Instrument;
  data: LiveInstrumentData;
  quote: number;
  bid: number;
  ask: number;
  timeframe: Timeframe;
  onTimeframe: (tf: Timeframe) => void;
}) {
  const change = changeSince(quote, data.h1);
  const changeTone = change > 0 ? BULL : change < 0 ? BEAR : "var(--muted-foreground)";
  const zonesActive = data.result.zones.filter((z) => !z.mitigated && !z.invalidated).length;

  return (
    <div className="flex shrink-0 flex-nowrap items-center gap-x-3 gap-y-1.5 border-b border-border bg-panel px-3 py-1.5 sm:px-4">
      {/* Instrument identity */}
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="font-mono text-[13px] font-bold tracking-tight text-foreground">
          {inst.derivSymbol}
        </span>
        <span className="hidden truncate text-xs text-muted-foreground/50 xl:block">{inst.label}</span>
        <BiasChip bias={data.result.bias} />
      </div>

      <div className="min-w-0 flex-1" />

      {/* Timeframe */}
      <SegmentedControl value={timeframe} onChange={onTimeframe} items={TIMEFRAMES} size="sm" />

      <div className="min-w-0 flex-1" />

      {/* Price */}
      <div className="flex shrink-0 items-center gap-3">
        <PriceFlash value={quote} digits={inst.digits} />
        <span
          className="font-mono text-[11px] font-semibold leading-none tabular-nums"
          style={{ color: changeTone }}
        >
          {change > 0 ? "+" : ""}
          {fmtPrice(change, inst.digits)}
        </span>
        {bid > 0 && ask > 0 && (
          <span className="hidden text-right font-mono text-[9px] leading-tight text-muted-foreground/40 2xl:block">
            <div>
              BID <span className="text-foreground/60">{fmtPrice(bid, inst.digits)}</span>
            </div>
            <div>
              ASK <span className="text-foreground/60">{fmtPrice(ask, inst.digits)}</span>
            </div>
          </span>
        )}
        <span className="hidden items-center gap-3 font-mono text-[10px] text-muted-foreground/40 md:flex">
          <span>
            ZONES <span className="text-foreground/60">{zonesActive}</span>
          </span>
          <span>
            SIGNALS <span className="text-foreground/60">{data.result.signals.length}</span>
          </span>
        </span>
      </div>
    </div>
  );
}
