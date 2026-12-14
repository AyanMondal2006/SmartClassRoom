import "../workspace/videos.css";
import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Compass,
  ExternalLink,
  Flag,
  NotebookPen,
  Pencil,
  PlayCircle,
} from "lucide-react";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import { api, errorMessage, useApi } from "../lib/api";
import {
  Badge,
  Button,
  DataState,
  Empty,
  ErrorBox,
  Modal,
  PageHeader,
  Panel,
} from "../components/ui";
import Dashboard from "../pages/Dashboard";
import { CodingLinks } from "../workspace/Tasks";
import { entries } from "../workspace/common";
import Intake from "./Intake";
import StudyLog from "./StudyLog";
import Market, { displayDate } from "./Market";
import "./guidance.css";
const tabs = {
  week: "Study plan",
  roadmap: "Skill roadmap",
  learn: "Courses & careers",
  market: "News & openings",
  notebook: "Project notebook",
};
import { shortDate, timeText } from "./format";
export function Overview() {
  const { user } = useAuth();
  return user.role === "student" ? <StudentOverview /> : <Dashboard />;
}
function StudentOverview() {
  const r = useApi("/guidance");
  return (
    <DataState resource={r}>
      {r.data &&
        (r.data.profile ? (
          <Dashboard guidance={r.data} />
        ) : (
          <Intake catalog={r.data.catalog} onSaved={r.reload} />
        ))}
    </DataState>
  );
}
function Checkpoint({ task, onClose, onSaved }) {
  const [answer, setAnswer] = useState(""),
    [note, setNote] = useState(""),
    [url, setUrl] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const { toast } = useUI();
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const action =
      e.nativeEvent.submitter?.value === "practice" ? "practice" : "check";
    if (action === "check" && answer === "") {
      setError("Choose an answer or save this for more practice.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const entry = { task: task.key, action, note, projectUrl: url };
      if (action === "check") entry.answer = Number(answer);
      const { data } = await api.post("/guidance/progress", entry);
      toast(data.feedback);
      onSaved();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={task.title} onClose={onClose}>
      <form className="checkpoint-form" onSubmit={submit}>
        <p>{task.brief}</p>
        {task.hint && (
          <div className="guide-hint">
            <BookOpen size={17} />
            {task.hint}
          </div>
        )}
        <fieldset>
          <legend>{task.question}</legend>
          {task.options.map((o, i) => (
            <label key={o}>
              <input
                type="radio"
                name="answer"
                value={i}
                checked={answer === String(i)}
                onChange={(e) => setAnswer(e.target.value)}
              />
              {o}
            </label>
          ))}
        </fieldset>
        <label className="guide-field">
          Work note
          <textarea
            minLength={10}
            maxLength={900}
            required
            rows={3}
            value={note}
            placeholder="What did you try, learn or get stuck on?"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label className="guide-field">
          Project or evidence link (optional)
          <input
            type="url"
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <ErrorBox message={error} />
        <div className="guide-actions">
          <Button
            type="submit"
            value="practice"
            variant="secondary"
            disabled={busy}
          >
            Save for more practice
          </Button>
          <Button type="submit" value="check" loading={busy} icon={Check}>
            Check my work
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function Week({ plan, profile, timezone, showTask, logStudy, switchTab }) {
  const tasks = plan.roadmaps.flatMap((r) => r.milestones);
  const coding = useApi(entries("coding"));
  return (
    <div className="guide-columns week-columns">
      <Panel
        title="Next seven days"
        subtitle={
          timeText(plan.minutesPlanned) +
          " planned of " +
          profile.weeklyHours +
          " hours available · " +
          timezone
        }
      >
        {plan.week.map((day) => (
          <article className="plan-day" key={day.date}>
            <h3>
              <CalendarDays size={17} />
              {shortDate(day.date)}
            </h3>
            {day.blocks.length ? (
              day.blocks.map((b, i) => {
                const t = tasks.find((t) => t.key === b.task);
                return (
                  <div className="plan-block" key={i}>
                    <span className="plan-minute">{b.minutes}m</span>
                    <div>
                      <small>
                        {b.kind === "study"
                          ? "Skill practice"
                          : b.kind === "review"
                            ? "Checkpoint review"
                            : b.kind === "goal"
                              ? "Career goal"
                              : b.kind === "assignment"
                                ? "Class assignment"
                                : "Course review"}
                        {b.track
                          ? " · " +
                            plan.roadmaps.find((r) => r.id === b.track)?.title
                          : ""}
                      </small>
                      <strong>{b.title}</strong>
                      <CodingLinks
                        title={b.title + " " + (b.track || "")}
                        links={coding.data?.items[0]?.data}
                      />
                      {b.dueDate && <small>Due {shortDate(b.dueDate)}</small>}
                    </div>
                    {t?.actionable && (
                      <button
                        className="guide-log"
                        aria-label={"Log study time for " + t.title}
                        onClick={() => logStudy(b)}
                      >
                        Log time
                      </button>
                    )}
                    {t && (
                      <button
                        className="icon-button"
                        aria-label={"View " + b.title}
                        onClick={() =>
                          t.actionable ? showTask(t) : switchTab("roadmap")
                        }
                      >
                        <ChevronRight size={18} />
                      </button>
                    )}
                    {b.kind === "assignment" && (
                      <Link aria-label="Open assignments" to="/assignments">
                        <ChevronRight size={18} />
                      </Link>
                    )}
                    {b.kind === "course review" && (
                      <Link aria-label="Open my results" to="/results">
                        <ChevronRight size={18} />
                      </Link>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="guide-muted">
                No more milestones scheduled. Add a topic or use this time to
                refine a project.
              </p>
            )}
          </article>
        ))}
      </Panel>
      <div className="guide-section">
        <Panel title="Why your plan looks this way">
          <ul className="guide-reasons">
            {plan.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            <li>Your goal this week is to {plan.goal.toLowerCase()}.</li>
          </ul>
        </Panel>
        {plan.unscheduledAssignments.length > 0 && (
          <Panel
            title="Classwork outside the plan"
            subtitle="These deadlines did not fit your available study blocks."
          >
            {plan.unscheduledAssignments.map((a) => (
              <p key={a.title + a.dueDate}>
                {a.title} · {shortDate(a.dueDate)}
              </p>
            ))}
            <Link className="guide-link" to="/assignments">
              Open assignments <ArrowRight size={15} />
            </Link>
          </Panel>
        )}
        <Panel title="Study time logged">
          <div className="progress-detail">
            <strong>{timeText(plan.recentMinutes)}</strong>
            <span className="guide-muted">During the past seven days</span>
          </div>
        </Panel>
        <Panel title="Milestones passed">
          <div className="progress-detail">
            <strong>
              {plan.completed} / {plan.total}
            </strong>
            <progress
              aria-label="Completed milestones"
              value={plan.completed}
              max={plan.total}
            />
          </div>
          <button className="guide-link" onClick={() => switchTab("roadmap")}>
            View skill roadmap <ArrowRight size={15} />
          </button>
        </Panel>
      </div>
    </div>
  );
}
function Roadmap({ plan, showTask }) {
  return (
    <div className="track-grid">
      {plan.roadmaps.map((r) => (
        <Panel key={r.id} title={r.title} subtitle={r.skills.join(" · ")}>
          <div className="track-meter">
            <span>
              {r.milestones.filter((m) => m.status === "completed").length} of{" "}
              {r.milestones.length} skills passed
            </span>
            <progress
              aria-label={r.title + " skills passed"}
              value={
                r.milestones.filter((m) => m.status === "completed").length
              }
              max={r.milestones.length}
            />
          </div>
          <ol className="milestones">
            {r.milestones.map((m) => (
              <li key={m.key}>
                <span className={"milestone-dot " + m.status}>
                  {m.status === "completed" ? (
                    <Check size={15} />
                  ) : (
                    <Flag size={14} />
                  )}
                </span>
                <div>
                  <span className="guide-kicker">
                    {m.stage} · {timeText(m.minutes)}
                  </span>
                  <h3>{m.title}</h3>
                  <p>{m.brief}</p>
                  {m.logged > 0 && (
                    <small>{timeText(m.logged)} of study recorded</small>
                  )}
                  {m.actionable ? (
                    <Button
                      variant="secondary"
                      icon={NotebookPen}
                      onClick={() => showTask(m)}
                    >
                      {m.status === "practice"
                        ? "Retry checkpoint"
                        : "Record checkpoint"}
                    </Button>
                  ) : (
                    <small>
                      {m.status === "completed"
                        ? "Passed · saved to notebook"
                        : "Unlocks after the preceding checkpoint"}
                    </small>
                  )}
                  {m.hint && (
                    <p className="guide-muted">Practice hint · {m.hint}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      ))}
    </div>
  );
}
function Resources({ plan }) {
  return (
    <div className="guide-section">
      {plan.roadmaps.map((r) => (
        <Panel key={r.id} title={r.title} subtitle={r.skills.join(" · ")}>
          <div className="guide-two resource-pair">
            <article>
              <span className="guide-kicker">
                <PlayCircle size={17} /> YOUTUBE COURSE OR LECTURE
              </span>
              <Link
                className="roadmap-video"
                to={
                  "/learning?watch=" +
                  new URL(r.resource.url).searchParams.get("v")
                }
              >
                <img
                  loading="lazy"
                  alt=""
                  src={
                    "https://i.ytimg.com/vi/" +
                    new URL(r.resource.url).searchParams.get("v") +
                    "/hqdefault.jpg"
                  }
                />
                <span>
                  <PlayCircle size={18} /> Study in library
                </span>
                <h3>{r.resource.title}</h3>
              </Link>
              <Link
                className="guide-link"
                to={"/learning?q=" + encodeURIComponent(r.title)}
              >
                More videos on {r.title} <ArrowRight size={16} />
              </Link>
              <small>{r.resource.provider}</small>
              <p>{r.resource.note}</p>
              <a
                className="guide-link"
                href={r.resource.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Watch on YouTube <ExternalLink size={15} />
              </a>
              {r.resource.syllabus && (
                <a
                  className="guide-link"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={r.resource.syllabus}
                >
                  Full NPTEL course <ExternalLink size={15} />
                </a>
              )}
            </article>
            <article>
              <span className="guide-kicker">
                <Compass size={17} /> SECTOR TO EXPLORE
              </span>
              <h3>{r.sector}</h3>
              <p>{r.outlook}</p>
              <div className="guide-chips">
                {r.roles.map((role) => (
                  <Badge key={role}>{role}</Badge>
                ))}
              </div>
              <a
                className="guide-link"
                href={r.source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {r.source.name}
                <ExternalLink size={15} />
              </a>
            </article>
          </div>
        </Panel>
      ))}
    </div>
  );
}
function Notebook({ entries }) {
  return (
    <Panel
      title="Project notebook"
      subtitle="Your latest work note for each attempted milestone, including topics you studied earlier."
    >
      {entries.length ? (
        entries.map((e) => (
          <article className="notebook-entry" key={e.task}>
            <div className="guide-row">
              <span className="guide-kicker">{e.track}</span>
              <Badge color={e.status === "completed" ? "teal" : "amber"}>
                {e.status === "completed" ? "Passed" : "In practice"}
              </Badge>
            </div>
            <h3>{e.title}</h3>
            <p>{e.note}</p>
            <small>
              {displayDate(e.date)} · {e.attempts}{" "}
              {e.attempts === 1 ? "attempt" : "attempts"}
            </small>
            {e.projectUrl && (
              <a
                className="guide-link"
                href={e.projectUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open project evidence <ExternalLink size={15} />
              </a>
            )}
          </article>
        ))
      ) : (
        <Empty
          title="Your first entry starts with a checkpoint"
          description="Open a skill milestone, try the exercise and save a note or project link."
        />
      )}
    </Panel>
  );
}
function StudentGuidance() {
  const r = useApi("/guidance"),
    [params, setParams] = useSearchParams();
  const [task, setTask] = useState(null),
    [study, setStudy] = useState(null);
  const tab = Object.hasOwn(tabs, params.get("tab"))
      ? params.get("tab")
      : "week",
    edit = params.get("edit") === "1";
  const setTab = (id) => setParams({ tab: id });
  const { catalog, profile, plan, timezone } = r.data || {};
  return (
    <DataState resource={r}>
      {r.data &&
        (!profile || edit ? (
          <Intake
            profile={profile}
            catalog={catalog}
            onExit={profile ? () => setTab("week") : undefined}
            onSaved={() => {
              setTab("week");
              r.reload();
            }}
          />
        ) : (
          <div className="guide-page">
            <PageHeader
              eyebrow="STUDENT GUIDANCE"
              title="My roadmap"
              description={
                plan.field + " · Year " + profile.year + " · " + plan.goal
              }
            >
              <Button
                variant="secondary"
                icon={Pencil}
                onClick={() => setParams({ edit: "1" })}
              >
                Edit learning profile
              </Button>
            </PageHeader>
            <nav className="guide-tabs" aria-label="Guidance sections">
              {Object.entries(tabs).map(([id, name]) => (
                <button
                  key={id}
                  aria-current={tab === id ? "page" : undefined}
                  className={tab === id ? "active" : ""}
                  onClick={() => setTab(id)}
                >
                  {name}
                </button>
              ))}
            </nav>
            {tab === "week" && (
              <Week
                {...{ plan, profile, timezone }}
                showTask={setTask}
                logStudy={setStudy}
                switchTab={setTab}
              />
            )}
            {tab === "roadmap" && <Roadmap plan={plan} showTask={setTask} />}
            {tab === "learn" && <Resources plan={plan} />}
            {tab === "market" && (
              <Market
                {...{ profile, catalog }}
                openingId={params.get("opening")}
              />
            )}
            {tab === "notebook" && <Notebook entries={plan.notebook} />}
          </div>
        ))}
      {task && (
        <Checkpoint
          task={task}
          onClose={() => setTask(null)}
          onSaved={r.reload}
        />
      )}{" "}
      {study && (
        <StudyLog
          block={study}
          onClose={() => setStudy(null)}
          onSaved={r.reload}
        />
      )}
    </DataState>
  );
}
export default function Guidance() {
  const { user } = useAuth();
  return user.role === "student" ? (
    <StudentGuidance />
  ) : (
    <Navigate to="/" replace />
  );
}
