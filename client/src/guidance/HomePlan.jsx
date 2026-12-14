import { Link } from "react-router-dom";
import { Compass, ArrowRight } from "lucide-react";
import { shortDate } from "./format";
import { focusAreas } from "./PersonalPreferences";
export function HomePlan({ data }) {
  const { profile, plan } = data,
    next = plan.week.flatMap((d) =>
      d.blocks.map((b) => ({ ...b, date: d.date })),
    )[0];
  const focus =
    focusAreas.find(([name]) => name === profile.priority) || focusAreas[0];
  const practice =
    {
      "Video lessons": "Watch a lesson",
      Projects: "Try a project",
      Reading: "Read the exercise",
      Discussion: "Discuss with your mentor",
    }[profile.learningStyle] || "Try a project";
  return (
    <>
      <section className="home-plan">
        <div>
          <span className="guide-kicker">
            <Compass size={15} /> MY ROADMAP · YEAR {profile.year}
          </span>
          <h2>{next ? next.title : "Choose your next topic"}</h2>
          <p>
            {next
              ? shortDate(next.date) + " · " + next.minutes + " minutes"
              : "You have completed all selected milestones."}{" "}
            · {plan.field}
          </p>
          <Link to="/guidance">
            Open my study plan <ArrowRight size={16} />
          </Link>
        </div>
        <div className="home-progress">
          <strong>
            {plan.completed}
            <small> / {plan.total}</small>
          </strong>
          <span>milestones passed</span>
          <progress
            aria-label="Milestones passed"
            value={plan.completed}
            max={plan.total}
          />
        </div>
      </section>
      <div className="home-actions">
        <Link to={focus[2]}>
          <small>YOUR PRIORITY</small>
          <strong>{focus[3]}</strong>
          <span>{profile.aspiration || plan.goal}</span>
        </Link>
        <Link
          to={
            profile.learningStyle === "Video lessons"
              ? "/learning"
              : profile.learningStyle === "Discussion"
                ? "/mentor"
                : "/guidance?tab=roadmap"
          }
        >
          <small>{profile.learningStyle || "PRACTICE"}</small>
          <strong>{practice}</strong>
          <span>{plan.roadmaps[0]?.title}</span>
        </Link>
        <Link to="/mentor?tab=video">
          <small>MENTOR TOOL</small>
          <strong>Summarize a video</strong>
          <span>Review a lecture’s key ideas</span>
        </Link>
      </div>
    </>
  );
}
