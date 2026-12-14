import { useState } from "react";
import {
  Bookmark,
  BookMarked,
  BriefcaseBusiness,
  ClipboardList,
  Search,
  SlidersHorizontal,
  Wallet,
  MapPin,
  FileText,
  Bell,
  Clock3,
  X,
  Sparkles,
} from "lucide-react";
import "./jobs.css";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader, Panel, Button } from "../components/ui";
import { api, useApi } from "../lib/api";
import { External, useAction } from "../workspace/common";
import { Resource, Pager, ButtonRow, useLibrary } from "./common";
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

function posted(value) {
  if (!value) return "Date unavailable";
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60000),
  );
  if (minutes < 60) return minutes ? minutes + "m ago" : "just now";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h ago";
  if (minutes < 10080) return Math.floor(minutes / 1440) + "d ago";
  return day(value);
}

function JobCard({ job, resume, active, open, toggle, busy }) {
  const score = job.fit?.score;
  const tone =
    score == null
      ? "none"
      : score >= 75
        ? "strong"
        : score >= 50
          ? "fair"
          : "low";
  const employer = job.publisher || "Employer";
  const initials = employer
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  const date = job.publishedAt || job.firstSeenAt;
  const role =
    job.kind === "internship" ? "Internship" : job.employmentType || "Job";
  const meta = [role, job.workMode, !job.active && "Closed"].filter(Boolean);
  return (
    <article className="opening" data-active={active}>
      <div className="opening-info">
        <header>
          <span className="employer-mark" aria-hidden="true">
            {initials}
          </span>
          <div>
            <button className="job-card" aria-pressed={active} onClick={open}>
              {job.title}
            </button>
            <span className="opening-company">{employer}</span>
          </div>
          <button
            className="job-bookmark"
            disabled={busy}
            aria-pressed={job.bookmarked}
            aria-label={(job.bookmarked ? "Unsave " : "Save ") + job.title}
            title={job.bookmarked ? "Remove from saved jobs" : "Save job"}
            onClick={toggle}
          >
            <Bookmark
              size={17}
              fill={job.bookmarked ? "currentColor" : "none"}
            />
          </button>
        </header>
        <div className="job-tags">
          {meta.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <div className="opening-meta">
          {job.experience && job.experience !== role && (
            <span>
              <BriefcaseBusiness />
              {job.experience}
            </span>
          )}
          <span>
            <Wallet />
            {salary(job)}
          </span>
          {job.location && job.location !== job.workMode && (
            <span>
              <MapPin />
              {job.location}
            </span>
          )}
        </div>
        <p className="opening-preview">
          {job.preview ||
            job.skills?.join(" · ") ||
            "See the employer listing for details."}
        </p>
        <footer>
          <Clock3 size={14} />
          <time title={day(date)}>
            {job.publishedAt ? "Posted " : "First seen "}
            {posted(date)}
          </time>
        </footer>
      </div>
      <aside className="opening-fit" data-tone={tone}>
        {score != null ? (
          <>
            <div
              className="fit-dial"
              style={{ "--coverage": score + "%" }}
              title="Listed skills supported by your resume"
            >
              <strong>{score}%</strong>
            </div>
            <span>{job.fit.tier}</span>
          </>
        ) : (
          <>
            <FileText size={25} />
            <span>{resume ? "Skills unlisted" : "Add a resume"}</span>
          </>
        )}
        {resume && job.active ? (
          <Link
            to={
              "/editor/" +
              resume._id +
              "?jobId=" +
              job._id +
              "&hash=" +
              job.contentHash
            }
            aria-label={"Optimize resume for " + job.title}
          >
            <Sparkles size={14} />
            Optimize
          </Link>
        ) : !resume ? (
          <Link to="/dashboard/resumes">Resumes</Link>
        ) : (
          <span>Closed</span>
        )}
      </aside>
    </article>
  );
}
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
const defaults = { sort: "recent", q: "", location: "" };
const tabs = [
  ["All jobs", BriefcaseBusiness],
  ["Saved jobs", BookMarked],
  ["My applications", ClipboardList],
];

export default function Jobs() {
  const lib = useLibrary(),
    [params, setParams] = useSearchParams(),
    [id, setId] = useState(""),
    [f, setF] = useState(defaults),
    [search, setSearch] = useState(""),
    [more, setMore] = useState(false),
    [after, setAfter] = useState(""),
    [tab, setTab] = useState("All jobs"),
    [semantic, setSemantic] = useState(null),
    act = useAction();
  const selected = id || lib.data?.primary || "",
    jobId = params.get("opening"),
    current = lib.data?.items.find((r) => r._id === selected),
    tracking = tab === "My applications",
    saved = tab === "Saved jobs";
  const query = new URLSearchParams(
    Object.entries({
      ...f,
      ...(saved ? { saved: "true" } : {}),
      ...(selected ? { resumeId: selected } : {}),
      after,
    }).filter(([, v]) => v !== ""),
  );
  const jobs = useApi(tracking ? null : "/career/jobs?" + query),
    apps = useApi(tracking ? "/career/applications" : null),
    alerts = useApi("/career/preferences/alerts");
  function resetResults() {
    setAfter("");
    setSemantic(null);
    if (jobId) setParams({});
  }
  function filter(k, v) {
    if (k === "sort" && v === "salary") setMore(true);
    setF((prev) => {
      const next = { ...prev, [k]: v };
      if (k === "sort") {
        if (v === "salary") {
          next.currency = "USD";
          next.period = "yearly";
        } else {
          delete next.currency;
          delete next.period;
        }
      }
      return next;
    });
    resetResults();
  }
  function resetFilters() {
    setF(defaults);
    setSearch("");
    resetResults();
  }
  const advanced = [f.location, f.mode, f.days, f.minFit].filter(
    Boolean,
  ).length;
  function toggle(job) {
    act.run(async () => {
      const bookmarked = !job.bookmarked;
      await api.put("/career/jobs/" + job._id + "/application", { bookmarked });
      if (saved && !bookmarked && jobs.data.items.length === 1) setAfter("");
      if (jobId === job._id) setParams({});
      jobs.reload();
    });
  }
  async function compare(resume, items) {
    const { data } = await api.post("/career/jobs/semantic", {
      resumeId: resume._id,
      revision: resume.revision,
      ...(items ? { jobIds: items.slice(0, 10).map((j) => j._id) } : {}),
    });
    setSemantic(data);
  }
  function dropdown(key, label, choices, placeholder) {
    return (
      <label>
        {label}
        <select
          value={f[key] || ""}
          onChange={(e) => filter(key, e.target.value)}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {choices.map((entry) => {
            const [value, name] = Array.isArray(entry) ? entry : [entry, entry];
            return (
              <option value={value} key={value}>
                {name}
              </option>
            );
          })}
        </select>
      </label>
    );
  }
  return (
    <div className="guide-page career-area job-board">
      <PageHeader
        title="Job board"
        description="Find openings, compare your resume with listed skills and track applications."
      >
        {alerts.data && (
          <label
            className="career-check job-alert"
            title="Notify me when my primary resume covers at least 75% of the listed skills."
          >
            <Bell size={16} /> Alerts for 75%+ primary resume matches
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
          </label>
        )}
      </PageHeader>
      <nav className="job-tabs" aria-label="Job lists">
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              setTab(name);
              resetFilters();
            }}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </nav>
      <section
        className={"job-filters" + (tracking ? " tracking" : "")}
        aria-label="Filter openings"
      >
        {!tracking && (
          <form
            className="job-search"
            onSubmit={(e) => {
              e.preventDefault();
              filter("q", search.trim());
            }}
          >
            <label htmlFor="opening-query">Search</label>
            <div>
              <Search size={17} />
              <input
                id="opening-query"
                maxLength={100}
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (!e.target.value && f.q) filter("q", "");
                }}
                placeholder="Search by role, company or skill"
              />
              <button type="submit">Search</button>
            </div>
          </form>
        )}
        <Resource resource={lib}>
          {(data) =>
            data.items.length ? (
              <label>
                Active resume
                <div className="job-resume">
                  <FileText size={16} />
                  <select
                    value={selected}
                    onChange={(e) => {
                      setId(e.target.value);
                      setAfter("");
                      setSemantic(null);
                    }}
                  >
                    {!selected && <option value="">Select resume</option>}
                    {data.items.map((r) => (
                      <option key={r._id} value={r._id}>
                        {r.title} / r{r.revision}
                      </option>
                    ))}
                  </select>
                  {current?.score != null && (
                    <small title="Estimated ATS score">
                      ATS {current.score}
                    </small>
                  )}
                </div>
              </label>
            ) : (
              <Link className="job-add-resume" to="/dashboard/resumes">
                Add a resume for matching
              </Link>
            )
          }
        </Resource>
        {!tracking && (
          <>
            {dropdown(
              "experience",
              "Experience",
              ["Internship", "Entry level", "Senior"],
              "All levels",
            )}
            {dropdown(
              "type",
              "Job type",
              [
                ["job", "Jobs"],
                ["internship", "Internships"],
                "Full-time",
                "Part-time",
                "Contract",
              ],
              "All types",
            )}
            {dropdown("sort", "Sort by", [
              ["recent", "Newest first"],
              ["fit", "Best match"],
              ["salary", "Highest pay"],
            ])}
            <button
              className="job-filter-toggle"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              <SlidersHorizontal size={16} />
              Filters{advanced ? " (" + advanced + ")" : ""}
            </button>
          </>
        )}
      </section>
      {more && !tracking && (
        <div className="job-extra">
          <label>
            Location
            <input
              type="search"
              maxLength={100}
              value={f.location}
              placeholder="City or country"
              onChange={(e) => filter("location", e.target.value)}
            />
          </label>
          {dropdown(
            "mode",
            "Work mode",
            ["Remote", "Hybrid", "On-site"],
            "Any mode",
          )}
          {dropdown(
            "days",
            "Published within",
            ["1", "3", "7", "30"].map((n) => [
              n,
              n === "1" ? "24 hours" : n + " days",
            ]),
            "Any time",
          )}
          <label>
            Minimum fit (%)
            <input
              type="number"
              min="0"
              max="100"
              value={f.minFit || ""}
              onChange={(e) => {
                if (e.target.validity.valid) filter("minFit", e.target.value);
              }}
            />
          </label>
          {f.sort === "salary" && (
            <>
              <label>
                Salary currency
                <input
                  maxLength={3}
                  defaultValue={f.currency}
                  onChange={(e) => {
                    if (/^[a-z]{3}$/i.test(e.target.value))
                      filter("currency", e.target.value.toUpperCase());
                  }}
                />
              </label>
              {dropdown("period", "Pay period", [
                "yearly",
                "monthly",
                "weekly",
                "hourly",
              ])}
            </>
          )}
          <button onClick={resetFilters}>
            <X size={16} />
            Clear filters
          </button>
        </div>
      )}
      {act.feedback}
      <div className={"career-job-grid" + (jobId ? " has-detail" : "")}>
        <div className="career-listing-feed">
          {tracking ? (
            <Resource resource={apps}>
              {({ items: applications }) => {
                const items = applications.filter(
                  (a) =>
                    a.appliedRevision ||
                    a.notes ||
                    !["Saved", "Not applied"].includes(a.status),
                );
                return items.length ? (
                  items.map((a) => (
                    <button
                      className="job-card"
                      key={a._id}
                      onClick={() => setParams({ opening: a.job })}
                    >
                      <strong>{a.posting.title}</strong>
                      <span>
                        {a.status} / {a.posting.publisher}
                      </span>
                    </button>
                  ))
                ) : (
                  <p>No applications recorded.</p>
                );
              }}
            </Resource>
          ) : (
            <Resource resource={jobs}>
              {(data) => (
                <>
                  <div className="job-list-summary">
                    <span aria-live="polite">
                      {jobs.loading
                        ? "Updating openings..."
                        : data.items.length +
                          (data.next ? "+" : "") +
                          (saved ? " saved" : "") +
                          (data.items.length === 1 ? " opening" : " openings") +
                          (f.q ? ' for "' + f.q + '"' : "")}
                    </span>
                    <details>
                      <summary>Job sources</summary>
                      {data.sources.length
                        ? data.sources.map((s) => (
                            <p key={s.key}>
                              {s.key} / {s.status} {day(s.successAt)}
                            </p>
                          ))
                        : "No employer sync has finished yet."}
                    </details>
                  </div>
                  {!data.items.length && (
                    <div className="resume-empty">
                      <Bookmark size={26} />
                      {saved &&
                      !f.q &&
                      !advanced &&
                      !f.type &&
                      !f.experience &&
                      f.sort !== "salary" ? (
                        <>
                          <strong>No saved jobs yet</strong>
                          <p>Use the bookmark on an opening to keep it here.</p>
                          <button
                            onClick={() => {
                              setTab("All jobs");
                              resetFilters();
                            }}
                          >
                            Browse all jobs
                          </button>
                        </>
                      ) : (
                        <>
                          <strong>No openings match these filters.</strong>
                          <button onClick={resetFilters}>Clear filters</button>
                        </>
                      )}
                    </div>
                  )}
                  <div className="opening-grid" aria-busy={jobs.loading}>
                    {data.items.map((j) => (
                      <JobCard
                        job={j}
                        key={j._id}
                        resume={data.resume}
                        active={jobId === j._id}
                        busy={act.busy || jobs.loading}
                        open={() => setParams({ opening: j._id })}
                        toggle={() => toggle(j)}
                      />
                    ))}
                  </div>
                  <Pager
                    next={data.next}
                    previous={after}
                    onNext={(cursor) => {
                      setAfter(cursor);
                      setSemantic(null);
                      setParams({});
                      window.scrollTo(0, 0);
                    }}
                    onReset={resetResults}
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
            refresh={() => {
              apps.reload();
              jobs.reload();
            }}
          />
        )}
      </div>
    </div>
  );
}
