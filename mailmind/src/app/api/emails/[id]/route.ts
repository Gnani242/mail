import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getRepliesForEmail } from "@/lib/queries";
import { getDb } from "@/lib/db";
import type { Email } from "@/lib/types";
import { badRequest, notFound, parseId, readJson, unauthorized } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid email id.");

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM emails WHERE id = ? AND user_id = ?")
    .get(id, user.id);

  if (!row) return notFound("That email could not be found.");

  return NextResponse.json({
    email: { ...(row as object) } as Email,
    replies: getRepliesForEmail(user.id, id),
  });
}

export async function PATCH(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid email id.");

  const payload = (await readJson(request)) as { isRead?: unknown } | null;
  if (!payload || typeof payload.isRead !== "boolean") {
    return badRequest("Provide isRead as true or false.");
  }

  const result = getDb()
    .prepare("UPDATE emails SET is_read = ? WHERE id = ? AND user_id = ?")
    .run(payload.isRead ? 1 : 0, id, user.id);

  if (result.changes === 0) return notFound("That email could not be found.");
  return NextResponse.json({ ok: true, isRead: payload.isRead });
}
