import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, download, useApi } from "../lib/api";
import { Button, DataState } from "../components/ui";
import { useAction } from "../workspace/common";
export const path = "/career";
export function ContextSelect({
  items,
  primary,
  value,
  onChange,
  label = "Resume",
  optional = false,
}) {
  return (
    <label>
      {label}
      <select
        value={value || (optional ? "" : primary || "")}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">
          {optional ? "None selected" : "Select a resume"}
        </option>
        {items.map((r) => (
          <option key={r._id} value={r._id}>
            {r.title} · r{r.revision}
            {r._id === primary ? " · Primary" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
export function useLibrary() {
  return useApi(path + "/resumes?limit=100");
}
export async function taskResult(url, body, progress) {
  const { data } = await api.post(path + url, body, {
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  for (let i = 0; i < 120; i++) {
    const { data: t } = await api.get(path + "/tasks/" + data.taskId);
    progress?.(t.status);
    if (t.status === "failed")
      throw Error(t.error || "Processing failed. Try again.");
    if (t.status === "completed") return { ...t, taskId: data.taskId };
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  throw Error(
    "The worker is still processing. Open Recent document tasks in My resumes to retrieve the result.",
  );
}
export async function exportRevision(id, revision, title, progress) {
  const t = await taskResult(
    "/resumes/" + id + "/exports",
    { revision },
    progress,
  );
  await download(
    path + "/tasks/" + t.taskId + "/download",
    (title || "Resume") + " r" + revision + ".pdf",
  );
}
export function ImportInput({
  onRead,
  label = "Import PDF, DOCX or TXT",
  allowAi = false,
}) {
  const action = useAction(),
    [stage, setStage] = useState(""),
    [useAi, setAi] = useState(false);
  return (
    <div>
      {allowAi && (
        <label className="career-check">
          <input
            type="checkbox"
            checked={useAi}
            onChange={(e) => setAi(e.target.checked)}
          />
          Send unassigned lines to the configured AI provider for section
          suggestions
        </label>
      )}
      <label>
        {label}
        <input
          type="file"
          accept=".pdf,.docx,.txt"
          disabled={action.busy}
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = "";
            if (!file) return;
            action.run(async () => {
              if (file.size > 5242880) throw Error("Choose a file up to 5 MB.");
              setStage("Uploading");
              const data = new FormData();
              data.set("file", file);
              if (useAi && allowAi) data.set("useAi", "true");
              const t = await taskResult("/resume-imports", data, setStage);
              onRead(t.result, t.taskId);
              setStage("");
            });
          }}
        />
      </label>
      {action.busy && <small role="status">{stage}…</small>}
      {action.feedback}
    </div>
  );
}
export function ButtonRow({ children }) {
  return <div className="career-actions">{children}</div>;
}
export function Pager({ next, onNext, onReset, previous }) {
  return (
    <ButtonRow>
      {previous && (
        <Button variant="secondary" onClick={onReset}>
          First page
        </Button>
      )}
      {next && (
        <Button variant="secondary" onClick={() => onNext(next)}>
          Next page
        </Button>
      )}
    </ButtonRow>
  );
}
export function SectionLink({ to, children }) {
  return (
    <Link className="guide-link" to={to}>
      {children}
    </Link>
  );
}
export function Resource({ resource, children }) {
  return (
    <DataState resource={resource}>
      {resource.data && children(resource.data)}
    </DataState>
  );
}
export function useRetryablePost() {
  const pending = useRef(null);
  return async (path, body) => {
    const fingerprint = JSON.stringify([path, body]);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    const current = pending.current;
    try {
      const response = await api.post(path, body, {
        headers: { "Idempotency-Key": current.key },
      });
      if (pending.current === current) pending.current = null;
      return response;
    } catch (error) {
      if (
        error.response &&
        error.response.status !== 409 &&
        pending.current === current
      )
        pending.current = null;
      throw error;
    }
  };
}
