// A screen that hits a bug shows a plain message instead of a blank page (QA pass 2026-12-09). The league
// itself is safe: it's saved in the worker, so going Home or reloading picks up where you were.
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** What broke, in words ("This screen", "The game"). */
  what?: string;
  /** Change it (the page address) to clear the error and try again. */
  resetKey?: string;
}

export class ErrorBoundary extends Component<Props, { error: Error | null; stack: string }> {
  state = { error: null as Error | null, stack: "" };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ stack: `${error.stack ?? error.message}\n${info.componentStack ?? ""}` });
    console.error("Screen error:", error);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, stack: "" });
  }

  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    const details = `${error.message}\n\nAddress: ${location.hash}\n${stack}`.slice(0, 4000);
    return (
      <main className="page" role="alert">
        <h1 className="page-title">{this.props.what ?? "This screen"} hit a problem</h1>
        <p className="dim" style={{ maxWidth: 640, lineHeight: 1.5 }}>
          Your league is saved and nothing was lost. Try the screen again, or go Home. If it keeps happening, copy the details and send them in with what you clicked.
        </p>
        <p className="bad" style={{ fontFamily: "monospace", fontSize: 13, whiteSpace: "pre-wrap" }}>{error.message}</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn gold" onClick={() => this.setState({ error: null, stack: "" })}>Try again</button>
          <button className="btn" onClick={() => ((location.hash = "#/"), this.setState({ error: null, stack: "" }))}>Go Home</button>
          <button className="btn" onClick={() => void navigator.clipboard?.writeText(details)}>Copy details</button>
          <button className="btn" onClick={() => location.reload()}>Reload the game</button>
        </div>
      </main>
    );
  }
}
