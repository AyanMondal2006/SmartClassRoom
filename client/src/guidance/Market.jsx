import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, Briefcase, Newspaper } from "lucide-react";
import {
  Badge,
  Button,
  DataState,
  Empty,
  ErrorBox,
  Panel,
} from "../components/ui";
import { api, useApi } from "../lib/api";
import { useAction } from "../workspace/common";
export const displayDate = (s) =>
  s
    ? new Date(s).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
function Opening({ job, featured = false }) {
  return (
    <article className={"market-item" + (featured ? " featured" : "")}>
      <div className="guide-row">
        <span className="guide-kicker">{job.publisher}</span>
        <Badge>
          {job.kind === "internship" ? "Internship" : "Entry-level job"}
        </Badge>
      </div>
      <a href={job.url} target="_blank" rel="noopener noreferrer">
        {job.title}
        <ExternalLink size={14} />
      </a>
      <small>
        {job.location || "Location on employer page"} ·{" "}
        {job.publishedAt
          ? "Published " + displayDate(job.publishedAt)
          : "First seen " + displayDate(job.firstSeenAt)}
      </small>
    </article>
  );
}
export default function Market({ profile, catalog, openingId }) {
  const market = useApi("/guidance/market"),
    opening = useApi(
      openingId ? "/guidance/openings/" + encodeURIComponent(openingId) : null,
    );
  const [filter, setFilter] = useState(""),
    [refreshNote, setRefreshNote] = useState("");
  const action = useAction();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) market.reload();
    }, 60000);
    return () => clearInterval(timer);
  }, [market.reload]);
  const data = market.data;
  const filterByTopic = (row) => !filter || row.topics.includes(filter);
  return (
    <DataState resource={market}>
      {data && (
        <div className="guide-section">
          <div className="guide-row">
            <label className="guide-inline">
              Show topic{" "}
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All my topics</option>
                {profile.interests.map((id) => (
                  <option key={id} value={id}>
                    {catalog.tracks[id].title}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              icon={RefreshCw}
              loading={market.loading || action.busy}
              onClick={() =>
                action.run(async () => {
                  const { data } = await api.post("/guidance/market/refresh");
                  setRefreshNote(data.message);
                  market.reload();
                })
              }
            >
              Refresh sources
            </Button>
          </div>
          {action.feedback}
          {refreshNote && <p role="status">{refreshNote}</p>}
          <p className="guide-muted">
            {data.enabled
              ? "The server checks sources every " +
                (data.minutes % 60 === 0
                  ? data.minutes / 60 + " hours"
                  : data.minutes + " minutes") +
                "."
              : "Scheduled refresh is turned off on this server."}{" "}
            {profile.alerts
              ? "New matching openings go to your in-app notifications."
              : "You can enable opening alerts in your learning profile."}
          </p>
          {openingId && (
            <Panel title="Opening from your notification">
              {opening.error ? (
                <ErrorBox message={opening.error} />
              ) : opening.data ? (
                <Opening job={opening.data.item} featured />
              ) : (
                <p>Loading opening…</p>
              )}
            </Panel>
          )}
          <div className="guide-columns">
            <Panel
              title="Internships & entry-level jobs"
              subtitle={
                "Employer listings matching your topics · " +
                (profile.region || "All locations")
              }
            >
              {data.jobs.filter(filterByTopic).length ? (
                data.jobs
                  .filter(filterByTopic)
                  .map((job) => <Opening job={job} key={job._id} />)
              ) : (
                <Empty
                  title="No current matches"
                  description="Try another location or topic in your learning profile, or check again after the next refresh."
                />
              )}
            </Panel>
            <Panel
              title="Market & research news"
              subtitle="Headlines matched to your selected topics"
            >
              {data.news.filter(filterByTopic).length ? (
                data.news.filter(filterByTopic).map((n) => (
                  <article className="market-item" key={n._id}>
                    <span className="guide-kicker">{n.publisher}</span>
                    <a target="_blank" rel="noopener noreferrer" href={n.url}>
                      {n.title}
                      <ExternalLink size={14} />
                    </a>
                    <small>Published {displayDate(n.publishedAt)}</small>
                  </article>
                ))
              ) : (
                <Empty
                  title="No recent headlines for these topics"
                  description="Recent publisher headlines will appear here after a successful refresh."
                />
              )}
            </Panel>
          </div>
          {data.portals?.length > 0 && (
            <Panel
              title="Indian career portals"
              subtitle="Browse additional opportunities directly on these government portals. Automatic alerts cover the employer boards listed below."
            >
              <div className="portal-links">
                {data.portals.map((portal) => (
                  <a
                    key={portal.url}
                    className="guide-link"
                    href={portal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {portal.label}
                    <ExternalLink size={15} />
                  </a>
                ))}
              </div>
            </Panel>
          )}
          <details className="feed-details">
            <summary>Sources and last successful refresh</summary>
            {data.sources.map((s) => (
              <div key={s.key}>
                {s.type === "news" ? (
                  <Newspaper size={16} />
                ) : (
                  <Briefcase size={16} />
                )}
                <strong>{s.label}</strong>
                <span>
                  {s.status === "unavailable"
                    ? "Latest check failed"
                    : s.status === "pending"
                      ? "Waiting for first check"
                      : "Available"}
                  {s.successAt &&
                    " · " + new Date(s.successAt).toLocaleString()}
                </span>
              </div>
            ))}
          </details>
        </div>
      )}
    </DataState>
  );
}
