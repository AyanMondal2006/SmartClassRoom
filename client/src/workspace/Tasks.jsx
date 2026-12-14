import { useState } from "react";
import ActivityTracker from "../components/ActivityTracker";
import { Link } from "react-router-dom";
import { Button, DataState, PageHeader, Panel } from "../components/ui";
import { api, useApi } from "../lib/api";
import { entries, External, localDay, useAction } from "./common";
const statuses = ["Pending", "In progress", "Completed"];
function TaskSource({source, videoOnly = false}) {
  if (/^\/learning\?watch=[\w-]{11}$/.test(source))
    return <Link className="guide-link" to={source}>Watch lesson</Link>;
  return !videoOnly && source ? <small>{source}</small> : null;
}
export function CodingLinks({ title, links }) {
  if (
    !/\b(DSA|coding|programming|algorithm\w*|data structures?|software|arrays?|leetcode|codechef)\b/i.test(
      title,
    )
  )
    return null;
  return (
    <div className="guide-chips">
      {links?.leetcode && <External href={links.leetcode}>LeetCode</External>}
      {links?.codechef && <External href={links.codechef}>CodeChef</External>}
      {!links?.leetcode && !links?.codechef && (
        <Link className="guide-link" to="/learning?tab=coding">
          Connect coding profiles
        </Link>
      )}
    </div>
  );
}
export function PersonalTimetable({ date }) {
  const tasks = useApi(entries("task")),
    coding = useApi(entries("coding"));
  const end = new Date((date || localDay()) + "T12:00:00Z");
  end.setUTCDate(end.getUTCDate() + 6);
  const rows = (tasks.data?.items || [])
    .filter(
      (i) => i.data.due >= date && i.data.due <= end.toISOString().slice(0, 10),
    )
    .sort((a, b) => a.data.due.localeCompare(b.data.due));
  return (
    <div className="guide-page">
      <Panel
        title="Personal study timetable"
        subtitle="Your tasks for the seven days from the selected date"
        action={
          <Link className="guide-link" to="/tasks">
            Manage tasks
          </Link>
        }
      >
        <DataState resource={tasks}>
          {rows.length ? (
            rows.map(({ _id, data: t }) => (
              <article className="workspace-row" key={_id}>
                <div>
                  <strong>{t.title}</strong>
                  <p>
                    {t.due} · {t.minutes} min · {t.status}
                  </p>
                  <TaskSource source={t.source} videoOnly />
                  <CodingLinks
                    title={t.title + " " + t.source}
                    links={coding.data?.items[0]?.data}
                  />
                </div>
              </article>
            ))
          ) : (
            <p>No personal study tasks scheduled for these dates.</p>
          )}
        </DataState>
      </Panel>
    </div>
  );
}
export default function Tasks() {
  const tasks = useApi(entries("task")),
    courses = useApi(entries("course")),
    guide = useApi("/guidance"),
    action = useAction();
  const blank = {
    title: "",
    source: "",
    due: localDay(),
    minutes: 25,
    status: "Pending",
  };
  const [draft, set] = useState(blank),
    [edit, setEdit] = useState(null);
  const rows = tasks.data?.items || [],
    completed = rows.filter((r) => r.data.status === "Completed").length;
  const sources = [
    ...new Set([
      ...(courses.data?.items || []).map((c) => c.data.title),
      ...(guide.data?.plan?.week || []).flatMap((d) =>
        d.blocks.map((b) => b.title),
      ),
    ]),
  ];
  const update = (key, value) => set({ ...draft, [key]: value });
  return (
    <div className="guide-page">
      <PageHeader
        eyebrow="GOALS & TASKS"
        title="My task tracker"
        description={
          guide.data?.profile?.aspiration ||
          "Plan the steps you want to take this week."
        }
      />
      <Panel title="Overall progress">
        <strong>
          {completed} of {rows.length} tasks completed
        </strong>
        <progress
          aria-label="Overall completion"
          value={completed}
          max={rows.length || 1}
        />
      </Panel>
      <ActivityTracker
        compact
        defaultView="study"
        key={rows.map((r) => r.updatedAt).join()}
      />
      <Panel title={edit ? "Edit task" : "Create a task"}>
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(async () => {
              await api[edit ? "put" : "post"](
                entries("task") + (edit ? "/" + edit : ""),
                draft,
              );
              set(blank);
              setEdit(null);
              tasks.reload();
            });
          }}
        >
          <label>
            Task name
            <input
              required
              maxLength={160}
              value={draft.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </label>
          <div className="tool-filters">
            <label>
              Study date
              <input
                required
                type="date"
                value={draft.due}
                onChange={(e) => update("due", e.target.value)}
              />
            </label>
            <label>
              Minutes
              <input
                required
                type="number"
                min={1}
                max={240}
                value={draft.minutes}
                onChange={(e) =>
                  update(
                    "minutes",
                    e.target.value === "" ? "" : Number(e.target.value),
                  )
                }
              />
            </label>
            <label>
              Linked course or study block
              <select
                value={draft.source}
                onChange={(e) => update("source", e.target.value)}
              >
                <option value="">Independent goal</option>
                {[...new Set([draft.source, ...sources].filter(Boolean))].map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
            </label>
          </div>
          <div className="guide-actions">
            <Button loading={action.busy}>
              {edit ? "Save changes" : "Add task"}
            </Button>
            {edit && (
              <Button
                variant="secondary"
                type="button"
                onClick={() => {
                  setEdit(null);
                  set(blank);
                }}
              >
                Cancel
              </Button>
            )}
          </div>
          {action.feedback}
        </form>
      </Panel>
      <DataState resource={tasks}>
        <div className="task-board">
          {statuses.map((status) => (
            <Panel key={status} title={status}>
              {rows
                .filter((r) => r.data.status === status)
                .map(({ _id, data: t }) => (
                  <article key={_id} className="task-card">
                    <h3>{t.title}</h3>
                    <p>
                      {t.due} · {t.minutes} min
                    </p>
                    <TaskSource source={t.source} />
                    <select
                      aria-label={"Status for " + t.title}
                      value={t.status}
                      disabled={action.busy}
                      onChange={(e) => {
                        const status = e.target.value;
                        action.run(async () => {
                          await api.put(entries("task") + "/" + _id, {
                            ...t,
                            status,
                          });
                          if (edit === _id) set((old) => ({ ...old, status }));
                          tasks.reload();
                        });
                      }}
                    >
                      {statuses.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      className="guide-link"
                      onClick={() => {
                        setEdit(_id);
                        set({ ...t });
                      }}
                    >
                      Edit task
                    </button>
                  </article>
                ))}
              {!rows.some((r) => r.data.status === status) && (
                <p className="guide-muted">No tasks here.</p>
              )}
            </Panel>
          ))}
        </div>
      </DataState>
    </div>
  );
}
