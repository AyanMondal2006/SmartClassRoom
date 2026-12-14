# SmartClassroom

A college MERN application for attendance, timetables, assignments, grading and student career guidance. Student, teacher and admin accounts have separate workspaces.

## Career acceleration workspace

Open **My resumes → Upload & analyze** to check a text-based PDF (up to 10 pages), DOCX or TXT file up to 5 MB, or paste up to 32,000 characters. The analyzer processes the document in memory and shows an estimated ATS score. The score combines the 80-point general readiness checks with education (5), skills (5) and measurable results (10). Optional job keywords are compared separately. Enter a name and choose **Save resume** to open the saved document in the editor, or use **Edit and improve resume** to verify the extracted fields first. Saving keeps an editable version. Check unassigned lines and the preview before exporting a new PDF.

**Recent activity** lists the latest 30 analyses, imports and exports within 24 hours. The history checkbox is on by default for signed-in students. Turn it off before analysis to skip storing extracted text and results. You can remove individual tasks. Saved resumes stay in **Saved resumes** until you delete them. Click a name to open the editor, or the score to inspect pending and passed checks.

For personalized suggestions, open **Gemini resume review** below the score or in the editor’s Document readiness panel. Review the extracted text for private information and optionally paste a job description. **Send to Gemini for review** sends only those fields to Google. Feedback includes bullet rewrites, grammar edits, technical skills to develop, career steps and, when supplied, a comparison against the job description. Check the suggestions before applying them manually. The latest review stays with the temporary analysis when history is on. Saving the unchanged analysis carries its review into the editor. Reviews requested on a saved resume are linked to its content. After editing the content, request a fresh review. The job description field is not stored separately, though feedback may reference its contents.

Set `AI_ENABLED=true` and `GEMINI_API_KEY` in `server/.env`. You can select the same model used by the mentor with `GEMINI_MODEL`. Restart the API after configuration changes. Reviews count toward the career AI allowance. The local score and keyword comparison work independently.

Students can import and correct a resume, save revisions, download a private A4 PDF, compare it with an employer posting and tailor a separate copy. Leave `CAREER_JOB_BOARDS` blank to use the five default Greenhouse boards. The Job board searches cached employer listings by role, company, description and skill. Use the bookmark on a card to return to it in **Saved jobs**. **Optimize** opens the selected resume for tailoring to that exact posting. The match ring shows the proportion of listed skills supported by your resume. See the [desktop preview](docs/job-board.png) and [phone preview](docs/job-board-mobile.png) with sample listings.

The workspace also includes GitHub and LinkedIn audits, a job application tracker, four-week learning plans and reviewed resume excerpts for community discussions.

## Personalised student roadmap

Sign in as a student to choose a field, branch, year, skills, interests, goal, study days and weekly hours. **My roadmap** creates a rolling study plan, makes time for upcoming classwork and adapts when a student logs time or attempts a checkpoint. It includes topic-matched YouTube courses, career sectors, a private project notebook, current publisher headlines and optional in-app alerts for new internships and entry-level jobs.

To upgrade an existing local copy, stop the server and extract this release into a new directory. Copy your existing `server/.env` and `client/.env` into the corresponding folders. Keep the same Atlas connection string and signing secrets. From the directory containing the root `package.json`, run:

```powershell
npm ci
npm run db:indexes
npm run dev
```

Existing accounts work immediately. The first student visit opens the learning profile. Existing campus databases can skip seeding. The guidance module needs no new API keys. [API reference](docs/API.md)

### Student workspace

The first visit asks about goals, preferred activities, skills, target roles, hobbies and study availability. Existing students see their earlier answers when they complete the expanded profile. The overview uses the selected priority for its first shortcut. Session length shapes the timetable, and hobbies provide examples for practice. Open **Profile** to edit your bio, upload a photo or revisit the questionnaire.

