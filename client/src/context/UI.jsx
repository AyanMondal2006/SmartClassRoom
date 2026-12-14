import { createContext, useContext, useState, useLayoutEffect } from "react";
import { CheckCircle2, X, AlertCircle, Sun, Moon } from "lucide-react";
const Context = createContext();
export function UIProvider({ children }) {
  const [theme, setTheme] = useState(() =>
      localStorage.getItem("sc-theme") === "light" ? "light" : "dark",
    ),
    [toasts, setToasts] = useState([]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#050911" : "#F6F8FB");
    localStorage.setItem("sc-theme", theme);
  }, [theme]);
  function toast(message, type = "success") {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }
  return (
    <Context.Provider
      value={{
        theme,
        toggleTheme: () => setTheme((t) => (t === "light" ? "dark" : "light")),
        toast,
      }}
    >
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === "error" ? (
              <AlertCircle size={20} />
            ) : (
              <CheckCircle2 size={20} />
            )}
            <span>{t.message}</span>
            <button
              aria-label="Dismiss notification"
              onClick={() => setToasts((a) => a.filter((x) => x.id !== t.id))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}
export const useUI = () => useContext(Context);
export function AppearanceSwitch() {
  const { theme, toggleTheme } = useUI();
  const next = theme === "dark" ? "Light" : "Dark";
  return (
    <button
      type="button"
      className="appearance-switch"
      aria-label={"Switch to " + next.toLowerCase() + " mode"}
      onClick={toggleTheme}
    >
      {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
      <span>{next} mode</span>
    </button>
  );
}
