import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createCalendarEvent } from "@/lib/calendar";
import { calendarErrorResponse } from "@/lib/calendar-response";
import type { Meeting } from "@/lib/types";
import { badRequest, notFound, parseId, readJson, unauthorized } from "@/lib/api";
import { calendarEventSchema, firstError } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid meeting id.");

  const parsed = calendarEventSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest(firstError(parsed.error));

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM meetings WHERE id = ? AND user_id = ?")
    .get(id, user.id);
  if (!row) return notFound("That meeting could not be found.");

  const meeting = { ...(row as object) } as Meeting;
  if (meeting.google_event_id) {
    return NextResponse.json(
      {
        error: "This meeting is already linked to a Google Calendar event.",
        code: "CALENDAR_EVENT_EXISTS",
        link: meeting.google_event_link,
      },
      { status: 409 },
    );
  }

  try {
    const event = await createCalendarEvent(user.id, meeting);
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE meetings
          SET google_event_id = ?, google_event_link = ?, google_event_created_at = ?
        WHERE id = ? AND user_id = ?`,
    ).run(event.id, event.link, now, id, user.id);

    const updated = db
      .prepare("SELECT * FROM meetings WHERE id = ? AND user_id = ?")
      .get(id, user.id) as unknown as Meeting;

    return NextResponse.json(
      {
        meeting: { ...updated },
        eventId: event.id,
        link: event.link,
        message: "Event created in Google Calendar.",
      },
      { status: 201 },
    );
  } catch (error) {
    return calendarErrorResponse(error);
  }
}
