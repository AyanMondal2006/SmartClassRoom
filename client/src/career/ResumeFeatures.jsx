import { ClipboardCheck, Target, TextSearch } from "lucide-react";

const features = [
  {
    icon: ClipboardCheck,
    title: "Readiness score",
    detail:
      "See which checks you passed and what to fix, from missing contact details to an end date that comes before a start date.",
  },
  {
    icon: Target,
    title: "Job skill match",
    detail:
      "Compare your resume with a job listing to see which required skills you’ve mentioned and which ones are missing.",
  },
  {
    icon: TextSearch,
    title: "Bullet point feedback",
    detail:
      "Check for long or repeated entries. Compare suggested wording with your original bullet before accepting a change.",
  },
];

export default function ResumeFeatures() {
  return (
    <section className="nx-section" id="resume-check" aria-labelledby="resume-heading">
      <div className="nx-section-head">
        <span className="nx-kicker">Resume analysis</span>
        <h2 id="resume-heading">See what to improve before you apply</h2>
      </div>
      <div className="nx-bento">
        {features.map(({ icon: Icon, title, detail }) => (
          <article key={title} className="nx-card">
            <div>
              <span className="nx-card-tag" aria-hidden="true">
                <Icon size={24} />
              </span>
              <h3>{title}</h3>
              <p>{detail}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
