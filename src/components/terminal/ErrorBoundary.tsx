import { Component, type ReactNode } from "react";

/** Error boundary around a panel so one failing block never blanks the app. */
export class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode; label?: string },
  { error: Error | null }
> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error(`[${this.props.label ?? "panel"}] crashed`, error);
  }

  override render() {
    if (this.state.error) {
      return (
        this.props.fallback ?? (
          <div className="flex h-full min-h-24 flex-col items-center justify-center gap-1.5 p-4 text-center">
            <p className="font-mono text-[10px] uppercase tracking-widest text-[var(--bear)]">
              Panel error
            </p>
            <p className="max-w-64 text-xs text-muted-foreground">
              {this.state.error.message || "Something went wrong rendering this panel."}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="mt-1 rounded-md border border-hairline bg-raised px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground transition-colors hover:border-foreground/40"
            >
              Retry
            </button>
          </div>
        )
      );
    }
    return this.props.children;
  }
}
