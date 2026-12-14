import { useState } from "react";

import { Button, DataState, Empty, Panel, PageHeader } from "../components/ui";
import { api, useApi } from "../lib/api";
import { useUI } from "../context/UI";
import { entries, External, localDay, useTabs, useAction } from "./common";
import { channelFor, channelLink } from "./resources";
import LearningPlans from "../career/LearningPlans";
function Channels({ guide }) {
  const videos = useApi("/workspace/videos");
  return (
    <DataState resource={videos}>
      <div className="track-grid">
        {guide.plan.roadmaps.map((r) => (
          <Panel
            key={r.id}
            title={r.title}
            subtitle="Courses ranked by relevance and available engagement data"
          >
            {(videos.data?.groups[r.id] || []).map((v, i) => (
              <article className="workspace-row" key={v.url}>
                <div>
                  <small>
                    {i + 1} · {v.reason}
                  </small>
                  <External href={v.url}>{v.title}</External>
                  <p>{v.provider}</p>
                </div>
              </article>
            ))}
            <h3>Explore by skill</h3>
            {r.skills.map((s) => (
              <External key={s} href={channelLink(s)}>
                {s} · {channelFor(s)}
              </External>
            ))}
          </Panel>
        ))}
      </div>
    </DataState>
  );
}
function Courses() {
  const courses = useApi(entries("course")),
    action = useAction(),
    { toast } = useUI();
  const empty = { title: "", url: "", progress: 0, start: localDay(), due: "" };
  const [draft, set] = useState(empty),
    [edit, setEdit] = useState(null);
  function update(key, value) {
    set({ ...draft, [key]: value });
  }
  return (
    <DataState resource={courses}>
      <div className="guide-columns">
        <Panel
          title={edit ? "Update course" : "Track an external course"}
          subtitle="Link a course and log your progress as you study."
        >
          <form
            className="tool-form"
            onSubmit={(e) => {
              e.preventDefault();
              action.run(async () => {
                await api[edit ? "put" : "post"](
                  entries("course") + (edit ? "/" + edit : ""),
                  draft,
                );
                set(empty);
                setEdit(null);
                courses.reload();
                toast("Course progress saved.");
              });
            }}
          >
            <label>
              Course name
              <input
                required
                maxLength={160}
                value={draft.title}
                onChange={(e) => update("title", e.target.value)}
              />
            </label>
            <label>
              Course link
              <input
                type="url"
                required
                value={draft.url}
                placeholder="https://www.coursera.org/learn/…"
                onChange={(e) => update("url", e.target.value)}
              />
            </label>
            <div className="guide-two">
              {[
                ["start", "Start date"],
                ["due", "Finish by"],
              ].map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    type="date"
                    required
                    min={k === "due" ? draft.start : undefined}
                    value={draft[k]}
                    onChange={(e) => update(k, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <label>
              Completion (%)
              <input
                type="number"
                required
                min={0}
                max={100}
                value={draft.progress}
                onChange={(e) =>
                  update(
                    "progress",
                    e.target.value === "" ? "" : Number(e.target.value),
                  )
                }
              />
            </label>
            <Button loading={action.busy}>Save course</Button>
            {edit && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setEdit(null);
                  set(empty);
                }}
              >
                Cancel
              </Button>
            )}
            {action.feedback}
          </form>
        </Panel>
        <Panel title="My courses">
          {courses.data?.items.length ? (
            courses.data.items.map((i) => {
              const c = i.data,
                expected = Math.max(
                  0,
                  Math.min(
                    100,
                    ((Date.parse(localDay()) - Date.parse(c.start)) /
                      Math.max(
                        86400000,
                        Date.parse(c.due) - Date.parse(c.start),
                      )) *
                      100,
                  ),
                );
              return (
                <article className="workspace-row" key={i._id}>
                  <div>
                    <External href={c.url}>{c.title}</External>
                    <p>
                      {c.progress}% ·{" "}
                      {c.progress === 100
                        ? "Completed"
                        : c.due < localDay()
                          ? "Past target date"
                          : c.progress + 1 >= expected
                            ? "On track"
                            : "Behind plan"}{" "}
                      · Due {c.due}
                    </p>
                    <progress
                      value={c.progress}
                      max="100"
                      aria-label={c.title + " completion"}
                    />
                  </div>
                  <button
                    className="guide-link"
                    onClick={() => {
                      setEdit(i._id);
                      set({ ...c });
                    }}
                  >
                    Edit
                  </button>
                </article>
              );
            })
          ) : (
            <Empty
              title="No courses tracked yet"
              description="Add your first course and target finish date."
            />
          )}
        </Panel>
      </div>
    </DataState>
  );
}
function CodingForm({ saved }) {
  const [data, set] = useState(saved || { leetcode: "", codechef: "" }),
    action = useAction(),
    { toast } = useUI();
  return (
    <Panel
      title="Coding profiles"
      subtitle="Your saved profile links appear beside coding practice in your timetable."
    >
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            await api.put(entries("coding"), data);
            toast("Coding profiles saved.");
          });
        }}
      >
        {[
          ["leetcode", "LeetCode", "https://leetcode.com/u/username"],
          ["codechef", "CodeChef", "https://www.codechef.com/users/username"],
        ].map(([key, label, placeholder]) => (
          <label key={key}>
            {label} profile URL
            <input
              type="url"
              value={data[key]}
              placeholder={placeholder}
              onChange={(e) => set({ ...data, [key]: e.target.value })}
            />
          </label>
        ))}
        <Button loading={action.busy}>Save profiles</Button>
        {action.feedback}
      </form>
    </Panel>
  );
}
export default function Learning() {
  const guide = useApi("/guidance"),
    coding = useApi(entries("coding")),
    [tab, nav] = useTabs({
      channels: "Courses & channels",
      career: "Skill projects",
      tracker: "Course tracker",
      coding: "Coding profiles",
    });
  return (
    <div className="guide-page">
      <PageHeader
        eyebrow="LEARNING LIBRARY"
        title="Keep learning"
        description="Find lessons for your interests and keep track of the courses you start."
      />
      {nav}
      <DataState resource={guide}>
        {guide.data &&
          (tab === "channels" ? (
            <Channels guide={guide.data} />
          ) : tab === "career" ? <LearningPlans profile={guide.data.profile}/> : tab === "tracker" ? (
            <Courses />
          ) : (
            <DataState resource={coding}>
              {coding.data && <CodingForm saved={coding.data.items[0]?.data} />}
            </DataState>
          ))}
      </DataState>
    </div>
  );
}
