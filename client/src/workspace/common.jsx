import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorBox } from "../components/ui";
import { api, errorMessage } from "../lib/api";
export const entries = (kind) => "/workspace/entries/" + kind;
export const ask = async (values) =>
  (
    await api.post(
      "/workspace/tutor",
      values,
      values.mode === "video" ? { timeout: 75000 } : undefined,
    )
  ).data;
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    lock = useRef(false);
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error, feedback: <ErrorBox message={error} /> };
}
export function useTabs(tabs) {
  const [params, setParams] = useSearchParams();
  const active = Object.hasOwn(tabs, params.get("tab"))
    ? params.get("tab")
    : Object.keys(tabs)[0];
  return [
    active,
    <nav className="guide-tabs" aria-label="Sections">
      {Object.entries(tabs).map(([id, label]) => (
        <button
          key={id}
          className={active === id ? "active" : ""}
          aria-current={active === id ? "page" : undefined}
          onClick={() => setParams({ tab: id })}
        >
          {label}
        </button>
      ))}
    </nav>,
  ];
}
export function Answer({ reply }) {
  return (
    reply && (
      <div className="tool-result" aria-live="polite">
        <small>{reply.source}</small>
        <p className="prewrap">{reply.answer}</p>
      </div>
    )
  );
}
export const localDay = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
export function External({ href, children }) {
  return (
    <a
      className="guide-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}
