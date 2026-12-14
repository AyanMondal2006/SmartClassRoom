import { useState } from "react";
import { Sparkles, Send, BookOpen, LockKeyhole } from "lucide-react";
import { api, useApi, errorMessage } from "../lib/api";
import {
  PageHeader,
  Panel,
  Button,
  CourseSelect,
  ErrorBox,
  Badge,
  Empty,
  DataState,
} from "../components/ui";
export default function Assistant() {
  const config = useApi("/settings"),
    courses = useApi("/courses"),
    [course, setCourse] = useState(""),
    [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <PageHeader
        title="Curiosity, meet a little guidance."
        description="A study companion grounded in the course notes you can access."
      >
        <Badge color="violet">Optional AI module</Badge>
      </PageHeader>
      <DataState resource={config}>
        {!config.data?.aiEnabled ? (
          <Panel>
            <Empty
              title="Your study companion is waiting"
              description="The optional AI assistant hasn’t been enabled for this campus. Your administrator can configure it on the server."
            />
            <div className="assistant-info">
              <BookOpen size={20} />
              <p>
                You can continue exploring notes and resources in Learning
                materials.
              </p>
            </div>
          </Panel>
        ) : (
          <div className="assistant-layout">
            <Panel
              title="What would you like to understand?"
              subtitle="Choose a subject, then ask away."
            >
              <form
                className="form-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    const r = await api.post("/ai/ask", { course, question });
                    setAnswer(r.data);
                  } catch (e) {
                    setError(errorMessage(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <CourseSelect
                  courses={courses.data?.courses || []}
                  value={course}
                  onChange={setCourse}
                />
                <textarea
                  required
                  maxLength={2000}
                  rows={5}
                  aria-label="Your study question"
                  placeholder="Explain this concept step by step…"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                />
                <p className="muted">
                  Your question and authorized text notes are sent to the
                  configured AI provider. Grades and private submissions are not
                  included.
                </p>
                <ErrorBox message={error} />
                <Button
                  type="submit"
                  loading={busy}
                  disabled={!course || !question.trim()}
                  icon={Send}
                >
                  Ask study assistant
                </Button>
              </form>
            </Panel>
            {answer && (
              <Panel
                title="Let’s work through it"
                action={<Sparkles size={20} />}
              >
                <div className="form-fields">
                  <div className="prewrap study-notes">{answer.answer}</div>
                  <h3>Notes supplied as context</h3>
                  {answer.sources.map((s) => (
                    <div className="source-chip" key={s._id}>
                      <BookOpen size={15} />
                      {s.title}
                    </div>
                  ))}
                  {!answer.sources.length && (
                    <p className="muted">
                      No textual course notes were available.
                    </p>
                  )}
                  <small className="muted">
                    AI answers can contain mistakes. Verify important details
                    with your notes or instructor.
                  </small>
                </div>
              </Panel>
            )}
          </div>
        )}
      </DataState>
    </>
  );
}
