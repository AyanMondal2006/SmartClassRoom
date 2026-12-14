# Verification

The current career roadmap audit includes the Windows baseline, the extended regression suite, real PDF/browser checks, a database restore and the provider gates. The following November 24 entry documents the earlier release. [Career roadmap audit and evidence](CAREER-ROADMAP-AUDIT.md)

Verified on 24 November 2026, India time. The production frontend build passed. The 55 automated tests passed on Linux using Node.js 24.22.3, npm 11.19.1 and a local MongoDB 7.0.24 replica set.

| Check | Result | Coverage |
| --- | --- | --- |
| Backend unit and HTTP tests | 27 passed | Existing role, date, file, QR and HTTP protections. Guidance input validation, skills, workload limits, checkpoint feedback, deadline handling, time logs, RSS parsing, provider errors and regional job matching. |
| MongoDB/Express integration tests | 17 passed | Real MongoDB indexes, transactions, concurrent writes, role boundaries and private records. Includes onboarding, checkpoint retries, study sessions, source failure and closure, opt-in notifications, duplicate prevention and course-specific deadlines/grades. |
| React tests | 11 passed | Existing form, error, retry and display helpers plus multi-step guidance intake, correct skill payloads, retained preferences after an error and opt-in behaviour. |
| Vite production build | Passed | Compiled the integrated frontend and included the generated assets in the ZIP. |
| Production dependency audit | Passed | `npm audit --omit=dev` returned zero known advisories at verification time. |
| Postman collection | 69 requests | Six student guidance requests accompany the academic and authentication API examples. |

## Browser and feed checks

An automated Chromium session signed into the seeded demo against the running API and database. It completed ECE onboarding, selected embedded systems and chip design, logged study minutes, failed and retried a checkpoint, passed it, and reopened the saved note and project link. It opened recommended courses and sector information, checked the market tab, reloaded the study plan and visited the personalised classroom overview. The checks covered a desktop viewport of 1440 × 980, a phone viewport of 390 × 844, dark mode and horizontal overflow on the phone roadmap.

The live worker reached MIT News, Google India, the U.S. Energy Information Administration and all five default employer boards. Each produced a successful source state. The particular India/embedded-internship profile used in the browser run had no matching opening at that moment. Separate repeatable integration tests exercised notification creation with provider fixtures, withdrawal of a posting, outage handling and duplicate suppression. Source availability and the number of matches vary over time.

## What to verify with your deployment

- Atlas credentials, IP access rules, persistence across redeployments and performance at the college's expected scale.
- Authenticated Cloudinary delivery, SMTP password resets, optional AI credentials and provider billing with your own accounts.
- Your hosting provider, production domains, HTTPS cookie settings and Windows installation on a physical Windows machine. The supplied PowerShell commands are documented for local setup.
- Phone layouts outside the tested viewport, assistive technology and campus accessibility requirements.

## Reproduce the checks

```powershell
npm ci
npm run build
npm test
```

The normal integration command starts a disposable real MongoDB replica set. The first run downloads MongoDB. To run against a separate test Atlas deployment, set `TEST_MONGODB_URI` and run `npm run test:integration`. The suite uses a randomly named test database and drops that generated database when it finishes. [Installation and demo instructions](../README.md) · [Guidance behaviour and sources](STUDENT-GUIDANCE.md)

## Operating limits

There is one college workspace per deployment and one attendance session per course and date. The optional study assistant uses authorized text notes. In-app opening alerts depend on an active API process, the configured employer boards and successful polling. The disposable demo discards its records when stopped. Use the Atlas configuration for ongoing college data.
