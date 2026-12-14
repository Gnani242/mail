# MailMind AI — Intelligent Email & Task Assistant

A full-stack productivity workspace that combines a demo/live inbox, local and LLM-assisted email insights, task management, meeting planning, and optional Gmail + Google Calendar integrations.

Built with **Next.js 15 (React 19 + TypeScript)**, server-side API routes, and a persistent **SQLite** database using Node's built-in `node:sqlite`. Authentication, sessions, and all private data are handled entirely on the server.

> **Default state:** no third-party credentials are required. Gmail and Google Calendar show setup instructions and remain genuinely disconnected. AI shows setup guidance and never simulates output. Sample email is clearly labeled until a real Gmail account is synced.

---

## Demo

- URL: the running Arena preview
- Email: `demo@mailmind.app`
- Password: `demo1234`
- Or create a new account — each new user gets an isolated workspace with 8 sample emails, 5 tasks, and 3 meetings.

The demo account is intentionally shared. Do not store real private data in it.

### What is real vs. sample

| Area | Default behavior |
| --- | --- |
| Authentication, sessions, profile | Real, persisted |
| Tasks, meetings, preferences, saved replies | Real, persisted per user |
| Inbox email | Sample data, labeled `Demo data` |
| Gmail sync | Optional; requires Google OAuth credentials |
| Local summaries | Real extractive summaries generated on this server |
| AI summaries/reply drafts | Optional; requires an LLM API key. Never simulated |
| Google Calendar availability/events | Optional; requires Calendar OAuth. Events require explicit confirmation |

---

## Features

| Feature | Details |
| --- | --- |
| Authentication | Email/password signup and login, scrypt password hashing, hashed session tokens, HTTP-only cookies, logout |
| Dashboard | Unread/urgent counts, due tasks, upcoming meetings, recent email |
| Inbox | Search, category/priority/unread filters, read state, full email detail |
| Local insights | Extractive summary, key points, action items, template reply |
| AI insights | OpenAI-compatible summarizer and professional reply drafting with loading and error states |
| Tasks | Create, read details, edit, complete/reopen, delete, search, priority/status filters, due dates |
| Meetings | Month calendar, day agenda, suggested slots, local create/cancel/delete |
| Gmail (optional) | OAuth 2.0 + PKCE, encrypted tokens, 15-message inbox sync, approved replies via Gmail API, disconnect |
| Google Calendar (optional) | OAuth 2.0 + PKCE, free/busy availability, suggested slots, two-step confirmed event creation, disconnect |
| Settings | Profile, digest preference, notifications, integration status, AI status |
| Security | Per-user scoping, Zod validation, parameterized SQL, CSRF mitigation, login throttling, security headers |

**All times are displayed in UTC** and labeled as such.

---

## Architecture

```text
Browser (React 19 / Next.js App Router)
  │  HTTPS + HTTP-only session cookie
  ▼
Next.js server (Node.js 22)
  ├── Server components: dashboard, inbox, tasks, meetings, settings
  ├── Route handlers (/api): auth, CRUD, AI, Gmail, Calendar
  │     ├── session + ownership checks
  │     ├── Zod validation + safe error responses
  │     └── rate limits / body limits / cache-control
  ├── SQLite (node:sqlite, WAL, foreign keys, busy timeout)
  ├── Optional: OpenAI-compatible Chat Completions API
  └── Optional: Google Gmail API + Google Calendar API (server-side OAuth tokens)
```

### Tech stack

- Next.js 15.5 App Router, React 19, TypeScript strict mode
- Tailwind CSS 3 with a custom purple/blue design system
- SQLite file database (`node:sqlite`) with WAL, foreign keys, and startup migrations
- Zod validation on every mutating route
- scrypt password hashing; SHA-256-hashed session tokens
- AES-256-GCM encryption for Google access/refresh tokens
- OpenAI-compatible AI API; Gmail API and Google Calendar API
- Node's built-in test runner for the security/reliability suite
- lucide-react icons

### Why SQLite?

This environment provides the PostgreSQL client but no PostgreSQL server or managed database. SQLite is the supported persistent database here, requires no extra service, and keeps deployment self-contained. Data access is isolated in `src/lib/db.ts` and `src/lib/queries.ts`, making a later Postgres migration a contained change.

---

## Quick start

