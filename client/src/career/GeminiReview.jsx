import { useState } from "react";
import { Sparkles, ChevronDown } from "lucide-react";
import { Button } from "../components/ui";
import { useReviewProgress } from "./ReviewProgress";
import { useAction } from "../workspace/common";

function Points({ title, items, empty }) {
  return (
    <div>
      <h3>{title}</h3>
      {items.length ? (
        <ol>
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
}

function Edits({ title, items }) {
  return (
    <section>
      <h3>{title}</h3>
      {!items.length && <p>No edits with matching source text.</p>}
      {items.map(({ original, suggested, reason }, i) => (
        <article className="review-edit" key={i}>
          <p>
            <b>Original</b> {original}
          </p>
          <p>
            <b>Suggested</b> {suggested}
          </p>
          <small>{reason}</small>
        </article>
      ))}
    </section>
  );
}

function ReviewReport({ result: { model, review } }) {
  const { jobMatch } = review;
  return (
    <div className="review-results" aria-live="polite">
      <small>
        Reviewed by {model}. Check each suggestion for accuracy before editing.
        Your ATS score is unchanged.
      </small>
      <div className="ats-columns">
        <Points title="Resume feedback" items={review.feedback} />
        <Points
          title="Technical skills to develop"
          items={review.skillGaps}
          empty="No specific skill gaps identified."
        />
      </div>
      {jobMatch && (
        <section>
          <h3>Job description match</h3>
          <p>{jobMatch.summary}</p>
          <div className="ats-columns">
            <Points
              title="Matching experience"
              items={jobMatch.matches}
              empty="No clear matches found."
            />
            <Points
              title="Requirements to address"
              items={jobMatch.gaps}
              empty="No clear gaps found."
            />
          </div>
        </section>
      )}
      <Edits title="Bullet rewrites" items={review.rewrites} />
      <Edits title="Grammar and professional wording" items={review.grammar} />
      <div className="ats-columns">
        <Points title="Career next steps" items={review.careerSteps} />
      </div>
    </div>
  );
}

export default function GeminiReview({
  source,
  personal,
  destination,
  saved,
  expanded,
  onReview,
}) {
  const [resume, setResume] = useState(() => {
    // The parser may treat a short, one-line resume as a name.
    let preview = source
      .split("\n")
      .filter((line) => !personal.name || line.trim() !== personal.name)
      .join("\n");
    if (!preview.trim()) preview = source;
    for (const value of [
      personal.email,
      personal.phone,
      ...personal.links.map((l) => l.url),
    ]) {
      if (value) preview = preview.replaceAll(value, "");
    }
    return preview
      .replace(/[^\s<>@]{1,128}@[^\s<>@]+/g, "")
      .replace(/(?:\+?\d[ ()-]*){9,14}\d\b/g, "")
      .trim();
  });
  const [job, setJob] = useState("");
  const [result, setResult] = useState(saved);
  const progress = useReviewProgress();
  const action = useAction();
  const valid = resume.trim().length >= 6 && resume.length <= 32000;
  function send() {
    action.run(async () => {
      const data = await progress.run(
        "/career/resume-analysis/gemini",
        {
          consent: true,
          resume,
          jobDescription: job,
          destination,
        },
        "Reviewing with Gemini",
        [
          "Send approved text",
          "Checking wording, skills and career fit",
          "Display review",
        ],
      );
      if (!data) return;
      setResult(data);
      onReview?.(data);
    });
  }
  return (
    <details className="gemini-review" open={expanded || undefined}>
      <summary>
        <Sparkles size={21} aria-hidden="true" />
        <span>
          Gemini resume review
          <small>
            Get bullet rewrites, job matching and personalized career advice.
          </small>
        </span>
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      <div className="review-body">
        {progress.dialog}
        {result && (
          <>
            <strong>
              Gemini overview · {new Date(result.reviewedAt).toLocaleString()}
            </strong>
            {destination && result.stored === false && (
              <p>This review could not be saved. Copy it before leaving.</p>
            )}
            <ReviewReport result={result} />
          </>
        )}
        <p>
          Check the text below and remove any personal or confidential details.
          Edits here only affect this review.
        </p>
        <div className="ats-columns">
          <label>
            Resume text for Gemini
            <textarea
              rows={7}
              value={resume}
              disabled={action.busy}
              onChange={(e) => {
                setResume(e.target.value);
                setResult(null);
              }}
            />
            <small>{resume.length.toLocaleString()} / 32,000 characters</small>
            {!valid && <small>Enter 6 to 32,000 characters to continue.</small>}
          </label>
          <label>
            Job description (optional)
            <textarea
              rows={7}
              maxLength={8000}
              value={job}
              disabled={action.busy}
              placeholder="Paste the responsibilities and skills from a job listing to compare them with your resume."
              onChange={(e) => {
                setJob(e.target.value);
                setResult(null);
              }}
            />
            <small>Leave blank for a general review.</small>
          </label>
        </div>
        <small>
          Sending shares both text fields with Google Gemini. Your original file
          stays with the local checker.
          {destination?.taskId &&
            " The review stays with this analysis and transfers when you save the unchanged resume."}
          {destination?.resumeId &&
            " The latest review will be saved for this resume."}
        </small>
        <Button
          type="button"
          onClick={send}
          icon={Sparkles}
          loading={action.busy}
          disabled={!valid}
        >
          {action.busy ? "Reviewing resume…" : "Send to Gemini for review"}
        </Button>
        {action.feedback}
      </div>
    </details>
  );
}
