import "server-only";
import { getDb } from "./db";
import type { Email, EmailReply, Meeting, Task } from "./types";

function clean<T>(row: unknown): T {
  return { ...(row as object) } as T;
}

export interface EmailFilters {
  q?: string;
  category?: string;
  priority?: string;
  unreadOnly?: boolean;
}

export function listEmails(userId: number, filters: EmailFilters = {}): Email[] {
  const where: string[] = ["user_id = ?"];
  const params: Array<string | number> = [userId];

  const q = filters.q?.trim().slice(0, 100).toLowerCase();
  if (q) {
    where.push(
      "(lower(subject) LIKE ? ESCAPE '\\' OR lower(sender_name) LIKE ? ESCAPE '\\' OR lower(sender_email) LIKE ? ESCAPE '\\' OR lower(body) LIKE ? ESCAPE '\\')",
    );
    const like = `%${q.replace(/[%_\\]/g, (match) => `\\${match}`)}%`;
    params.push(like, like, like, like);
  }
  if (filters.category && filters.category !== "all") {
    where.push("category = ?");
    params.push(filters.category);
  }
  if (filters.priority && filters.priority !== "all") {
    where.push("priority = ?");
    params.push(filters.priority);
  }
  if (filters.unreadOnly) {
    where.push("is_read = 0");
  }

  const rows = getDb()
    .prepare(
      `SELECT * FROM emails WHERE ${where.join(" AND ")}
       ORDER BY received_at DESC`,
    )
    .all(...params);

  return rows.map((row) => clean<Email>(row));
}

export function getEmailById(userId: number, id: number): Email | null {
  const row = getDb()
    .prepare("SELECT * FROM emails WHERE id = ? AND user_id = ?")
    .get(id, userId);
  return row ? clean<Email>(row) : null;
}

export function getRepliesForEmail(userId: number, emailId: number): EmailReply[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM email_replies WHERE email_id = ? AND user_id = ? ORDER BY created_at ASC",
    )
    .all(emailId, userId);
  return rows.map((row) => clean<EmailReply>(row));
}

export function listTasks(userId: number, filters: TaskFilters = {}): Task[] {
  const where: string[] = ["user_id = ?"];
  const params: Array<string | number> = [userId];

  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (match) => `\\${match}`)}%`;
    where.push("(lower(title) LIKE ? ESCAPE '\\' OR lower(description) LIKE ? ESCAPE '\\')");
    params.push(like, like);
  }
  if (filters.priority) {
    where.push("priority = ?");
    params.push(filters.priority);
  }
  if (filters.status) {
    where.push("status = ?");
    params.push(filters.status);
  }

  const rows = getDb()
    .prepare(
      `SELECT * FROM tasks WHERE ${where.join(" AND ")}
       ORDER BY CASE status WHEN 'todo' THEN 0 ELSE 1 END ASC,
                CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC,
                due_date IS NULL ASC, due_date ASC, created_at DESC`,
    )
    .all(...params);
  return rows.map((row) => clean<Task>(row));
}

export interface TaskFilters {
  q?: string;
  priority?: "low" | "medium" | "high";
  status?: "todo" | "done";
}

export interface TaskCounts {
  all: number;
  active: number;
  completed: number;
}

export function getTaskCounts(userId: number): TaskCounts {
  const row = getDb()
    .prepare(
      `SELECT COUNT(*) AS all_count,
              COALESCE(SUM(CASE WHEN status = 'todo' THEN 1 ELSE 0 END), 0) AS active_count,
              COALESCE(SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END), 0) AS completed_count
         FROM tasks WHERE user_id = ?`,
    )
    .get(userId) as {
    all_count: number;
    active_count: number;
    completed_count: number;
  };

  return {
    all: row.all_count,
    active: row.active_count,
    completed: row.completed_count,
  };
}

export function getTaskById(userId: number, id: number): Task | null {
  const row = getDb()
    .prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?")
    .get(id, userId);
  return row ? clean<Task>(row) : null;
}

export function listMeetings(userId: number): Meeting[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM meetings WHERE user_id = ? AND status = 'scheduled'
       ORDER BY start_time ASC`,
    )
    .all(userId);
  return rows.map((row) => clean<Meeting>(row));
}

export interface DashboardData {
  stats: {
    unreadEmails: number;
    totalEmails: number;
    urgentEmails: number;
    openTasks: number;
    tasksDueToday: number;
    meetingsToday: number;
  };
  urgentEmails: Email[];
  recentEmails: Email[];
  upcomingMeetings: Meeting[];
  dueTasks: Task[];
}

export function getDashboardData(userId: number): DashboardData {
  const db = getDb();

  const count = (sql: string, ...params: Array<string | number>) =>
    (db.prepare(sql).get(...params) as { n: number }).n;

  const stats = {
    unreadEmails: count(
      "SELECT COUNT(*) AS n FROM emails WHERE user_id = ? AND is_read = 0",
      userId,
    ),
    totalEmails: count(
      "SELECT COUNT(*) AS n FROM emails WHERE user_id = ?",
      userId,
    ),
    urgentEmails: count(
      "SELECT COUNT(*) AS n FROM emails WHERE user_id = ? AND priority = 'high' AND is_read = 0",
      userId,
    ),
    openTasks: count(
      "SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'todo'",
      userId,
    ),
    tasksDueToday: count(
      `SELECT COUNT(*) AS n FROM tasks
       WHERE user_id = ? AND status = 'todo' AND due_date IS NOT NULL
         AND date(due_date) <= date('now')`,
      userId,
    ),
    meetingsToday: count(
      `SELECT COUNT(*) AS n FROM meetings
       WHERE user_id = ? AND status = 'scheduled' AND date(start_time) = date('now')`,
      userId,
    ),
  };

  const urgentEmails = db
    .prepare(
      `SELECT * FROM emails
       WHERE user_id = ? AND priority = 'high' AND is_read = 0
       ORDER BY received_at DESC LIMIT 4`,
    )
    .all(userId)
    .map((row) => clean<Email>(row));

  const recentEmails = db
    .prepare(
      "SELECT * FROM emails WHERE user_id = ? ORDER BY received_at DESC LIMIT 5",
    )
    .all(userId)
    .map((row) => clean<Email>(row));

  const upcomingMeetings = db
    .prepare(
      `SELECT * FROM meetings
       WHERE user_id = ? AND status = 'scheduled' AND start_time >= ?
       ORDER BY start_time ASC LIMIT 4`,
    )
    .all(userId, new Date().toISOString())
    .map((row) => clean<Meeting>(row));

  const dueTasks = db
    .prepare(
      `SELECT * FROM tasks
       WHERE user_id = ? AND status = 'todo'
       ORDER BY due_date IS NULL ASC, due_date ASC,
                CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC
       LIMIT 5`,
    )
    .all(userId)
    .map((row) => clean<Task>(row));

  return { stats, urgentEmails, recentEmails, upcomingMeetings, dueTasks };
}
