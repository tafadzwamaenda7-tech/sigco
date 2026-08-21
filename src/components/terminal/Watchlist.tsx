import { useDeferredValue, useCallback, useMemo, useRef, useState } from "react";
import { Search, Star } from "lucide-react";
import { type Instrument } from "@/lib/signal-engine";
import type { LiveInstrumentData } from "@/lib/live-data";
import { changeSince, fmtPrice } from "@/lib/format";
import { Sparkline } from "@/components/terminal/Sparkline";
import { LiveDot } from "@/components/terminal/primitives";

type Row = Instrument & {
  d: LiveInstrumentData | undefined;
  change: number;
  changePct: number;
  tone: "up" | "down" | "flat";
  spark: number[];
};

function RowItem({
  row,
  active,
  pinned,
  onSelect,
  onToggleFavorite,
  register,
}: {
  row: Row;
  active: boolean;
  pinned: boolean;
  onSelect: (symbol: string) => void;
  onToggleFavorite: (symbol: string) => void;
  register: (symbol: string, el: HTMLElement | null) => void;
}) {
  const live = row.d?.feed === "live";
  const price = row.d?.quote ?? 0;
  const toneClass =
    row.tone === "up"
      ? "text-bull"
      : row.tone === "down"
        ? "text-bear"
        : "text-muted-foreground";

  return (
    <div
      ref={(el) => register(row.symbol, el)}
      role="option"
      aria-selected={active}
      onClick={() => onSelect(row.symbol)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(row.symbol);
        }
      }}
      tabIndex={0}
      className={`group flex min-h-[44px] w-full shrink-0 cursor-pointer items-center justify-between gap-3 border-l-2 px-3 py-2.5 text-left transition-all duration-200 lg:min-w-0 ${
        active
          ? "border-l-primary bg-primary/[0.06]"
          : "border-l-transparent hover:bg-surface focus-visible:bg-surface"
      }`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(row.symbol);
          }}
          className={`shrink-0 rounded-sm p-0.5 transition-colors ${
            pinned
              ? "text-primary"
              : "text-transparent group-hover:text-muted-foreground/40 hover:!text-primary"
          }`}
          aria-label={pinned ? `Unpin ${row.label}` : `Pin ${row.label}`}
          aria-pressed={pinned}
          title={pinned ? "Unpin" : "Pin to top"}
        >
          <Star className="h-3 w-3" fill={pinned ? "currentColor" : "none"} />
        </button>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[11px] font-medium leading-tight text-foreground/80">
            {row.label}
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground/50">
            {row.derivSymbol}
            {live && <LiveDot color="#22c55e" size={5} />}
          </span>
        </span>
      </span>

      <span className="hidden items-center md:flex">
        <Sparkline values={row.spark} tone={row.tone} className="mr-2 shrink-0" />
      </span>

      {row.d ? (
        <span className="flex shrink-0 flex-col items-end">
          <span
            className={`font-mono text-[11px] font-semibold leading-tight tabular-nums ${toneClass}`}
          >
            {price > 0 ? fmtPrice(price, row.digits) : "—"}
          </span>
          <span className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground/50">
            {row.change !== 0 ? (
              <>
                <span
                  className={
                    row.tone === "up"
                      ? "text-bull"
                      : row.tone === "down"
                        ? "text-bear"
                        : ""
                  }
                >
                  {row.change > 0 ? "+" : ""}
                  {fmtPrice(row.change, row.digits)}
                </span>
                <span className="ml-1">
                  {row.changePct > 0 ? "+" : ""}
                  {row.changePct.toFixed(2)}%
                </span>
              </>
            ) : (
              "\u00a0"
            )}
          </span>
        </span>
      ) : (
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground/40">—</span>
      )}
    </div>
  );
}

function buildRows(
  universe: Instrument[],
  data: Record<string, LiveInstrumentData>,
): Row[] {
  const out: Row[] = [];
  for (const inst of universe) {
    const d = data[inst.symbol];
    let change = 0;
    let changePct = 0;
    let tone: Row["tone"] = "flat";
    let spark: number[] = [];
    if (d) {
      change = changeSince(d.quote, d.h1);
      const prevClose = d.h1[d.h1.length - 2]?.c ?? 0;
      if (prevClose > 0) changePct = (change / prevClose) * 100;
      tone = change > 0 ? "up" : change < 0 ? "down" : "flat";
      spark = d.h1.slice(-36).map((c) => c.c);
    }
    out.push({ ...inst, d, change, changePct, tone, spark });
  }
  return out;
}

