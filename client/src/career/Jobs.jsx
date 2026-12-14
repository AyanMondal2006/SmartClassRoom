import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader, Panel, Button } from "../components/ui";
import { api, useApi } from "../lib/api";
import { External, useAction } from "../workspace/common";
import {
  ContextSelect,
  Resource,
  Pager,
  ButtonRow,
  useLibrary,
} from "./common";
const states = [
  "Not applied",
  "Saved",
  "Applied",
  "Interviewing",
  "Offer",
  "Rejected",
  "Withdrawn",
];
const day = (value) =>
  value ? new Date(value).toLocaleDateString() : "Unknown";
const salary = (j) =>
  j.salary?.min != null || j.salary?.max != null
    ? [
        j.salary.currency,
        j.salary.min,
        j.salary.max != null ? "– " + j.salary.max : "",
        j.salary.period,
      ]
        .filter(Boolean)
        .join(" ")
    : "Salary unlisted";
function JobDetail({ id, resumeId, close, refresh }) {
  const r = useApi(
      "/career/jobs/" + id + (resumeId ? "?resumeId=" + resumeId : ""),
    ),
    act = useAction();
  return (
    <section className="job-detail" aria-label="Opening details">
      <button onClick={close}>Close opening</button>
      <Resource resource={r}>
        {({ job, fit, application, observations }) => (
          <Panel
            title={job.title}
            subtitle={job.publisher + " · " + (job.active ? "Open" : "Closed")}
          >
            <p>
              {job.location || "Location unlisted"} ·{" "}
              {job.workMode || "Work mode unlisted"} · {salary(job)}
            </p>
            <p>
              {job.publishedAt
                ? "Published " + day(job.publishedAt)
                : "First seen " + day(job.firstSeenAt)}{" "}
              · Last seen {day(job.lastSeenAt)}
            </p>
            <External href={job.url}>Employer listing</External>
            {observations?.length > 0 && (
              <details>
                <summary>Posting sources ({observations.length})</summary>
                {observations.map((s) => (
                  <p key={s._id}>
                    <External href={s.url}>{s.source}</External> ·{" "}
                    {s.active ? "Open" : "Closed"} · Last seen{" "}
                    {day(s.lastSeenAt)}
                  </p>
                ))}
              </details>
            )}
            <h3>Job description</h3>
            <p className="prewrap">
              {job.description || "The source supplied listing metadata only."}
            </p>
            {fit ? (
              <>
                <h3>Resume fit estimate</h3>
                <p>
                  {fit.score ?? "—"}
                  {fit.score !== null ? "%" : ""} · {fit.tier} · revision{" "}
                  {fit.revision}
                </p>
                <small>Listed-skill coverage · {fit.coverage}</small>
                {fit.matched.map((m) => (
                  <details key={m.skill}>
                    <summary>{m.skill} · supported</summary>
                    {m.evidence.map((e) => (
                      <p key={e.id}>{e.text}</p>
                    ))}
                  </details>
                ))}
                {fit.missing.map((k) => {
                  const source = fit.requirements?.find((s) => s.skill === k);
                  return (
                    <div key={k}>
                      <p>
                        {k} · Missing evidence
                        {source ? " · " + source.label : ""} ·{" "}
                        <Link
                          to={
                            "/learning?tab=career&topic=" +
                            encodeURIComponent(k)
                          }
                        >
                          Find a lesson
                        </Link>
                      </p>
                      {source?.quote && <blockquote>{source.quote}</blockquote>}
                    </div>
                  );
                })}
                <Link
                  to={
                    "/editor/" +
                    fit.resumeId +
                    "?jobId=" +
                    id +
                    "&hash=" +
                    job.contentHash
                  }
                >
                  Tailor my resume
                </Link>
              </>
            ) : (
              <Link to="/dashboard/resumes">Create a resume for matching</Link>
            )}
            <h3>Application tracker</h3>
            <Tracker
              key={
                (application?._id || id) + "/" + (application?.updatedAt || "")
              }
              application={application}
              busy={act.busy}
              onSave={async (status, notes) =>
                act.run(async () => {
                  await api.put("/career/jobs/" + id + "/application", {
                    status,
                    notes,
                    jobHash: job.contentHash,
                    ...(fit
                      ? { resumeId: fit.resumeId, revision: fit.revision }
                      : {}),
                  });
                  r.reload();
                  refresh();
                })
              }
            />
            {act.feedback}
          </Panel>
        )}
      </Resource>
    </section>
  );
}
function Tracker({ application, busy, onSave }) {
  const [status, set] = useState(application?.status || "Not applied"),
    [notes, setNotes] = useState(application?.notes || "");
  return (
    <form
      className="tool-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(status, notes);
      }}
    >
      <label>
        Status
        <select value={status} onChange={(e) => set(e.target.value)}>
          {states.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label>
        Private application notes
        <textarea
          maxLength={1500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>
      <Button loading={busy}>Save application status</Button>
      {application?.appliedRevision && (
        <p>
          Submitted · {application.appliedTitle} · revision{" "}
          {application.appliedRevision}
        </p>
      )}
      {application?.history?.length > 0 && (
        <details>
          <summary>Application timeline</summary>
          {application.history.map((h, i) => (
            <p key={i}>
              {day(h.at)} · {h.from} → {h.to}
            </p>
          ))}
        </details>
      )}
    </form>
  );
}
export default function Jobs() {
  const lib = useLibrary(),
    [params, setParams] = useSearchParams(),
    [id, setId] = useState(""),
    [f, setF] = useState({ sort: "recent", q: "", location: "" }),
    [after, setAfter] = useState(""),
    [tab, setTab] = useState("Openings"),
    [semantic, setSemantic] = useState(null),
    act = useAction();
  const selected = id || lib.data?.primary || "",
    jobId = params.get("opening");
  const query = new URLSearchParams(
    Object.entries({
      ...f,
      ...(selected ? { resumeId: selected } : {}),
      after,
    }).filter(([, v]) => v !== ""),
  );
  const jobs = useApi("/career/jobs?" + query),
    apps = useApi("/career/applications"),
    alerts = useApi("/career/preferences/alerts");
  function filter(k, v) {
    setF((prev) => ({
      ...prev,
      [k]: v,
      ...(k === "sort" && v === "salary"
        ? { currency: "USD", period: "yearly" }
        : {}),
    }));
    setAfter("");
    setSemantic(null);
  }
  async function compare(resume, items) {
    const { data } = await api.post("/career/jobs/semantic", {
      resumeId: resume._id,
      revision: resume.revision,
      ...(items ? { jobIds: items.slice(0, 10).map((j) => j._id) } : {}),
    });
    setSemantic(data);
  }
  return (
    <div className="guide-page career-area">
      <PageHeader
        title="Job board"
        description="Compare saved evidence with employer requirements and track your applications."
      />
      <Resource resource={lib}>
        {(data) => (
          <ContextSelect
            items={data.items}
            primary={data.primary}
            value={selected}
            onChange={(v) => {
              setId(v);
              setAfter("");
              setSemantic(null);
            }}
          />
        )}
      </Resource>
      {alerts.data && (
        <label className="career-check">
          <input
            type="checkbox"
            checked={alerts.data.enabled}
            disabled={act.busy}
            onChange={(e) => {
              const enabled = e.target.checked;
              act.run(async () => {
                await api.put("/career/preferences/alerts", { enabled });
                alerts.setData({ enabled });
              });
            }}
          />
          Notify me about new roles matching at least 75% of the listed skills
          in my primary resume.
        </label>
      )}
      <div className="guide-tabs">
        {["Openings", "My applications"].map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Openings" && (
        <Panel title="Filter openings">
          <div className="career-grid">
            {[
              ["q", "Role, company or skill"],
              ["location", "Location"],
            ].map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  type="search"
                  value={f[k]}
                  onChange={(e) => filter(k, e.target.value)}
                />
              </label>
            ))}
            {Object.entries({
              experience: ["Internship", "Entry level", "Senior"],
              mode: ["Remote", "Hybrid", "On-site"],
              days: ["1", "3", "7", "30"],
              sort: ["recent", "fit", "salary"],
            }).map(([k, values]) => (
              <label key={k}>
                {
                  {
                    experience: "Experience",
                    mode: "Work mode",
                    days: "Published in the last (days)",
                    sort: "Sort by",
                  }[k]
                }
                <select
                  value={f[k] || ""}
                  onChange={(e) => filter(k, e.target.value)}
                >
                  {k !== "sort" && <option value="">Any</option>}
                  {values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Minimum fit (%)
              <input
                type="number"
                min="0"
                max="100"
                value={f.minFit || ""}
                onChange={(e) => filter("minFit", e.target.value)}
              />
            </label>
            {f.sort === "salary" && (
              <>
                <label>
                  Salary currency
                  <input
                    maxLength={3}
                    value={f.currency || ""}
                    onChange={(e) =>
                      filter("currency", e.target.value.toUpperCase())
                    }
                  />
                </label>
                <label>
                  Pay period
                  <select
                    value={f.period}
                    onChange={(e) => filter("period", e.target.value)}
                  >
                    {["yearly", "monthly", "weekly", "hourly"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </div>
        </Panel>
      )}
      <div className={"career-job-grid" + (jobId ? " has-detail" : "")}>
        <div className="career-listing-feed">
          {tab === "My applications" ? (
            <Resource resource={apps}>
              {({ items }) =>
                items.length ? (
                  items.map((a) => (
                    <button
                      className="job-card"
                      key={a._id}
                      onClick={() => setParams({ opening: a.job })}
                    >
                      <strong>{a.posting.title}</strong>
                      <span>
                        {a.status} · {a.posting.publisher}
                      </span>
                    </button>
                  ))
                ) : (
                  <p>No applications recorded.</p>
                )
              }
            </Resource>
          ) : (
            <Resource resource={jobs}>
              {(data) => (
                <>
                  <small>
                    {data.sources.length
                      ? data.sources
                          .map(
                            (s) =>
                              s.key +
                              " · " +
                              s.status +
                              (s.successAt ? " " + day(s.successAt) : ""),
                          )
                          .join(" / ")
                      : "No employer sync has finished yet."}
                  </small>
                  {!data.items.length && (
                    <p>No openings match these filters.</p>
                  )}
                  {data.items.map((j) => (
                    <button
                      className="job-card"
                      key={j._id}
                      aria-pressed={jobId === j._id}
                      onClick={() => setParams({ opening: j._id })}
                    >
                      <strong>{j.title}</strong>
                      <span>
                        {j.publisher} · {j.location || "Location unlisted"}
                      </span>
                      <span>
                        {j.publishedAt
                          ? "Published " + day(j.publishedAt)
                          : "First seen " + day(j.firstSeenAt)}{" "}
                        · {salary(j)}
                      </span>
                      <small>
                        {j.fit?.score != null
                          ? j.fit.score + "% · " + j.fit.tier
                          : ""}{" "}
                        {(j.skills || []).slice(0, 4).join(" · ")}
                      </small>
                    </button>
                  ))}
                  <Pager
                    next={data.next}
                    previous={after}
                    onNext={setAfter}
                    onReset={() => setAfter("")}
                  />
                  {data.resume && (
                    <details>
                      <summary>Semantic comparison</summary>
                      <p>
                        Compare skills from your resume with these job
                        descriptions, or search all indexed openings when the
                        optional Atlas index is enabled.
                      </p>
                      <ButtonRow>
                        {data.items.length > 0 && (
                          <button
                            disabled={act.busy}
                            onClick={() =>
                              act.run(() => compare(data.resume, data.items))
                            }
                          >
                            Compare these openings
                          </button>
                        )}
                        <button
                          disabled={act.busy}
                          onClick={() => act.run(() => compare(data.resume))}
                        >
                          Search indexed openings
                        </button>
                      </ButtonRow>
                      {act.feedback}
                      {semantic?.items.map((j) => (
                        <p key={j.jobId}>
                          <button
                            onClick={() => setParams({ opening: j.jobId })}
                          >
                            {j.title}
                          </button>{" "}
                          · experimental rank {Math.round(j.rank)}
                        </p>
                      ))}
                      {semantic?.items.length === 0 && (
                        <p>No indexed openings were returned.</p>
                      )}
                    </details>
                  )}
                </>
              )}
            </Resource>
          )}
        </div>
        {jobId && (
          <JobDetail
            key={jobId + "/" + selected}
            id={jobId}
            resumeId={selected}
            close={() => setParams({})}
            refresh={apps.reload}
          />
        )}
      </div>
    </div>
  );
}
