import { useState } from "react";
import {
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  Mic,
  Plus,
} from "lucide-react";
export const focusAreas = [
  ["Study plan", CalendarDays, "/guidance", "Plan my week"],
  ["Career preparation", BriefcaseBusiness, "/career", "Prepare for a role"],
  ["Speaking practice", Mic, "/coach", "Practise speaking"],
  ["Explore courses", BookOpen, "/learning", "Find a course"],
];
const commonHobbies = [
  "Music",
  "Gaming",
  "Sports",
  "Art & design",
  "Reading",
  "Technology",
  "Photography",
  "Writing",
];
export function PersonalPreferences({ p, update }) {
  const [custom, setCustom] = useState("");
  const choices = [...new Set([...commonHobbies, ...p.hobbies])];
  function toggle(hobby) {
    update(
      "hobbies",
      p.hobbies.includes(hobby)
        ? p.hobbies.filter((h) => h !== hobby)
        : [...p.hobbies, hobby],
    );
  }
  return (
    <>
      <fieldset>
        <legend>What would you like help with first?</legend>
        <div className="focus-grid">
          {focusAreas.map(([value, Icon, , label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={p.priority === value}
              onClick={() => update("priority", value)}
            >
              <Icon size={21} />
              <span>{label}</span>
              {p.priority === value && <Check size={16} />}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="guide-field">
        What would success look like for you this term?
        <textarea
          rows={2}
          maxLength={180}
          value={p.aspiration}
          placeholder="For example, build a portfolio for a design internship"
          onChange={(e) => update("aspiration", e.target.value)}
        />
      </label>
      <label className="guide-field">
        Is there a role you want to try?{" "}
        <input
          maxLength={80}
          value={p.targetRole}
          placeholder="For example, data analyst"
          onChange={(e) => update("targetRole", e.target.value)}
        />
      </label>
      <fieldset>
        <legend>What do you enjoy outside class?</legend>
        <p className="guide-muted">
          Choose up to six hobbies for practice ideas built around your
          interests.
        </p>
        <div className="guide-choices">
          {choices.map((h) => (
            <button
              key={h}
              type="button"
              className={p.hobbies.includes(h) ? "selected" : ""}
              aria-pressed={p.hobbies.includes(h)}
              disabled={!p.hobbies.includes(h) && p.hobbies.length >= 6}
              onClick={() => toggle(h)}
            >
              {h}
            </button>
          ))}
        </div>
        <div className="hobby-entry">
          <input
            aria-label="Another hobby"
            maxLength={40}
            value={custom}
            placeholder="Add another hobby"
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.nextElementSibling.click();
              }
            }}
          />
          <button
            type="button"
            aria-label="Add hobby"
            disabled={!custom.trim() || p.hobbies.length >= 6}
            onClick={() => {
              const hobby = custom.trim();
              if (
                !p.hobbies.some((h) => h.toLowerCase() === hobby.toLowerCase())
              )
                toggle(hobby);
              setCustom("");
            }}
          >
            <Plus size={18} />
          </button>
        </div>
      </fieldset>
      <label className="guide-field">
        How do you like to learn?
        <select
          value={p.learningStyle}
          onChange={(e) => update("learningStyle", e.target.value)}
        >
          {["Projects", "Video lessons", "Reading", "Discussion"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </>
  );
}
