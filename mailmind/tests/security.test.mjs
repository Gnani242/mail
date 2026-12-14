import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BUILD_ID = path.join(ROOT, ".next", "BUILD_ID");

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(baseUrl, child, logs) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited early.\n${logs.join("")}`);
    }
    try {
      const response = await fetch(`${baseUrl}/login`, { redirect: "manual" });
      if (response.status === 200) return;
    } catch {
      // Retry while Next starts.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Server did not start in time.\n${logs.join("")}`);
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

function cookieFrom(headers) {
  const values =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie")]
        : [];
  const session = values.find((value) => value.startsWith("mailmind_session="));
  if (!session) return { cookie: null, raw: values };
  return { cookie: session.split(";")[0], raw: values };
}

test("MailMind security and reliability", async (t) => {
  assert.ok(
    fs.existsSync(BUILD_ID),
    "Missing production build. Run `npm run build` before the test.",
  );

  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mailmind-test-"));
  const dbPath = path.join(tempDir, "test.db");
  const logs = [];
  const env = { ...process.env, NODE_ENV: "production", MAILMIND_DB_PATH: dbPath };
  for (const key of Object.keys(env)) {
    if (
      /^(GOOGLE_|GMAIL_|CALENDAR_|LLM_|OPENAI_|TOKEN_ENCRYPTION_KEY$|APP_BASE_URL$)/.test(
        key,
      )
    ) {
      delete env[key];
    }
  }

  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { cwd: ROOT, env },
  );
  child.stdout.on("data", (chunk) => logs.push(String(chunk)));
  child.stderr.on("data", (chunk) => logs.push(String(chunk)));

  const stamp = Date.now();
  const password = "strong-test-password-123";
  let sessionA = null;
  let sessionB = null;
  let sessionA2 = null;
  let taskA = null;
  let meetingA = null;
  let emailA = null;

  async function request(method, pathname, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.cookie) headers.cookie = options.cookie;
    let body;
    if (options.rawBody !== undefined) {
      body = options.rawBody;
      headers["content-type"] = "application/json";
    } else if (options.body !== undefined) {
      body = JSON.stringify(options.body);
      headers["content-type"] = "application/json";
    }
    const response = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers,
      body,
      redirect: options.redirect ?? "manual",
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // HTML or empty response.
    }
    const cookies = cookieFrom(response.headers);
    return {
      status: response.status,
      headers: response.headers,
      text,
      json,
      setCookie: cookies.raw,
      cookie: cookies.cookie,
    };
  }

  try {
    await waitForServer(baseUrl, child, logs);

    await t.test("public routes, redirects, and security headers", async () => {
      const login = await request("GET", "/login");
      assert.equal(login.status, 200);
      assert.equal(login.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        login.headers.get("referrer-policy"),
        "strict-origin-when-cross-origin",
      );
      assert.match(login.headers.get("permissions-policy") || "", /camera=\(\)/);

      const dashboard = await request("GET", "/dashboard");
      assert.equal(dashboard.status, 307);
      assert.match(dashboard.headers.get("location") || "", /\/login$/);

      const root = await request("GET", "/");
      assert.equal(root.status, 307);
      assert.match(root.headers.get("location") || "", /\/login$/);

      const missing = await request("GET", "/definitely-not-a-page");
      assert.equal(missing.status, 404);

      const health = await request("GET", "/api/health");
      assert.equal(health.status, 200);
      assert.equal(health.json.status, "ok");
      assert.equal(health.json.database, "ok");
      assert.match(health.headers.get("cache-control") || "", /no-store/);

      const anonymous = await request("GET", "/api/tasks");
      assert.equal(anonymous.status, 401);
      assert.equal((await request("POST", "/api/tasks", { body: { title: "x" } })).status, 401);
      assert.equal((await request("PATCH", "/api/emails/1", { body: { isRead: true } })).status, 401);
      assert.equal((await request("POST", "/api/emails/1/reply", { body: { body: "x", approved: false } })).status, 401);
      assert.equal((await request("POST", "/api/emails/1/ai-summary")).status, 401);
      assert.equal((await request("POST", "/api/integrations/gmail/sync")).status, 401);
      assert.equal((await request("GET", "/api/integrations/calendar/availability")).status, 401);
      assert.equal((await request("POST", "/api/meetings/1/google-event", { body: { approved: true } })).status, 401);

      const start = await request("GET", "/api/integrations/gmail/start");
      assert.equal(start.status, 307);
      assert.match(start.headers.get("location") || "", /\/login$/);
    });

    await t.test("signup validation, cookie flags, and account isolation setup", async () => {
      const invalid = await request("POST", "/api/auth/signup", {
        body: { name: "A", email: "not-an-email", password: "short" },
      });
      assert.equal(invalid.status, 400);
      assert.ok(invalid.json?.error);

      const signupA = await request("POST", "/api/auth/signup", {
        body: { name: "Security A", email: `a.${stamp}@example.com`, password },
      });
      assert.equal(signupA.status, 201);
      assert.ok(signupA.cookie);
      const cookieText = signupA.setCookie.join("\n");
      assert.match(cookieText, /HttpOnly/i);
      assert.match(cookieText, /SameSite=lax/i);
      assert.match(cookieText, /Secure/i);
      sessionA = signupA.cookie;

      const duplicate = await request("POST", "/api/auth/signup", {
        body: { name: "Again", email: `a.${stamp}@example.com`, password },
      });
      assert.equal(duplicate.status, 409);

      const me = await request("GET", "/api/auth/me", { cookie: sessionA });
      assert.equal(me.status, 200);
      assert.equal(me.json.user.email, `a.${stamp}@example.com`);

      const signupB = await request("POST", "/api/auth/signup", {
        body: { name: "Security B", email: `b.${stamp}@example.com`, password },
      });
      assert.equal(signupB.status, 201);
      sessionB = signupB.cookie;
    });

    await t.test("login validation, timing-safe failure path, logout, and throttling", async () => {
      const wrong = await request("POST", "/api/auth/login", {
        body: { email: `a.${stamp}@example.com`, password: "wrong-password" },
      });
      assert.equal(wrong.status, 401);
      assert.match(wrong.json?.error || "", /Invalid email or password/);

      const login = await request("POST", "/api/auth/login", {
        body: { email: `a.${stamp}@example.com`, password },
      });
      assert.equal(login.status, 200);
      sessionA2 = login.cookie;

      const tampered = await request("GET", "/api/tasks", {
        cookie: "mailmind_session=definitely-not-a-real-token",
      });
      assert.equal(tampered.status, 401);

      const logout = await request("POST", "/api/auth/logout", { cookie: sessionA2 });
      assert.equal(logout.status, 200);
      const afterLogout = await request("GET", "/api/tasks", { cookie: sessionA2 });
      assert.equal(afterLogout.status, 401);
      const originalStillValid = await request("GET", "/api/tasks", { cookie: sessionA });
      assert.equal(originalStillValid.status, 200);

      const throttledEmail = `throttle.${stamp}@example.com`;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const response = await request("POST", "/api/auth/login", {
          body: { email: throttledEmail, password: "wrong-password" },
        });
        assert.equal(response.status, 401);
      }
      const blocked = await request("POST", "/api/auth/login", {
        body: { email: throttledEmail, password: "wrong-password" },
      });
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get("retry-after")) > 0);
      assert.equal(blocked.json?.code, "LOGIN_RATE_LIMITED");
    });

    await t.test("CSRF guard, request-size guard, and API cache headers", async () => {
      const crossSite = await request("POST", "/api/tasks", {
        cookie: sessionA,
        body: { title: "Cross-site task" },
        headers: { "sec-fetch-site": "cross-site" },
      });
      assert.equal(crossSite.status, 403);

      const sameOrigin = await request("GET", "/api/tasks", {
        cookie: sessionA,
        headers: { "sec-fetch-site": "same-origin" },
      });
      assert.equal(sameOrigin.status, 200);
      assert.match(sameOrigin.headers.get("cache-control") || "", /no-store/);

      const oversized = await request("POST", "/api/tasks", {
        cookie: sessionA,
        rawBody: JSON.stringify({ title: "x".repeat(1_050_000) }),
        headers: { "sec-fetch-site": "same-origin" },
      });
      assert.equal(oversized.status, 413);
    });

    await t.test("task CRUD, validation, filters, and persistence", async () => {
      const list = await request("GET", "/api/tasks", { cookie: sessionA });
      assert.equal(list.status, 200);
      assert.equal(list.json.tasks.length, 5);
      assert.deepEqual(list.json.counts, { all: 5, active: 4, completed: 1 });

      assert.equal((await request("POST", "/api/tasks", { cookie: sessionA, body: { title: "" } })).status, 400);
      assert.equal((await request("POST", "/api/tasks", { cookie: sessionA, body: { title: "Bad", priority: "urgent" } })).status, 400);
      assert.equal((await request("POST", "/api/tasks", { cookie: sessionA, body: { title: "Bad", dueDate: "tomorrow" } })).status, 400);
      assert.equal((await request("GET", "/api/tasks?priority=urgent", { cookie: sessionA })).status, 400);
      assert.equal((await request("GET", `/api/tasks?q=${"x".repeat(101)}`, { cookie: sessionA })).status, 400);

      const created = await request("POST", "/api/tasks", {
        cookie: sessionA,
        body: {
          title: "Security review task",
          description: "Persisted task",
          priority: "high",
          dueDate: "2026-12-30T12:00:00.000Z",
        },
      });
      assert.equal(created.status, 201);
      assert.equal(created.json.task.status, "todo");
      taskA = created.json.task;

      const refreshed = await request("GET", "/api/tasks", { cookie: sessionA });
      assert.ok(refreshed.json.tasks.some((task) => task.id === taskA.id));

      const updated = await request("PATCH", `/api/tasks/${taskA.id}`, {
        cookie: sessionA,
        body: { status: "done", title: "Security review task updated" },
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.json.task.status, "done");
      assert.equal(updated.json.task.title, "Security review task updated");

      const completed = await request("GET", "/api/tasks?status=done&q=Security", { cookie: sessionA });
      assert.ok(completed.json.tasks.some((task) => task.id === taskA.id));

      const crossing = await request("PATCH", `/api/tasks/${taskA.id}`, {
        cookie: sessionB,
        body: { title: "hijacked" },
      });
      assert.equal(crossing.status, 404);
      assert.equal(
        (await request("DELETE", `/api/tasks/${taskA.id}`, { cookie: sessionB })).status,
        404,
      );

      const removed = await request("DELETE", `/api/tasks/${taskA.id}`, { cookie: sessionA });
      assert.equal(removed.status, 200);
      const finalList = await request("GET", "/api/tasks", { cookie: sessionA });
      assert.ok(!finalList.json.tasks.some((task) => task.id === taskA.id));
    });

    await t.test("meeting CRUD, validation, and cross-account isolation", async () => {
      const invalid = await request("POST", "/api/meetings", {
        cookie: sessionA,
        body: {
          title: "Bad time",
          startTime: "2026-12-21T10:00:00.000Z",
          endTime: "2026-12-21T09:00:00.000Z",
        },
      });
      assert.equal(invalid.status, 400);

      const created = await request("POST", "/api/meetings", {
        cookie: sessionA,
        body: {
          title: "Security review meeting",
          description: "Scoped meeting",
          startTime: "2026-12-21T15:00:00.000Z",
          endTime: "2026-12-21T15:30:00.000Z",
          location: "Zoom",
          attendees: "A",
        },
      });
      assert.equal(created.status, 201);
      meetingA = created.json.meeting;
      assert.equal(meetingA.google_event_id, null);

      const crossPatch = await request("PATCH", `/api/meetings/${meetingA.id}`, {
        cookie: sessionB,
        body: { status: "cancelled" },
      });
      assert.equal(crossPatch.status, 404);
      const crossDelete = await request("DELETE", `/api/meetings/${meetingA.id}`, {
        cookie: sessionB,
      });
      assert.equal(crossDelete.status, 404);
      const crossGoogle = await request(
        "POST",
        `/api/meetings/${meetingA.id}/google-event`,
        { cookie: sessionB, body: { approved: true } },
      );
      assert.equal(crossGoogle.status, 404);

      assert.equal(
        (
          await request("POST", `/api/meetings/${meetingA.id}/google-event`, {
            cookie: sessionA,
            body: { approved: false },
          })
        ).status,
        400,
      );
      const notConnected = await request(
        "POST",
        `/api/meetings/${meetingA.id}/google-event`,
        { cookie: sessionA, body: { approved: true } },
      );
      assert.equal(notConnected.status, 409);
      assert.equal(notConnected.json.code, "CALENDAR_NOT_CONNECTED");

      const cancel = await request("PATCH", `/api/meetings/${meetingA.id}`, {
        cookie: sessionA,
        body: { status: "cancelled" },
      });
      assert.equal(cancel.status, 200);
      const list = await request("GET", "/api/meetings", { cookie: sessionA });
      assert.ok(!list.json.meetings.some((meeting) => meeting.id === meetingA.id));

      const disposable = await request("POST", "/api/meetings", {
        cookie: sessionA,
        body: {
          title: "Disposable meeting",
          startTime: "2026-12-22T10:00:00.000Z",
          endTime: "2026-12-22T10:30:00.000Z",
        },
      });
      const removed = await request(
        "DELETE",
        `/api/meetings/${disposable.json.meeting.id}`,
        { cookie: sessionA },
      );
      assert.equal(removed.status, 200);
    });

    await t.test("email read state, scoped access, wildcard escaping, and search injection", async () => {
      const list = await request("GET", "/api/emails", { cookie: sessionA });
      assert.equal(list.status, 200);
      assert.equal(list.json.emails.length, 8);
      emailA = list.json.emails[0];

      const read = await request("PATCH", `/api/emails/${emailA.id}`, {
        cookie: sessionA,
        body: { isRead: true },
      });
      assert.equal(read.status, 200);
      const detail = await request("GET", `/api/emails/${emailA.id}`, { cookie: sessionA });
      assert.equal(detail.json.email.is_read, 1);

      assert.equal(
        (await request("GET", `/api/emails/${emailA.id}`, { cookie: sessionB })).status,
        404,
      );
      assert.equal(
        (
          await request("PATCH", `/api/emails/${emailA.id}`, {
            cookie: sessionB,
            body: { isRead: false },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await request("POST", `/api/emails/${emailA.id}/summary`, {
            cookie: sessionB,
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await request("POST", `/api/emails/${emailA.id}/ai-summary`, {
            cookie: sessionB,
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await request("POST", `/api/emails/${emailA.id}/reply`, {
            cookie: sessionB,
            body: { body: "hijack", approved: true },
          })
        ).status,
        404,
      );

      const wildcard = await request("GET", "/api/emails?q=%25", { cookie: sessionA });
      assert.ok(
        wildcard.json.emails.length > 0 && wildcard.json.emails.length < 8,
        "LIKE wildcard is treated literally instead of matching every email",
      );
      assert.ok(
        wildcard.json.emails.every((email) =>
          `${email.subject}\n${email.body}`.includes("%"),
        ),
        "wildcard search only returns literal-percent matches",
      );
      const underscore = await request("GET", "/api/emails?q=_", { cookie: sessionA });
      assert.equal(underscore.json.emails.length, 0, "underscore is treated literally");
      const injection = await request(
        "GET",
        `/api/emails?q=${encodeURIComponent("' OR 1=1 --")}`,
        { cookie: sessionA },
      );
      assert.equal(injection.json.emails.length, 0);
      const match = await request("GET", "/api/emails?q=roadmap", { cookie: sessionA });
      assert.equal(match.json.emails.length, 1);
    });

    await t.test("reply approval, honest demo delivery, and AI setup errors", async () => {
      const unapproved = await request("POST", `/api/emails/${emailA.id}/reply`, {
        cookie: sessionA,
        body: { body: "Not approved", approved: false },
      });
      assert.equal(unapproved.status, 400);

      const approved = await request("POST", `/api/emails/${emailA.id}/reply`, {
        cookie: sessionA,
        body: { body: "Approved local reply", approved: true },
      });
      assert.equal(approved.status, 201);
      assert.equal(approved.json.delivered, false);
      assert.equal(approved.json.reply.mode, "demo");
      assert.match(approved.json.message, /No real email was sent/i);

      const detail = await request("GET", `/api/emails/${emailA.id}`, { cookie: sessionA });
      assert.ok(detail.json.replies.some((reply) => reply.body === "Approved local reply"));

      const aiSummary = await request("POST", `/api/emails/${emailA.id}/ai-summary`, {
        cookie: sessionA,
      });
      assert.equal(aiSummary.status, 503);
      assert.equal(aiSummary.json.code, "AI_NOT_CONFIGURED");
      assert.equal(aiSummary.json.insights, undefined);

      const aiReply = await request("POST", `/api/emails/${emailA.id}/ai-reply`, {
        cookie: sessionA,
        body: { instructions: "Confirm the deadline" },
      });
      assert.equal(aiReply.status, 503);
      assert.equal(aiReply.json.code, "AI_NOT_CONFIGURED");

      const page = await request("GET", `/inbox/${emailA.id}`, { cookie: sessionA });
      assert.equal(page.status, 200);
      assert.match(page.text, /AI is not configured/);
      assert.doesNotMatch(page.text, /Summarize with AI/);
    });

    await t.test("Gmail and Calendar configuration, permissions, and sensitive actions", async () => {
      const settings = await request("GET", "/settings", { cookie: sessionA });
      assert.equal(settings.status, 200);
      assert.match(settings.text, /Gmail OAuth is not configured/);
      assert.match(settings.text, /Google Calendar OAuth is not configured/);
      assert.match(settings.text, /GOOGLE_CALENDAR_REDIRECT_URI/);

      const gmailStart = await request("GET", "/api/integrations/gmail/start", {
        cookie: sessionA,
      });
      assert.equal(gmailStart.status, 307);
      assert.match(gmailStart.headers.get("location") || "", /gmail=not_configured/);
      const calendarStart = await request("GET", "/api/integrations/calendar/start", {
        cookie: sessionA,
      });
      assert.equal(calendarStart.status, 307);
      assert.match(calendarStart.headers.get("location") || "", /calendar=not_configured/);

      assert.equal(
        (await request("POST", "/api/integrations/gmail/sync", { cookie: sessionA })).status,
        409,
      );
      assert.equal(
        (await request("POST", "/api/integrations/gmail/disconnect", { cookie: sessionA })).status,
        200,
      );
      const availability = await request(
        "GET",
        "/api/integrations/calendar/availability",
        { cookie: sessionA },
      );
      assert.equal(availability.status, 409);
      assert.equal(availability.json.code, "CALENDAR_NOT_CONNECTED");

      const meetingsPage = await request("GET", "/meetings", { cookie: sessionA });
      assert.equal(meetingsPage.status, 200);
      assert.match(meetingsPage.text, /integration is not configured/i);
      assert.doesNotMatch(meetingsPage.text, /Add to Google/);
    });

    await t.test("settings validation and authorization", async () => {
      const invalid = await request("PATCH", "/api/settings", {
        cookie: sessionA,
        body: { digestFrequency: "hourly" },
      });
      assert.equal(invalid.status, 400);

      const updated = await request("PATCH", "/api/settings", {
        cookie: sessionA,
        body: {
          name: "Security A Updated",
          digestFrequency: "daily",
          notifyUrgent: false,
          notifyDeadlines: true,
        },
      });
      assert.equal(updated.status, 200);
      const me = await request("GET", "/api/auth/me", { cookie: sessionA });
      assert.equal(me.json.user.name, "Security A Updated");
      assert.equal(me.json.user.digest_frequency, "daily");

      const other = await request("GET", "/api/auth/me", { cookie: sessionB });
      assert.notEqual(other.json.user.name, "Security A Updated");
    });

    await t.test("malformed input and unknown API handling", async () => {
      const malformed = await request("POST", "/api/tasks", {
        cookie: sessionA,
        rawBody: "{not-json",
      });
      assert.equal(malformed.status, 400);

      const badMeetingId = await request(
        "PATCH",
        "/api/meetings/not-a-number",
        { cookie: sessionA, body: { status: "cancelled" } },
      );
      assert.equal(badMeetingId.status, 404);

      const unknown = await request("GET", "/api/does-not-exist", { cookie: sessionA });
      assert.equal(unknown.status, 404);
    });
  } finally {
    await stopServer(child);

    if (fs.existsSync(dbPath)) {
      const db = new DatabaseSync(dbPath);
      try {
        const integrity = db.prepare("PRAGMA integrity_check").get();
        assert.equal(integrity.integrity_check, "ok", "database integrity check");
        const foreignKeys = db.prepare("PRAGMA foreign_key_check").all();
        assert.equal(foreignKeys.length, 0, "no foreign-key violations");

        const rawSession = sessionB?.split("=")[1];
        assert.ok(rawSession, "session cookie available for hashing check");
        const hashed = createHash("sha256").update(rawSession).digest("hex");
        assert.ok(
          db.prepare("SELECT id FROM sessions WHERE id = ?").get(hashed),
          "session token stored hashed",
        );
        assert.equal(
          db.prepare("SELECT id FROM sessions WHERE id = ?").get(rawSession),
          undefined,
          "raw session token not stored",
        );

        const user = db
          .prepare("SELECT password_hash FROM users WHERE email = ?")
          .get(`a.${stamp}@example.com`);
        assert.ok(user, "test user exists");
        assert.notEqual(user.password_hash, password);
        assert.match(user.password_hash, /^[0-9a-f]{32}:[0-9a-f]{128}$/);

        assert.equal(
          db.prepare("SELECT COUNT(*) AS n FROM oauth_accounts").get().n,
          0,
          "no OAuth tokens in unconfigured test",
        );
        assert.equal(
          db
            .prepare(
              "SELECT COUNT(*) AS n FROM tasks t LEFT JOIN users u ON u.id = t.user_id WHERE u.id IS NULL",
            )
            .get().n,
          0,
          "no orphan tasks",
        );

        for (const suffix of ["", "-wal", "-shm"]) {
          const target = `${dbPath}${suffix}`;
          if (!fs.existsSync(target)) continue;
          const mode = fs.statSync(target).mode & 0o777;
          assert.equal(mode, 0o600, `${path.basename(target)} is owner-only`);
        }
        t.diagnostic(
          "Database verified: integrity ok, sessions hashed, DB files are owner-only",
        );
      } finally {
        db.close();
      }
    }

    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
