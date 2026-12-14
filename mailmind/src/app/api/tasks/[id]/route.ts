import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getTaskById } from "@/lib/queries";
import type { Task } from "@/lib/types";
import { badRequest, notFound, parseId, readJson, unauthorized } from "@/lib/api";
import { firstError, taskUpdateSchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid task id.");

  const task = getTaskById(user.id, id);
  if (!task) return notFound("That task could not be found.");

  return NextResponse.json({ task });
}

export async function PATCH(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid task id.");

  const parsed = taskUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest(firstError(parsed.error));

  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?")
    .get(id, user.id) as Task | undefined;

  if (!existing) return notFound("That task could not be found.");

  const data = parsed.data;
  const next = {
    title: data.title ?? existing.title,
    description: data.description ?? existing.description,
    due_date: data.dueDate !== undefined ? data.dueDate : existing.due_date,
    priority: data.priority ?? existing.priority,
    status: data.status ?? existing.status,
    updated_at: new Date().toISOString(),
  };

  db.prepare(
    `UPDATE tasks
        SET title = ?, description = ?, due_date = ?, priority = ?, status = ?, updated_at = ?
      WHERE id = ? AND user_id = ?`,
  ).run(
    next.title,
    next.description,
    next.due_date,
    next.priority,
    next.status,
    next.updated_at,
    id,
    user.id,
  );

  const task = db.prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?").get(id, user.id) as unknown as Task;
  return NextResponse.json({ task: { ...task }, message: "Task updated." });
}

export async function DELETE(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid task id.");

  const result = getDb()
    .prepare("DELETE FROM tasks WHERE id = ? AND user_id = ?")
    .run(id, user.id);

  if (result.changes === 0) return notFound("That task could not be found.");
  return NextResponse.json({ ok: true, message: "Task deleted." });
}
