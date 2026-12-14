import { useState } from "react";
import { Link } from "react-router-dom";
import { Panel, Button, PageHeader } from "../components/ui";
import { api, useApi } from "../lib/api";
import { External, localDay, useAction, entries } from "../workspace/common";
import {
  ContextSelect,
  useLibrary,
  Resource,
  ImportInput,
  ButtonRow,
} from "./common";
export default function Audits() {
  const [kind, setKind] = useState("github"),
    [url, setUrl] = useState(""),
    [text, setText] = useState(""),
    [role, setRole] = useState(""),
    [resume, setResume] = useState(""),
    [fresh, setFresh] = useState(false),
    [id, select] = useState(""),
    [msg, setMsg] = useState("");
  const history = useApi("/career/audits"),
    detail = useApi(id ? "/career/audits/" + id : null),
    library = useLibrary(),
    act = useAction();
  return (
    <div className="guide-page career-area">
      <PageHeader
        title="Career intelligence"
        description="Review your public projects and supplied profile text against a target role."
      />
      <Panel title="New profile audit">
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(async () => {
              const { data } = await api.post("/career/audits", {
                kind,
                url,
                text: kind === "linkedin" ? text : "",
                role,
                fresh,
                ...(resume ? { resumeId: resume } : {}),
              });
              select(data.audit._id);
              detail.reload();
              history.reload();
              setMsg("");
            });
          }}
        >
          <div className="career-grid">
            <label>
              Profile source
              <select
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  setUrl("");
                }}
              >
                <option value="github">GitHub</option>
                <option value="linkedin">LinkedIn</option>
              </select>
            </label>
            <label>
              Target role
              <input
                maxLength={120}
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </label>
            <label>
              {kind === "github"
                ? "GitHub profile URL"
                : "LinkedIn profile URL (optional)"}
              <input
                type="url"
                required={kind === "github"}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </label>
            {library.data && (
              <ContextSelect
                items={library.data.items}
                optional
                value={resume}
                onChange={setResume}
                label="Compare with resume"
              />
            )}
          </div>
          {kind === "linkedin" && (
            <>
              <ImportInput
                label="Read a profile PDF or document"
                onRead={async (r, task) => {
                  setText(r.source);
                  await api.delete("/career/tasks/" + task).catch(() => {});
                }}
              />
              <label>
                Review profile text
                <textarea
                  required
                  rows={7}
                  maxLength={32000}
                  value={text}
                  placeholder={"Headline\nAbout\nExperience\nEducation\nSkills"}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
            </>
          )}
          <label className="career-check">
            <input
              type="checkbox"
              checked={fresh}
              onChange={(e) => setFresh(e.target.checked)}
            />
            Capture a fresh snapshot
          </label>
          <Button loading={act.busy}>Run audit</Button>
        </form>
      </Panel>
      {act.feedback}
      {msg && <p role="status">{msg}</p>}
      <Panel title="Audit history">
        <Resource resource={history}>
          {({ items }) =>
            items.length ? (
              items.map((r, i) => {
                const prior = items
                  .slice(i + 1)
                  .find(
                    (p) =>
                      p.kind === r.kind &&
                      p.source === r.source &&
                      p.role === r.role &&
                      p.rubric === r.rubric &&
                      p.result.scope === r.result.scope &&
                      p.result.coverage === r.result.coverage,
                  );
                return (
                  <button
                    className="job-card"
                    key={r._id}
                    onClick={() => select(r._id)}
                  >
                    <strong>
                      {r.kind} · {r.role || "General profile"}
                    </strong>
                    <span>
                      {new Date(r.createdAt).toLocaleString()} ·{" "}
                      {r.result.coverage} · {r.result.score ?? "Unscored"}
                      {prior?.result.score != null && r.result.score != null
                        ? " (previous " + prior.result.score + ")"
                        : ""}
                    </span>
                  </button>
                );
              })
            ) : (
              <p>No audits saved yet.</p>
            )
          }
        </Resource>
      </Panel>
      {id && (
        <Resource resource={detail}>
          {({ audit: r }) =>
            r._id === id && (
              <Panel
                title="Audit evidence"
                subtitle={
                  r.result.status + " · " + r.result.coverage + " · " + r.rubric
                }
              >
                <p>
                  {r.result.scope}
                  {r.revision ? " · Resume revision " + r.revision : ""}
                </p>
                {r.result.retryAt && (
                  <p>
                    Provider retry time ·{" "}
                    {new Date(r.result.retryAt).toLocaleString()}
                  </p>
                )}
                {r.result.sections?.map((s) => (
                  <details key={s.id}>
                    <summary>
                      {s.title} ·{" "}
                      {s.presence || (s.available ? "Supplied" : "Unavailable")}
                    </summary>
                    <p className="prewrap">{s.excerpt || "No source text."}</p>
                  </details>
                ))}
                {r.result.inspected?.map((s) => (
                  <p key={s.name}>
                    <External href={s.url}>
                      {s.name} · {s.commit.slice(0, 8)}
                    </External>{" "}
                    · {s.readme || "README unobserved"} ·{" "}
                    {s.tests || "Tests unobserved"}
                  </p>
                ))}
                {r.result.findings?.map((f, i) => (
                  <article className="workspace-row" key={i}>
                    <div>
                      <strong>
                        {f.impact} · {f.action}
                      </strong>
                      <p>
                        {f.source} · {f.evidence}
                      </p>
                      <button
                        disabled={act.busy}
                        onClick={() =>
                          act.run(async () => {
                            await api.post(entries("task"), {
                              title: f.action.slice(0, 160),
                              source: "Career audit · " + f.source,
                              status: "Pending",
                              minutes: f.minutes,
                              due: localDay(),
                            });
                            setMsg("Added to Goals & tasks.");
                          })
                        }
                      >
                        Add improvement task
                      </button>
                    </div>
                  </article>
                ))}
                {r.result.alignment?.map((row) => (
                  <p key={row.entryId}>
                    {row.excerpt} · {row.observation}
                  </p>
                ))}
                {r.result.additionalProjects?.map((p) => (
                  <p key={p.url}>
                    Review for resume ·{" "}
                    <External href={p.url}>{p.name}</External>
                  </p>
                ))}
                {r.result.crossProfile && (
                  <details>
                    <summary>GitHub, LinkedIn and resume alignment</summary>
                    <small>
                      Compared with the {r.result.crossProfile.otherKind}{" "}
                      snapshot from{" "}
                      {new Date(
                        r.result.crossProfile.otherCaptured,
                      ).toLocaleDateString()}{" "}
                      and resume revision {r.result.crossProfile.revision}.
                    </small>
                    {r.result.crossProfile.projects.map((p) => (
                      <p key={p.url}>
                        <External href={p.url}>{p.name}</External> · Resume{" "}
                        {p.inResume ? "mentions this name" : "needs review"} ·
                        LinkedIn{" "}
                        {p.inLinkedIn ? "mentions this name" : "needs review"}
                      </p>
                    ))}
                  </details>
                )}
                {r.result.suggestions && (
                  <Suggestions key={r._id} suggestions={r.result.suggestions} />
                )}
                <ButtonRow>
                  <Link to="/tasks">Goals & tasks</Link>
                  <button
                    onClick={() => {
                      if (confirm("Delete this saved audit?"))
                        act.run(async () => {
                          await api.delete("/career/audits/" + id);
                          select("");
                          history.reload();
                        });
                    }}
                  >
                    Delete audit
                  </button>
                </ButtonRow>
              </Panel>
            )
          }
        </Resource>
      )}
    </div>
  );
}
function Suggestions({ suggestions }) {
  const [draft, set] = useState(suggestions),
    act = useAction(),
    [copied, show] = useState("");
  return (
    <div>
      {Object.keys(draft).map((k) => (
        <label key={k}>
          Suggested {k}
          <textarea
            value={draft[k]}
            onChange={(e) => set({ ...draft, [k]: e.target.value })}
          />
          <button
            onClick={() =>
              act.run(async () => {
                await navigator.clipboard.writeText(draft[k]);
                show(k);
              })
            }
          >
            Copy {k}
          </button>
        </label>
      ))}
      {copied && <small>Copied {copied}.</small>}
      {act.feedback}
    </div>
  );
}
