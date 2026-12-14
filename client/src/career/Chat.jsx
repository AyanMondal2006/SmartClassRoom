import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bot, X } from "lucide-react";
import { useApi } from "../lib/api";
import { External, useAction } from "../workspace/common";
import {
  Resource,
  useLibrary,
  ContextSelect,
  useRetryablePost,
} from "./common";
function Answer({ message }) {
  if (!message.citations?.length) return message.answer;
  const parts = [];
  let cursor = 0;
  for (const citation of message.citations) {
    const source = message.sources.find((s) => s.id === citation.id);
    if (!source) continue;
    parts.push(
      message.answer.slice(cursor, citation.start),
      <External key={citation.start} href={source.url}>
        [{source.title}]
      </External>,
    );
    cursor = citation.end;
  }
  return [...parts, message.answer.slice(cursor)];
}
function ChatPanel({ close }) {
  const loc = useLocation(),
    [resume, setResume] = useState(
      /^\/editor\/([a-f\d]{24})$/.exec(loc.pathname)?.[1] || "",
    ),
    [question, setQ] = useState(""),
    [job, setJob] = useState(
      new URLSearchParams(loc.search).get("opening") || "",
    ),
    [course, setCourse] = useState(""),
    [audit, setAudit] = useState(""),
    [publicWeb, setPublicWeb] = useState(false);
  const lib = useLibrary(),
    courses = useApi("/courses"),
    audits = useApi("/career/audits"),
    history = useApi("/career/chat/messages"),
    act = useAction();
  const post = useRetryablePost(),
    log = useRef(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [history.data]);
  return (
    <aside className="career-chat" aria-label="Career assistant">
      <header>
        <h2>Career assistant</h2>
        <button aria-label="Close career assistant" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <div ref={log} className="career-chat-body" aria-live="polite">
        <Resource resource={history}>
          {({ items }) =>
            [...items].reverse().map((m) => (
              <article key={m._id}>
                <strong>{m.data.question}</strong>
                <p className="prewrap">
                  <Answer message={m.data} />
                </p>
                <small>{m.data.source}</small>
                {!m.data.citations?.length && m.data.sources?.length > 0 && (
                  <ul aria-label="Answer sources">
                    {m.data.sources.map((s) => (
                      <li key={s.id}>
                        {s.url ? (
                          <External href={s.url}>{s.title}</External>
                        ) : (
                          s.title
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          }
        </Resource>
      </div>
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(async () => {
            await post("/career/chat/messages", {
              question,
              ...(publicWeb
                ? { publicWeb: true }
                : {
                    ...(resume ? { resumeId: resume } : {}),
                    ...(job ? { jobId: job } : {}),
                    ...(course ? { courseId: course } : {}),
                    ...(audit ? { auditId: audit } : {}),
                  }),
            });
            setQ("");
            history.reload();
          });
        }}
      >
        {history.data?.webSearchAvailable && (
          <label className="career-check">
            <input
              type="checkbox"
              checked={publicWeb}
              onChange={(e) => setPublicWeb(e.target.checked)}
            />
            Search the public web using just this question
          </label>
        )}
        {!publicWeb && (
          <details>
            <summary>Context shared with the configured AI provider</summary>
            {lib.data && (
              <ContextSelect
                items={lib.data.items}
                optional
                value={resume}
                onChange={setResume}
              />
            )}
            {job && (
              <label className="career-check">
                <input type="checkbox" checked onChange={() => setJob("")} />
                Include this opening
              </label>
            )}
            <label>
              Course notes
              <select
                value={course}
                onChange={(e) => setCourse(e.target.value)}
              >
                <option value="">None selected</option>
                {(courses.data?.courses || []).map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Profile audit
              <select value={audit} onChange={(e) => setAudit(e.target.value)}>
                <option value="">None selected</option>
                {audits.data?.items.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.kind} · {new Date(r.createdAt).toLocaleDateString()}
                  </option>
                ))}
              </select>
            </label>
          </details>
        )}
        <label>
          Your question
          <textarea
            required
            disabled={act.busy}
            placeholder="Ask about careers, interviews or your resume…"
            maxLength={1500}
            value={question}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <button disabled={act.busy || !question.trim()}>
          {act.busy ? "Thinking…" : "Send question"}
        </button>
        {act.feedback}
      </form>
    </aside>
  );
}
export default function Chat() {
  const [open, setOpen] = useState(false);
  return open ? (
    <ChatPanel close={() => setOpen(false)} />
  ) : (
    <button
      className="career-chat-launch"
      onClick={() => setOpen(true)}
      aria-label="Open career assistant"
    >
      <Bot size={20} /> Career AI
    </button>
  );
}
