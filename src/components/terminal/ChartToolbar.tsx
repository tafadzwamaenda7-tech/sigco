import { useEffect, useRef, useState } from "react";
import type { Instrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { changeSince, fmtPrice } from "@/lib/format";
import type { Timeframe } from "@/components/terminal/CandlestickChart";
import { BEAR, BULL, BiasChip, SegmentedControl } from "@/components/terminal/primitives";

const TIMEFRAMES = ["1M", "5M", "15M", "1H", "4H", "1D"] as const;

/** Live price with a brief up/down tint flash whenever the quote ticks. */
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
      className={`rounded-md px-1.5 py-0.5 font-mono text-lg font-semibold leading-none tabular-nums transition-colors duration-fast ${
        flash ? "price-flash" : ""
      }`}
      style={{ color, "--flash-color": color } as React.CSSProperties}
    >
      {fmtPrice(value, digits)}
    </span>
  );
}

/**
 * Slim desktop chart header — the sigco answer to the MT5/TradingView toolbar.
 * Instrument identity + bias on the left, the timeframe switch in the middle,
 * and the live price / change / bid / ask plus engine stats on the right, so
 * the chart itself gets the whole column below it.
 */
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
  const changeTone = change > 0 ? BULL : change < 0 ? BEAR : "var(--foreground)";
  const zonesActive = data.result.zones.filter((z) => !z.mitigated && !z.invalidated).length;

  return (
    <div className="flex shrink-0 flex-nowrap items-center gap-x-3 gap-y-1.5 border-b border-hairline bg-panel px-3 py-1.5 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="font-mono text-[13px] font-bold tracking-tight text-foreground">
          {inst.derivSymbol}
        </span>
        <span className="hidden truncate text-xs text-muted-foreground xl:block">{inst.label}</span>
        <BiasChip bias={data.result.bias} />
      </div>

      <div className="min-w-0 flex-1" />

      <SegmentedControl value={timeframe} onChange={onTimeframe} items={TIMEFRAMES} size="sm" />

      <div className="min-w-0 flex-1" />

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
          <span className="hidden text-right font-mono text-[9px] leading-tight text-muted-foreground 2xl:block">
            <div>
              BID <span className="text-foreground/80">{fmtPrice(bid, inst.digits)}</span>
            </div>
            <div>
              ASK <span className="text-foreground/80">{fmtPrice(ask, inst.digits)}</span>
            </div>
          </span>
        )}
        <span className="hidden items-center gap-3 font-mono text-[10px] text-muted-foreground md:flex">
          <span>
            ZONES <span className="text-foreground">{zonesActive}</span>
          </span>
          <span>
            SIGNALS <span className="text-foreground">{data.result.signals.length}</span>
          </span>
        </span>
      </div>
    </div>
  );
}
