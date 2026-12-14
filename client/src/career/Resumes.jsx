import { useState } from "react";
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
export default function Resumes() {
  const [q, setQ] = useState(""),
    [after, setAfter] = useState(""),
    [creating, setCreating] = useState(false),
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
  async function create(e) {
    e.preventDefault();
    action.run(async () => {
      const { data } = await api.post(path + "/resumes", {
        title: title.trim() || "Untitled resume",
        layout: { ...defaultLayout(), template },
        content: review || blankContent(),
      });
      if (importId)
        await api.delete(path + "/tasks/" + importId).catch(() => {});
      navigate("/editor/" + data.resume._id);
    });
  }
  function reset() {
    setCreating(false);
    setReview(null);
    setRaw("");
    setImportId("");
    setTitle("");
  }
  return (
    <div className="guide-page career-area">
      <PageHeader
        title="My resumes"
        description="Choose which version represents you when you compare openings."
      >
        <Button onClick={() => setCreating(true)}>New resume</Button>
      </PageHeader>
      {creating && (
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
                  setRaw(text);
                }}
              >
                Start from my profile
              </button>
              <button
                type="button"
                onClick={() => {
                  setRaw("");
                  setReview(blankContent());
                }}
              >
                Paste text
              </button>
            </ButtonRow>
            {review && (
              <>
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
      <label>
        Search resumes
        <input
          type="search"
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
            <div className="career-cards">
              {data.items.map((r) => (
                <Panel
                  key={r._id}
                  title={r.title}
                  subtitle={
                    (r._id === data.primary ? "Primary · " : "") +
                    r.layout.template +
                    " · Revision " +
                    r.revision
                  }
                >
                  <p>Saved {new Date(r.updatedAt).toLocaleDateString()}</p>
                  <ButtonRow>
                    <Link to={"/editor/" + r._id}>Edit or rename</Link>
                    <button
                      disabled={action.busy}
                      onClick={() =>
                        action.run(async () => {
                          const { data } = await api.post(path + "/resumes", {
                            sourceId: r._id,
                            sourceRevision: r.revision,
                          });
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
                      onClick={() =>
                        action.run(() =>
                          exportRevision(r._id, r.revision, r.title),
                        )
                      }
                    >
                      Export PDF
                    </button>
                    <button
                      disabled={action.busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Delete this resume, its saved revisions and downloads?",
                          )
                        )
                          action.run(async () => {
                            await api.delete(path + "/resumes/" + r._id);
                            sessionStorage.removeItem(
                              "sc-resume/" + user._id + "/" + r._id,
                            );
                            list.reload();
                          });
                      }}
                    >
                      Delete
                    </button>
                  </ButtonRow>
                </Panel>
              ))}
            </div>
            {!data.items.length && (
              <p>
                {q
                  ? "No resumes match your search."
                  : "Create a blank resume or import your existing document."}
              </p>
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
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) tasks.reload();
        }}
      >
        <summary>Recent document tasks</summary>
        <button onClick={tasks.reload}>Refresh tasks</button>
        <Resource resource={tasks}>
          {({ items }) =>
            items.length ? (
              items.map((t) => (
                <article className="workspace-row" key={t._id}>
                  <div>
                    <strong>
                      {t.kind === "export" ? "PDF export" : "Document import"} ·{" "}
                      {t.status}
                    </strong>
                    <p>
                      {t.error ||
                        "Expires " + new Date(t.expiresAt).toLocaleString()}
                    </p>
                    {t.status === "completed" && (
                      <button
                        onClick={() =>
                          action.run(async () => {
                            if (t.kind === "export")
                              await download(
                                "/career/tasks/" + t._id + "/download",
                                (t.result?.title || "Resume") + ".pdf",
                              );
                            else {
                              const { data } = await api.get(
                                "/career/tasks/" + t._id,
                              );
                              setCreating(true);
                              setReview(data.result.content);
                              setRaw(data.result.source);
                              setImportId(t._id);
                              setTitle("Imported resume");
                              window.scrollTo(0, 0);
                            }
                          })
                        }
                      >
                        {t.kind === "export" ? "Download PDF" : "Review import"}
                      </button>
                    )}
                  </div>
                </article>
              ))
            ) : (
              <p>No recent imports or exports.</p>
            )
          }
        </Resource>
      </details>
    </div>
  );
}
