import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  BookOpen,
  History,
  MessageSquare,
  Paperclip,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import Markdown from "react-markdown";
import { api, useApi, errorMessage } from "../lib/api";
import { CourseSelect, ErrorBox } from "../components/ui";
import { readResume } from "../workspace/resume";
import "./Assistant.css";

const prompts = [
  "Help me improve my DSA",
  "Explain a difficult concept",
  "Quiz me on my notes",
];
function Reply({ turn, title }) {
  return (
    <article className="study-turn">
      <div className="study-question">
        {turn.question}
        {turn.attached && (
          <small>
            <Paperclip size={13} /> Notes attached
          </small>
        )}
      </div>
      <div className="study-author">
        <Sparkles size={16} />{" "}
        {turn.source === "Local practice tool" ? turn.source : title}
      </div>
      <div className="study-markdown">
        <Markdown skipHtml disallowedElements={["img"]}>
          {turn.answer}
        </Markdown>
      </div>
      {!!turn.sources?.length && (
        <details>
          <summary>Course notes supplied ({turn.sources.length})</summary>
          {turn.sources.map((note) => (
            <p key={note._id}>
              <BookOpen size={14} /> {note.title}
            </p>
          ))}
        </details>
      )}
    </article>
  );
}
export default function Assistant({ mentor = false }) {
  const title = mentor ? "Study mentor" : "Study assistant";
  const path = mentor ? "/workspace/tutor/chats" : "/ai/chats";
  const config = useApi("/settings"),
    courses = useApi("/courses"),
    chats = useApi(path);
  const [thread, setThread] = useState(""),
    [course, setCourse] = useState(""),
    [turns, setTurns] = useState([]),
    [question, setQuestion] = useState(""),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [style, setStyle] = useState("Auto"),
    [attachment, setAttachment] = useState(null),
    [history, setHistory] = useState(false);
  const input = useRef(null),
    file = useRef(null),
    log = useRef(null);
  useEffect(() => {
    const feed = log.current;
    if (!feed) return;
    const last = feed.lastElementChild;
    if (mentor && turns.length && !busy && last) {
      feed.scrollTop +=
        last.getBoundingClientRect().top -
        feed.getBoundingClientRect().top -
        16;
    } else {
      feed.scrollTop = feed.scrollHeight;
    }
  }, [turns, busy, mentor]);
  function reset(id = "", data = {}) {
    setThread(id);
    setCourse(data.course || "");
    setTurns(data.turns || []);
    setQuestion("");
    setAttachment(null);
    setError("");
    setHistory(false);
    setStyle(data.turns?.at(-1)?.style || "Auto");
  }
  async function open(id) {
    setBusy("open");
    setError("");
    try {
      const { data } = await api.get(path + "/" + id);
      reset(id, data.item.data);
    } catch (e) {
      setError(errorMessage(e));
      setHistory(false);
    } finally {
      setBusy("");
    }
  }
  async function remove(id) {
    if (!window.confirm("Delete this conversation and all its messages?"))
      return;
    setBusy("remove");
    try {
      await api.delete(path + "/" + id);
      if (thread === id) reset();
      chats.reload();
    } catch (e) {
      setError(errorMessage(e));
      setHistory(false);
    } finally {
      setBusy("");
    }
  }
  async function attach(e) {
    const selected = e.target.files[0];
    e.target.value = "";
    if (!selected) return;
    setBusy("attach");
    setError("");
    try {
      const text = await readResume(selected);
      setAttachment({ name: selected.name, text: text.slice(0, 12000) });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }
  async function send(e) {
    e.preventDefault();
    if (busy || !question.trim()) return;
    setBusy("send");
    setError("");
    try {
      const { data } = await api.post(mentor ? "/workspace/tutor" : "/ai/ask", {
        course,
        ...(mentor
          ? { mode: "mentor", text: question.trim(), notes: attachment?.text }
          : { question: question.trim() }),
        threadId: thread || undefined,
        style,
      });
      setTurns((old) => [...old, data]);
      setThread(data.threadId);
      setQuestion("");
      setAttachment(null);
      chats.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
      requestAnimationFrame(() => input.current?.focus());
    }
  }
  const enabled = mentor ? config.data?.mentorEnabled : config.data?.aiEnabled;
  const disabled = !!busy || !enabled;
  return (
    <section
      className={"study-shell" + (history ? " show-history" : "")}
      aria-label={title}
    >
      <aside className="study-history">
        <button className="study-new" disabled={!!busy} onClick={() => reset()}>
          <Plus size={17} /> New chat
        </button>
        <h2>Chat history</h2>
        <ErrorBox message={chats.error} />
        {chats.loading && <small>Loading chats…</small>}
        {!chats.loading && !chats.error && !chats.data?.items.length && (
          <small>Your conversations will appear here.</small>
        )}
        {chats.data?.items.map(({ _id, data }) => (
          <div className="study-recent" key={_id} aria-current={_id === thread}>
            <button
              disabled={!!busy}
              onClick={() => open(_id)}
              title={data.title}
            >
              <MessageSquare size={14} />
              <span>{data.title}</span>
            </button>
            <button
              disabled={!!busy}
              onClick={() => remove(_id)}
              aria-label={"Delete " + data.title}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </aside>
      <div className="study-main">
        <header>
          <button
            className="study-toggle"
            aria-label="Chat history"
            aria-expanded={history}
            onClick={() => setHistory(!history)}
          >
            <History size={20} />
          </button>
          <h1>{title}</h1>
          <fieldset disabled={!!busy}>
            <CourseSelect
              courses={courses.data?.courses || []}
              value={course}
              onChange={(id) => {
                reset();
                setCourse(id);
              }}
            />
          </fieldset>
        </header>
        <div className="study-feed" ref={log} role="log">
          {!turns.length && busy !== "send" && (
            <div className="study-intro">
              <Sparkles size={32} />
              <h2>What’s on your mind?</h2>
              <p>
                {course
                  ? "Ask about this course or explore a related idea."
                  : mentor
                    ? "Ask a question, attach notes or pick a course to study."
                    : "Ask about any topic, or select a course to include its notes."}
              </p>
              <div>
                {prompts.map((prompt) => (
                  <button
                    key={prompt}
                    disabled={disabled}
                    onClick={() => {
                      setQuestion(prompt);
                      input.current?.focus();
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
          {turns.map((turn, i) => (
            <Reply key={i} turn={turn} title={title} />
          ))}
          {busy === "send" && (
            <div className="study-turn">
              <div className="study-question">{question}</div>
              <p>Thinking…</p>
            </div>
          )}
          {busy === "open" && <p>Opening chat…</p>}
        </div>
        <div className="study-bottom">
          <ErrorBox
            message={
              error ||
              config.error ||
              courses.error ||
              (config.data && !enabled
                ? "AI is disabled. Enable it in the server settings."
                : "")
            }
          />
          <form onSubmit={send}>
            {attachment && (
              <button
                type="button"
                className="study-file"
                disabled={!!busy}
                onClick={() => setAttachment(null)}
                aria-label={"Remove " + attachment.name}
              >
                <Paperclip size={15} />
                {attachment.name} · {attachment.text.length} characters ×
              </button>
            )}
            <textarea
              aria-label="Your study question"
              ref={input}
              placeholder="Ask anything…"
              rows={2}
              maxLength={4000}
              disabled={disabled}
              value={busy === "send" ? "" : question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  e.currentTarget.form.requestSubmit();
                }
              }}
            />
            <div>
              {mentor && (
                <>
                  <input
                    hidden
                    ref={file}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    aria-label="Notes file"
                    onChange={attach}
                  />
                  <button
                    className="study-attach"
                    type="button"
                    onClick={() => file.current?.click()}
                    disabled={disabled}
                    title="Attach notes (PDF, DOCX or TXT)"
                    aria-label="Attach notes"
                  >
                    <Paperclip size={18} />
                  </button>
                </>
              )}
              <select
                aria-label="Response style"
                value={style}
                disabled={!!busy}
                onChange={(e) => setStyle(e.target.value)}
              >
                {["Auto", "Brief", "Step by step", "Quiz me"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <button
                type="submit"
                aria-label="Send question"
                disabled={disabled || !question.trim()}
              >
                <ArrowUp size={21} />
              </button>
            </div>
          </form>
          <small>
            {mentor
              ? "Your profile, recent practice, this chat’s recent messages and selected notes go to the AI provider."
              : "Recent messages and selected course notes go to the AI provider. Changing course starts a new chat."}
          </small>
        </div>
      </div>
    </section>
  );
}
