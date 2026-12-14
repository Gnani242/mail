import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getCalendarAvailability,
  getCalendarConnection,
} from "@/lib/calendar";
import { calendarErrorResponse } from "@/lib/calendar-response";
import { unauthorized } from "@/lib/api";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { searchParams } = new URL(request.url);
  const days = Number(searchParams.get("days") ?? "7");

  try {
    const availability = await getCalendarAvailability(user.id, days);
    return NextResponse.json({
      availability,
      connection: getCalendarConnection(user.id),
    });
  } catch (error) {
    return calendarErrorResponse(error);
  }
}
