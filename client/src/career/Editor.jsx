import { useEffect, useRef, useState } from "react";
import {
  Link,
  useParams,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import { api, useApi } from "../lib/api";
import { useAuth } from "../context/Auth";
import { Panel, Button, PageHeader, ErrorBox } from "../components/ui";
import { useAction } from "../workspace/common";
import {
  renderResume as renderDocument,
  fontCss,
} from "../../../shared/resume-render.js";
import regular from "pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url";
import bold from "pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url";
import italic from "pdfjs-dist/standard_fonts/LiberationSans-Italic.ttf?url";
import boldItalic from "pdfjs-dist/standard_fonts/LiberationSans-BoldItalic.ttf?url";
import {
  templates,
  densities,
  preset,
  newSection,
  newEntry,
  newBullet,
  visibleText,
} from "../../../shared/resume.js";
import {
  ButtonRow,
  Resource,
  exportRevision,
  useRetryablePost,
} from "./common";
import { ScoreReport } from "./ResumeAnalysis";
import GeminiReview from "./GeminiReview";
import { FilePenLine, Palette, Gauge, Sparkles } from "lucide-react";
import ResumeFields from "./ResumeFields";
import { useResumeDraft } from "./useResumeDraft";
const px = 96 / 25.4;
const renderResume = (doc) =>
  renderDocument(
    doc,
    fontCss(
      [regular, bold, italic, boldItalic].map(
        (url) => new URL(url, window.location.href).href,
      ),
    ),
  );
function Preview({ doc }) {
  const wrap = useRef(),
    frame = useRef(),
    [scale, setScale] = useState(0.6),
    [height, setHeight] = useState(297 * px),
    [pages, setPages] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.target === wrap.current)
        setScale(Math.min(1, entry.contentRect.width / (210 * px)));
    });
    observer.observe(wrap.current);
    return () => observer.disconnect();
  }, []);
  async function measure() {
    const inner = frame.current?.contentDocument,
      main = inner?.querySelector("main");
    if (!main) return;
    await inner.fonts.ready;
    if (frame.current?.contentDocument !== inner) return;
    const m = doc.layout.verticalMargin ?? doc.layout.margin;
    const h = main.scrollHeight;
    setHeight(h);
    setPages(
      Math.max(1, Math.ceil((h - 2 * m * px - 1) / ((297 - 2 * m) * px))),
    );
  }
  return (
    <Panel title="A4 preview" subtitle={"Estimated pages · " + pages}>
      <div
        ref={wrap}
        className="career-preview"
        style={{ height: Math.ceil(height * scale) }}
      >
        <iframe
          ref={frame}
          title="Live A4 resume"
          srcDoc={renderResume(doc)}
          sandbox="allow-same-origin allow-popups"
          onLoad={measure}
          style={{
            width: 210 * px,
            height: height + 2,
            transform: "scale(" + scale + ")",
          }}
        />
      </div>
    </Panel>
  );
}
async function measureFit(doc) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.title = "Measuring resume";
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden;";
  document.body.appendChild(frame);
  async function fits(layout) {
    return new Promise((resolve) => {
      frame.onload = async () => {
        await frame.contentDocument.fonts.ready;
        resolve(
          frame.contentDocument.querySelector("main").scrollHeight <=
            Math.ceil(297 * px) + 1,
        );
      };
      frame.srcdoc = renderResume({ ...doc, layout });
    });
  }
  try {
    if (await fits(doc.layout))
      return {
        layout: doc.layout,
        message: "The current layout fits on one page.",
      };
    const compact = {
      ...doc.layout,
      ...preset("Compact"),
      verticalMargin: 10,
      itemGap: 3,
    };
    if (!(await fits(compact)))
      return {
        layout: compact,
        message:
          "The compact layout still spans pages. Shorten a section or keep the multi-page PDF.",
      };
    let lo = 0,
      hi = 1,
      best = compact;
    for (let i = 0; i < 7; i++) {
      const t = (lo + hi) / 2,
        candidate = { ...compact };
      for (const k of [
        "margin",
        "size",
        "leading",
        "gap",
        "verticalMargin",
        "itemGap",
      ])
        candidate[k] =
          compact[k] +
          ((doc.layout[k] ?? (k === "verticalMargin" ? doc.layout.margin : 3)) -
            compact[k]) *
            t;
      if (await fits(candidate)) {
        lo = t;
        best = candidate;
      } else hi = t;
    }
    return {
      layout: best,
      message: "Fitted to one page within the supported text sizes.",
    };
  } finally {
    frame.remove();
  }
}
function EditForm({ initial, gemini }) {
  const { user } = useAuth(),
    s = useResumeDraft(initial, user._id),
    action = useAction(),
    navigate = useNavigate(),
    [params] = useSearchParams();
  const [mode, setMode] = useState(
      params.get("view") === "gemini"
        ? "Gemini"
        : params.get("view") === "ats"
          ? "Review"
          : "Content",
    ),
    [overview, setOverview] = useState({
      review: gemini,
      content: JSON.stringify(initial.content),
    }),
    [mobilePreview, setMobilePreview] = useState(false),
    [undo, setUndo] = useState(null),
    [notice, show] = useState(""),
    [proposal, propose] = useState(null);
  const [tailor, setTailor] = useState(null),
    [evidenceId, setEvidenceId] = useState("");
  const plans = useApi(mode === "Review" ? "/career/learning/plans" : null),
    guide = useApi(mode === "Review" ? "/guidance" : null);
  const jobId = params.get("jobId"),
    jobResource = useApi(
      jobId
        ? "/career/jobs/" +
            jobId +
            "?" +
            new URLSearchParams({
              resumeId: initial._id,
              ...(params.get("hash") ? { hash: params.get("hash") } : {}),
            })
        : null,
    );
  const d = s.draft,
    layout = d.layout;
  const source = [visibleText(d.content), d.content.unassigned]
    .filter(Boolean)
    .join("\n");
  const post = useRetryablePost();
  function update(patch) {
    setUndo(d);
    s.change({ ...d, ...patch });
  }
  async function improve(b) {
    await action.run(async () => {
      const rev = await s.flush();
      const { data } = await post("/career/ai/actions", {
        kind: "rewrite",
        resumeId: initial._id,
        baseRevision: rev,
        bulletId: b.id,
      });
      propose(data);
      setMode("Review");
    });
  }
  const completed = [
    ...(plans.data?.items || []).flatMap((p) =>
      p.weeks
        .filter((w) => w.note)
        .map((w) => ({ title: w.title, note: w.note, url: w.url })),
    ),
    ...(guide.data?.plan?.notebook || [])
      .filter((n) => n.status === "completed")
      .map((n) => ({ title: n.title, note: n.note, url: n.projectUrl })),
  ];
  return (
    <div className="guide-page career-area">
      <Link to="/dashboard/resumes">← My resumes</Link>
      <PageHeader title="Resume editor">
        <Button
          variant="secondary"
          onClick={() => setMobilePreview(!mobilePreview)}
        >
          {mobilePreview ? "Show editor" : "Show preview"}
        </Button>
      </PageHeader>
      <label>
        Resume title
        <input
          value={d.title}
          maxLength={160}
          onChange={(e) => update({ title: e.target.value })}
        />
      </label>
      <ButtonRow>
        <span role="status">
          {s.status} · revision {s.rev}
        </span>
        <Button
          disabled={action.busy}
          onClick={() => action.run(() => s.flush())}
        >
          Save resume
        </Button>
        <button
          disabled={action.busy}
          onClick={() =>
            action.run(async () => {
              const rev = await s.flush();
              await exportRevision(initial._id, rev, d.title, (stage) =>
                show("PDF export · " + stage),
              );
              show("PDF downloaded for revision " + rev + ".");
            })
          }
        >
          Export PDF
        </button>
        <button
          disabled={!undo}
          onClick={() => {
            s.change(undo);
            setUndo(null);
          }}
        >
          Undo
        </button>
        <button
          disabled={action.busy}
          onClick={() =>
            action.run(async () => {
              const result = await measureFit(d);
              update({ layout: result.layout });
              show(result.message);
            })
          }
        >
          Fit to one page
        </button>
      </ButtonRow>
      <ErrorBox message={s.error} />
      {action.feedback}
      {notice && <p role="status">{notice}</p>}
      {s.conflict && (
        <Panel title="A newer version is saved">
          <p>
            Your draft is still in this tab. Compare it with revision{" "}
            {s.conflict.revision}.
          </p>
          <details>
            <summary>Compare saved text</summary>
            <pre>{visibleText(s.conflict.content)}</pre>
            <strong>Your draft</strong>
            <pre>{visibleText(d.content)}</pre>
          </details>
          <ButtonRow>
            <button onClick={() => s.reload(s.conflict)}>
              Use saved version
            </button>
            <button
              onClick={() =>
                action.run(async () => {
                  const { data } = await api.post("/career/resumes", {
                    ...d,
                    title: d.title.slice(0, 145) + " (recovered)",
                  });
                  s.reload(s.conflict);
                  navigate("/editor/" + data.resume._id);
                })
              }
            >
              Save my draft as a copy
            </button>
          </ButtonRow>
        </Panel>
      )}
      {jobId && (
        <Resource resource={jobResource}>
          {({ job }) => (
            <Panel
              title={"Tailor for " + job.title}
              subtitle={job.publisher + (job.active ? "" : " · Closed")}
            >
              <details>
                <summary>Employer description</summary>
                <p className="prewrap">
                  {job.description || "Only listing metadata is available."}
                </p>
              </details>
              <button
                onClick={() =>
                  action.run(async () => {
                    const rev = await s.flush();
                    setTailor(
                      (
                        await api.post("/career/ai/actions", {
                          kind: "tailor",
                          resumeId: initial._id,
                          baseRevision: rev,
                          jobId,
                          jobHash: job.contentHash,
                        })
                      ).data,
                    );
                  })
                }
              >
                Review tailored order
              </button>
              {tailor && (
                <>
                  <p>
                    Proposed order ·{" "}
                    {tailor.sectionOrder
                      .map(
                        (id) =>
                          d.content.sections.find((x) => x.id === id)?.title,
                      )
                      .filter(Boolean)
                      .join(" → ")}
                  </p>
                  <p>
                    Skills to develop ·{" "}
                    {tailor.missing.join(", ") || "None identified"}
                  </p>
                  <button
                    onClick={() =>
                      action.run(async () => {
                        const rev = await s.flush();
                        if (rev !== tailor.baseRevision)
                          throw Error(
                            "Your resume changed. Review the order again.",
                          );
                        await api.get(
                          "/career/jobs/" + jobId + "?hash=" + tailor.jobHash,
                        );
                        const { data } = await api.post("/career/resumes", {
                          title: (d.title + " · " + job.publisher).slice(
                            0,
                            160,
                          ),
                          sourceId: initial._id,
                          sourceRevision: rev,
                          content: {
                            ...d.content,
                            sections: tailor.sectionOrder.map((id) =>
                              d.content.sections.find((s) => s.id === id),
                            ),
                          },
                        });
                        navigate("/editor/" + data.resume._id);
                      })
                    }
                  >
                    Save tailored copy
                  </button>
                </>
              )}
            </Panel>
          )}
        </Resource>
      )}
      <div
        className={
          "career-editor resume-workbench " +
          (mobilePreview ? "preview-only" : "")
        }
      >
        <nav className="resume-tabs resume-modes" aria-label="Editor modes">
          {[
            ["Content", "Edit content", FilePenLine],
            ["Design", "Customize template", Palette],
            ["Review", "ATS score", Gauge],
            ["Gemini", "Gemini overview", Sparkles],
          ].map(([m, label, Icon]) => (
            <button
              aria-pressed={!mobilePreview && mode === m}
              key={m}
              onClick={() => {
                setMode(m);
                setMobilePreview(false);
              }}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>
        <div className="career-edit-controls">
          <div hidden={mode !== "Gemini"} className="ats-report">
            <GeminiReview
              key={source}
              source={source}
              personal={d.content.personal}
              expanded
              destination={
                s.status === "Saved"
                  ? { resumeId: initial._id, revision: s.rev }
                  : undefined
              }
              saved={
                overview.content === JSON.stringify(d.content)
                  ? overview.review
                  : null
              }
              onReview={(review) =>
                setOverview({ review, content: JSON.stringify(d.content) })
              }
            />
          </div>
          {mode === "Content" ? (
            <ResumeFields
              content={d.content}
              onChange={(content) => update({ content })}
              onImprove={improve}
            />
          ) : mode === "Design" ? (
            <Panel title="Design">
              <div className="career-grid">
                {Object.entries({
                  template: templates,
                  density: densities,
                  font: [
                    "Liberation Sans",
                    "Arial",
                    "Georgia",
                    "Times New Roman",
                  ],
                  accent: ["#18334d", "#1e40af", "#14532d", "#27272a"],
                  headingStyle: ["Template", "Divider", "Shaded", "Uppercase"],
                  dates: ["Inline", "Right"],
                  links: ["Underline", "Plain"],
                }).map(([k, options]) => (
                  <label key={k}>
                    {k}
                    <select
                      value={layout[k] || options[0]}
                      onChange={(e) =>
                        update({
                          layout: {
                            ...layout,
                            ...(k === "density"
                              ? preset(e.target.value)
                              : { [k]: e.target.value }),
                          },
                        })
                      }
                    >
                      {options.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {[
                  ["size", "Body size (pt)", 10, 12, 0.25],
                  ["margin", "Side margins (mm)", 12, 25, 0.5],
                  [
                    "verticalMargin",
                    "Top and bottom margins (mm)",
                    10,
                    25,
                    0.5,
                    layout.margin,
                  ],
                  ["gap", "Section gap (px)", 6, 18, 1],
                  ["leading", "Line height", 1.1, 1.45, 0.01],
                  ["itemGap", "Entry gap (px)", 3, 12, 1, 3],
                  ["indent", "Bullet indent (px)", 10, 22, 1, 17],
                  ["nameSize", "Name size (pt)", 22, 32, 1, 28],
                  ["headingSize", "Heading size (pt)", 11, 14, 0.5, 12],
                  ["roleSize", "Role size (pt)", 10.5, 12.5, 0.5, 11],
                ].map(([k, label, min, max, step, fallback]) => (
                  <label key={k}>
                    {label} · {Number((layout[k] ?? fallback).toFixed(2))}
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={layout[k] ?? fallback}
                      onChange={(e) =>
                        update({
                          layout: { ...layout, [k]: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </Panel>
          ) : mode === "Review" ? (
            <>
              <Panel title="Document readiness">
                <ScoreReport
                  content={d.content}
                  gemini={false}
                  targetRole={guide.data?.profile?.targetRole}
                />
                <ButtonRow>
                  <button onClick={() => setMode("Content")}>
                    Improve content
                  </button>
                  <button onClick={() => setMode("Gemini")}>
                    Compare with a job description
                  </button>
                </ButtonRow>
              </Panel>
              {proposal && (
                <Panel title="Review wording">
                  <p>{proposal.source}</p>
                  <p>Original · {proposal.original}</p>
                  <label>
                    Proposed text
                    <textarea
                      value={proposal.suggestedText}
                      maxLength={4000}
                      onChange={(e) =>
                        propose({ ...proposal, suggestedText: e.target.value })
                      }
                    />
                  </label>
                  <ButtonRow>
                    <button
                      onClick={() =>
                        action.run(async () => {
                          const rev = await s.flush();
                          const b = d.content.sections
                            .flatMap((s) => s.entries.flatMap((e) => e.bullets))
                            .find((b) => b.id === proposal.bulletId);
                          if (
                            rev !== proposal.baseRevision ||
                            b?.text !== proposal.original
                          )
                            throw Error(
                              "The source changed. Review this bullet again.",
                            );
                          update({
                            content: {
                              ...d.content,
                              sections: d.content.sections.map((s) => ({
                                ...s,
                                entries: s.entries.map((e) => ({
                                  ...e,
                                  bullets: e.bullets.map((b) =>
                                    b.id === proposal.bulletId
                                      ? { ...b, text: proposal.suggestedText }
                                      : b,
                                  ),
                                })),
                              })),
                            },
                          });
                          propose(null);
                        })
                      }
                    >
                      Accept wording
                    </button>
                    <button onClick={() => propose(null)}>Reject</button>
                  </ButtonRow>
                </Panel>
              )}
              {completed.length > 0 && (
                <Panel title="Add completed work">
                  <label>
                    Evidence
                    <select
                      value={evidenceId}
                      onChange={(e) => setEvidenceId(e.target.value)}
                    >
                      <option value="">Choose a completed exercise</option>
                      {completed.map((w, i) => (
                        <option value={i} key={i}>
                          {w.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {evidenceId !== "" && completed[evidenceId] && (
                    <>
                      <p>{completed[evidenceId].note}</p>
                      <button
                        onClick={() => {
                          const w = completed[evidenceId],
                            section =
                              d.content.sections.find(
                                (s) => s.type === "projects",
                              ) || newSection("projects"),
                            entry = {
                              ...newEntry(),
                              label: w.title,
                              url: w.url || "",
                              bullets: [newBullet(w.note)],
                            },
                            next = {
                              ...section,
                              entries: [...section.entries, entry],
                            };
                          update({
                            content: {
                              ...d.content,
                              sections: d.content.sections.includes(section)
                                ? d.content.sections.map((s) =>
                                    s === section ? next : s,
                                  )
                                : [...d.content.sections, next],
                            },
                          });
                          setEvidenceId("");
                        }}
                      >
                        Add to projects
                      </button>
                    </>
                  )}
                </Panel>
              )}
            </>
          ) : null}
        </div>
        <div className="career-preview-pane">
          <Preview doc={d} />
        </div>
      </div>
    </div>
  );
}
export default function Editor() {
  const { resumeId } = useParams(),
    r = useApi("/career/resumes/" + resumeId);
  return (
    <Resource resource={r}>
      {(data) =>
        data.resume._id === resumeId ? (
          <EditForm key={resumeId} initial={data.resume} gemini={data.gemini} />
        ) : null
      }
    </Resource>
  );
}
