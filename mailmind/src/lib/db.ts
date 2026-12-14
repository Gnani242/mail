import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "./password";
import { seedWorkspace } from "./seed";

const globalForDb = globalThis as unknown as { mailmindDb?: DatabaseSync };

function databasePath() {
  const configured = process.env.MAILMIND_DB_PATH;
  const file = configured
    ? path.resolve(configured)
    : path.join(process.cwd(), "data", "mailmind.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

function createDatabase(): DatabaseSync {
  const file = databasePath();
  const db = new DatabaseSync(file);
  for (const target of [file, `${file}-wal`, `${file}-shm`]) {
    try {
      fs.chmodSync(target, 0o600);
    } catch {
      // Best effort on platforms/file systems that do not support chmod.
    }
  }
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());
  seedDemoAccount(db);
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      digest_frequency TEXT NOT NULL DEFAULT 'weekly',
      notify_urgent INTEGER NOT NULL DEFAULT 1,
      notify_deadlines INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emails (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      preview TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Work',
      priority TEXT NOT NULL DEFAULT 'medium',
      received_at TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 1,
      summary TEXT
    );

    CREATE TABLE IF NOT EXISTS email_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email_id INTEGER NOT NULL REFERENCES emails(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'demo',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      due_date TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      attendees TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS integrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'disconnected',
      connected_at TEXT,
      UNIQUE(user_id, provider)
    );

    CREATE TABLE IF NOT EXISTS oauth_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      account_email TEXT NOT NULL,
      scopes TEXT NOT NULL,
      encrypted_refresh_token TEXT,
      encrypted_access_token TEXT NOT NULL,
      access_token_expires_at TEXT NOT NULL,
      token_type TEXT NOT NULL DEFAULT 'Bearer',
      last_synced_at TEXT,
      connected_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, provider)
    );

    CREATE INDEX IF NOT EXISTS idx_emails_user ON emails(user_id, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_meetings_user ON meetings(user_id, start_time);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_oauth_accounts_user ON oauth_accounts(user_id, provider);
  `);

  ensureColumn(db, "emails", "external_id", "TEXT");
  ensureColumn(db, "emails", "external_thread_id", "TEXT");
  ensureColumn(db, "meetings", "google_event_id", "TEXT");
  ensureColumn(db, "meetings", "google_event_link", "TEXT");
  ensureColumn(db, "meetings", "google_event_created_at", "TEXT");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_emails_external ON emails(user_id, external_id) WHERE external_id IS NOT NULL;",
  );
}

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string,
) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function seedDemoAccount(db: DatabaseSync) {
  const existing = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get("demo@mailmind.app") as { id: number } | undefined;
  if (existing) return;

  const now = new Date().toISOString();
  const info = db
    .prepare(
      "INSERT INTO users (name, email, password_hash, digest_frequency, notify_urgent, notify_deadlines, created_at) VALUES (?, ?, ?, 'daily', 1, 1, ?)",
    )
    .run("Demo User", "demo@mailmind.app", hashPassword("demo1234"), now);

  seedWorkspace(db, Number(info.lastInsertRowid));
}

export function getDb(): DatabaseSync {
  if (!globalForDb.mailmindDb) {
    globalForDb.mailmindDb = createDatabase();
  }
  return globalForDb.mailmindDb;
}
