import { useState } from "react";
import { FileSearch, CircleCheck, CircleAlert } from "lucide-react";
import { Button, Panel } from "../components/ui";
import { useAction } from "../workspace/common";
import { matchSkills, readResume } from "../workspace/resume";
import {
  contentSchema,
  evidence,
  parseText,
  readiness,
  visibleText,
} from "../../../shared/resume";
import GeminiReview from "./GeminiReview";
import { useReviewProgress } from "./ReviewProgress";
import { analyzeResume } from "../../../shared/resume-analysis";
import { ButtonRow } from "./common";

async function browserReport(file, text, signal) {
  // Leave DOCX processing to the server's bounded archive validator.
  if (file && !/\.(pdf|txt)$/i.test(file.name))
    throw Error(
      "The document server is unavailable. Paste the resume text for a local check or retry when the API reconnects.",
    );
  const source = file
    ? await readResume(file, { analysis: true, signal })
    : text.trim();
  signal.throwIfAborted();
  if (source.length < 6)
    throw Error("Too little readable text. Paste the resume text instead.");
  const parsed = contentSchema.safeParse(parseText(source));
  if (!parsed.success)
    throw Error(
      "This document has too many sections or entries. Try a shorter version.",
    );
  return {
    title:
      file?.name
        .replace(/\.[^.]+$/, "")
        .trim()
        .slice(0, 160) || "Pasted resume",
    document: { source, content: parsed.data },
    analysis: analyzeResume(parsed.data),
    local: true,
  };
}

export function ScoreReport({
  content,
  report = analyzeResume(content),
  targetRole,
  source = visibleText(content),
  gemini = {},
}) {
  const [keywords, setKeywords] = useState("");
  const [filter, setFilter] = useState("All");
  const terms = [
    ...new Set(
      keywords
        .split(/[,;\n]/)
        .map((k) => k.trim().toLowerCase())
        .filter((k) => /[\p{L}\p{N}]/u.test(k)),
    ),
  ];
  const skills = matchSkills(
    evidence(content)
      .map((row) => row.text)
      .join(" "),
    terms,
  );
  const relevance =
    targetRole &&
    readiness(content, targetRole).checks.find(
      (c) => c.category === "Role relevance",
    );
  return (
    <section className="ats-report" aria-label="Resume analysis results">
      <div className="ats-score">
        <div className="ats-ring" style={{ "--score": report.score + "%" }}>
          <strong>
            {report.score}
            <small>/100</small>
          </strong>
        </div>
        <div>
          <h3>Estimated ATS score</h3>
          <p>
            Based on the text and sections we could read. Employers use
            different screening rules.
          </p>
        </div>
      </div>
      {gemini && (
        <GeminiReview
          key={source}
          source={source}
          personal={content.personal}
          {...gemini}
        />
      )}
      <div className="ats-columns">
        <div>
          <h3>Score breakdown</h3>
          <div className="resume-tabs">
            {["All", "Pending", "Passed"].map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={filter === name}
                onClick={() => setFilter(name)}
              >
                {name}{" "}
                {
                  report.checks.filter(
                    (c) =>
                      name === "All" ||
                      Boolean(c.passed) === (name === "Passed"),
                  ).length
                }
              </button>
            ))}
          </div>
          {report.checks
            .filter(
              (c) =>
                filter === "All" || Boolean(c.passed) === (filter === "Passed"),
            )
            .map((c) => (
              <div className="ats-check" key={c.label}>
                {c.passed ? (
                  <CircleCheck size={16} aria-label="Passed" />
                ) : (
                  <CircleAlert size={16} aria-label="Review" />
                )}
                <span>{c.label}</span>
                <b>
                  {c.passed ? c.weight : 0} / {c.weight}
                </b>
              </div>
            ))}
          {filter !== "All" &&
            !report.checks.some(
              (c) => Boolean(c.passed) === (filter === "Passed"),
            ) && (
              <p>
                {filter === "Pending"
                  ? "All checks passed."
                  : "No checks passed yet."}
              </p>
            )}
        </div>
        <div>
          <h3>What to improve</h3>
          {report.suggestions.length ? (
            <ol>
              {report.suggestions.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ol>
          ) : (
            <p>
              All checks passed. Compare your skills with the job requirements
              and review the extracted text for accuracy.
            </p>
          )}
        </div>
      </div>
      {relevance && (
        <p>
          Target role · {targetRole} —{" "}
          {relevance.passed ? "Role wording found." : relevance.tip}
        </p>
      )}
      <label>
        Job keywords (optional)
        <input
          placeholder="Python, SQL, React"
          maxLength={500}
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
        />
      </label>
      <small>
        Enter skills from a job listing, separated by commas. Keyword coverage
        is separate from the score.
      </small>
      {!!terms.length && (
        <div aria-live="polite">
          <strong>{skills.percent}% keyword coverage</strong>
          <p>Found · {skills.matched.join(", ") || "None"}</p>
          <p>Missing · {skills.missing.join(", ") || "None"}</p>
          {!!skills.missing.length && (
            <small>Only add skills you can demonstrate with your work.</small>
          )}
        </div>
      )}
    </section>
  );
}

