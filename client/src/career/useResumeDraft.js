import { useState, useRef, useEffect } from "react";
import { api, errorMessage } from "../lib/api";
import { resumeSchema } from "../../../shared/resume.js";
const fields = (r) => ({
  title: r.title,
  layout: r.layout,
  content: r.content,
});
export function clearResumeDrafts() {
  for (const k of Object.keys(sessionStorage))
    if (k.startsWith("sc-resume/")) sessionStorage.removeItem(k);
}
// Each tab keeps its own unsent edits. A retry reuses the mutation ID and original base.
export function useResumeDraft(initial, owner) {
  const key = "sc-resume/" + owner + "/" + initial._id;
  const [restored] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key));
    } catch {
      return null;
    }
  });
  const [draft, display] = useState(restored?.draft || fields(initial)),
    [rev, showRev] = useState(initial.revision);
  const [status, statusText] = useState(restored ? "Unsaved" : "Saved"),
    [error, setError] = useState("");
  const [conflict, showConflict] = useState(
    restored && restored.base !== initial.revision ? initial : null,
  );
  const current = useRef(draft),
    base = useRef(restored?.base || initial.revision),
    saved = useRef(fields(initial)),
    flight = useRef(null),
    pending = useRef(restored?.pending || null),
    timer = useRef(null),
    blocked = useRef(Boolean(conflict)),
    alive = useRef(true);
  const dirty = () =>
    Boolean(pending.current) ||
    JSON.stringify(current.current) !== JSON.stringify(saved.current);
  function persist() {
    try {
      if (dirty())
        sessionStorage.setItem(
          key,
          JSON.stringify({
            draft: current.current,
            base: base.current,
            pending: pending.current,
          }),
        );
      else sessionStorage.removeItem(key);
    } catch {}
  }
  function change(next) {
    current.current = next;
    display(next);
    statusText("Unsaved");
    setError("");
    persist();
    clearTimeout(timer.current);
    if (!blocked.current)
      timer.current = setTimeout(() => flush().catch(() => {}), 850);
  }
  async function flush() {
    clearTimeout(timer.current);
    if (blocked.current) throw Error("Resolve the revision conflict first.");
    if (flight.current) {
      await flight.current;
      return flush();
    }
    if (!dirty()) return base.current;
    if (!pending.current) {
      const valid = resumeSchema.safeParse(current.current);
      if (!valid.success) {
        const msg = valid.error.issues[0];
        setError(msg.path.join(" › ") + " — " + msg.message);
        statusText("Unsaved");
        throw Error("Check the highlighted resume fields.");
      }
      pending.current = {
        ...current.current,
        expectedRevision: base.current,
        mutationId: crypto.randomUUID(),
      };
    }
    const mutation = pending.current;
    persist();
    statusText("Saving");
    setError("");
    const request = (async () => {
      try {
        const { data } = await api.patch(
          "/career/resumes/" + initial._id,
          mutation,
        );
        const submitted = fields(mutation);
        saved.current = fields(data.resume);
        base.current = data.resume.revision;
        pending.current = null;
        if (JSON.stringify(current.current) === JSON.stringify(submitted)) {
          current.current = saved.current;
          if (alive.current) display(current.current);
        }
        if (alive.current) {
          showRev(base.current);
          statusText(dirty() ? "Unsaved" : "Saved");
          persist();
        }
      } catch (e) {
        if (e.response?.status === 409) {
          blocked.current = true;
          pending.current = null;
          persist();
          const latest = (await api.get("/career/resumes/" + initial._id)).data
            .resume;
          if (alive.current) {
            showConflict(latest);
            statusText("Conflict");
          }
        } else if (alive.current) {
          if (e.response?.status === 400) pending.current = null;
          setError(errorMessage(e));
          statusText("Retry");
          persist();
        }
        throw e;
      } finally {
        flight.current = null;
      }
    })();
    flight.current = request;
    await request;
    return alive.current && dirty() ? flush() : base.current;
  }
  function reload(record) {
    clearTimeout(timer.current);
    blocked.current = false;
    showConflict(null);
    pending.current = null;
    saved.current = fields(record);
    current.current = saved.current;
    base.current = record.revision;
    display(current.current);
    showRev(base.current);
    statusText("Saved");
    setError("");
    persist();
  }
  useEffect(() => {
    alive.current = true;
    if (restored && !blocked.current)
      timer.current = setTimeout(() => flush().catch(() => {}), 850);
    const warn = (e) => {
      if (dirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const follow = (e) => {
      const anchor = e.target.closest?.("a[href]");
      if (
        anchor &&
        !e.defaultPrevented &&
        !anchor.target &&
        dirty() &&
        !window.confirm(
          "Leave with unsaved changes? This tab keeps a recovery draft.",
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", follow, true);
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", follow, true);
    };
  }, []);
  return { draft, change, flush, rev, status, error, conflict, reload };
}
