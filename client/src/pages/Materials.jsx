import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Plus,
  FileText,
  Download,
  Trash2,
  BookOpen,
  ArrowUpRight,
} from "lucide-react";
import { api, useApi, download, multipart } from "../lib/api";
import { date, matches, options } from "../lib/format";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import {
  PageHeader,
  Button,
  SearchBox,
  DataState,
  Empty,
  FormModal,
  Modal,
  CourseSelect,
  Panel,
  Badge,
  Confirm,
  useAction,
} from "../components/ui";
export default function Materials() {
  const { user } = useAuth(),
    { toast } = useUI(),
    [params] = useSearchParams(),
    resource = useApi("/materials"),
    courses = useApi("/courses"),
    action = useAction();
  const [q, setQ] = useState(""),
    [course, setCourse] = useState(params.get("course") || ""),
    [create, setCreate] = useState(false),
    [view, setView] = useState(null),
    [remove, setRemove] = useState(null);
  const materials = (resource.data?.materials || []).filter(
    (m) =>
      (!course || m.course._id === course) &&
      matches(q, m.title, m.description, m.course.title),
  );
  return (
    <>
      <PageHeader
        title="A little knowledge goes a long way."
        description="Your course notes, references, and learning resources, together."
      >
        {user.role !== "student" && (
          <Button icon={Plus} onClick={() => setCreate(true)}>
            Add learning material
          </Button>
        )}
      </PageHeader>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Search materials…" />
        <CourseSelect
          courses={courses.data?.courses || []}
          value={course}
          onChange={setCourse}
        />
      </div>
      <DataState resource={resource}>
        {materials.length ? (
          <div className="material-grid">
            {materials.map((m) => (
              <article className="panel material-card" key={m._id}>
                <div className={`material-illustration ${m.course.color}`}>
                  <FileText size={45} strokeWidth={1.2} />
                  <span>
                    {m.file?.name.split(".").at(-1).toUpperCase() || "NOTES"}
                  </span>
                </div>
                <div className="material-content">
                  <Badge color={m.course.color}>{m.course.code}</Badge>
                  <h2>{m.title}</h2>
                  <p className="muted">{m.description || m.course.title}</p>
                  <small>
                    {m.uploadedBy?.name} · {date(m.createdAt)}
                  </small>
                  <div className="material-actions">
                    <Button
                      variant="text"
                      icon={BookOpen}
                      onClick={() => setView(m)}
                    >
                      Open resource
                    </Button>
                    {m.file && (
                      <button
                        className="icon-button"
                        aria-label={`Download ${m.title}`}
                        onClick={() =>
                          action(() =>
                            download(`/materials/${m._id}/file`, m.file.name),
                          )
                        }
                      >
                        <Download size={17} />
                      </button>
                    )}
                    {user.role !== "student" && (
                      <button
                        className="icon-button"
                        aria-label={`Delete ${m.title}`}
                        onClick={() => setRemove(m)}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title="Room for new discoveries"
            description="Learning materials shared by your instructor will appear here."
          />
        )}
      </DataState>
      {create && (
        <FormModal
          title="Share learning material"
          fields={[
            {
              name: "course",
              label: "Course",
              type: "select",
              options: options(
                courses.data?.courses?.filter((c) => c.active),
                "title",
              ),
              required: true,
            },
            { name: "title", label: "Resource title", required: true },
            {
              name: "description",
              label: "Description",
              type: "textarea",
              maxLength: 2000,
              rows: 2,
            },
            {
              name: "textContent",
              label: "Study notes",
              type: "textarea",
              maxLength: 30000,
              help: "Optional text for reading and the AI study assistant. Add notes or attach a file.",
            },
            {
              name: "file",
              label: "Attach a file",
              type: "file",
              help: "PDF, PNG, JPEG, or TXT · Up to 10 MB",
            },
          ]}
          onClose={() => setCreate(false)}
          onSubmit={async (values) => {
            await api.post("/materials", multipart(values));
            setCreate(false);
            resource.reload();
            toast("Learning material shared.");
          }}
        />
      )}
      {view && (
        <Modal title={view.title} onClose={() => setView(null)} wide>
          <div className="form-fields">
            <Badge color={view.course.color}>{view.course.title}</Badge>
            <p>{view.description}</p>
            {view.textContent && (
              <div className="study-notes prewrap">{view.textContent}</div>
            )}
            {view.file && (
              <Button
                icon={Download}
                onClick={() =>
                  action(() =>
                    download(`/materials/${view._id}/file`, view.file.name),
                  )
                }
              >
                Download {view.file.name}
              </Button>
            )}
          </div>
        </Modal>
      )}
      {remove && (
        <Confirm
          title="Delete this material?"
          description="The resource and its attached file will be removed from this course."
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api.delete(`/materials/${remove._id}`);
            setRemove(null);
            resource.reload();
            toast("Material deleted.");
          }}
        />
      )}
    </>
  );
}
