import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { LiveInstrumentData } from "@/lib/live-data";
import { SIGNAL_KIND_META } from "@/components/terminal/primitives";

const TOASTS_KEY = "sg.seen-signals";

/**
 * Fires a notification the first time each live signal appears (per browser
 * session). The seen-set is stored so switching symbols back and forth doesn't
 * re-notify stale setups.
 */
export function useSignalToasts(data: Record<string, LiveInstrumentData>, enabled: boolean) {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const seenRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(TOASTS_KEY);
        if (raw) seenRef.current = JSON.parse(raw) as Record<string, number>;
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    for (const d of Object.values(data)) {
      const last = d.result.signals[d.result.signals.length - 1];
      if (!last) continue;
      // Simulated signals shouldn't notify — only real live setups.
      if (d.feed !== "live") continue;
      // Scalps refire too often to notify — they live in the signal feed instead.
      if (last.kind === "scalp") continue;
      const key = d.inst.symbol;
      const prevSeen = seenRef.current[key] ?? -1;
      if (last.time <= prevSeen) continue;
      seenRef.current[key] = last.time;
      try {
        window.localStorage.setItem(TOASTS_KEY, JSON.stringify(seenRef.current));
      } catch {
        /* ignore */
      }
      if (!enabledRef.current) continue;
      const buy = last.direction === "BUY";
      const kind = SIGNAL_KIND_META[last.kind].label;
      toast(`${kind} · ${buy ? "Long" : "Short"} setup · ${d.inst.label}`, {
        description: `${last.direction} ${last.entry.toFixed(d.inst.digits)} · ${last.rr.toFixed(1)}:1 R:R`,
        duration: 6000,
      });
    }
  }, [data]);
}