export default function ResumeAnalysis({
  onEdit,
  onClose,
  onSave,
  onRefresh,
  initial,
}) {
  const [file, setFile] = useState(null),
    [text, setText] = useState(""),
    [result, setResult] = useState(initial),
    [title, setTitle] = useState(initial?.title || ""),
    [history, setHistory] = useState(true),
    [paste, setPaste] = useState(false);
  const action = useAction();
  const save = useAction();
  const progress = useReviewProgress();
  function submit(event) {
    event.preventDefault();
    action.run(async () => {
      setResult(null);
      if (!paste && file.size > 5242880)
        throw Error("Choose a file up to 5 MB.");
      const body = new FormData();
      if (paste) body.set("text", text.trim());
      else body.set("file", file);
      if (history) body.set("history", "true");
      try {
        const data = await progress.run(
          "/career/resume-analysis",
          body,
          paste ? "Analyzing pasted resume" : "Analyzing " + file.name,
          [
            "Upload resume",
            "Extracting sections and checking skills, structure and impact",
            "Display ATS report",
          ],
          (signal) => browserReport(paste ? null : file, text, signal),
        );
        if (data) {
          setTitle(data.title);
          setResult({ ...data, historyMissing: history && !data.taskId });
          if (data.taskId) onRefresh();
        }
      } catch (error) {
        if (history && error.response?.status === 422) onRefresh();
        throw error;
      }
    });
  }
  return (
    <Panel
      title={initial ? "Resume analysis" : "Analyze your resume"}
      subtitle={
        initial
          ? "Reopened from Recent activity. Save this resume to keep it in your library."
          : "Check your ATS score locally, then choose whether to share text with Gemini."
      }
    >
      {initial ? (
        <button type="button" onClick={onClose}>
          Back to recent activity
        </button>
      ) : (
        <form className="tool-form" onSubmit={submit}>
          {progress.dialog}
          {paste ? (
            <label>
              Resume text
              <textarea
                required
                rows={6}
                minLength={6}
                maxLength={32000}
                disabled={action.busy}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setResult(null);
                }}
              />
            </label>
          ) : (
            <label>
              Upload resume
              <input
                className="ats-file"
                required
                type="file"
                accept=".pdf,.docx,.txt"
                disabled={action.busy}
                onChange={(e) => {
                  setFile(e.target.files[0] || null);
                  setResult(null);
                }}
              />
              <small>
                Text-based PDF (up to 10 pages), DOCX or TXT · 5 MB maximum
              </small>
            </label>
          )}
          <label className="career-check">
            <input
              type="checkbox"
              checked={history}
              onChange={(e) => setHistory(e.target.checked)}
            />
            Keep extracted text and results in Recent activity for 24 hours
          </label>
          <ButtonRow>
            <Button
              icon={FileSearch}
              type="submit"
              loading={action.busy}
              disabled={paste ? text.trim().length < 6 : !file}
            >
              {action.busy ? "Analyzing…" : "Analyze resume"}
            </Button>
            <button
              type="button"
              disabled={action.busy}
              onClick={() => {
                setPaste(!paste);
                setFile(null);
                setResult(null);
              }}
            >
              {paste ? "Choose a file" : "Paste resume text"}
            </button>
            <button type="button" onClick={onClose}>
              Close
            </button>
          </ButtonRow>
          {action.feedback}
        </form>
      )}
      {result && (
        <div className="ats-result">
          {(result.local || result.historyMissing) && (
            <p className="resume-notice" role="status">
              {result.local
                ? "The API was unavailable, so this browser calculated your score. "
                : ""}
              {result.historyMissing &&
                "Recent activity could not be confirmed. "}
              Keep this page open and choose Save resume when the server
              reconnects.
            </p>
          )}
          <div className="resume-save">
            <label>
              Resume name
              <input
                value={title}
                maxLength={160}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <Button
              loading={save.busy}
              disabled={!title.trim()}
              onClick={() =>
                save.run(() =>
                  onSave(result.document, title.trim(), result.taskId),
                )
              }
            >
              Save resume
            </Button>
            <Button
              variant="secondary"
              disabled={save.busy}
              onClick={() =>
                onEdit(
                  result.document,
                  title.trim() || result.title,
                  result.taskId,
                )
              }
            >
              Edit and improve resume
            </Button>
          </div>
          <small>
            Save the extracted fields as an editable resume. Check unassigned
            lines before exporting.
          </small>
          {save.feedback}
          <ScoreReport
            content={result.document.content}
            source={result.document.source}
            report={result.analysis}
            gemini={{
              destination: result.taskId
                ? { taskId: result.taskId }
                : undefined,
              saved: result.gemini,
              expanded: Boolean(result.gemini),
              onReview: onRefresh,
            }}
          />
          <details>
            <summary>Review extracted text</summary>
            <pre>{result.document.source}</pre>
          </details>
        </div>
      )}
    </Panel>
  );
}
