# Deployment

## Recommended: one Node service, same origin

The supplied Dockerfile installs Node 24 and Chromium and serves the compiled client and API on one origin. The Render Blueprint uses that image. The deployment operator supplies the Atlas URI, exact origin, and independent service secrets. [Environment example](../server/.env.example)

### Career worker and provider setup

- A MongoDB replica set is required for revision, application and feed transactions. Run `npm run db:indexes` for the target database. By default the API runs the document worker. For a separate persistent service, set `CAREER_SEPARATE_WORKER=true` on the API and run `npm run career:worker` in the same image with the same database and Chromium settings. The API process runs the scheduled employer feed.
- `REDIS_URL` enables BullMQ dispatch. Without it the worker claims persisted jobs directly from MongoDB. Both paths store the authorized result and expiry in MongoDB. Chromium must run as an unprivileged user with its host sandbox supported. Set `CHROME_PATH` if discovery cannot find the executable.
- Greenhouse boards and any configured Lever boards run on the feed schedule. Licensed Adzuna and optional YouTube metadata checks require their own accounts. Server-only GitHub credentials can add public API capacity. Verify each source's last successful time and its fallback after a disconnect.
- Set `AI_ENABLED` and server-side credentials to enable the career AI provider. Enable embeddings separately with `AI_EMBEDDINGS_ENABLED`. For Atlas retrieval, create a vector search index on the `careervectors` collection, give it the name in `CAREER_VECTOR_INDEX`, and keep its dimensions in sync with `AI_EMBEDDING_DIMENSIONS`. The default definition uses 512 dimensions. [Atlas index definition](career-vector-index.json)
- Open Settings as an admin to inspect worker counts, oldest queued work, observed completion latency and feed freshness. Check a stopped worker, an expired download and a provider fault in staging. Production deployment, restore and rollback require the target environment's own evidence.
- The optional public search control appears when the configured OpenAI provider is enabled and `CAREER_WEB_SEARCH_ENABLED=true`. Configure `CAREER_MONTHLY_WEB_SEARCH_LIMIT` to bound paid tool use. The admin dashboard reports provider token usage and conservative budget reservations separately. Reconcile actual charges against the provider account.

### Local restore rehearsal

With MongoDB Database Tools installed, run `node scripts/career-restore-check.mjs` from the repository root. An optional first argument gives the tools' bin directory. The check starts a disposable replica set, creates two students and private revisions, takes a real gzip archive and restores it into a fresh database. It checks authorization, indexes and the legacy-format compatibility path. It never loads the deployment's database URI. Record a separate restore from the hosting provider's backup before inviting pilot users. [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/installation/)

### Hosting setup

Build the Vite app, then let Express serve `client/dist` along with `/api`. This avoids cross-site cookie restrictions and is the simplest deployment.

1. Push this repository to your Git provider. Keep `.env`, local storage, logs and demo runtime data out of Git.
2. Create an empty production Atlas database and an application database user. Allow only your backend host's outbound IP ranges or private endpoint.
3. Deploy to a host that supports a persistent **Node.js 24.x process and MongoDB network connections** (for example a Node web service, container or VM).
4. Build: `npm ci --include=dev && npm run build`. Start: `npm start`. Health check: `/api/health`.
5. Set production environment values below. `render.yaml` provides a Blueprint template; platform account setup, secret entry and deployment are not performed in this delivery.
6. From a secure shell with the same production database configuration, run `npm run db:indexes` and `npm run create-admin`. Create the initial admin once; do not run the demo seed against production. Remove bootstrap password variables afterward.
7. Complete the smoke checklist below before admitting college users.

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | Host-injected port, or 4000 |
| `CAMPUS_TIMEZONE` | College IANA timezone, default `Asia/Kolkata` |
| `MONGODB_URI` | Atlas URI for the production database |
| `JWT_SECRET`, `QR_SECRET` | Two separate cryptographically random secrets, >=32 characters |
| `CLIENT_ORIGINS` | Exact frontend HTTPS origin(s), comma-separated, no trailing slash, no wildcard |
| `APP_URL` | Canonical frontend HTTPS URL, no trailing slash |
| `COOKIE_SECURE` | `true` (also forced in production) |
| `COOKIE_SAME_SITE` | `lax` for same-origin/same-site hosting |
| `TRUST_PROXY` | Exact trusted proxy hop count; normally 1 behind one managed reverse proxy |
| `STORAGE_DRIVER` | `cloudinary` (required in production) |
| `CLOUDINARY_*` | Private server-side product environment credentials |
| `SMTP_*` | Verified sender and SMTP credentials |
| `DEV_EMAIL_OUTBOX` | `false` (ignored in production regardless) |
| `AI_ENABLED` | `false`, or `true` after configuring provider credentials |
| `OPENAI_API_KEY`, `AI_MODEL` | Optional AI provider key and supported model |

