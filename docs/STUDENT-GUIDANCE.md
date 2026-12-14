# Student guidance

## Architecture and ownership

Students complete their learning profile when they first enter a protected page. Returning students who filled out the earlier questionnaire start with their previous answers. They can edit their preferences under **My roadmap** or **Profile**. The planner combines these preferences, recorded checkpoints and upcoming assignments into a rolling seven-day schedule.

| MongoDB model | Records and indexes |
| --- | --- |
| GuidanceProfile | One per student. Stores field, year, goal, topics, starting skills, availability, region, opening types and alert opt-in time. Unique student index. |
| StudyProgress | One per student and curriculum task. Records checkpoint outcome, attempt count, note, optional project link and completion time. Unique compound index on student and task. |
| StudySession | Study minutes with a campus date and milestone key. Unique student and request ID for idempotent saves. Indexed by student and task for time totals. |
| CareerItem | A publisher headline or employer opening. Unique source and external ID. Indexed for active, recent topic matches. |
| FeedState | One per source with last attempt, last successful sync and status. A separate leased record coordinates refreshes across API processes. |
| Notification | A career alert has a unique key per student and opening. Ordinary classroom notifications use the existing schema. |

| Location | Responsibility |
| --- | --- |
| `server/src/guidance/` | Curriculum, validation, plan generation, source adapters, scheduled refreshes and authenticated API routes |
| `server/src/models/Guidance.js` | Guidance profile, progress, cached opportunities and feed status |
| `client/src/guidance/` | Student intake, roadmap, weekly plan, checkpoint notebook, courses and career updates |

The curriculum and study planner run locally without an AI or YouTube API key. Employer boards and publisher RSS feeds are public, server-side reads. The app opens original course, article and application pages at the source.

## First sign-in

1. Sign in as a student. Choose your field, branch, current year and goal. Select the workspace you want to focus on, your learning preferences and any hobbies you want to use in practice activities. Complete setup to continue to the page you opened.
2. Select one to three interests. The suggested order follows your branch. Tick the individual skills you have already practised.
3. Set a weekly time budget, study days, location, types of opening and whether to receive in-app alerts.
4. Open **My roadmap**. The overview page now shows the next scheduled activity and the number of milestones passed. **Edit learning profile** changes the plan at any time.

For a first-year electronics student, **Digital logic & chip design** starts with a multiplexer truth table, moves into a Verilog simulation and ends with a self-checking testbench. A student can study embedded programming alongside it, or choose a different direction. The eight tracks also cover software development, data analysis and SQL, power and energy, mechanical modelling, civil structures, and product design. Each has three skill checkpoints.

## How the planner adapts

| Student action or signal | Effect on the plan |
| --- | --- |
| Choose study days and hours | The next seven calendar days use the campus timezone. The planner splits the budget across the selected days. Year-one skill blocks last up to 30 minutes. Later years use blocks of up to 45 minutes. |
| Mark a specific skill as familiar | That exercise gets half its usual time estimate. The student can demonstrate the skill at its checkpoint. |
| Log actual study minutes | The private study log reduces the remaining estimate and today's available time. A short checkpoint stays on the plan until the student passes it. Retrying the same save records time once. |
| Request practice or miss a checkpoint | The skill moves to the front of the study queue and receives 25 extra estimated minutes. A hint explains what to practise. |
| Pass a checkpoint with a work note | The next milestone unlocks. The plan drops the completed exercise. Notes and optional HTTPS project links remain in the notebook, including when interests change. |
| Have an upcoming unsubmitted assignment | Up to 35% of the seven-day budget can be reserved for class deadlines. The plan flags work that could not fit. |
| Receive a published assignment result below 65% | When a block of at least 20 minutes is available, 15 minutes are used to revisit a missed question. The planner considers the student's recent results from currently enrolled courses. |
| Choose a career goal | The plan reserves a short activity for career exploration, foundations, a portfolio, internship preparation or first-job preparation when time permits. |

The progress indicator counts passed checkpoints in the student's current topics. The notebook stores the latest note per milestone and an attempt count. It does not grade the student's underlying project. Only the signed-in student can access their personal guidance profile, logged time and notebook.

## Courses, sectors and current openings

**Courses & careers** contains direct YouTube courses or lectures from NPTEL and freeCodeCamp, with selected full NPTEL syllabi. Each topic includes a sector, example roles, skills and a source for career context. Indian programmes and U.S. occupational profiles are labelled by geography.

The refresh worker fetches publisher headlines from MIT Engineering, Google India and the U.S. Energy Information Administration. The **News & openings** tab shows publisher dates and links to the original sources. Each source has its own refresh status. [MIT News RSS](https://news.mit.edu/rss) · [Google India](https://blog.google/intl/en-in/) · [EIA feeds](https://www.eia.gov/tools/rssfeeds/)

The worker also reads the public employer boards for Canonical, Graphcore, Cloudflare, Lunar Energy and DLR Group. Internship, graduate, trainee and other explicitly entry-level titles are matched by topic and location. Leaving location blank shows all matching locations. Choosing India also matches common Indian city names. Employers handle applications on their own sites. [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html)

## Configuration and alert timing

The following optional values belong in `server/.env`. The defaults work with the existing Atlas, JWT and QR settings. No career-feed or YouTube API key is required.

```dotenv
CAREER_FEEDS_ENABLED=true
CAREER_REFRESH_MINUTES=60
CAREER_JOB_BOARDS=canonical,graphcore,cloudflare,lunarenergy,dlrgroup
```

The API checks feeds on startup when a refresh is due and hourly by default. The interval accepts 15–1,440 minutes. A MongoDB lease coordinates multiple API processes. Keep at least one Node process running for scheduled refreshes. A sleeping or stopped host catches up on its next run. The worker runs independently of a student's browser.

Alerts appear inside SmartClassroom after the student opts in. An employer's publication date determines whether a posting is new. For undated postings, detection starts after the first successful employer inventory. On restart, the worker considers new active matches from the previous seven days and records each student–opening pair once. Clearing the checkbox stops new alerts. Entries that disappear from a successful employer snapshot are retired. An upstream outage preserves the last successful snapshot for up to 48 hours. News is also limited to publication in the past 45 days. Freshness and coverage depend on the configured publishers and employer boards.

The logged-in student's notification bell refreshes approximately every two minutes while the page is visible. The careers tab refreshes its stored listings approximately every minute.

For a student looking in India, the market page also links to two government portals for independent searching. Automatic opening alerts cover the configured employer boards. [AICTE National Internship Portal](https://internship.aicte-india.org/internships) · [National Career Service](https://www.ncs.gov.in/)
