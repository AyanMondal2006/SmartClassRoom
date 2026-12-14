import { useRef, useState, useEffect } from "react";
import { PersonalPreferences } from "./PersonalPreferences";
import { ArrowRight, Check, Compass, GraduationCap } from "lucide-react";
import { Button, ErrorBox, PageHeader } from "../components/ui";
import { api, errorMessage } from "../lib/api";
export const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const steps = [
  "Field & goal",
  "Skills & interests",
  "Goals & hobbies",
  "Time & alerts",
];
const initial = {
  aspiration: "",
  targetRole: "",
  hobbies: [],
  learningStyle: "Projects",
  priority: "",
  sessionMinutes: 25,
  field: "",
  branch: "",
  year: 1,
  goal: "explore",
  interests: [],
  familiar: [],
  weeklyHours: 4,
  days: [3, 6, 0],
  region: "India",
  openingTypes: ["internship"],
  alerts: false,
};
function switched(list, key) {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
}
export default function Intake({ catalog, profile, onSaved, onExit }) {
  const heading = useRef(null);
  const [p, setP] = useState(() => ({ ...initial, ...profile })),
    [step, setStep] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const update = (key, value) => {
    setP((old) => ({ ...old, [key]: value }));
    setError("");
  };
  function chooseField(field) {
    const branches = Object.keys(catalog.fields[field].branches);
    setP((old) => ({
      ...old,
      field,
      branch: branches.length === 1 ? branches[0] : "",
    }));
    setError("");
  }
  function interests(id) {
    if (!p.interests.includes(id) && p.interests.length === 3) {
      setError("You can focus on up to three topics. Deselect one to switch.");
      return;
    }
    const selected = switched(p.interests, id);
    setP((old) => ({
      ...old,
      interests: selected,
      familiar: old.familiar.filter((t) => selected.includes(t.split(".")[0])),
    }));
    setError("");
  }
  async function submit(e) {
    e.preventDefault();
    if (step === 0 && (!p.field || !p.branch)) {
      setError("Choose a field and branch to continue.");
      return;
    }
    if (step === 1 && !p.interests.length) {
      setError("Choose at least one topic to personalise your roadmap.");
      return;
    }
    if (step === 2 && !p.priority) {
      setError("Choose what you would like help with first.");
      return;
    }
    if (step < steps.length - 1) {
      setError("");
      setStep(step + 1);
      return;
    }
    if (!p.days.length || !p.openingTypes.length) {
      setError("Choose at least one study day and one type of opening.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.put("/guidance/profile", p);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const suggested = catalog.suggested[p.branch] || [];
  const ordered = [
    ...suggested,
    ...Object.keys(catalog.tracks).filter((k) => !suggested.includes(k)),
  ];
  return (
    <div className="guide-page">
      <PageHeader
        eyebrow="LEARNING PROFILE"
        title={
          profile
            ? "Update your learning profile"
            : "Make this workspace yours."
        }
        description="Tell us where you want to go. Your answers shape your study schedule, practice ideas and career recommendations."
      />
      <div className="intake-shell">
        <aside className="intake-side">
          <Compass size={32} />
          <h2>Your learning profile</h2>
          <ol>
            {steps.map((s, i) => (
              <li key={s} aria-current={i === step ? "step" : undefined}>
                <span>{i < step ? <Check size={14} /> : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="setup-preview">
            <small>YOUR WORKSPACE</small>
            <strong>{p.priority || "Personal study plan"}</strong>
            <p>
              {p.aspiration ||
                (p.field
                  ? catalog.fields[p.field].label
                  : "Your goals and interests will appear here as you go.")}
            </p>
            {p.hobbies.length > 0 && <p>{p.hobbies.join(" · ")}</p>}
          </div>
        </aside>
        <form className="intake-form" onSubmit={submit}>
          <div>
            <small className="guide-kicker">
              STEP {step + 1} OF {steps.length}
            </small>
            <h2 ref={heading} tabIndex={-1}>
              {steps[step]}
            </h2>
          </div>
          {step === 0 && (
            <>
              <fieldset>
                <legend>What are you studying?</legend>
                <div className="guide-choices">
                  {Object.entries(catalog.fields).map(([id, f]) => (
                    <button
                      key={id}
                      type="button"
                      className={p.field === id ? "selected" : ""}
                      aria-pressed={p.field === id}
                      onClick={() => chooseField(id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {p.field && (
                <label className="guide-field">
                  Branch or discipline
                  <select
                    value={p.branch}
                    onChange={(e) => update("branch", e.target.value)}
                    required
                  >
                    <option value="">Choose your branch</option>
                    {Object.entries(catalog.fields[p.field].branches).map(
                      ([id, label]) => (
                        <option value={id} key={id}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
              <div className="guide-two">
                <label className="guide-field">
                  Current year
                  <select
                    value={p.year}
                    onChange={(e) => update("year", Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        Year {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="guide-field">
                  My main goal
                  <select
                    value={p.goal}
                    onChange={(e) => update("goal", e.target.value)}
                  >
                    {Object.entries(catalog.goals).map(([id, g]) => (
                      <option key={id} value={id}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <fieldset>
                <legend>Which topics interest you?</legend>
                <p className="guide-muted">
                  Choose up to three. Suggestions for your branch appear first.
                </p>
                <div className="topic-options">
                  {ordered.map((id) => (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={p.interests.includes(id)}
                      className={p.interests.includes(id) ? "selected" : ""}
                      onClick={() => interests(id)}
                    >
                      <span>
                        {catalog.tracks[id].title}
                        {p.interests.includes(id) && <Check size={16} />}
                      </span>
                      <small>{catalog.tracks[id].skills.join(" · ")}</small>
                    </button>
                  ))}
                </div>
              </fieldset>
              {p.interests.length > 0 && (
                <fieldset>
                  <legend>Which skills have you already practised?</legend>
                  <p className="guide-muted">
                    Leave these unchecked if you are starting from scratch.
                  </p>
                  <div className="guide-choices">
                    {p.interests.flatMap((id) =>
                      catalog.tracks[id].skillKeys.map((key, i) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={p.familiar.includes(key)}
                            onChange={() =>
                              update("familiar", switched(p.familiar, key))
                            }
                          />
                          {catalog.tracks[id].skills[i]}
                        </label>
                      )),
                    )}
                  </div>
                </fieldset>
              )}
            </>
          )}
          {step === 2 && <PersonalPreferences p={p} update={update} />}
          {step === 3 && (
            <>
              <label className="guide-field">
                Preferred session length
                <select
                  value={p.sessionMinutes}
                  onChange={(e) =>
                    update("sessionMinutes", Number(e.target.value))
                  }
                >
                  {[15, 25, 45].map((n) => (
                    <option key={n} value={n}>
                      {n} minutes
                    </option>
                  ))}
                </select>
              </label>
              <label className="guide-field">
                Study hours per week
                <input
                  type="number"
                  min="1"
                  max="20"
                  required
                  value={p.weeklyHours}
                  onChange={(e) =>
                    update(
                      "weeklyHours",
                      e.target.value === "" ? "" : Number(e.target.value),
                    )
                  }
                />
              </label>
              <fieldset>
                <legend>Available study days</legend>
                <div className="guide-choices">
                  {[1, 2, 3, 4, 5, 6, 0].map((i) => (
                    <button
                      type="button"
                      key={i}
                      aria-pressed={p.days.includes(i)}
                      className={p.days.includes(i) ? "selected" : ""}
                      onClick={() => update("days", switched(p.days, i))}
                    >
                      {dayLabels[i]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="guide-field">
                Where would you like to work?
                <input
                  value={p.region}
                  maxLength={70}
                  placeholder="Country or city, or leave blank for anywhere"
                  onChange={(e) => update("region", e.target.value)}
                />
              </label>
              <fieldset>
                <legend>Show me openings for</legend>
                <div className="guide-choices">
                  {["internship", "job"].map((t) => (
                    <label key={t}>
                      <input
                        type="checkbox"
                        checked={p.openingTypes.includes(t)}
                        onChange={() =>
                          update("openingTypes", switched(p.openingTypes, t))
                        }
                      />
                      {t === "job" ? "Entry-level jobs" : "Internships"}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="guide-checkbox">
                <input
                  type="checkbox"
                  checked={p.alerts}
                  onChange={(e) => update("alerts", e.target.checked)}
                />
                <span>
                  Notify me in SmartClassroom when a new matching opening
                  appears.
                </span>
              </label>
            </>
          )}
          <ErrorBox message={error} />
          <div className="guide-actions">
            {step > 0 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setError("");
                  setStep(step - 1);
                }}
              >
                Back
              </Button>
            ) : (
              onExit && (
                <Button type="button" variant="secondary" onClick={onExit}>
                  {profile ? "Cancel" : "Go to classroom"}
                </Button>
              )
            )}
            <Button
              type="submit"
              icon={step === 3 ? GraduationCap : ArrowRight}
              loading={busy}
            >
              {step === 3
                ? profile
                  ? "Save changes"
                  : "Build my roadmap"
                : "Continue"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
