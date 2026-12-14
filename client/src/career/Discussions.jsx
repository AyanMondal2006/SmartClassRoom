import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader, Panel, Button } from "../components/ui";
import { api, useApi } from "../lib/api";
import { useAuth } from "../context/Auth";
import { useAction } from "../workspace/common";
import {
  ContextSelect,
  Resource,
  useLibrary,
  Pager,
  ButtonRow,
} from "./common";
const categories = [
  "Interview Experiences",
  "Resume Reviews",
  "Referrals",
  "Off-Campus Openings",
  "DSA & Prep",
  "Career Advice",
];
// React escapes all text. Only these inline Markdown forms produce elements.
function Markup({ body }) {
  return (
    <div className="prewrap">
      {body
        .split(
          /(\x60\x60\x60[\s\S]*?\x60\x60\x60|\*\*[^*]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g,
        )
        .map((s, i) => {
          if (s.startsWith(String.fromCharCode(96).repeat(3)))
            return (
              <pre key={i}>
                <code>{s.slice(3, -3)}</code>
              </pre>
            );
          if (s.startsWith("**") && s.endsWith("**"))
            return <strong key={i}>{s.slice(2, -2)}</strong>;
          const a = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(s);
          return a ? (
            <a href={a[2]} rel="noreferrer" target="_blank" key={i}>
              {a[1]}
            </a>
          ) : (
            s
          );
        })}
    </div>
  );
}
function Composer({ onDone }) {
  const [title, setTitle] = useState(""),
    [category, setCategory] = useState(categories[0]),
    [body, setBody] = useState(""),
    [resume, setResume] = useState(""),
    [ids, setIds] = useState([]),
    [preview, setPreview] = useState(null),
    [consent, setConsent] = useState(false);
  const lib = useLibrary(),
    doc = useApi(resume ? "/career/resumes/" + resume : null),
    act = useAction();
  const bullets =
    doc.data?.resume?._id === resume
      ? doc.data.resume.content.sections
          .filter((s) => s.visible)
          .flatMap((s) => s.entries.flatMap((e) => e.bullets))
      : [];
  function invalidate() {
    setPreview(null);
    setConsent(false);
  }
  return (
    <Panel title="New discussion">
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(async () => {
            if (resume && (!preview || !consent))
              throw Error("Review the exact snapshot and confirm sharing.");
            const { data } = await api.post("/career/posts", {
              title,
              category,
              body,
              ...(preview ? { snapshotId: preview.snapshotId } : {}),
            });
            onDone(data.id);
          });
        }}
      >
        <label>
          Title
          <input
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Post
          <textarea
            required
            rows={4}
            maxLength={1800}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
        {lib.data && (
          <ContextSelect
            items={lib.data.items}
            optional
            label="Attach a resume review snapshot (optional)"
            value={resume}
            onChange={(id) => {
              setResume(id);
              setIds([]);
              invalidate();
            }}
          />
        )}
        {resume && (
          <>
            <p>
              The preview includes recognized skills. Select any additional
              bullets you want classmates to see.
            </p>
            {bullets.map((b) => (
              <label className="career-check" key={b.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(b.id)}
                  onChange={(e) => {
                    setIds(
                      e.target.checked
                        ? [...ids, b.id]
                        : ids.filter((id) => id !== b.id),
                    );
                    invalidate();
                  }}
                />
                {b.text}
              </label>
            ))}
            <button
              type="button"
              disabled={!doc.data || act.busy}
              onClick={() =>
                act.run(async () => {
                  const { data } = await api.post("/career/snapshots", {
                    resumeId: resume,
                    revision: doc.data.resume.revision,
                    bulletIds: ids,
                  });
                  setPreview(data);
                  setConsent(false);
                })
              }
            >
              Preview shared text
            </button>
            {preview && (
              <>
                <pre>{preview.text}</pre>
                <label className="career-check">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  I reviewed this text and want to share it with the campus.
                </label>
              </>
            )}
          </>
        )}
        <Button loading={act.busy} disabled={Boolean(resume && !consent)}>
          Publish discussion
        </Button>
        {act.feedback}
      </form>
    </Panel>
  );
}
function Thread({ id, onClose, refresh }) {
  const [offset, setOffset] = useState(0),
    r = useApi("/career/posts/" + id + "?offset=" + offset),
    [body, setBody] = useState(""),
    [parent, setParent] = useState(null),
    [edit, setEdit] = useState(null),
    [report, setReport] = useState(null),
    [reason, setReason] = useState(""),
    act = useAction();
  function reload() {
    r.reload();
    refresh();
  }
  return (
    <Resource resource={r}>
      {({ post: p, comments, next }) => (
        <Panel
          title={p.title}
          subtitle={p.category + " · " + (p.author?.name || "Campus member")}
        >
          <button onClick={onClose}>Back to discussions</button>
          <Markup body={p.body} />
          {p.snapshot && (
            <details open>
              <summary>Shared resume snapshot</summary>
              <pre>{p.snapshot}</pre>
            </details>
          )}
          <ButtonRow>
            {[
              ["vote", p.voted, "Vote · " + p.voteCount],
              [
                "bookmark",
                p.bookmarked,
                p.bookmarked ? "Bookmarked" : "Bookmark",
              ],
            ].map(([k, state, label]) => (
              <button
                key={k}
                aria-pressed={state}
                disabled={act.busy}
                onClick={() =>
                  act.run(async () => {
                    await api[state ? "delete" : "put"](
                      "/career/posts/" + id + "/" + k,
                    );
                    reload();
                  })
                }
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => {
                setReport("post");
                setReason("");
              }}
            >
              Report post
            </button>
            {p.editable && (
              <>
                <button
                  onClick={() =>
                    setEdit({
                      id: "post",
                      body: p.body,
                      title: p.title,
                      category: p.category,
                    })
                  }
                >
                  Edit post
                </button>
                <button
                  onClick={() => {
                    if (confirm("Delete this discussion and its replies?"))
                      act.run(async () => {
                        await api.delete("/career/posts/" + id);
                        refresh();
                        onClose();
                      });
                  }}
                >
                  Delete post
                </button>
              </>
            )}
          </ButtonRow>
          <h3>Replies · {p.commentCount}</h3>
          {comments.map((c) => (
            <article
              className="career-comment"
              key={c._id}
              style={{ marginLeft: ((c.depth || 1) - 1) * 15 }}
            >
              <strong>
                {c.author?.name || "Member"}
                {c.parent ? " · Reply" : ""}
              </strong>
              <Markup body={c.body} />
              {!c.removed && (
                <ButtonRow>
                  {(c.depth || 1) < 3 && (
                    <button onClick={() => setParent(c)}>Reply</button>
                  )}
                  <button
                    onClick={() => {
                      setReport(c._id);
                      setReason("");
                    }}
                  >
                    Report reply
                  </button>
                  {c.editable && (
                    <>
                      <button
                        onClick={() => setEdit({ id: c._id, body: c.body })}
                      >
                        Edit reply
                      </button>
                      <button
                        onClick={() =>
                          act.run(async () => {
                            await api.delete(
                              "/career/posts/" + id + "/comments/" + c._id,
                            );
                            reload();
                          })
                        }
                      >
                        Delete reply
                      </button>
                    </>
                  )}
                </ButtonRow>
              )}
            </article>
          ))}
          <Pager
            next={next}
            previous={offset > 0}
            onNext={setOffset}
            onReset={() => setOffset(0)}
          />
          <form
            className="tool-form"
            onSubmit={(e) => {
              e.preventDefault();
              act.run(async () => {
                await api.post("/career/posts/" + id + "/comments", {
                  body,
                  ...(parent ? { parent: parent._id } : {}),
                });
                setBody("");
                setParent(null);
                reload();
              });
            }}
          >
            <label>
              {parent ? "Reply to " + parent.author?.name : "Add a reply"}
              <textarea
                required
                maxLength={500}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
            <ButtonRow>
              <Button disabled={act.busy}>Post reply</Button>
              {parent && (
                <button type="button" onClick={() => setParent(null)}>
                  Cancel reply
                </button>
              )}
            </ButtonRow>
          </form>
          {edit && (
            <form
              className="tool-form"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(async () => {
                  const { id: target, ...payload } = edit;
                  await api.patch(
                    "/career/posts/" +
                      id +
                      (target === "post" ? "" : "/comments/" + target),
                    payload,
                  );
                  setEdit(null);
                  reload();
                });
              }}
            >
              {edit.title !== undefined && (
                <label>
                  Discussion title
                  <input
                    required
                    value={edit.title}
                    maxLength={160}
                    onChange={(e) =>
                      setEdit({ ...edit, title: e.target.value })
                    }
                  />
                </label>
              )}
              <label>
                Edited text
                <textarea
                  required
                  value={edit.body}
                  maxLength={edit.id === "post" ? 1800 : 500}
                  onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                />
              </label>
              <ButtonRow>
                <Button>Save edit</Button>
                <button type="button" onClick={() => setEdit(null)}>
                  Cancel
                </button>
              </ButtonRow>
            </form>
          )}
          {report && (
            <form
              className="tool-form"
              onSubmit={(e) => {
                e.preventDefault();
                act.run(async () => {
                  await api.post("/career/posts/" + id + "/reports", {
                    reason,
                    ...(report === "post" ? {} : { commentId: report }),
                  });
                  setReport(null);
                });
              }}
            >
              <label>
                Reason for the moderator
                <textarea
                  required
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <ButtonRow>
                <Button>Send report</Button>
                <button type="button" onClick={() => setReport(null)}>
                  Cancel
                </button>
              </ButtonRow>
            </form>
          )}
          {act.feedback}
        </Panel>
      )}
    </Resource>
  );
}
function Moderation() {
  const r = useApi("/career/reports"),
    act = useAction();
  return (
    <Panel title="Moderation queue">
      <Resource resource={r}>
        {({ items }) =>
          items.length ? (
            items.map((item) => (
              <div key={item._id}>
                <p>
                  {item.reason} ·{" "}
                  <a href={"?post=" + item.post}>Read discussion</a>
                </p>
                <ButtonRow>
                  {["Dismissed", "Removed"].map((outcome) => (
                    <button
                      key={outcome}
                      onClick={() =>
                        act.run(async () => {
                          await api.put("/career/reports/" + item._id, {
                            outcome,
                          });
                          r.reload();
                        })
                      }
                    >
                      {outcome === "Removed"
                        ? "Remove reported content"
                        : "Dismiss report"}
                    </button>
                  ))}
                </ButtonRow>
              </div>
            ))
          ) : (
            <p>No open reports.</p>
          )
        }
      </Resource>
      {act.feedback}
    </Panel>
  );
}
export default function Discussions() {
  const [params, setParams] = useSearchParams(),
    id = params.get("post"),
    [sort, setSort] = useState("Latest"),
    [q, setQ] = useState(""),
    [category, setCategory] = useState(""),
    [after, setAfter] = useState(""),
    [newPost, create] = useState(false),
    { user } = useAuth();
  const feed = useApi(
    "/career/posts?" +
      new URLSearchParams({
        sort,
        q,
        ...(category ? { category } : {}),
        ...(after ? { after } : {}),
      }),
  );
  return (
    <div className="guide-page career-area">
      <PageHeader
        title="Career community"
        description="Discuss projects, review resumes and share first-hand career experiences."
      >
        {user.role === "student" && (
          <Button
            onClick={() => {
              create(!newPost);
              setParams({});
            }}
          >
            {newPost ? "Close composer" : "New discussion"}
          </Button>
        )}
      </PageHeader>
      {newPost && (
        <Composer
          onDone={(post) => {
            create(false);
            setParams({ post });
            feed.reload();
          }}
        />
      )}
      {user.role === "admin" && <Moderation />}
      {id ? (
        <Thread
          key={id}
          id={id}
          onClose={() => setParams({})}
          refresh={feed.reload}
        />
      ) : (
        <>
          <div className="career-grid">
            <label>
              Search discussions
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setAfter("");
                }}
              />
            </label>
            <label>
              Category
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setAfter("");
                }}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              View
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setAfter("");
                }}
              >
                {["Latest", "Top voted", "Trending", "Bookmarked"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <Resource resource={feed}>
            {(data) => (
              <>
                {data.items.map((p) => (
                  <button
                    className="job-card"
                    key={p._id}
                    onClick={() => setParams({ post: p._id })}
                  >
                    <strong>{p.title}</strong>
                    <span>
                      {p.category} · {p.author?.name} ·{" "}
                      {new Date(p.createdAt).toLocaleDateString()}
                    </span>
                    <span>{p.body.slice(0, 150)}</span>
                    <small>
                      {p.voteCount} votes · {p.commentCount} replies
                    </small>
                  </button>
                ))}
                {!data.items.length && <p>No discussions in this view.</p>}
                <Pager
                  next={data.next}
                  previous={after}
                  onNext={setAfter}
                  onReset={() => setAfter("")}
                />
              </>
            )}
          </Resource>
        </>
      )}
    </div>
  );
}
