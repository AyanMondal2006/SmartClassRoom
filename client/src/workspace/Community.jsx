import { useState } from "react";
import { Heart } from "lucide-react";
import { Button, DataState, Empty, Panel, PageHeader } from "../components/ui";
import { api, useApi } from "../lib/api";
import { initials, date } from "../lib/format";
import { useAction } from "./common";
function Post({ post, reload }) {
  const [comment, setComment] = useState(""),
    action = useAction(),
    author = post.author?.name || "Former student";
  return (
    <article className="community-post">
      <header>
        <span className="avatar">{initials(author)}</span>
        <div>
          <h3>{author}</h3>
          <small>{date(post.createdAt)}</small>
        </div>
      </header>
      <p className="prewrap">{post.body}</p>
      <button
        className="like-control"
        aria-pressed={post.liked}
        disabled={action.busy}
        onClick={() =>
          action.run(async () => {
            await api.put("/workspace/community/" + post._id + "/like", {
              liked: !post.liked,
            });
            reload();
          })
        }
      >
        <Heart size={16} fill={post.liked ? "currentColor" : "none"} />
        {post.likeCount} {post.likeCount === 1 ? "like" : "likes"}
      </button>
      {post.comments.map((c) => (
        <p className="community-comment" key={c._id}>
          <b>{c.author?.name || "Former student"}</b> {c.body}
        </p>
      ))}
      <form
        className="comment-form"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            await api.post("/workspace/community/" + post._id + "/comments", {
              body: comment,
            });
            setComment("");
            reload();
          });
        }}
      >
        <input
          aria-label={"Comment on " + author + "'s post"}
          required
          maxLength={500}
          placeholder="Write a comment…"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <Button variant="secondary" disabled={!comment.trim() || action.busy}>
          Reply
        </Button>
      </form>
      {action.feedback}
    </article>
  );
}
export default function Community() {
  const feed = useApi("/workspace/community"),
    [body, set] = useState(""),
    action = useAction();
  return (
    <div className="guide-page">
      <PageHeader
        eyebrow="STUDENT COMMUNITY"
        title="Campus conversations"
        description="Share a learning tip, project update or interview experience with other students."
      />
      <Panel title="Create a post">
        <form
          className="tool-form"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(async () => {
              await api.post("/workspace/community", { body });
              set("");
              feed.reload();
            });
          }}
        >
          <label>
            Share with students
            <textarea
              rows={3}
              required
              value={body}
              maxLength={1800}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <Button disabled={!body.trim()} loading={action.busy}>
            Publish post
          </Button>
          {action.feedback}
        </form>
      </Panel>
      <Panel
        title="Student feed"
        action={
          <Button
            variant="secondary"
            loading={feed.loading}
            onClick={feed.reload}
          >
            Refresh
          </Button>
        }
      >
        <DataState resource={feed}>
          {feed.data?.items.length ? (
            feed.data.items.map((p) => (
              <Post key={p._id} post={p} reload={feed.reload} />
            ))
          ) : (
            <Empty
              title="Start the conversation"
              description="Your post will appear here for other students."
            />
          )}
        </DataState>
      </Panel>
    </div>
  );
}
