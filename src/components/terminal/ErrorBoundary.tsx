import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode; label?: string },
  { error: Error | null; retryKey: number }
> {
  override state = { error: null as Error | null, retryKey: 0 };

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
          <div
            role="alert"
            className="flex h-full min-h-24 flex-col items-center justify-center gap-1.5 p-4 text-center"
          >
            <p className="font-mono text-[10px] uppercase tracking-widest text-destructive">
              Panel error
            </p>
            <p className="max-w-64 text-xs text-muted-foreground/60">
              {this.state.error.message || "Something went wrong rendering this panel."}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null, retryKey: this.state.retryKey + 1 })}
              className="mt-1 rounded-lg border border-border bg-surface px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground/60 transition-colors hover:text-foreground/80"
            >
              Retry
            </button>
          </div>
        )
      );
    }
    return <div key={this.state.retryKey}>{this.props.children}</div>;
  }
}
