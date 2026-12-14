import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  BookOpen,
  Users,
  ArrowUpRight,
  GraduationCap,
  Pencil,
  UserPlus,
  Trash2,
} from "lucide-react";
import { api, useApi } from "../lib/api";
import { options, matches, initials } from "../lib/format";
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
  Table,
  Confirm,
  useAction,
} from "../components/ui";
export default function Courses() {
  const { user } = useAuth(),
    { toast } = useUI(),
    resource = useApi("/courses"),
    departments = useApi(user.role === "admin" ? "/departments" : null),
    people = useApi(user.role === "admin" ? "/users" : null);
  const [q, setQ] = useState(""),
    [modal, setModal] = useState(null),
    [roster, setRoster] = useState(null);
  const courses = (resource.data?.courses || []).filter((c) =>
    matches(q, c.title, c.code, c.teacher?.name, c.section),
  );
  const fields = [
    { name: "title", label: "Course title", required: true },
    { name: "code", label: "Course code", required: true },
    {
      name: "term",
      label: "Academic term",
      required: true,
      default: `Autumn ${new Date().getFullYear()}`,
    },
    {
      name: "section",
      label: "Class / section",
      required: true,
      placeholder: "ECE · A",
    },
    {
      name: "department",
      label: "Department",
      type: "select",
      options: options(departments.data?.departments),
      required: true,
    },
    {
      name: "teacher",
      label: "Assigned teacher",
      type: "select",
      options: options(
        people.data?.users?.filter((u) => u.role === "teacher" && u.active),
      ),
      required: true,
    },
    {
      name: "credits",
      label: "Credits",
      type: "number",
      min: 1,
      max: 10,
      default: 3,
      required: true,
    },
    {
      name: "color",
      label: "Course color",
      type: "select",
      options: ["violet", "blue", "teal", "amber"],
      default: "violet",
      required: true,
    },
    {
      name: "description",
      label: "Description",
      type: "textarea",
      maxLength: 2000,
    },
    {
      name: "active",
      label: "Active course",
      type: "checkbox",
      default: true,
      help: "Archiving removes timetable slots and closes open attendance sessions; academic records remain available.",
    },
  ];
  return (
    <>
      <PageHeader
        title="A space for every subject."
        description="Your classes, people, and possibilities — connected."
      >
        {user.role === "admin" && (
          <Button icon={Plus} onClick={() => setModal({})}>
            Create class
          </Button>
        )}
      </PageHeader>
      <div className="toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search courses, teachers, or sections…"
        />
        <span className="muted">{courses.length} courses</span>
      </div>
      <DataState resource={resource}>
        {courses.length ? (
          <div className="course-grid">
            {courses.map((c) => (
              <article className={`course-card ${c.color}`} key={c._id}>
                <div className="course-card-top">
                  <div className={`icon-box ${c.color}`}>
                    <BookOpen size={23} />
                  </div>
                  <Badge color={c.active ? c.color : "neutral"}>
                    {c.active ? c.code : "Archived"}
                  </Badge>
                  {user.role === "admin" && (
                    <button
                      className="icon-button"
                      aria-label={`Edit ${c.title}`}
                      onClick={() => setModal(c)}
                    >
                      <Pencil size={17} />
                    </button>
                  )}
                </div>
                <span className="course-term">
                  {c.term} <span>·</span> {c.section}
                </span>
                <h2>{c.title}</h2>
                <p className="course-description">
                  {c.description || "A shared space for learning and growing."}
                </p>
                <div className="course-teacher">
                  <span className="avatar small">
                    {initials(c.teacher?.name)}
                  </span>
                  <div>
                    <small>COURSE INSTRUCTOR</small>
                    <strong>{c.teacher?.name || "Unassigned"}</strong>
                  </div>
                </div>
                <div className="course-meta">
                  <span>
                    <Users size={15} />
                    {c.studentCount} students
                  </span>
                  <span>
                    <GraduationCap size={16} />
                    {c.credits} credits
                  </span>
                </div>
                <div className="course-card-footer">
                  {user.role !== "student" ? (
                    <Button
                      variant="text"
                      onClick={() => setRoster(c)}
                      icon={Users}
                    >
                      Class roster
                    </Button>
                  ) : (
                    <Link
                      className="text-link"
                      to={`/materials?course=${c._id}`}
                    >
                      View materials <ArrowUpRight size={16} />
                    </Link>
                  )}
                  <Link
                    className="icon-button"
                    to={`/assignments?course=${c._id}`}
                    aria-label={`Assignments for ${c.title}`}
                  >
                    <ArrowUpRight size={19} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={q ? "No matching courses" : "Your classroom is taking shape"}
            description={
              user.role === "admin"
                ? "Create a department and teacher account, then create your first class."
                : "Your college administrator will enroll you in your courses."
            }
          />
        )}
      </DataState>
      {modal && (
        <FormModal
          title={modal._id ? "Edit class" : "Create a class"}
          fields={fields}
          initial={{
            ...modal,
            department: modal.department?._id,
            teacher: modal.teacher?._id,
          }}
          onClose={() => setModal(null)}
          onSubmit={async (values) => {
            await api[modal._id ? "patch" : "post"](
              `/courses${modal._id ? "/" + modal._id : ""}`,
              values,
            );
            toast(modal._id ? "Class updated." : "Your new class is ready.");
            setModal(null);
            resource.reload();
          }}
        />
      )}
      {roster && (
        <Roster
          course={roster}
          users={people.data?.users || []}
          onClose={() => {
            setRoster(null);
            resource.reload();
          }}
        />
      )}
    </>
  );
}
function Roster({ course, users, onClose }) {
  const { user } = useAuth(),
    { toast } = useUI(),
    resource = useApi(`/courses/${course._id}/enrollments`),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false),
    [remove, setRemove] = useState(null),
    action = useAction();
  const enrolled = resource.data?.enrollments || [],
    available = users.filter(
      (u) =>
        u.role === "student" &&
        u.active &&
        !enrolled.some((e) => e.student?._id === u._id),
    );
  return (
    <Modal title={`${course.title} · Class roster`} onClose={onClose} wide>
      <div className="form-fields">
        {user.role === "admin" && (
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              if (
                await action(
                  () =>
                    api.post(`/courses/${course._id}/enrollments`, {
                      student: selected,
                    }),
                  "Student enrolled.",
                )
              ) {
                setSelected("");
                resource.reload();
              }
              setBusy(false);
            }}
          >
            <select
              aria-label="Select student"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              required
            >
              <option value="">Choose a student to enroll</option>
              {available.map((u) => (
                <option key={u._id} value={u._id}>
                  {u.name} · {u.email}
                </option>
              ))}
            </select>
            <Button type="submit" loading={busy} icon={UserPlus}>
              Enroll
            </Button>
          </form>
        )}
        <DataState resource={resource}>
          {enrolled.length ? (
            <Table
              headers={[
                "Student",
                "Email",
                "Status",
                ...(user.role === "admin" ? ["Actions"] : []),
              ]}
            >
              {enrolled.map((e) => (
                <tr key={e._id}>
                  <td>
                    <strong>{e.student?.name}</strong>
                  </td>
                  <td>{e.student?.email}</td>
                  <td>
                    <Badge color={e.student?.active ? "teal" : "neutral"}>
                      {e.student?.active ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                  {user.role === "admin" && (
                    <td>
                      <button
                        className="icon-button"
                        onClick={() => setRemove(e)}
                        aria-label={`Unenroll ${e.student?.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </Table>
          ) : (
            <Empty
              title="Your class is ready for students"
              description="Enroll students to get started with attendance and coursework."
            />
          )}
        </DataState>
      </div>
      {remove && (
        <Confirm
          title="Unenroll student?"
          description={`Remove ${remove.student?.name} from this class? Historical academic records will be retained.`}
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api.delete(
              `/courses/${course._id}/enrollments/${remove.student._id}`,
            );
            setRemove(null);
            resource.reload();
            toast("Student unenrolled.");
          }}
        />
      )}
    </Modal>
  );
}
