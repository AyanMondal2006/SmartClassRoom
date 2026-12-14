import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Megaphone,
  Trash2,
  CheckCheck,
  Bell,
  ArrowUpRight,
} from "lucide-react";
import { api, useApi } from "../lib/api";
import { date, datetime, matches, options, initials } from "../lib/format";
import { useAuth } from "../context/Auth";
import { useUI } from "../context/UI";
import {
  PageHeader,
  Button,
  SearchBox,
  DataState,
  Empty,
  FormModal,
  Panel,
  Badge,
  Confirm,
  useAction,
} from "../components/ui";
export default function Messages({ notifications = false }) {
  const { user } = useAuth(),
    { toast } = useUI(),
    resource = useApi(notifications ? "/notifications" : "/announcements"),
    courses = useApi(
      !notifications && user.role !== "student" ? "/courses" : null,
    ),
    action = useAction();
  const [q, setQ] = useState(""),
    [create, setCreate] = useState(false),
    [scope, setScope] = useState("course"),
    [remove, setRemove] = useState(null);
  const items = (
    resource.data?.[notifications ? "notifications" : "announcements"] || []
  ).filter((a) => matches(q, a.title, a.body));
  const fields = [
    { name: "title", label: "Title", required: true },
    {
      name: "body",
      label: "Message",
      type: "textarea",
      maxLength: 6000,
      required: true,
    },
    ...(scope === "course"
      ? [
          {
            name: "course",
            label: "Course / class",
            type: "select",
            options: options(courses.data?.courses, "title"),
            required: true,
          },
        ]
      : []),
    {
      name: "audience",
      label: "Audience",
      type: "select",
      default: "all",
      options: [
        { value: "all", label: "Everyone in scope" },
        { value: "student", label: "Students" },
        { value: "teacher", label: "Teachers" },
        { value: "admin", label: "Admins" },
      ],
      required: true,
    },
  ];
  return (
    <>
      <PageHeader
        title={
          notifications ? "Stay in the loop." : "A connected campus speaks up."
        }
        description={
          notifications
            ? "All your updates, in one thoughtful place."
            : "Important updates, shared with the people who need them."
        }
      >
        {notifications ? (
          <Button
            variant="secondary"
            icon={CheckCheck}
            onClick={() =>
              action(async () => {
                await api.post("/notifications/read-all");
                resource.reload();
              }, "All notifications marked as read.")
            }
          >
            Mark all read
          </Button>
        ) : (
          user.role !== "student" && (
            <Button icon={Plus} onClick={() => setCreate(true)}>
              Post announcement
            </Button>
          )
        )}
      </PageHeader>
      <div className="toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder={
            notifications ? "Search notifications…" : "Search announcements…"
          }
        />
        {!notifications && user.role === "admin" && (
          <div className="tabs">
            <button
              className={scope === "course" ? "active" : ""}
              onClick={() => setScope("course")}
            >
              Post to a class
            </button>
            <button
              className={scope === "global" ? "active" : ""}
              onClick={() => setScope("global")}
            >
              Post to campus
            </button>
          </div>
        )}
      </div>
      <DataState resource={resource}>
        {items.length ? (
          <div
            className={
              notifications ? "notification-list" : "announcement-grid"
            }
          >
            {items.map((a) => (
              <article
                key={a._id}
                className={`panel ${notifications ? "notification-card" : "announcement-card"} ${notifications && !a.readAt ? "unread" : ""}`}
              >
                <div
                  className={`icon-box ${notifications ? "blue" : "violet"}`}
                >
                  {notifications ? <Bell size={21} /> : <Megaphone size={21} />}
                </div>
                <div className="grow">
                  <div className="card-top">
                    <Badge color={a.scope === "global" ? "violet" : "teal"}>
                      {notifications
                        ? a.readAt
                          ? "Read"
                          : "New"
                        : a.scope === "global"
                          ? "Campus update"
                          : a.course?.code || "Class update"}
                    </Badge>
                    <small className="muted">{datetime(a.createdAt)}</small>
                  </div>
                  <h2>{a.title}</h2>
                  <p className="prewrap">{a.body}</p>
                  {notifications ? (
                    <div className="row-actions">
                      {a.link && (
                        <Link
                          to={a.link}
                          className="text-link"
                          onClick={() => {
                            if (!a.readAt)
                              action(() =>
                                api.post(`/notifications/${a._id}/read`),
                              );
                          }}
                        >
                          View update <ArrowUpRight size={15} />
                        </Link>
                      )}
                      {!a.readAt && (
                        <Button
                          variant="text"
                          onClick={() =>
                            action(async () => {
                              await api.post(`/notifications/${a._id}/read`);
                              resource.reload();
                            })
                          }
                        >
                          Mark read
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="announcement-author">
                      <span className="avatar small">
                        {initials(a.createdBy?.name)}
                      </span>
                      <span>
                        {a.createdBy?.name}
                        <small>Visible to {a.roles?.join(", ")}</small>
                      </span>
                      {(user.role === "admin" ||
                        a.createdBy?._id === user._id) && (
                        <button
                          className="icon-button"
                          aria-label={`Delete ${a.title}`}
                          onClick={() => setRemove(a)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={
              notifications
                ? "You’re all caught up"
                : "The noticeboard is clear"
            }
            description="New updates will appear here."
          />
        )}
      </DataState>
      {create && (
        <FormModal
          title={`Post ${scope === "global" ? "campus" : "class"} announcement`}
          fields={fields}
          onClose={() => setCreate(false)}
          onSubmit={async (values) => {
            const { audience, ...body } = values;
            await api.post("/announcements", {
              ...body,
              scope,
              roles:
                audience === "all"
                  ? ["admin", "teacher", "student"]
                  : [audience],
            });
            setCreate(false);
            resource.reload();
            toast("Announcement posted.");
          }}
        />
      )}
      {remove && (
        <Confirm
          title="Delete announcement?"
          description="This removes the announcement from the noticeboard. Previously delivered notifications are retained."
          onClose={() => setRemove(null)}
          onConfirm={async () => {
            await api.delete(`/announcements/${remove._id}`);
            setRemove(null);
            resource.reload();
            toast("Announcement deleted.");
          }}
        />
      )}
    </>
  );
}
