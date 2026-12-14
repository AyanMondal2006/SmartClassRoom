import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAction } from "../workspace/common";
export default function GuestCheck() {
  const [text, setText] = useState(""),
    [file, setFile] = useState(null),
    [analysis, setAnalysis] = useState(null),
    [rewrite, show] = useState(false),
    act = useAction();
  return (
    <section className="nx-section career-area" id="resume-check">
      <div className="nx-section-head">
        <h2>Check your resume</h2>
        <p>
          Use a PDF, DOCX or TXT file up to 5 MB, or paste text. This free check
          processes the input in memory and discards it after the response.
        </p>
      </div>
      <div className="career-guest">
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(async () => {
              setAnalysis(null);
              if (file && file.size > 5242880)
                throw Error("Choose a file up to 5 MB.");
              const body = new FormData();
              if (file) body.set("file", file);
              else body.set("text", text);
              setAnalysis(
                (await api.post("/public/resume-check", body)).data.analysis,
              );
            });
          }}
        >
          <label>
            Resume file
            <input
              type="file"
              accept=".pdf,.docx,.txt"
              onChange={(e) => setFile(e.target.files[0] || null)}
            />
          </label>
          <label>
            Or paste resume text
            <textarea
              rows={4}
              minLength={6}
              maxLength={32000}
              disabled={Boolean(file)}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button
            className="btn nx-primary-btn"
            disabled={act.busy || (!file && text.trim().length < 6)}
          >
            {act.busy ? "Checking…" : "Check my resume"}
          </button>
          {act.feedback}
        </form>
        <div>
          {analysis ? (
            <div role="status">
              <h3>Document readiness · {analysis.score}%</h3>
              {analysis.checks
                .filter((c) => c.passed === false)
                .map((c, i) => (
                  <p key={i}>{c.tip}</p>
                ))}
              <Link to="/dashboard/resumes">Sign in to edit and save</Link>
            </div>
          ) : (
            <>
              <h3>Example bullet review</h3>
              <p>
                {rewrite
                  ? "Built a study planner in Python."
                  : "I made a study planner in Python."}
              </p>
              <button onClick={() => show(!rewrite)}>
                {rewrite ? "See original" : "See suggested wording"}
              </button>
              <p>
                Build your own resume in the Spacious Student, Balanced
                Professional or Compact Technical layout.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
