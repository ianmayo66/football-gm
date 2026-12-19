import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/global.css";
import "./styles/profile.css";
import "./styles/looks.css";
import "./styles/effects.css";
import "./styles/scouting.css";
import "./styles/film.css";
import "./styles/gms.css";
import "./styles/whatif.css";
import "./styles/share.css";
import "./styles/press.css";
import "./look";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { toast } from "./actions";

// QA pass 2026-12-09: a failed command that no screen caught still says so, instead of failing silently.
window.addEventListener("unhandledrejection", (e) => {
  const msg = e.reason instanceof Error ? e.reason.message : String(e.reason ?? "");
  if (msg && !/AbortError|play\(\) (failed|request was interrupted)|AudioContext/i.test(msg)) toast(msg, "bad");
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary what="The game">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
