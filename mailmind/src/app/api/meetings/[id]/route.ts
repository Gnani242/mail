import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { Meeting } from "@/lib/types";
import { badRequest, notFound, parseId, readJson, unauthorized } from "@/lib/api";
import { firstError, meetingUpdateSchema } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid meeting id.");

  const parsed = meetingUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest(firstError(parsed.error));

  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM meetings WHERE id = ? AND user_id = ?")
    .get(id, user.id);
  if (!existing) return notFound("That meeting could not be found.");

  db.prepare("UPDATE meetings SET status = ? WHERE id = ? AND user_id = ?").run(
    parsed.data.status,
    id,
    user.id,
  );

  const meeting = db
    .prepare("SELECT * FROM meetings WHERE id = ?")
    .get(id) as unknown as Meeting;

  return NextResponse.json({ meeting: { ...meeting }, message: "Meeting updated." });
}

export async function DELETE(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid meeting id.");

  const result = getDb()
    .prepare("DELETE FROM meetings WHERE id = ? AND user_id = ?")
    .run(id, user.id);

  if (result.changes === 0) return notFound("That meeting could not be found.");
  return NextResponse.json({ ok: true, message: "Meeting deleted." });
}
