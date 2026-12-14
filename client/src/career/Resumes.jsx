import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader, Panel, Button } from "../components/ui";
import { api, useApi, download } from "../lib/api";
import { useAuth } from "../context/Auth";
import { useAction } from "../workspace/common";
import {
  blankContent,
  defaultLayout,
  templates,
  parseText,
} from "../../../shared/resume.js";
import {
  ButtonRow,
  Pager,
  ImportInput,
  exportRevision,
  path,
  Resource,
} from "./common";
import ResumeFields from "./ResumeFields";
import {
  Upload,
  FileText,
  Clock3,
  RefreshCw,
  Trash2,
  Download,
  Pencil,
  Sparkles,
} from "lucide-react";
import ResumeAnalysis, { ScoreReport } from "./ResumeAnalysis";
export default function Resumes() {
  const [q, setQ] = useState(""),
    [after, setAfter] = useState(""),
    [creating, setCreating] = useState(false),
    [analyzing, setAnalyzing] = useState(false),
    [recent, setRecent] = useState(false),
    [title, setTitle] = useState(""),
    [template, setTemplate] = useState(templates[1]),
    [review, setReview] = useState(null),
    [raw, setRaw] = useState(""),
    [importId, setImportId] = useState("");
  const list = useApi(
      path +
        "/resumes?" +
        new URLSearchParams({ q, ...(after ? { after } : {}) }),
    ),
    action = useAction(),
    navigate = useNavigate(),
    { user } = useAuth();
  const guide = useApi(creating ? "/guidance" : null),
    tasks = useApi("/career/tasks");
  const pending = tasks.data?.items.some((t) =>
    ["queued", "running"].includes(t.status),
  );
  useEffect(() => {
    if (!pending || !recent) return;
    const timer = setInterval(tasks.reload, 4000);
    return () => clearInterval(timer);
  }, [pending, recent, tasks.reload]);
  async function saveResume(doc, name, taskId) {
    const { data } = await api.post(path + "/resumes", {
      title: name,
      layout: { ...defaultLayout(), template },
      content: doc.content,
      ...(taskId && { taskId }),
    });
    navigate("/editor/" + data.resume._id);
  }
  async function create(e) {
    e.preventDefault();
    action.run(() =>
      saveResume(
        { content: review || blankContent() },
        title.trim() || "Untitled resume",
        importId,
      ),
    );
  }
  function reset() {
    setCreating(false);
    setReview(null);
    setRaw("");
    setImportId("");
    setTitle("");
  }
  function reviewDocument(document, name, id = "") {
    setAnalyzing(false);
    setCreating(true);
    setReview(document.content);
    setRaw(document.source);
    setImportId(id);
    setTitle(name);
    window.scrollTo(0, 0);
  }
  function openAnalysis(report = {}) {
    setAnalyzing(report);
    window.scrollTo(0, 0);
  }
  return (
    <div className="guide-page career-area">
      <div className="resume-hero">
        <PageHeader
          title="My resumes"
          description="Check your ATS score, get a Gemini review and save versions for different roles."
        >
          <Button icon={Upload} onClick={() => openAnalysis()}>
            Upload &amp; analyze
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setAnalyzing(false);
              setCreating(true);
            }}
          >
            New resume
          </Button>
        </PageHeader>
      </div>
      {analyzing && (
        <ResumeAnalysis
          key={analyzing.taskId || "new"}
          initial={analyzing.taskId ? analyzing : null}
          onRefresh={tasks.reload}
          onSave={saveResume}
          onClose={() => setAnalyzing(false)}
          onEdit={(doc, name, taskId) => {
            if (
              creating &&
              (title || review) &&
              !window.confirm("Replace the unsaved draft with this resume?")
            )
              return;
            reviewDocument(doc, name, taskId);
          }}
        />
      )}
      {creating && !analyzing && (
        <Panel title="Create resume">
          <form className="tool-form" onSubmit={create}>
            <div className="career-grid">
              <label>
                Resume title
                <input
                  required
                  maxLength={160}
                  value={title}
                  placeholder="e.g. Backend internship"
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label>
                Template
                <select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                >
                  {templates.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
            </div>
            <ImportInput
              allowAi
              onRead={(r, id) => {
                setReview(r.content);
                setRaw(r.source);
                setImportId(id);
                tasks.reload();
              }}
            />
            <ButtonRow>
              <button
                type="button"
                onClick={() => {
                  const g = guide.data,
                    projects =
                      g?.plan?.notebook?.filter(
                        (n) => n.status === "completed",
                      ) || [],
                    profile = g?.profile;
                  const skills = (g?.plan?.roadmaps || []).flatMap((r) =>
                    r.skills.filter((_, i) =>
                      profile?.familiar?.includes(
                        g.catalog.tracks[r.id].skillKeys[i],
                      ),
                    ),
                  );
                  const text = [
                    user.name,
                    user.email,
                    ...(user.bio ? ["Summary", user.bio] : []),
                    ...(g?.plan?.field
                      ? ["Education", g.plan.field + " · Year " + profile.year]
                      : []),
                    ...(skills.length ? ["Skills", ...skills] : []),
                    "Projects",
                    ...projects.flatMap((n) =>
                      [n.title, n.note, n.projectUrl].filter(Boolean),
                    ),
                  ].join("\n");
                  setReview(parseText(text));
                  setImportId("");
                  setRaw(text);
                }}
              >
                Start from my profile
              </button>
              <button
                type="button"
                onClick={() => {
                  setRaw("");
                  setImportId("");
                  setReview(blankContent());
                }}
              >
                Paste text
              </button>
            </ButtonRow>
            {review && (
              <>
                <ScoreReport content={review} gemini={false} />
                <small>Save your resume to get a Gemini overview in the editor.</small>
                <label>
                  Original text for review
                  <textarea
                    rows={5}
                    maxLength={32000}
                    value={raw}
                    onChange={(e) => setRaw(e.target.value)}
                  />
                </label>
                <button type="button" onClick={() => setReview(parseText(raw))}>
                  Read sections from this text
                </button>
                <p>
                  Confirm the extracted fields and move any unassigned lines
                  before saving.
                </p>
                <ResumeFields content={review} onChange={setReview} />
              </>
            )}
            <ButtonRow>
              <Button loading={action.busy}>
                {review ? "Confirm and save resume" : "Create blank resume"}
              </Button>
              <button type="button" onClick={reset}>
                Cancel
              </button>
            </ButtonRow>
          </form>
        </Panel>
      )}
      {action.feedback}
      <nav className="resume-tabs" aria-label="Resume library">
        <button
          aria-pressed={!recent}
          onClick={() => {
            setRecent(false);
            list.reload();
          }}
        >
          <FileText size={17} />
          Saved resumes
        </button>
        <button
          aria-pressed={recent}
          onClick={() => {
            setRecent(true);
            tasks.reload();
          }}
        >
          <Clock3 size={17} />
          Recent activity {tasks.data?.items.length || ""}
        </button>
      </nav>
      {!recent ? (
        <section className="resume-library">
          <h2>Continue where you left off</h2>
          <label>
            Search resumes
            <input
              type="search"
              maxLength={100}
              placeholder="Find a saved resume by name"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setAfter("");
              }}
            />
          </label>
          <Resource resource={list}>
            {(data) => (
              <>
                {!!data.items.length && (
                  <div className="resume-table">
                    <div className="resume-row resume-head">
                      <span>Name</span>
                      <span>ATS readiness</span>
                      <span>Actions</span>
                      <span>Last updated</span>
                    </div>
                    {data.items.map((r) => (
                      <article
                        className="resume-row"
                        key={r._id}
                        data-primary={r._id === data.primary}
                      >
                        <div>
                          <Link
                            className="resume-title"
                            to={"/editor/" + r._id}
                          >
                            <FileText size={19} />
                            {r.title}
                          </Link>
                          <small>
                            {r._id === data.primary && <b>Primary / </b>}
                            {r.layout.template} / r{r.revision}
                          </small>
                        </div>
                        <Link
                          className="resume-rating"
                          data-level={
                            r.score >= 85
                              ? "high"
                              : r.score >= 65
                                ? "mid"
                                : "low"
                          }
                          to={"/editor/" + r._id + "?view=ats"}
                        >
                          {r.score}/100{" "}
                          {r.score >= 85
                            ? "Strong"
                            : r.score >= 65
                              ? "Good"
                              : "Needs work"}
                        </Link>
                        <div className="resume-tools">
                          <Link
                            aria-label={"Edit " + r.title}
                            title="Edit resume"
                            to={"/editor/" + r._id}
                          >
                            <Pencil size={16} />
                          </Link>
                          <Link
                            aria-label={"Gemini overview for " + r.title}
                            title="Gemini overview"
                            to={"/editor/" + r._id + "?view=gemini"}
                          >
                            <Sparkles size={16} />
                          </Link>
                          <button
                            aria-label={"Export PDF for " + r.title}
                            title="Export PDF"
                            disabled={action.busy}
                            onClick={() =>
                              action.run(async () => {
                                try {
                                  await exportRevision(
                                    r._id,
                                    r.revision,
                                    r.title,
                                  );
                                } finally {
                                  tasks.reload();
                                }
                              })
                            }
                          >
                            <Download size={16} />
                          </button>
                          <details>
                            <summary aria-label={"More actions for " + r.title}>
                              More
                            </summary>
                            <div>
                              <button
                                disabled={action.busy}
                                onClick={() =>
                                  action.run(async () => {
                                    const { data } = await api.post(
                                      path + "/resumes",
                                      {
                                        sourceId: r._id,
                                        sourceRevision: r.revision,
                                      },
                                    );
                                    navigate("/editor/" + data.resume._id);
                                  })
                                }
                              >
                                Duplicate
                              </button>
                              {r._id !== data.primary && (
                                <button
                                  onClick={() =>
                                    action.run(async () => {
                                      await api.put(
                                        path + "/preferences/primary-resume",
                                        { resumeId: r._id },
                                      );
                                      list.reload();
                                    })
                                  }
                                >
                                  Make primary
                                </button>
                              )}
                              <button
                                disabled={action.busy}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      "Delete this resume, its saved revisions and downloads?",
                                    )
                                  )
                                    action.run(async () => {
                                      await api.delete(
                                        path + "/resumes/" + r._id,
                                      );
                                      sessionStorage.removeItem(
                                        "sc-resume/" + user._id + "/" + r._id,
                                      );
                                      list.reload();
                                      tasks.reload();
                                    });
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          </details>
                        </div>
                        <time dateTime={r.updatedAt}>
                          {new Date(r.updatedAt).toLocaleDateString(undefined, {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </time>
                      </article>
                    ))}
                  </div>
                )}
                {!data.items.length && (
                  <div className="resume-empty">
                    <FileText size={30} aria-hidden="true" />
                    <strong>{q ? "No resumes match your search." : "No saved resumes yet"}</strong>
                    {!q && <p>Choose Upload &amp; analyze, then Save resume. Look in Recent activity for earlier reports.</p>}
                  </div>
                )}
                <Pager
                  next={data.next}
                  previous={after}
                  onNext={setAfter}
                  onReset={() => setAfter("")}
                />
              </>
            )}
          </Resource>
        </section>
      ) : (
        <section className="resume-library">
          <div className="resume-history-head">
            <h2>Recent document tasks</h2>
            <Button variant="secondary" icon={RefreshCw} onClick={tasks.reload}>
              Refresh tasks
            </Button>
          </div>
          <p>
            Up to 30 recent analyses, imports and exports stay here for 24
            hours. Saved resumes remain in your library.
          </p>
          <Resource resource={tasks}>
            {({ items }) =>
              items.length ? (
                <div className="resume-table">
                  {items.map((t) => {
                    const title =
                      t.result?.title ||
                      (t.kind === "export"
                        ? "PDF export"
                        : t.kind === "analysis"
                          ? "Resume analysis"
                          : "Document import");
                    const complete = t.status === "completed";
                    return (
                      <article className="resume-task" key={t._id}>
                        <div>
                          <strong>{title}</strong>
                          <p>
                            {
                              {
                                analysis: "ATS analysis",
                                import: "Document import",
                                export: "PDF export",
                              }[t.kind]
                            }{" "}
                            / {t.status}
                            {t.result?.analysis?.score != null &&
                              " / " + t.result.analysis.score + "/100"}
                            {t.result?.gemini?.model && " / Gemini review"}
                          </p>
                          <small>
                            {new Date(t.createdAt).toLocaleString()} / Expires{" "}
                            {new Date(t.expiresAt).toLocaleString()}
                          </small>
                          {!complete && t.error && <p>{t.error}</p>}
                        </div>
                        <ButtonRow>
                          {complete &&
                            (t.kind === "export" ? (
                              <button
                                onClick={() =>
                                  action.run(() =>
                                    download(
                                      path + "/tasks/" + t._id + "/download",
                                      title + ".pdf",
                                    ),
                                  )
                                }
                              >
                                Download PDF
                              </button>
                            ) : t.resume ? (
                              <Link to={"/editor/" + t.resume}>
                                Open saved resume
                              </Link>
                            ) : (
                              <button
                                onClick={() =>
                                  action.run(async () => {
                                    const { data } = await api.get(
                                      path + "/tasks/" + t._id,
                                    );
                                    if (data.resume)
                                      return navigate("/editor/" + data.resume);
                                    if (t.kind === "analysis")
                                      openAnalysis({
                                        ...data.result,
                                        taskId: t._id,
                                      });
                                    else
                                      reviewDocument(data.result, title, t._id);
                                  })
                                }
                              >
                                {t.kind === "analysis"
                                  ? "View analysis"
                                  : "Review import"}
                              </button>
                            ))}
                          {t.status === "failed" && t.kind !== "export" && (
                            <button onClick={() => openAnalysis()}>
                              Retry with original file
                            </button>
                          )}
                          <button
                            aria-label={"Remove task " + title}
                            title="Remove from history"
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Remove this task and its temporary results? Saved resumes will be kept.",
                                )
                              )
                                action.run(async () => {
                                  await api.delete(path + "/tasks/" + t._id);
                                  if (analyzing?.taskId === t._id)
                                    setAnalyzing(false);
                                  tasks.reload();
                                });
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </ButtonRow>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p>
                  No recent tasks. Upload a resume with history enabled to
                  revisit its report here.
                </p>
              )
            }
          </Resource>
        </section>
      )}
    </div>
  );
}
