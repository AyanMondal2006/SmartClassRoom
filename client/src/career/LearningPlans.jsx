import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, useApi } from "../lib/api";
import { Panel, Button } from "../components/ui";
import { External, useAction } from "../workspace/common";
import { Resource } from "./common";
function Plan({ p, reload }) {
  const [note, setNote] = useState(""),
    [url, setUrl] = useState(""),
    act = useAction();
  const next = p.weeks.findIndex((w) => !w.note);
  return (
    <Panel
      title={p.skill}
      subtitle={"Version " + p.version + " · " + p.hours + " hours per week"}
    >
      <External href={p.resource.url}>{p.resource.title}</External>
      {p.weeks.map((w, i) => (
        <details key={i} open={i === next}>
          <summary>
            Week {i + 1} · {w.title}
            {w.note ? " · Completed" : ""}
          </summary>
          <p>
            Learn {w.learn} min · Practise {w.practice} min · Review {w.review}{" "}
            min
          </p>
          {w.note ? (
            <>
              <p>{w.note}</p>
              {w.url && <External href={w.url}>Project evidence</External>}
            </>
          ) : i === next ? (
            <form
              className="tool-form"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(async () => {
                  await api.put(
                    "/career/learning/plans/" + p._id + "/evidence",
                    { version: p.version, week: i, note, url },
                  );
                  setNote("");
                  setUrl("");
                  reload();
                });
              }}
            >
              <label>
                What did you build, test or learn?
                <textarea
                  required
                  minLength={12}
                  maxLength={900}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <label>
                Evidence URL (optional)
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <Button loading={act.busy}>Record completed exercise</Button>
            </form>
          ) : (
            <p>Complete the preceding exercise to unlock this week.</p>
          )}
        </details>
      ))}
      {act.feedback}
      {p.weeks.some((w) => w.note) && (
        <Link to="/dashboard/resumes">
          Add evidence in the resume editor’s Review tab
        </Link>
      )}
    </Panel>
  );
}
export default function LearningPlans({ profile }) {
  const [params] = useSearchParams(),
    [topic, setTopic] = useState(params.get("topic") || "AI/ML"),
    [targetRole, setTargetRole] = useState(profile?.targetRole || ""),
    [language, setLang] = useState("en"),
    [level, setLevel] = useState("Beginner"),
    [hours, setHours] = useState(profile?.weeklyHours || 4),
    [ready, setReady] = useState(true),
    [format, setFormat] = useState("any"),
    [intent, setIntent] = useState("Project practice");
  const [input, search] = useState(null),
    r = useApi(
      input
        ? "/career/learning/recommendations?" + new URLSearchParams(input)
        : null,
    ),
    plans = useApi("/career/learning/plans"),
    act = useAction();
  return (
    <>
      <Panel title="Plan a skill project">
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            search({
              topic,
              targetRole,
              language,
              level,
              hours,
              format,
              intent,
            });
          }}
        >
          <div className="career-grid">
            <label>
              Topic or missing skill
              <input
                required
                maxLength={90}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </label>
            <label>
              Target role (optional)
              <input
                maxLength={100}
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
              />
            </label>
            <label>
              Learning goal
              <select
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
              >
                {["Introduction", "Project practice", "Specialization"].map(
                  (x) => (
                    <option key={x}>{x}</option>
                  ),
                )}
              </select>
            </label>
            <label>
              Resource format
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                {["any", "course", "playlist", "video"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Language
              <select
                value={language}
                onChange={(e) => setLang(e.target.value)}
              >
                <option value="en">English</option>
                <option value="hi">Hindi / Hinglish</option>
                <option value="any">Any language</option>
              </select>
            </label>
            <label>
              Level
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                {["Beginner", "Intermediate", "Advanced"].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              Hours per week
              <input
                type="number"
                min={1}
                max={20}
                required
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
              />
            </label>
          </div>
          <label className="career-check">
            <input
              type="checkbox"
              checked={ready}
              onChange={(e) => setReady(e.target.checked)}
            />
            I am comfortable with the starting prerequisites
          </label>
          <Button>Find courses</Button>
        </form>
      </Panel>
      {input && (
        <Resource resource={r}>
          {(data) => (
            <Panel title="Recommended lessons" subtitle={data.availability}>
              {data.items.map((item) => (
                <article className="workspace-row" key={item.id}>
                  <div>
                    <External href={item.url}>{item.title}</External>
                    <p>
                      {item.provider} · {item.origin} · {item.level} ·{" "}
                      {item.language}
                      {item.duration ? " · " + item.duration : ""}
                    </p>
                    <p>{item.prerequisite}</p>
                    <button
                      disabled={act.busy}
                      onClick={() =>
                        act.run(async () => {
                          await api.post("/career/learning/plans", {
                            ...input,
                            resourceId: item.id,
                            prerequisitesMet: ready,
                          });
                          plans.reload();
                        })
                      }
                    >
                      Use in my four-week plan
                    </button>
                  </div>
                </article>
              ))}
              {!data.items.length && (
                <p>
                  No verified resource in this selection. Try another topic or
                  language.
                </p>
              )}
              {act.feedback}
            </Panel>
          )}
        </Resource>
      )}
      <Resource resource={plans}>
        {({ items }) =>
          items.map((p) => <Plan key={p._id} p={p} reload={plans.reload} />)
        }
      </Resource>
    </>
  );
}
