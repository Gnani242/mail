import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getTaskCounts, listTasks } from "@/lib/queries";
import type { Task } from "@/lib/types";
import { badRequest, readJson, unauthorized } from "@/lib/api";
import { firstError, taskCreateSchema, taskQuerySchema } from "@/lib/validation";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { searchParams } = new URL(request.url);
  const parsed = taskQuerySchema.safeParse({
    q: searchParams.get("q") || undefined,
    priority: searchParams.get("priority") || undefined,
    status: searchParams.get("status") || undefined,
  });

  if (!parsed.success) return badRequest(firstError(parsed.error));

  return NextResponse.json({
    tasks: listTasks(user.id, parsed.data),
    counts: getTaskCounts(user.id),
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const parsed = taskCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest(firstError(parsed.error));

  const { title, description, dueDate, priority } = parsed.data;
  const now = new Date().toISOString();
  const db = getDb();

  const result = db
    .prepare(
      `INSERT INTO tasks (user_id, title, description, due_date, priority, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'todo', ?, ?)`,
    )
    .run(user.id, title, description, dueDate ?? null, priority, now, now);

  const task = db
    .prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?")
    .get(Number(result.lastInsertRowid), user.id) as unknown as Task;

  return NextResponse.json({ task: { ...task }, message: "Task created." }, { status: 201 });
}