- **My resumes**, **Job board**, **Community** and **Career intelligence** open the career workspace. Import PDF, DOCX or TXT, correct the extracted facts, and export a chosen revision. Job and profile reviews show the evidence that contributed to their estimates.
- **Study mentor** saves conversations, accepts notes, summarizes videos and turns reviewed syllabus topics into timetable tasks. **English coach** gives feedback on each reply and supports dictation in compatible browsers.
- **Learning library** lists lessons, tracks external courses using manually logged progress and saves coding-platform links. **Goals & tasks** links practice to the timetable. **Community** supports student posts, likes and replies.

Gemini supports direct public YouTube analysis, and image reading requires a vision-capable provider. Typed topics, transcript excerpts, curated lessons and local practice tools work without provider credentials. LinkedIn reviews accept pasted sections or a user-provided document. GitHub audits report which public repositories and evidence they inspected. Optional credentials belong in the server environment. [Server environment example](server/.env.example)

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, React Router, Axios, Lucide React |
| Visualizations | Recharts; CSV report exports |
| Backend | Node.js, Express 5, Zod validation, centralized errors |
| Database | MongoDB Atlas, Mongoose, ObjectId relationships, indexes, transactions |
| Security | bcrypt, signed JWTs in HttpOnly cookies, CSRF tokens, Helmet, explicit CORS allowlist, request limits |
| Attachments | Multer, content/signature validation, private Cloudinary assets; local development driver |
| Optional AI | Server-side Groq or OpenAI chat with optional course notes |
| Tests | Node test runner, Supertest, real MongoDB replica-set integration tests, Vitest, Testing Library |

## Start on Windows (PowerShell)

Install **Node.js 24.x**. The 22.x line also works from version 22.13. Extract the project ZIP, open PowerShell in the `smartclassroom` directory, and run:

```powershell
npm ci
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
if (!(Test-Path client/.env)) { Copy-Item client/.env.example client/.env }
notepad server/.env
```

Set `MONGODB_URI` to the Atlas connection string for your database. Set **two different random secrets** for `JWT_SECRET` and `QR_SECRET`. Generate each secret separately:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

The environment templates intentionally contain blank values. For local development you can use the following settings.

```dotenv
NODE_ENV=development
PORT=4000
CAMPUS_TIMEZONE=Asia/Kolkata
CLIENT_ORIGINS=http://localhost:5173
APP_URL=http://localhost:5173
COOKIE_SECURE=false
COOKIE_SAME_SITE=lax
STORAGE_DRIVER=local
DEV_EMAIL_OUTBOX=true
AI_ENABLED=false
```

There are no embedded Atlas credentials. Never put secrets in `client/.env` or any variable starting with `VITE_`.

### Option A: start with realistic demo data

Use a **new, empty Atlas database**, for example `smartclassroom_demo`. Set `DEMO_PASSWORD` in `server/.env` to a strong password with at least 12 characters. Then:

```powershell
npm run db:indexes
npm run seed
npm run dev
```

Open **http://localhost:5173**. Express runs at http://localhost:4000 and Vite proxies `/api` to it.

| Role | Demo email | Password |
| --- | --- | --- |
| Admin | `admin@smartclassroom.demo` | Your `DEMO_PASSWORD` value |
| Teacher | `teacher@smartclassroom.demo` | Your `DEMO_PASSWORD` value |
| Student | `student@smartclassroom.demo` | Your `DEMO_PASSWORD` value |

The seed creates 3 departments, 3 rooms, 3 faculty members, 12 students, 4 classes, enrollments, weekly schedules, 10 days of attendance, assignments, submitted work, published grades, course notes, and announcements. Names and academic records are illustrative. Seeding **refuses a nonempty database** and never drops existing data. Use another empty database if you want a fresh demo.

### Option B: start a real campus with an empty database

Use a separate empty database, and **do not run the demo seed**. Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `server/.env`, then:

```powershell
npm run db:indexes
npm run create-admin
npm run dev
```

Remove `ADMIN_PASSWORD` from the environment after bootstrap. The CLI refuses to promote an existing email and is the only bootstrap path to an admin account. Public signup creates students only. Admins create teacher/student accounts in People; users can change their password in Settings.

### No-Atlas disposable demo

For a temporary demo using a real local MongoDB process:

```powershell
npm ci
npm run build
npm run demo
```

