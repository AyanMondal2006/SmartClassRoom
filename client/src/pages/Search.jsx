import { useSearchParams, Link } from "react-router-dom";
import { BookOpen, FileText, FolderOpen, ArrowUpRight } from "lucide-react";
import { useApi } from "../lib/api";
import { matches } from "../lib/format";
import { PageHeader, Panel, Empty, DataState, Badge } from "../components/ui";
export default function Search() {
  const [params] = useSearchParams(),
    q = params.get("q") || "",
    courses = useApi("/courses"),
    assignments = useApi("/assignments"),
    materials = useApi("/materials");
  const groups = [
    ["Courses", courses, "courses", "/courses", BookOpen],
    ["Assignments", assignments, "assignments", "/assignments", FileText],
    ["Learning materials", materials, "materials", "/materials", FolderOpen],
  ];
  return (
    <>
      <PageHeader
        title="Find your next step."
        description={
          q
            ? `Search results for “${q}”`
            : "Use the search box to find courses, assignments, and materials."
        }
      />
      {groups.map(([title, r, key, url, Icon]) => (
        <Panel title={title} key={key}>
          <DataState resource={r}>
            {(r.data?.[key] || [])
              .filter((x) =>
                matches(q, x.title, x.code, x.description, x.course?.title),
              )
              .map((x) => (
                <Link
                  to={key === "assignments" ? `${url}?open=${x._id}` : url}
                  className="search-result"
                  key={x._id}
                >
                  <div className="icon-box violet">
                    <Icon size={20} />
                  </div>
                  <div className="grow">
                    <h3>{x.title}</h3>
                    <small>{x.code || x.course?.title}</small>
                  </div>
                  <ArrowUpRight size={18} />
                </Link>
              ))}
            {!(r.data?.[key] || []).some((x) =>
              matches(q, x.title, x.code, x.description, x.course?.title),
            ) && (
              <Empty
                title="No matching results"
                description="Try a different search term."
              />
            )}
          </DataState>
        </Panel>
      ))}
    </>
  );
}
