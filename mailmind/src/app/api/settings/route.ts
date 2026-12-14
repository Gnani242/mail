import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { badRequest, readJson, unauthorized } from "@/lib/api";
import { firstError, settingsSchema } from "@/lib/validation";

export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const parsed = settingsSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest(firstError(parsed.error));

  const data = parsed.data;
  const db = getDb();

  db.prepare(
    `UPDATE users
        SET name = ?,
            digest_frequency = ?,
            notify_urgent = ?,
            notify_deadlines = ?
      WHERE id = ?`,
  ).run(
    data.name ?? user.name,
    data.digestFrequency ?? user.digest_frequency,
    data.notifyUrgent === undefined ? user.notify_urgent : data.notifyUrgent ? 1 : 0,
    data.notifyDeadlines === undefined ? user.notify_deadlines : data.notifyDeadlines ? 1 : 0,
    user.id,
  );

  return NextResponse.json({ ok: true, message: "Preferences saved." });
}