Open **http://localhost:4000** and use the demo emails above with `ClassroomDemo2026!`. This command ignores `MONGODB_URI`, creates an isolated replica set and seeds it. Data is discarded when the process stops. It is **only a local demonstration**, never a production persistence option. Its first run downloads a MongoDB binary; your machine must permit native MongoDB processes.

## MongoDB Atlas connection

1. Create an Atlas cluster and a **database user**, distinct from your Atlas account. Give the application access only to its application database.
2. Add your development machine’s public IP under Network Access. For deployment, add your backend host’s outbound IP ranges. Prefer specific addresses/private networking rather than a blanket public allowlist.
3. Choose **Connect → Drivers → Node.js** and copy the Atlas-provided `mongodb+srv://` connection string.
4. Substitute the database username and URL-encoded password. Include your database name before the query string:

   ```dotenv
   MONGODB_URI=mongodb+srv://USERNAME:ENCODED_PASSWORD@CLUSTER.mongodb.net/smartclassroom?retryWrites=true&w=majority
   ```

5. Run `npm run db:indexes` before the first production start. It creates required unique/compound indexes without dropping other indexes. Duplicate existing data must be resolved before unique indexes can be built.
6. Start the server and check `GET /api/health`. It returns `200 {"status":"ok"}` only when Mongoose is connected. Startup fails if a database connection cannot be established.

