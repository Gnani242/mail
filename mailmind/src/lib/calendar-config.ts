import "server-only";
import type { CalendarConfigStatus } from "./types";
import { tokenEncryptionKeyProblem } from "./token-crypto";

export const CALENDAR_SCOPES = {
  readonly: "https://www.googleapis.com/auth/calendar.readonly",
  events: "https://www.googleapis.com/auth/calendar.events",
} as const;

export const CALENDAR_REQUESTED_SCOPES = [
  CALENDAR_SCOPES.readonly,
  CALENDAR_SCOPES.events,
];

export class CalendarConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalendarConfigError";
  }
}

export function getCalendarConfigStatus(): CalendarConfigStatus {
  const problems: string[] = [];
  if (!process.env.GOOGLE_CLIENT_ID?.trim()) {
    problems.push("GOOGLE_CLIENT_ID is not set.");
  }
  if (!process.env.GOOGLE_CLIENT_SECRET?.trim()) {
    problems.push("GOOGLE_CLIENT_SECRET is not set.");
  }
  const redirectUri = process.env.GOOGLE_CALENDAR_REDIRECT_URI?.trim() || null;
  if (!redirectUri) {
    problems.push("GOOGLE_CALENDAR_REDIRECT_URI is not set.");
  }
  const keyProblem = tokenEncryptionKeyProblem();
  if (keyProblem) problems.push(keyProblem);

  return {
    configured: problems.length === 0,
    problems,
    redirectUri,
  };
}

export function getCalendarConfig() {
  const status = getCalendarConfigStatus();
  if (!status.configured || !status.redirectUri) {
    throw new CalendarConfigError(
      "Google Calendar OAuth is not configured on this server.",
    );
  }

  const override = process.env.GOOGLE_OAUTH_BASE_URL?.trim();
  const authBase = (
    process.env.GOOGLE_AUTH_BASE_URL?.trim() ||
    override ||
    "https://accounts.google.com"
  ).replace(/\/+$/, "");
  const tokenBase = (
    process.env.GOOGLE_TOKEN_BASE_URL?.trim() ||
    override ||
    "https://oauth2.googleapis.com"
  ).replace(/\/+$/, "");
  const apiBase = (
    process.env.CALENDAR_API_BASE_URL?.trim() ||
    "https://www.googleapis.com/calendar/v3"
  ).replace(/\/+$/, "");

  return {
    clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    redirectUri: status.redirectUri,
    tokenUrl: `${tokenBase}/token`,
    revokeUrl: `${tokenBase}/revoke`,
    authorizeUrl: `${authBase}/o/oauth2/v2/auth`,
    apiBase,
    scopes: CALENDAR_REQUESTED_SCOPES,
  };
}
