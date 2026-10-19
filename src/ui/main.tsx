import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Placeholder screen. The real UI is built in Milestone 11 (specs/11-ui.md).
function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
      <h1>Football GM</h1>
      <p>Not playable yet. Game logic is being built and tested first.</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