Requirements: **Node.js 22.5+** (required by `node:sqlite`).

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`.

Production build:

```bash
npm run build
npm run start
```

The production server listens on `0.0.0.0:3000`, which is compatible with Arena's preview/deployment proxy.

---

## Environment variables

The core app requires **no external secrets**. All third-party integrations are optional and fail honestly when unconfigured. See `.env.example`.

| Variable | Required | Purpose / default |
| --- | --- | --- |
| `MAILMIND_DB_PATH` | No | SQLite path. Default `./data/mailmind.db`. Use a persistent volume path in production |
| `APP_BASE_URL` | No | Public app origin for post-OAuth redirects behind proxies (e.g. `https://app.example.com`) |
| `LLM_API_KEY` | For AI | Server-only key for an OpenAI-compatible API |
| `OPENAI_API_KEY` | Alias | Used only if `LLM_API_KEY` is unset |
| `LLM_MODEL` | No | Default `gpt-4o-mini` |
| `LLM_BASE_URL` | No | Default `https://api.openai.com/v1` |
| `GOOGLE_CLIENT_ID` | For Google | OAuth web client ID |
| `GOOGLE_CLIENT_SECRET` | For Google | OAuth web client secret |
| `TOKEN_ENCRYPTION_KEY` | For Google | 32-byte key, base64 or 64-char hex. Generate with `openssl rand -base64 32` |
| `GOOGLE_REDIRECT_URI` | For Gmail | Exact Gmail callback URL |
| `GOOGLE_CALENDAR_REDIRECT_URI` | For Calendar | Exact Calendar callback URL |
| `GOOGLE_AUTH_BASE_URL` / `GOOGLE_TOKEN_BASE_URL` | No | Advanced/testing overrides; leave unset for Google |
| `GMAIL_API_BASE_URL` / `CALENDAR_API_BASE_URL` | No | Advanced/testing overrides; leave unset for Google |

**Never expose server keys with `NEXT_PUBLIC_`.** OAuth and AI credentials are read only in server-only modules.

---

## AI assistant setup (optional)

MailMind uses any OpenAI-compatible Chat Completions endpoint.

```bash
LLM_API_KEY=your_key
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1
```

Behavior:

- Missing key: `503 AI_NOT_CONFIGURED`; the UI shows setup steps and **no AI output is simulated**.
- Per-user rate limit: 8 requests/minute.
- 30-second timeout, strict JSON validation, clamped output.
- Errors map to clear `502`/`504` responses without exposing provider internals.
- Only the selected email's content is sent when you click an AI action.
- Local extractive summaries remain available without a key.

---

## Gmail setup (optional)

1. Create a Google Cloud project and enable the **Gmail API**.
2. Configure the OAuth consent screen (Testing is fine) and add your account as a test user.
3. Create an OAuth **Web application** client.
4. Add the exact redirect URI:
   `https://YOUR_APP_URL/api/integrations/gmail/callback`
5. Set:

```bash
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://YOUR_APP_URL/api/integrations/gmail/callback
TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32)
```

6. Restart, open **Settings → Gmail → Connect Gmail**, approve access, then **Sync inbox**.

Behavior:

- Scopes: `gmail.readonly` and `gmail.send` only.
- Imports up to 15 recent INBOX messages; the first successful sync removes sample email.
- Access tokens refresh automatically. Invalid/revoked refresh tokens are deleted and require reconnect.
- Replies are sent only after the approval checkbox and a server-verified `approved: true`; demo replies remain local.
- Read state is local to MailMind and is not written back to Gmail.
- Disconnect revokes the token at Google and deletes stored credentials. Imported messages remain readable.
- Testing-mode Google refresh tokens expire after 7 days. Production use requires Google OAuth verification.

---

## Google Calendar setup (optional)

Calendar uses the same OAuth client but a separate connection and redirect URI.

1. Enable the **Google Calendar API** in the same project.
2. Add the exact redirect URI:
   `https://YOUR_APP_URL/api/integrations/calendar/callback`
3. Set:

```bash
GOOGLE_CALENDAR_REDIRECT_URI=https://YOUR_APP_URL/api/integrations/calendar/callback
```

4. Restart, open **Settings → Google Calendar → Connect Google Calendar**, then use **Check availability** in Meetings.

Behavior:

- Scopes: `calendar.readonly` and `calendar.events` only.
- Availability uses the FreeBusy API on demand and is combined with MailMind meetings when suggesting slots.
- Creating an event is a two-step flow: save the local meeting, then confirm in a dedicated dialog. The API also requires `approved: true`.
- Events are created on the primary calendar with `sendUpdates=none`; no Google invitations are sent. Attendee names are included only in the description.
- Cancelling or deleting a local meeting does **not** modify or delete the Google event.
- Read-only grants can check availability but cannot create events.

