import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listMeetings } from "@/lib/queries";
import type { Meeting } from "@/lib/types";
import { badRequest, readJson, unauthorized } from "@/lib/api";
import { firstError, meetingCreateSchema } from "@/lib/validation";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  return NextResponse.json({ meetings: listMeetings(user.id) });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const parsed = meetingCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return badRequest(firstError(parsed.error), parsed.error.flatten().fieldErrors as Record<string, string>);
  }

  const { title, description, startTime, endTime, location, attendees } = parsed.data;
  const now = new Date().toISOString();
  const db = getDb();

  const result = db
    .prepare(
      `INSERT INTO meetings
         (user_id, title, description, start_time, end_time, location, attendees, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
    )
    .run(user.id, title, description, startTime, endTime, location, attendees, now);

  const meeting = db
    .prepare("SELECT * FROM meetings WHERE id = ?")
    .get(Number(result.lastInsertRowid)) as unknown as Meeting;

  return NextResponse.json(
    {
      meeting: { ...meeting },
      message: "Meeting saved to your MailMind calendar. No external calendar event was created.",
    },
    { status: 201 },
  );
}