export function Watchlist({
  universe,
  data,
  active,
  favorites,
  onToggleFavorite,
  onSelect,
  searchRef,
}: {
  universe: Instrument[];
  data: Record<string, LiveInstrumentData>;
  active: string;
  favorites: string[];
  onToggleFavorite: (symbol: string) => void;
  onSelect: (symbol: string) => void;
  searchRef?: React.Ref<HTMLInputElement>;
}) {
  const [filter, setFilter] = useState("");
  const [focusIdx, setFocusIdx] = useState(-1);
  const deferred = useDeferredValue(filter.trim().toLowerCase());
  const refs = useRef(new Map<string, HTMLElement>());

  const register = useCallback((symbol: string, el: HTMLElement | null) => {
    if (el) refs.current.set(symbol, el);
    else refs.current.delete(symbol);
  }, []);

  const groups = useMemo(() => {
    const rows = buildRows(universe, data);
    const visible = deferred
      ? rows.filter(
          (r) =>
            r.symbol.toLowerCase().includes(deferred) ||
            r.derivSymbol.toLowerCase().includes(deferred) ||
            r.label.toLowerCase().includes(deferred),
        )
      : rows;
    const pinned = visible.filter((r) => favorites.includes(r.symbol));
    const fx = visible.filter((r) => r.category === "FX" && !favorites.includes(r.symbol));
    const syn = visible.filter((r) => r.category === "SYN" && !favorites.includes(r.symbol));
    return [
      { category: "PINNED", items: pinned },
      { category: "FX", items: fx },
      { category: "SYN", items: syn },
    ].filter((g) => g.items.length > 0);
  }, [universe, data, deferred, favorites]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
    e.preventDefault();
    const flat = groups.flatMap((g) => g.items);
    if (flat.length === 0) return;
    let idx = focusIdx;
    if (e.key === "ArrowDown") idx = (idx + 1) % flat.length;
    else if (e.key === "ArrowUp") idx = (idx - 1 + flat.length) % flat.length;
    else {
      const row = flat[idx] ?? flat[0];
      if (!row) return;
      onSelect(row.symbol);
      return;
    }
    setFocusIdx(idx);
    refs.current.get(flat[idx]!.symbol)?.scrollIntoView({ block: "nearest" });
  }

  return (
    <aside className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">
          Markets
        </span>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground/60">
          {universe.length}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <Search className="h-3.5 w-3.5 text-muted-foreground/50" />
        <input
          ref={searchRef}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setFocusIdx(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Filter..."
          spellCheck={false}
          className="h-full w-full bg-transparent font-mono text-[11px] text-foreground/70 placeholder:text-muted-foreground/40 focus:outline-none"
          aria-label="Filter symbols"
        />
        {filter && (
          <button
            type="button"
            onClick={() => setFilter("")}
            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground/50 hover:text-foreground/70"
            aria-label="Clear filter"
          >
            <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5">
              <line x1="2" y1="2" x2="10" y2="10" />
              <line x1="10" y1="2" x2="2" y2="10" />
            </svg>
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-x-auto lg:overflow-y-auto">
        {groups.map((group) => (
          <div key={group.category}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border/50 bg-panel/90 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-muted-foreground/50 backdrop-blur-sm">
              <span className="flex items-center gap-1.5">
                {group.category === "PINNED" && <Star className="h-3 w-3" fill="currentColor" />}
                {group.category === "PINNED"
                  ? "Pinned"
                  : group.category === "FX"
                    ? "Forex"
                    : "Synthetics"}
              </span>
              <span>{group.items.length}</span>
            </div>
            <div className="flex flex-col overflow-y-auto lg:flex-col lg:overflow-visible">
              {group.items.map((row) => (
                <RowItem
                  key={row.symbol}
                  row={row}
                  active={row.symbol === active}
                  pinned={favorites.includes(row.symbol)}
                  onSelect={onSelect}
                  onToggleFavorite={onToggleFavorite}
                  register={register}
                />
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
            <Search className="h-5 w-5 text-muted-foreground/40" />
            <p className="text-[11px] leading-relaxed text-muted-foreground/60">
              No matches for <span className="font-mono">"{filter}"</span>
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

export function WatchlistStrip({
  universe,
  data,
  active,
  onSelect,
}: {
  universe: Instrument[];
  data: Record<string, LiveInstrumentData>;
  active: string;
  onSelect: (symbol: string) => void;
}) {
  return (
    <nav
      className="no-scrollbar flex shrink-0 snap-x items-center gap-1.5 overflow-x-auto border-b border-border bg-panel px-2 py-1.5"
      aria-label="Instruments"
    >
      {universe.map((inst) => {
        const isActive = active === inst.symbol;
        const price = data[inst.symbol]?.quote ?? 0;
        return (
          <button
            key={inst.symbol}
            type="button"
            onClick={() => onSelect(inst.symbol)}
            className={`flex h-8 shrink-0 snap-start items-baseline gap-1.5 rounded-lg border px-2 transition-all duration-200 ${
              isActive
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-surface text-muted-foreground hover:text-foreground/70"
            }`}
            aria-pressed={isActive}
          >
            <span className="font-mono text-[10px] font-semibold">
              {inst.derivSymbol}
            </span>
            {price > 0 && (
              <span className="font-mono text-[10px] tabular-nums opacity-60">
                {fmtPrice(price, inst.digits)}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