---

## Database

- File: `data/mailmind.db` (override with `MAILMIND_DB_PATH`).
- WAL mode, foreign keys, 5-second busy timeout.
- DB, WAL, and SHM files are restricted to `0600` where supported.
- Schema and demo account are created automatically on first request.
- Sessions are deleted on startup when expired.

Tables: `users`, `sessions`, `emails`, `email_replies`, `tasks`, `meetings`, `integrations`, `oauth_accounts`.

OAuth access and refresh tokens are AES-256-GCM encrypted. Passwords use scrypt. Session tokens are stored only as SHA-256 hashes.

### Reset local data

Stop the server, then:

```bash
rm -f data/mailmind.db data/mailmind.db-shm data/mailmind.db-wal
```

The database is recreated on the next request.

### Backups

Back up the SQLite database file (and WAL if the server is running) or use `sqlite3 data/mailmind.db ".backup backup.db"` when `sqlite3` is available.

---

## API routes

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness + database probe (public, no secrets) |
| POST | `/api/auth/signup` | Create account, seed workspace, start session |
| POST | `/api/auth/login` | Login with throttling |
| POST | `/api/auth/demo` | Start the seeded demo session |
| POST | `/api/auth/logout` | Delete current session |
| GET | `/api/auth/me` | Current user |
| GET | `/api/emails` | Search/filter email (`q`, `category`, `priority`, `unread`) |
| GET/PATCH | `/api/emails/[id]` | Read email / update read state |
| POST | `/api/emails/[id]/summary` | Local summary + template reply |
| POST | `/api/emails/[id]/reply` | Approval-gated reply (local or Gmail) |
| POST | `/api/emails/[id]/ai-summary` | AI insights (optional key) |
| POST | `/api/emails/[id]/ai-reply` | AI reply draft (optional key) |
| GET/POST | `/api/tasks` | Search/list/create tasks |
| GET | `/api/tasks/[id]` | Read a task |
| PATCH/DELETE | `/api/tasks/[id]` | Update/delete a task |
| GET/POST | `/api/meetings` | List/create meetings |
| PATCH/DELETE | `/api/meetings/[id]` | Cancel/update or delete |
| POST | `/api/meetings/[id]/google-event` | Confirmed Google Calendar event creation |
| GET | `/api/integrations/gmail/start` | Gmail OAuth start (PKCE + state) |
| GET | `/api/integrations/gmail/callback` | Gmail OAuth callback |
| POST | `/api/integrations/gmail/sync` | Import recent Gmail messages |
| POST | `/api/integrations/gmail/disconnect` | Revoke and remove Gmail credentials |
| GET | `/api/integrations/calendar/start` | Calendar OAuth start |
| GET | `/api/integrations/calendar/callback` | Calendar OAuth callback |
| GET | `/api/integrations/calendar/availability` | Free/busy availability |
| POST | `/api/integrations/calendar/disconnect` | Revoke and remove Calendar credentials |
| PATCH | `/api/settings` | Update profile/preferences |

All private routes require a session and scope every query by `user_id`. Cross-account access returns `404`.

---

## Tests

```bash
npm test
```

This builds the production app, starts it on a temporary port with an isolated SQLite database, and runs `tests/security.test.mjs` using Node's built-in test runner. The suite currently passes **12/12 tests** and covers:

- public/private redirects, health check, security headers
- signup/login validation, cookie flags, tampered sessions, logout, throttling
- CSRF blocking, request-size limits, API cache-control
- task/meeting/email CRUD persistence and validation
- cross-account authorization for reads, writes, replies, AI, and calendar events
- approval requirements for outgoing replies and Google events
- honest unconfigured AI/Gmail/Calendar responses
- SQL wildcard escaping and injection handling
- database integrity, foreign keys, hashed sessions/passwords, owner-only DB files

Other checks:

```bash
npm run typecheck
npm run lint
npm audit --omit=dev
```

Gmail and Calendar success paths were also exercised against mock Google/OAuth APIs during development (connect, refresh, sync, send, availability, event creation, revocation, errors, read-only grants).

---

## Deployment

### Arena preview

Arena's supported workflow runs a long-lived Node process on `0.0.0.0:3000` behind its HTTPS proxy. The production start script is already configured for this:

```bash
npm ci
npm run build
npm run start
```

