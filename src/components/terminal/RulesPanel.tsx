import { memo } from "react";
import { RULES } from "@/lib/signal-engine";

function RulesPanelInner() {
  return (
    <section className="rounded-lg border border-hairline bg-panel">
      <header className="flex items-center justify-between border-b border-hairline px-3 py-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Rule set
        </h2>
        <span className="rounded-full border border-hairline px-2 font-mono text-[10px] font-semibold text-foreground">
          {RULES.length}
        </span>
      </header>
      <ol className="space-y-1.5 px-3 py-2.5">
        {RULES.map((r, i) => (
          <li key={r} className="flex gap-2.5 text-[11px] leading-relaxed text-muted-foreground">
            <span className="mt-px font-mono text-[10px] font-semibold text-[var(--tvaccent)]">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>{r}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const RulesPanel = memo(RulesPanelInner);
