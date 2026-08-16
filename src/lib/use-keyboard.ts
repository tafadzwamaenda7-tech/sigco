import { useEffect } from "react";

type Handler = (event: KeyboardEvent) => void;

const ACTIVE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const MODIFIER = new Set(["Control", "Meta", "Alt", "Shift"]);

/**
 * Declarative global keyboard shortcuts. Handlers are skipped while the user
 * is typing unless `when` opts in. A plain `"/"` etc. is treated as a bare key
 * with no modifiers.
 */
export function useKeyboardShortcuts(
  bindings: { key: string; run: Handler; when?: () => boolean }[],
  deps: unknown[] = [],
) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inField =
        target !== null &&
        (ACTIVE_TAGS.has(target.tagName) ||
          target.isContentEditable ||
          target.hasAttribute("role"));
      if (inField) {
        if (event.key === "Escape") target.blur();
        return;
      }
      if (MODIFIER.has(event.key)) return;

      for (const binding of bindings) {
        if (binding.when && !binding.when()) continue;
        const parts = binding.key.split("+");
        const key = parts[parts.length - 1]!.toLowerCase();
        const wantMeta = parts.includes("meta") || parts.includes("cmd");
        const wantCtrl = parts.includes("ctrl");
        const wantAlt = parts.includes("alt");
        const wantShift = parts.includes("shift");
        if (event.key.toLowerCase() !== key) continue;
        if (wantMeta !== event.metaKey) continue;
        if (wantCtrl !== event.ctrlKey) continue;
        if (wantAlt !== event.altKey) continue;
        if (wantShift !== event.shiftKey) continue;
        event.preventDefault();
        binding.run(event);
        return;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