Do not set `VITE_API_URL` for same-origin hosting. Never put backend secrets in frontend environment values.

### Docker

The multi-stage Dockerfile builds the frontend and creates a Node runtime with production dependencies. It runs as the unprivileged `node` user. Provide environment values at runtime rather than embedding them in the image.

```powershell
docker build -t smartclassroom .
docker run --rm --env-file server/.env -p 4000:4000 smartclassroom
```

The `.env` used here must contain production HTTPS origins, Atlas and Cloudinary configuration. Serve it behind a TLS reverse proxy; direct HTTP cannot use production secure cookies. Keep secrets out of image layers and your shell history. Index/admin commands can be executed once from a secure deployment shell using the same application source and environment.

## Separate React and Express hosting

Frontend settings:

- Repository root: root of this monorepo.
- Install: `npm ci --include=dev`.
- Build: `npm run build`.
- Publish directory: `client/dist`.
- Build environment: `VITE_API_URL=https://api.example.edu` (do not append `/api`).
- Rewrite application routes to `index.html`. Root `vercel.json` and `client/public/_redirects` cover common static providers; point the provider at the appropriate configuration.

Backend settings:

- Build/install: `npm ci --omit=dev` if serving only the API, or full install/build for the combined application.
- Start: `npm start`.
- `CLIENT_ORIGINS=https://classroom.example.edu`.
- `APP_URL=https://classroom.example.edu`.
- Use exact CORS origins and `withCredentials` (already configured in Axios).
- Same-site subdomains over HTTPS can use `SameSite=Lax`. If frontend and API use unrelated sites, set `COOKIE_SAME_SITE=none` and keep secure cookies enabled. Some browsers still block third-party cookies; prefer a same-origin reverse proxy or related custom domains instead.
- Set `TRUST_PROXY` according to the actual host topology. An incorrect value can break or weaken per-IP rate limiting.

Mongoose needs a normal MongoDB connection. A static-only host does not run Express. This code is not a Cloudflare Worker application; do not deploy only the frontend and claim the database service is live.

## File and email services

Cloudinary uploads are private raw assets. Verify a student can download their submission, the assigned teacher can review it, and another student receives 403. The proxy fetches downloads server-side with a 60-second signed URL. Cloudinary account restrictions on PDF/TXT delivery must be validated with your actual product environment.

SMTP password-reset delivery must be tested end-to-end, including sender verification, TLS, spam placement and valid reset links. Production does not expose reset tokens or use the development mail outbox.

## Verification before launch

- Run `npm test` against the local test replica set, or use a dedicated `TEST_MONGODB_URI`.
- Run `npm run build` and review `npm audit --omit=dev`.
- Check `/api/health` returns 200 and the frontend loads over HTTPS.
- Create admin → teacher/student → department/room → class → enrollment.
- Try a duplicate enrollment, conflicting timetable slot and unauthorized teacher action; expect errors.
- Mark and close attendance, scan QR, rotate QR, retry a used QR; verify persistence and rejection behavior.
- Submit an attachment, grade as draft, publish it, and sign in as another student to verify privacy.
- Restart the Node service and confirm Atlas records remain.
- Test real Cloudinary upload/download, SMTP password reset and optional AI requests.
- Review phone layout, keyboard navigation, browser zoom and dark mode with real data.

## Operating limits and follow-up hardening

This implementation uses a single-campus authorization model, bounded lists and one attendance session per course/date. It is not a multi-tenant institution platform. Rate limits use a process-local store: use one application instance or configure a shared rate-limit store/gateway before scaling horizontally. Add managed backups, retention rules, monitoring, audit logging, malware scanning, accessible contrast review and performance/load tests appropriate to your deployment. Concurrent scheduling/enrollment operations share a MongoDB transaction guard; this prioritizes correctness over maximum scheduling write throughput.

The Node service runs a MongoDB-coordinated career feed refresh. Keep a process running for timely in-app opening alerts. Allow outbound HTTPS to the configured Greenhouse and publisher endpoints. Set `CAREER_FEEDS_ENABLED=false` to turn off polling. See the [guidance configuration](STUDENT-GUIDANCE.md). Email is used only for a requested password reset after you configure SMTP. AI is disabled by default; enable it only after reviewing the course-note disclosure and testing with your provider account.
