import { memo } from "react";
import type { Instrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { changeSince, fmtPrice } from "@/lib/format";
import type { Timeframe } from "@/components/terminal/CandlestickChart";
import { BiasChip, SegmentedControl } from "@/components/terminal/primitives";

const TIMEFRAMES = ["1M", "5M", "15M", "1H", "4H", "1D"] as const;

function MobileInstrumentBarInner({
  inst,
  data,
  quote,
  timeframe,
  onTimeframe,
}: {
  inst: Instrument;
  data: LiveInstrumentData;
  quote: number;
  timeframe: Timeframe;
  onTimeframe: (tf: Timeframe) => void;
}) {
  const change = changeSince(quote, data.h1);
  const changeTone = change > 0 ? "var(--bull)" : change < 0 ? "var(--bear)" : "var(--muted-foreground)";
  const zonesActive = data.result.zones.filter((z) => !z.mitigated && !z.invalidated).length;

  return (
    <div className="shrink-0 border-b border-border bg-panel px-3 pb-1.5 pt-2 sm:px-4 lg:hidden">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-[13px] font-bold tracking-tight text-foreground">
            {inst.derivSymbol}
          </span>
          <span className="min-w-0 truncate text-xs text-muted-foreground/50">{inst.label}</span>
          <BiasChip bias={data.result.bias} />
        </div>
        <div className="flex shrink-0 items-baseline gap-1.5">
          <span className="font-mono text-base font-semibold leading-none tabular-nums text-foreground">
            {fmtPrice(quote, inst.digits)}
          </span>
          <span
            className="font-mono text-[11px] leading-none tabular-nums"
            style={{ color: changeTone }}
          >
            {change > 0 ? "+" : ""}
            {fmtPrice(change, inst.digits)}
          </span>
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <SegmentedControl
          value={timeframe}
          onChange={onTimeframe}
          items={TIMEFRAMES}
          size="sm"
          className="min-w-0"
        />
        <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] text-muted-foreground/50">
          <span>
            ZONES <span className="text-foreground/60">{zonesActive}</span>
          </span>
          <span>
            SIGNALS <span className="text-foreground/60">{data.result.signals.length}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export const MobileInstrumentBar = memo(MobileInstrumentBarInner);