The live preview is served by the running process. `.next/` is the production build. No external hosting CLI or provider credential is required or available in this environment.

### Production checklist

1. **Node 22.5+** on the host.
2. Put `data/` (or `MAILMIND_DB_PATH`) on a **persistent volume**. The database is the only durable state.
3. Set `APP_BASE_URL` to the public HTTPS origin if the proxy does not forward host headers.
4. Set Google redirect URIs to the exact public URLs and register them in Google Cloud.
5. Keep `TOKEN_ENCRYPTION_KEY`, Google secrets, and LLM keys in server-side environment variables — never in git or the client bundle.
6. Run `npm run build` and `npm test` before release.
7. Confirm `GET /api/health` returns `{"status":"ok","database":"ok"}`.
8. Terminate TLS at the proxy. Session cookies use `Secure` in production.
9. Run **one app instance** with SQLite. For horizontal scaling, migrate to Postgres and move rate limiting to a shared store.

### Auth redirects

- Login redirects are relative and proxy-safe.
- OAuth post-login redirects prefer `APP_BASE_URL`, then the configured Google redirect origin, then `x-forwarded-host`/`Host`.
- The Google redirect URI registered in Google Cloud must match the environment variable exactly, including scheme and path.
- OAuth uses PKCE, a 10-minute state cookie, and a user-bound state check.

### API/runtime configuration

- `poweredByHeader` disabled; production build uses strict TypeScript.
- Security headers: `nosniff`, strict referrer policy, restricted permissions policy, no-store API caching.
- Cross-site mutations are rejected via `Sec-Fetch-Site`; SameSite=Lax cookies add another layer.
- Mutating API bodies over 1 MB are rejected.
- Login throttling: 5 failures / 15 minutes per email + IP (in-memory).
- AI calls and Google API calls have server-side timeouts.

---

## Security summary

- scrypt password hashing with per-user salts; constant-time comparison.
- 32-byte random session tokens; only SHA-256 hashes are stored.
- HTTP-only, SameSite=Lax, Secure-in-production session cookies.
- Every private query and mutation is scoped to the authenticated user.
- Zod validation on all mutating endpoints; parameterized SQL everywhere.
- OAuth tokens encrypted at rest; never returned to the browser.
- Explicit approval required before sending Gmail replies or creating Google Calendar events.
- No simulated third-party success: unconfigured or failed integrations return clear errors.
- A CSP and clickjacking headers are intentionally omitted because the preview must allow Next.js inline scripts and iframe embedding; add `Content-Security-Policy`/`frame-ancestors` at the production proxy.

---

## Limitations

- SQLite is single-node; `node:sqlite` is an experimental Node API.
- Login throttling and AI rate limits are per-process, not distributed.
- No password reset, email verification, MFA, session-management UI, or account deletion.
- Times are UTC-only.
- Gmail sync imports up to 15 recent inbox messages; it is not a full mailbox mirror.
- Local read/archive changes are not written back to Gmail.
- Calendar availability covers the next 8 days; local cancellation/deletion does not modify Google events.
- AI, Gmail, and Calendar require separate credentials and are optional.
- Demo account is shared and contains sample data only.

---

## Project structure

```text
mailmind/
├─ data/                         # SQLite database (gitignored)
├─ src/
│  ├─ app/
│  │  ├─ (app)/                  # authenticated dashboard, inbox, tasks, meetings, settings
│  │  ├─ api/                    # auth, CRUD, AI, Gmail, Calendar, health
│  │  ├─ login/ signup/
│  │  └─ layout.tsx globals.css
│  ├─ components/                # client forms, inbox, tasks, calendar, integration cards
│  ├─ lib/                       # db, auth, validation, AI, OAuth, crypto, queries
│  └─ middleware.ts              # API CSRF/body-size/cache protections
├─ tests/security.test.mjs       # production HTTP security/reliability suite
├─ .env.example
├─ next.config.ts
└─ tailwind.config.ts
```

---

## Demo walkthrough

1. Open the preview and click **Explore the demo workspace** (or sign in with `demo@mailmind.app` / `demo1234`).
2. Review the dashboard and open the labeled demo inbox.
3. Generate a local summary and try a template reply; approve it to save to the local thread.
4. Create a task with a due date and priority, then refresh to confirm persistence.
5. Open Meetings and plan a meeting; confirm it locally.
6. In Settings, note that Gmail, Google Calendar, and AI are either unconfigured or need credentials — no fake connection is shown.
7. To enable integrations, follow the setup sections above and set server-side environment variables.
