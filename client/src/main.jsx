import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./context/Auth";
import { UIProvider } from "./context/UI";
import App from "./App";
import "./styles.css";
import "./workspace/workspace.css";
import "./studio.css";
import "./theme-v2.css";
// Other projects served from localhost:5173 may have left a root worker.
// SmartClassroom doesn't register one. Only offer to remove the active one.
function DevWorkerNotice() {
  const worker = navigator.serviceWorker?.controller;
  const [error, setError] = React.useState(false);
  if (!worker || worker.scriptURL !== location.origin + "/sw.js") return null;
  async function reconnect() {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (
        registration?.active === worker &&
        registration.scope === location.origin + "/"
      )
        await registration.unregister();
      location.reload();
    } catch {
      setError(true);
    }
  }
  return (
    <aside
      role="alert"
      style={{
        position: "fixed",
        bottom: 16,
        left: 16,
        zIndex: 1000,
        maxWidth: "min(26rem,90vw)",
        padding: 16,
        background: "var(--surface)",
        color: "var(--text)",
        border: "1px solid var(--border)",
        borderRadius: 12,
      }}
    >
      <p>
        {error
          ? "Close other localhost tabs and reload."
          : "An old service worker is controlling this development site and may interrupt requests."}
      </p>
      <button className="btn secondary" onClick={reconnect}>
        Remove old worker and reload
      </button>
    </aside>
  );
}
class ErrorBoundary extends React.Component {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <main className="empty">
        <h1>Something interrupted your workspace.</h1>
        <p>Refresh the page to reconnect.</p>
        <button className="btn" onClick={() => window.location.reload()}>
          Reload workspace
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {import.meta.env.DEV && <DevWorkerNotice />}
    <ErrorBoundary>
      <BrowserRouter>
        <UIProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </UIProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
);
