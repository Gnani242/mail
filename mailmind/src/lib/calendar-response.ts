import "server-only";
import { NextResponse } from "next/server";
import { CalendarConfigError, getCalendarConfigStatus } from "./calendar-config";
import { CalendarError, type CalendarErrorCode } from "./calendar";

const STATUS: Record<CalendarErrorCode, number> = {
  CALENDAR_NOT_CONFIGURED: 503,
  CALENDAR_NOT_CONNECTED: 409,
  CALENDAR_REAUTH_REQUIRED: 409,
  CALENDAR_WRITE_FORBIDDEN: 403,
  CALENDAR_EVENT_EXISTS: 409,
  CALENDAR_API_ERROR: 502,
};

export function calendarErrorResponse(error: unknown) {
  if (error instanceof CalendarError) {
    const body: Record<string, unknown> = {
      error: error.message,
      code: error.code,
    };
    if (
      error.code === "CALENDAR_NOT_CONFIGURED" ||
      error.code === "CALENDAR_REAUTH_REQUIRED"
    ) {
      const status = getCalendarConfigStatus();
      body.setup = {
        configured: status.configured,
        problems: status.problems,
        redirectUri: status.redirectUri,
      };
    }
    return NextResponse.json(body, { status: STATUS[error.code] });
  }

  if (error instanceof CalendarConfigError) {
    const status = getCalendarConfigStatus();
    return NextResponse.json(
      {
        error: "Google Calendar OAuth is not configured on this server.",
        code: "CALENDAR_NOT_CONFIGURED",
        setup: {
          configured: status.configured,
          problems: status.problems,
          redirectUri: status.redirectUri,
        },
      },
      { status: 503 },
    );
  }

  console.error(
    "[calendar] unexpected error:",
    error instanceof Error ? error.name : "unknown",
  );
  return NextResponse.json(
    {
      error: "The Google Calendar request failed. Please try again.",
      code: "CALENDAR_ERROR",
    },
    { status: 500 },
  );
}
