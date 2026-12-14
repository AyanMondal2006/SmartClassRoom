import { useState } from "react";
import {
  newEntry,
  newBullet,
  newSection,
  sectionNames,
} from "../../../shared/resume.js";
import { ButtonRow } from "./common";
const order = (arr, from, to) => {
  const copy = [...arr];
  copy.splice(to, 0, copy.splice(from, 1)[0]);
  return copy;
};
function Move({ index, length, move, label }) {
  return (
    <>
      {[-1, 1].map((n) => (
        <button
          type="button"
          key={n}
          aria-label={"Move " + label + (n < 0 ? " up" : " down")}
          disabled={index + n < 0 || index + n >= length}
          onClick={() => move(index + n)}
        >
          {n < 0 ? "↑" : "↓"}
        </button>
      ))}
    </>
  );
}
function Field({ label, value, change, max = 240, multi = false }) {
  const props = {
    value,
    onChange: (e) => change(e.target.value),
    maxLength: max,
  };
  return (
    <label>
      {label}
      {multi ? <textarea rows="2" {...props} /> : <input {...props} />}
    </label>
  );
}
export default function ResumeFields({ content, onChange, onImprove }) {
  const [type, setType] = useState("custom"),
    [drag, setDrag] = useState(null);
  const person = (key, value) =>
    onChange({ ...content, personal: { ...content.personal, [key]: value } });
  const sections = (value) => onChange({ ...content, sections: value });
  const section = (id, patch) =>
    sections(
      content.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    );
  const p = content.personal;
  return (
    <div className="career-fields">
      <details open>
        <summary>Personal information</summary>
        <div className="career-grid">
          {Object.entries({
            name: "Full name",
            headline: "Headline",
            email: "Email",
            phone: "Phone",
            location: "Location",
          }).map(([k, label]) => (
            <Field
              key={k}
              label={label}
              value={p[k]}
              change={(v) => person(k, v)}
            />
          ))}
        </div>
        {p.links.map((l, i) => (
          <div className="career-grid" key={i}>
            {["label", "url"].map((k) => (
              <Field
                key={k}
                label={k === "url" ? "Link URL" : "Link label"}
                value={l[k]}
                max={k === "url" ? 1500 : 240}
                change={(v) =>
                  person(
                    "links",
                    p.links.map((x, n) => (i === n ? { ...x, [k]: v } : x)),
                  )
                }
              />
            ))}
            <button
              type="button"
              onClick={() =>
                person(
                  "links",
                  p.links.filter((_, n) => n !== i),
                )
              }
            >
              Remove link
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => person("links", [...p.links, { label: "", url: "" }])}
        >
          Add link
        </button>
      </details>
      {content.sections.map((s, i) => (
        <details
          key={s.id}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (drag !== null) sections(order(content.sections, drag, i));
            setDrag(null);
          }}
        >
          <summary
            draggable
            onDragStart={() => setDrag(i)}
            onDragEnd={() => setDrag(null)}
          >
            {s.title}
            {s.visible ? "" : " · Hidden"}
          </summary>
          <div className="career-grid">
            <Field
              label="Section heading"
              max={120}
              value={s.title}
              change={(v) => section(s.id, { title: v })}
            />
            <label className="career-check">
              <input
                type="checkbox"
                checked={s.visible}
                onChange={(e) => section(s.id, { visible: e.target.checked })}
              />
              Include in resume and matching
            </label>
          </div>
          <ButtonRow>
            <Move
              label={s.title}
              index={i}
              length={content.sections.length}
              move={(n) => sections(order(content.sections, i, n))}
            />
            <button
              type="button"
              onClick={() =>
                sections(content.sections.filter((x) => x.id !== s.id))
              }
            >
              Remove section
            </button>
          </ButtonRow>
          {s.entries.map((entry, n) => {
            const edit = (patch) =>
              section(s.id, {
                entries: s.entries.map((e) =>
                  e.id === entry.id ? { ...e, ...patch } : e,
                ),
              });
            return (
              <fieldset key={entry.id}>
                <legend>{entry.label || "Entry " + (n + 1)}</legend>
                <div className="career-grid">
                  {Object.entries({
                    label:
                      s.type === "education"
                        ? "Degree / major"
                        : "Title or role",
                    organization:
                      s.type === "education" ? "Institution" : "Organization",
                    location: "Location",
                    start: "Start",
                    end: "End",
                    url: "Evidence link",
                  }).map(([k, label]) => (
                    <Field
                      key={k}
                      label={label}
                      max={k === "url" ? 1500 : 240}
                      value={entry[k]}
                      change={(v) => edit({ [k]: v })}
                    />
                  ))}
                </div>
                {entry.bullets.map((b, j) => (
                  <div key={b.id}>
                    <Field
                      multi
                      max={4000}
                      label={"Bullet " + (j + 1)}
                      value={b.text}
                      change={(v) =>
                        edit({
                          bullets: entry.bullets.map((x) =>
                            x.id === b.id ? { ...x, text: v } : x,
                          ),
                        })
                      }
                    />
                    <ButtonRow>
                      <Move
                        label={"bullet " + (j + 1)}
                        index={j}
                        length={entry.bullets.length}
                        move={(to) =>
                          edit({ bullets: order(entry.bullets, j, to) })
                        }
                      />
                      {onImprove && (
                        <button
                          type="button"
                          disabled={!s.visible || !b.text.trim()}
                          onClick={() => onImprove(b)}
                        >
                          Review wording
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          edit({
                            bullets: entry.bullets.filter((x) => x.id !== b.id),
                          })
                        }
                      >
                        Remove bullet
                      </button>
                    </ButtonRow>
                  </div>
                ))}
                <ButtonRow>
                  <button
                    type="button"
                    onClick={() =>
                      edit({ bullets: [...entry.bullets, newBullet()] })
                    }
                  >
                    Add bullet
                  </button>
                  <Move
                    label="entry"
                    index={n}
                    length={s.entries.length}
                    move={(to) =>
                      section(s.id, { entries: order(s.entries, n, to) })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      section(s.id, {
                        entries: s.entries.filter((e) => e.id !== entry.id),
                      })
                    }
                  >
                    Remove entry
                  </button>
                </ButtonRow>
              </fieldset>
            );
          })}
          <button
            type="button"
            onClick={() =>
              section(s.id, {
                entries: [
                  ...s.entries,
                  { ...newEntry(), bullets: [newBullet()] },
                ],
              })
            }
          >
            Add entry
          </button>
        </details>
      ))}
      <div className="career-actions">
        <label>
          Section type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {Object.entries(sectionNames).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => sections([...content.sections, newSection(type)])}
        >
          Add section
        </button>
      </div>
      <label>
        Unassigned content{" "}
        <small>Move any text you want to share into a visible section.</small>
        <textarea
          value={content.unassigned}
          maxLength={32000}
          onChange={(e) => onChange({ ...content, unassigned: e.target.value })}
        />
      </label>
    </div>
  );
}
