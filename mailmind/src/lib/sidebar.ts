import "server-only";
import { getDb } from "./db";

export function getSidebarCounts(userId: number) {
  const db = getDb();
  const unread = (
    db
      .prepare("SELECT COUNT(*) AS n FROM emails WHERE user_id = ? AND is_read = 0")
      .get(userId) as { n: number }
  ).n;
  const tasks = (
    db
      .prepare("SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'todo'")
      .get(userId) as { n: number }
  ).n;
  return { unread, tasks };
}
