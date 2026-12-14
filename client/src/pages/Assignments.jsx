import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  Clock,
  FileText,
  ArrowUpRight,
  Pencil,
  Trash2,
  Download,
  Upload,
  Award,
} from "lucide-react";
import { api, useApi, multipart, download } from "../lib/api";
import { date, datetime, options, matches, localInput } from "../lib/format";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import {
  PageHeader,
  SearchBox,
  Button,
  DataState,
  Empty,
  FormModal,
  Modal,
  Badge,
  Panel,
  CourseSelect,
  Confirm,
  useAction,
} from "../components/ui";
export default function Assignments() {
  const { user } = useAuth(),
    { toast } = useUI(),
    [params] = useSearchParams(),
    resource = useApi("/assignments"),
    courses = useApi("/courses");
  const [q, setQ] = useState(""),
    [course, setCourse] = useState(params.get("course") || ""),
    [tab, setTab] = useState("all"),
    [modal, setModal] = useState(null),
    [selected, setSelected] = useState(null),
    [remove, setRemove] = useState(null);
  const student = user.role === "student";
  useEffect(() => {
    if (params.get("open") && resource.data)
      setSelected(
        resource.data.assignments.find((a) => a._id === params.get("open")) ||
          null,
      );
  }, [resource.data, params]);
  const list = (resource.data?.assignments || []).filter(
    (a) =>
      matches(q, a.title, a.course.title) &&
      (!course || a.course._id === course) &&
      (tab === "all" ||
        (tab === "upcoming"
          ? new Date(a.dueAt) > new Date()
          : student
            ? Boolean(a.mySubmission)
            : a.submissionCount > 0)),
  );
  const fields = [
    {
      name: "course",
      label: "Course / class",
      type: "select",
      options: options(
        courses.data?.courses?.filter((c) => c.active),
        (c) => `${c.code} · ${c.title}`,
      ),
      required: true,
    },
    { name: "title", label: "Assignment title", required: true },
    {
      name: "description",
      label: "Instructions",
      type: "textarea",
      required: true,
    },
    {
      name: "dueAt",
      label: "Deadline (your local time)",
      type: "datetime-local",
      required: true,
    },
    {
      name: "maxPoints",
      label: "Maximum points",
      type: "number",
      default: 100,
      min: 1,
      max: 1000,
      required: true,
    },
  ];
  return (
    <>
      <PageHeader
        title="Turn ideas into understanding."
        description="A clear view of your coursework, deadlines, and progress."
      >
        {!student && (
          <Button icon={Plus} onClick={() => setModal({})}>
            Create assignment
          </Button>
        )}
      </PageHeader>
      <div className="toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search assignments…"
        />
        <CourseSelect
          courses={courses.data?.courses || []}
          value={course}
          onChange={setCourse}
        />
      </div>
      <div className="tabs standalone">
        {[
          ["all", "All assignments"],
          ["upcoming", "Upcoming"],
          ["submitted", student ? "Submitted" : "With submissions"],
        ].map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? "active" : ""}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <DataState resource={resource}>
        {list.length ? (
          <div className="assignment-grid">
            {list.map((a) => (
              <article className="panel assignment-card" key={a._id}>
                <div className="card-top">
                  <Badge color={a.course.color}>{a.course.code}</Badge>
                  <Badge
                    color={
                      student && a.mySubmission
                        ? "teal"
                        : new Date(a.dueAt) < new Date()
                          ? "neutral"
                          : "amber"
                    }
                  >
                    {student && a.mySubmission
                      ? "Submitted"
                      : new Date(a.dueAt) < new Date()
                        ? "Closed"
                        : "Open"}
                  </Badge>
                </div>
                <h2>{a.title}</h2>
                <p className="muted">{a.course.title}</p>
                <p className="assignment-description">{a.description}</p>
                <div className="assignment-meta">
                  <span>
                    <Clock size={15} />
                    {datetime(a.dueAt)}
                  </span>
                  <span>
                    <Award size={15} />
                    {a.maxPoints} points
                  </span>
                </div>
                <div className="assignment-card-footer">
                  <Button
                    variant="secondary"
                    icon={student ? Upload : FileText}
                    onClick={() => setSelected(a)}
                  >
                    {student
                      ? a.mySubmission
                        ? "View submission"
                        : "Open assignment"
                      : `Review (${a.submissionCount})`}
                  </Button>
                  {!student && (
                    <div className="row-actions">
                      <button
                        className="icon-button"
                        aria-label={`Edit ${a.title}`}
                        onClick={() => setModal(a)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Delete ${a.title}`}
                        onClick={() => setRemove(a)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title="A clean slate"
            description="Assignments matching your filters will appear here."
          />
        )}
      </DataState>
      {modal && (
        <FormModal
          title={modal._id ? "Edit assignment" : "Create assignment"}
          fields={fields}
          initial={{
            ...modal,
            course: modal.course?._id,
            dueAt: modal.dueAt ? localInput(modal.dueAt) : undefined,
          }}
          onClose={() => setModal(null)}
          onSubmit={async (values) => {
            await api[modal._id ? "patch" : "post"](
              `/assignments${modal._id ? "/" + modal._id : ""}`,
              { ...values, dueAt: new Date(values.dueAt).toISOString() },
            );
            setModal(null);
            resource.reload();
            toast("Assignment saved.");
          }}
        />
      )}
      {selected && (
        <AssignmentDetail
          assignment={selected}
          onClose={() => {
            setSelected(null);
            resource.reload();
          }}
        />
      )}
      {remove && (
        <Confirm
          title="Delete assignment?"
          description="An assignment with submissions cannot be deleted."
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api.delete(`/assignments/${remove._id}`);
            setRemove(null);
            resource.reload();
            toast("Assignment deleted.");
          }}
        />
      )}
    </>
  );
}
function AssignmentDetail({ assignment, onClose }) {
  const { user } = useAuth(),
    { toast } = useUI(),
    resource = useApi(`/assignments/${assignment._id}/submissions`),
    action = useAction(),
    [submit, setSubmit] = useState(false),
    [grading, setGrading] = useState(null);
  const student = user.role === "student",
    submissions = resource.data?.submissions || [],
    mine = submissions[0],
    canSubmit =
      student && new Date(assignment.dueAt) > new Date() && !mine?.grade;
  return (
    <Modal title={assignment.title} onClose={onClose} wide>
      <div className="form-fields">
        <div className="toolbar">
          <Badge color={assignment.course?.color || "violet"}>
            {assignment.course?.code}
          </Badge>
          <span className="muted">
            Due {datetime(assignment.dueAt)} · {assignment.maxPoints} points
          </span>
        </div>
        <p className="prewrap">{assignment.description}</p>
        {canSubmit && (
          <Button icon={Upload} onClick={() => setSubmit(true)}>
            {mine ? "Replace submission" : "Submit your work"}
          </Button>
        )}
        <DataState resource={resource}>
          {submissions.length ? (
            submissions.map((s) => (
              <article className="submission-card" key={s._id}>
                <div className="card-top">
                  <div>
                    <h3>{student ? "Your submission" : s.student.name}</h3>
                    <small className="muted">
                      {datetime(s.submittedAt)}
                      {s.late ? " · Late submission" : ""}
                    </small>
                  </div>
                  <Badge color={s.grade?.published ? "teal" : "amber"}>
                    {s.grade
                      ? s.grade.published
                        ? "Graded"
                        : "Draft grade"
                      : "Awaiting review"}
                  </Badge>
                </div>
                <p className="prewrap">{s.text}</p>
                {s.file && (
                  <Button
                    variant="secondary"
                    icon={Download}
                    onClick={() =>
                      action(() =>
                        download(`/submissions/${s._id}/file`, s.file.name),
                      )
                    }
                  >
                    {s.file.name}
                  </Button>
                )}
                {s.grade && (
                  <div className="grade-feedback">
                    <strong>
                      {s.grade.score} / {assignment.maxPoints}
                    </strong>
                    <p>{s.grade.feedback || "No written feedback provided."}</p>
                  </div>
                )}
                {!student && (
                  <Button
                    variant="text"
                    icon={Pencil}
                    onClick={() => setGrading(s)}
                  >
                    {s.grade ? "Update grade" : "Grade submission"}
                  </Button>
                )}
              </article>
            ))
          ) : (
            <Empty
              title={
                student
                  ? "Your ideas belong here"
                  : "Waiting for the first submission"
              }
              description={
                student
                  ? "Submit your answer or attach your completed work before the deadline."
                  : "Student submissions will appear here for review."
              }
            />
          )}
        </DataState>
      </div>
      {submit && (
        <FormModal
          title={mine ? "Replace your submission" : "Submit your work"}
          fields={[
            {
              name: "text",
              label: "Your answer or notes",
              type: "textarea",
              default: mine?.text || "",
            },
            {
              name: "file",
              label: "Attach your work",
              type: "file",
              help: "PDF, PNG, JPEG, or TXT · Up to 10 MB. At least a file or answer is required.",
            },
          ]}
          submitLabel="Submit assignment"
          onClose={() => setSubmit(false)}
          onSubmit={async (values) => {
            await api.post(
              `/assignments/${assignment._id}/submissions`,
              multipart(values),
            );
            setSubmit(false);
            resource.reload();
            toast("Your work has been submitted.");
          }}
        />
      )}
      {grading && (
        <FormModal
          title={`Grade · ${grading.student.name}`}
          fields={[
            {
              name: "score",
              label: `Score (out of ${assignment.maxPoints})`,
              type: "number",
              min: 0,
              max: assignment.maxPoints,
              step: "any",
              required: true,
            },
            {
              name: "feedback",
              label: "Feedback",
              type: "textarea",
              maxLength: 4000,
            },
            {
              name: "published",
              label: "Publish grade to the student",
              type: "checkbox",
              default: false,
            },
          ]}
          initial={grading.grade || {}}
          onClose={() => setGrading(null)}
          onSubmit={async (values) => {
            await api.post(`/submissions/${grading._id}/grade`, values);
            setGrading(null);
            resource.reload();
            toast(values.published ? "Grade published." : "Draft grade saved.");
          }}
        />
      )}
    </Modal>
  );
}
