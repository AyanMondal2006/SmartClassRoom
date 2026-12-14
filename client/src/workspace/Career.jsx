import { useState } from "react";

import {
  Button,
  DataState,
  Empty,
  PageHeader,
  Panel,
  Badge,
} from "../components/ui";
import { api, useApi } from "../lib/api";
import { useUI } from "../context/UI";
import { useAuth } from "../context/Auth";
import { entries, ask, useAction, useTabs, Answer, External } from "./common";
import { readResume, readiness, matchSkills } from "./resume";
function Resume({ saved, guide, onSave }) {
  const { user } = useAuth(),
    { toast } = useUI(),
    action = useAction();
  const [title, setTitle] = useState(
      saved?.title || (guide.profile.targetRole || "Student") + " resume",
    ),
    [text, setText] = useState(saved?.text || ""),
    [template, setTemplate] = useState(saved?.template || "Classic"),
    [reply, setReply] = useState(null);
  const skills = guide.plan.roadmaps.flatMap((r) => r.skills),
    score = readiness(text, skills);
  const profileDraft = [
    user.name,
    user.email,
    user.bio,
    guide.profile.targetRole &&
      "Career objective · " + guide.profile.targetRole,
    "",
    "Education",
    guide.plan.field + " · Year " + guide.profile.year,
    "",
    "Skills",
    ...guide.plan.roadmaps.flatMap((r) =>
      r.skills.filter((s, i) =>
        guide.profile.familiar.includes(
          guide.catalog.tracks[r.id].skillKeys[i],
        ),
      ),
    ),
    "",
    "Projects",
    ...guide.plan.notebook
      .filter((n) => n.status === "completed")
      .map((n) => [n.title, n.note, n.projectUrl].filter(Boolean).join("\n")),
    "",
    "Experience",
  ]
    .filter((s) => s !== undefined && s !== null)
    .join("\n");
  return (
    <div className="guide-columns">
      <Panel title="Resume builder">
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(async () => {
              await api.put(entries("resume"), { text, title, template });
              onSave();
              toast("Resume saved for job matching.");
            });
          }}
        >
          <label>
            Resume name
            <input
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Import a resume
            <input
              type="file"
              accept=".txt,.pdf,.docx"
              disabled={action.busy}
              onChange={(e) => {
                const f = e.target.files[0];
                e.target.value = "";
                if (f) action.run(async () => setText(await readResume(f)));
              }}
            />
          </label>
          <label>
            Template
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            >
              <option>Classic</option>
              <option>Compact</option>
            </select>
          </label>
          <label>
            Resume content
            <textarea
              required
              rows={12}
              value={text}
              maxLength={20000}
              placeholder="Add your contact information, education, skills and projects."
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <div className="guide-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={!!text.trim()}
              onClick={() => setText(profileDraft)}
            >
              Start from template
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={action.busy}
              onClick={() =>
                action.run(async () =>
                  setReply(
                    await ask({
                      mode: "resume",
                      text: text.trim() || profileDraft,
                    }),
                  ),
                )
              }
            >
              {text.trim() ? "Refine draft" : "Generate from my profile"}
            </Button>
            <Button loading={action.busy}>Save resume</Button>
          </div>
          {action.feedback}
        </form>
        {reply && (
          <>
            <Answer reply={reply} />
            <Button
              variant="secondary"
              onClick={() => {
                setText(reply.answer.slice(0, 20000));
                setReply(null);
              }}
            >
              Use this draft
            </Button>
          </>
        )}
      </Panel>
      <section className="guide-section">
        <Panel title="ATS readiness estimate">
          {text.trim() ? (
            <>
              <strong className="score-number">{score.percent}%</strong>
              <p>
                Checks structure, contact details and keywords for your selected
                tracks.
              </p>
              <ul className="check-list">
                {score.fixes.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>Add resume text to see your score and suggested fixes.</p>
          )}
        </Panel>
        <Panel title="Print preview">
          <div className={"resume-paper " + template.toLowerCase()}>
            {text || "Your resume preview will appear here."}
          </div>
          <Button
            variant="secondary"
            disabled={!text.trim()}
            onClick={() => window.print()}
          >
            Print or save PDF
          </Button>
        </Panel>
      </section>
    </div>
  );
}
function Jobs({ guide, resume }) {
  const market = useApi("/guidance/market"),
    [q, setQ] = useState(""),
    [kind, setKind] = useState(""),
    [skill, setSkill] = useState("");
  const roadmaps = guide.plan.roadmaps,
    demo = !market.data?.jobs.length;
  const jobs = demo
    ? roadmaps.map((r) => ({
        title: r.roles[0],
        publisher: "Practice listing",
        kind: "internship",
        topics: [r.id],
        skills: r.skills,
      }))
    : market.data.jobs;
  const ranked = jobs
    .map((j) => {
      const direct = !!j.skills?.length;
      const skills = direct
        ? j.skills
        : [
            ...new Set(
              j.topics.flatMap((id) => guide.catalog.tracks[id]?.skills || []),
            ),
          ];
      return {
        ...j,
        direct,
        skills,
        match: matchSkills(resume?.text || "", skills),
      };
    })
    .filter(
      (j) =>
        (!kind || kind === j.kind) &&
        j.title.toLowerCase().includes(q.toLowerCase()) &&
        j.skills.join(" ").toLowerCase().includes(skill.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(
          b.title
            .toLowerCase()
            .includes((guide.profile.targetRole || " ").toLowerCase()),
        ) -
          Number(
            a.title
              .toLowerCase()
              .includes((guide.profile.targetRole || " ").toLowerCase()),
          ) || b.match.percent - a.match.percent,
    );
  return (
    <DataState resource={market}>
      <div className="guide-section">
        <div className="tool-filters">
          <label>
            Role
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search titles"
            />
          </label>
          <label>
            Skill
            <input
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="Filter skills"
            />
          </label>
          <label>
            Type
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">All types</option>
              <option value="internship">Internship</option>
              <option value="job">Entry-level job</option>
            </select>
          </label>
        </div>
        {demo && (
          <p className="guide-muted">
            No current employer listings match your preferences. Explore these
            sample roles.
          </p>
        )}
        <div className="track-grid">
          {ranked.map((j) => (
            <Panel
              key={j._id || j.title}
              title={j.title}
              subtitle={j.publisher}
            >
              <div className="guide-chips">
                <Badge>{j.kind}</Badge>
                {resume && (
                  <Badge color="violet">{j.match.percent}% skill match</Badge>
                )}
              </div>
              <p>{j.location || guide.plan.field}</p>
              <small>
                {j.direct && !demo
                  ? "Keywords found in listing"
                  : "Suggested track skills"}
              </small>
              {resume ? (
                <>
                  <p>Matched · {j.match.matched.join(", ") || "None yet"}</p>
                  <p>Missing · {j.match.missing.join(", ") || "None"}</p>
                </>
              ) : (
                <p>Save a resume to compare {j.skills.join(", ")}.</p>
              )}
              {j.url && <External href={j.url}>View opening</External>}
            </Panel>
          ))}
        </div>
        {!ranked.length && (
          <Empty
            title="No results"
            description="Try another role, skill or type."
          />
        )}
        <Panel title="Career portals">
          {(market.data?.portals?.length
            ? market.data.portals
            : [
                {
                  label: "LinkedIn Jobs",
                  url: "https://www.linkedin.com/jobs/",
                },
              ]
          ).map((p) => (
            <External key={p.url} href={p.url}>
              {p.label}
            </External>
          ))}
        </Panel>
      </div>
    </DataState>
  );
}
function Review() {
  const [url, setUrl] = useState(""),
    [text, setText] = useState(""),
    [reply, setReply] = useState(null),
    action = useAction();
  return (
    <Panel
      title="Profile review"
      subtitle="Use a public GitHub profile, or paste your LinkedIn headline, summary and project details."
    >
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () =>
            setReply(await ask({ mode: "review", url, text })),
          );
        }}
      >
        <label>
          LinkedIn or GitHub URL
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
          />
        </label>
        <label>
          Profile details
          <textarea
            rows={6}
            required={!url}
            maxLength={20000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Button loading={action.busy}>Review my profile</Button>
        {action.feedback}
      </form>
      <Answer reply={reply} />
    </Panel>
  );
}
export default function Career() {
  const guide = useApi("/guidance"),
    resume = useApi(entries("resume")),
    [tab, nav] = useTabs({
      resume: "Resume",
      jobs: "Job board",
      review: "Profile review",
    });
  return (
    <div className="guide-page">
      <PageHeader
        eyebrow="CAREER HUB"
        title="Your career workspace"
        description="Build a resume, find roles that fit and prepare your next application."
      />
      {nav}
      <DataState resource={guide}>
        <DataState resource={resume}>
          {guide.data?.plan &&
            (tab === "resume" ? (
              <Resume
                guide={guide.data}
                saved={resume.data?.items[0]?.data}
                onSave={resume.reload}
              />
            ) : tab === "jobs" ? (
              <Jobs guide={guide.data} resume={resume.data?.items[0]?.data} />
            ) : (
              <Review />
            ))}
        </DataState>
      </DataState>
    </div>
  );
}
