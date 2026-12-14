import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { disconnectCalendar } from "@/lib/calendar";
import { calendarErrorResponse } from "@/lib/calendar-response";
import { unauthorized } from "@/lib/api";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    await disconnectCalendar(user.id);
    return NextResponse.json({ ok: true, message: "Google Calendar disconnected." });
  } catch (error) {
    return calendarErrorResponse(error);
  }
}