Transactions require a replica set. Atlas supports the required replica-set behavior; a standalone local `mongod` is insufficient. See [official Atlas connection documentation](https://www.mongodb.com/docs/atlas/driver-connection/).

## Walk through the main workflow

Use separate browser profiles or log out between roles; one browser cookie jar holds one role session at a time.

1. **Admin:** create a department under Departments, a classroom under Classrooms, and a teacher and students under People. Create a class in Courses, choose its instructor, and use **Class roster → Enroll** to add students. Add times under Timetable. Scheduling detects conflicts involving the room, teacher, class, enrolled students, teacher availability, and room capacity. Changing an instructor requires removing existing timetable slots and rescheduling them.
2. **Teacher:** open Attendance, choose **Take attendance**, select the class and date, and mark each student. Save before closing the session; closing marks unrecorded students absent. For QR attendance, open the session and choose Generate QR. Codes expire after 60 seconds; a new code invalidates the previous one. Create an assignment with a future deadline. Open Learning materials to share notes/files.
3. **Student:** sign in, view attendance and timetable, open an assignment, enter an answer and/or attach a file, and submit before its deadline. A submission can be replaced until the deadline, unless an instructor has already graded it. Scan a teacher’s QR using the phone’s camera or paste the code into QR check-in. The phone must be able to reach the application’s URL; `localhost` on a phone refers to the phone itself.
4. **Teacher:** open the assignment, review a student’s work, download its attachment, enter a score/feedback, and choose whether to publish. Draft grades remain invisible to students.
5. **Student:** published grades appear under Results & grades, with a notification. Refresh or sign back in to verify that data was persisted in your configured database.

## Application behavior

- A **class** is a course offering identified by code, term, and section. Physical classrooms are booked through Timetable.
- Attendance supports one session per course/calendar date. Session rosters are snapshots. Present and late count as attended; excused records are excluded from the denominator. Multiple separate lectures for the same course on the same date are not modeled in this version.
- Timetable entries repeat weekly within inclusive effective dates. Start/end times are campus wall-clock times; configure all college users around a consistent campus timezone. Assignment deadlines are ISO timestamps, displayed in each browser’s local time. Attendance date validation uses `CAMPUS_TIMEZONE` (default `Asia/Kolkata`); the server supplies the current campus date to the attendance form.
- Users are deactivated instead of deleted. Courses are archived instead of deleted. Academic records are retained. Archiving removes schedule slots and closes open attendance sessions, marking unrecorded roster entries absent. Removing enrollment removes the student’s ongoing access to that course while retaining historical records for administrators.
- Existing submissions prevent assignment deletion. Submitted work is locked when graded, including a private draft grade. Maximum assignment points cannot be reduced below an existing score.
- Learning material attachments and submissions are private. No public storage folder or permanent public Cloudinary URL is exposed.
- Supported uploads: PDF, PNG, JPEG and UTF-8 TXT, up to 10 MiB. This implementation validates file type/signature, not malware; add scanning before accepting arbitrary public uploads at scale.
- Notifications are persisted in MongoDB and refreshed when pages load. This version does not use WebSockets, push notifications or email assignment alerts.
- Lists are designed for a single-college starter deployment. Attendance history is capped at 10,000 records and the latest 500 sessions; messages at 200. Add paginated historical reporting before using it for a large campus or long retention period. CSV exports reflect the loaded authorized data.
- JWT sessions expire after 2 hours. Password changes/resets and deactivation revoke existing sessions. Tokens are never stored in browser localStorage; only the color theme is stored there.

## Password reset email

Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. Use `SMTP_PORT=465` for implicit TLS or `587` for normal STARTTLS. Ensure the sender is verified with your email provider and `APP_URL` points to the frontend.

In development only, `DEV_EMAIL_OUTBOX=true` writes email JSON files to `server/storage/mail/`; open one locally to retrieve the reset link. The files are never served by Express, are ignored by Git, and are not included in the delivery. Production ignores this outbox and requires SMTP for email resets. Reset tokens are hashed in MongoDB, expire after 15 minutes, and can be used once.

## Cloudinary uploads

Create a Cloudinary product environment and configure:

```dotenv
STORAGE_DRIVER=cloudinary
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
```

Uploads use the server SDK with `resource_type=raw` and `type=private`. The API checks course membership or submission ownership, obtains a short-lived signed download URL, and proxies the file as an attachment. Verify private raw PDF/TXT delivery with your Cloudinary account before deployment. Account delivery restrictions can apply. See [Cloudinary media access control](https://cloudinary.com/documentation/control_access_to_media).

## Optional study assistant

For Groq, set these values in `server/.env` and restart with `npm run dev`. The launcher waits for the API and database before starting Vite.

```dotenv
AI_ENABLED=true
AI_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=openai/gpt-oss-20b
OPENAI_API_KEY=your-groq-key
```

For OpenAI, use `AI_BASE_URL=https://api.openai.com/v1`, an OpenAI key and an available model such as `gpt-4.1-mini`. Leave embeddings and web search disabled with Groq.

**Study assistant** saves conversations per account. All courses opens general chat without sending course records. Selecting a course starts a new thread and includes up to 8,500 characters of authorized text notes. The model receives your question, response style and excerpts from up to five previous exchanges. The history panel lists the latest 100 chats. Start a new chat after 100 exchanges.

**My study mentor** uses recent practice and profile information for chat. Paste subjects to preview a routine on your study days. Use the optional AI outline to split broad subjects into topics. Saving creates tasks. Completed tasks contribute their scheduled minutes on the completion day. Edit the minutes to match the time you spent and avoid logging the same session twice.

**Learning library** opens a YouTube lesson from **My roadmap → Courses & careers** or a topic search. Set `YOUTUBE_API_KEY` for YouTube Data API v3 in `server/.env` and restart the API. Search returns up to 20 videos per page. Language and difficulty are search preferences. The server reuses pages for 24 hours and limits new YouTube searches across the app to 100 per Pacific day. The counter measures this app's requests. Google may enforce a different remaining allowance. Roadmap picks and saved lessons remain available when search is unavailable.

The player saves your position in **Watch history**. Removing a history entry clears its progress and completion while keeping any bookmark. **Plan study sessions** opens a prefilled syllabus. Saved timetable tasks link back to the lesson. **Log time** lets you confirm actual study minutes and includes your latest quiz score, if available. Avoid logging minutes twice if you also complete a timed task.

**Video summary** accepts public YouTube links or pasted transcripts. Without Gemini the server requests captions from YouTube. If captions are blocked or missing, paste a transcript. Long transcripts over 18,000 characters use excerpts distributed across the lecture. A configured Gemini key takes priority in mentor tools and enables direct public YouTube analysis and syllabus photo input. The YouTube Data API key is only for video discovery. Generate a summary before asking about video details. The mentor uses the lesson title and available notes, and stores the conversation in mentor history. Quizzes require a configured AI provider and use the summary. Quiz answers and notes are temporary on the lesson page.

## Tests and build

```powershell
npm run test:unit
npm run test:integration
npm test
npm run build
```

`test:unit` runs backend unit/HTTP-security tests and React component/formatting tests. `test:integration` starts an isolated real MongoDB replica set and exercises registration boundaries, administration, duplicate enrollment, concurrent timetable conflicts, attendance privacy, QR replay protection, submissions, private downloads, draft/published grades, announcement scopes, password resets, and analytics.

If your environment cannot launch MongoDB, use a **dedicated test Atlas cluster/user**, never a production credential:

```powershell
$env:TEST_MONGODB_URI = "mongodb+srv://TEST_USER:TEST_PASSWORD@TEST_CLUSTER.mongodb.net/?retryWrites=true&w=majority"
npm run test:integration
Remove-Item Env:TEST_MONGODB_URI
```

The test creates a uniquely named `smartclassroom_test_<random>` database and deletes only that generated database afterward. The test account needs privileges to create and drop that test database. No tests use `MONGODB_URI`. `.github/workflows/ci.yml` runs the complete suite and production build on Ubuntu; this CI workflow has not been run remotely as part of this delivery.

## Production deployment

`render.yaml`, `Dockerfile`, Vercel SPA rewrites and Netlify redirects are included.

For a same-origin production build, Express serves `client/dist`:

```powershell
npm ci --include=dev
npm run build
npm run db:indexes
npm start
```

Set `NODE_ENV=production`, HTTPS `CLIENT_ORIGINS` and `APP_URL`, distinct production JWT/QR secrets, Cloudinary credentials and SMTP first. Use `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax`. Put the Node server behind an HTTPS proxy and set `TRUST_PROXY` to the exact number of trusted proxy hops, normally `1` for a managed host with one proxy. Never expose your `.env` files or seed production with shared demo credentials.

## Project map

```text
smartclassroom/
  client/
    src/
      components/       shell, dialogs, forms, tables, shared states
      context/          authentication, theme, toast notifications
      lib/              Axios, CSRF, queries, formatting and downloads
      pages/            all admin, teacher and student routes
    public/             favicon and SPA hosting redirects
    .env.example
  server/
    src/
      config/           environment validation and database lifecycle
      guidance/         student profile, planner, career feeds and protected API
      models/           campus models, guidance, career feeds and transaction guard
      middleware/       authentication, permissions, CSRF, uploads, errors
      controllers/      REST request orchestration
      routes/           endpoint definitions
      services/         authorization, scheduling, storage, attendance, AI, email
      validation/       request schemas
      scripts/          indexes, demo seed, admin bootstrap
    tests/              unit, HTTP and MongoDB integration tests
    .env.example
  docs/
    ARCHITECTURE.md
    API.md
    SmartClassroom.postman_collection.json
    DEPLOYMENT.md
    VERIFICATION.md
    STUDENT-GUIDANCE.md
  scripts/              cross-platform launchers
  .github/workflows/ci.yml
  Dockerfile
  render.yaml
  package.json
  package-lock.json
```

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Server exits about a secret | Configure distinct JWT and QR secrets, at least 32 characters |
| Atlas timeout | Database user/password, URL encoding, database name, host outbound IP allowlist |
| Transaction error | Use Atlas or a local replica set; standalone MongoDB is insufficient |
| Browser cannot sign in | API reachability, exact CORS origin, cookie settings, HTTPS, consistent hostname |
| Invalid security token | Refresh or sign in again; preserve cookie jar and CSRF header in Postman |
| Duplicate record error | Check unique email, profile identifiers, enrollment, attendance date/session, and indexes |
| Timetable conflict | Check room, teacher, student enrollments, effective dates, and teacher availability |
| Upload or download fails | Supported file signature/size, Cloudinary credentials and private raw delivery policy |
| Reset email missing | SMTP credentials/sender, APP_URL, junk folder; dev outbox only exists locally |
| AI unavailable | Enable module, configure valid API key/model, verify provider network access |
| `mongod` says Operation not permitted | Run tests on a host that permits MongoDB, or use TEST_MONGODB_URI |
