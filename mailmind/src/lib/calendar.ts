import "server-only";
import { getDb } from "./db";
import {
  CALENDAR_REQUESTED_SCOPES,
  CALENDAR_SCOPES,
  getCalendarConfig,
  getCalendarConfigStatus,
} from "./calendar-config";
import { decryptToken, encryptToken } from "./token-crypto";
import type {
  CalendarConnection,
  CalendarIntegrationStatus,
  Meeting,
} from "./types";

const ACCESS_TOKEN_SKEW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_DAYS = 14;

export type CalendarErrorCode =
  | "CALENDAR_NOT_CONFIGURED"
  | "CALENDAR_NOT_CONNECTED"
  | "CALENDAR_REAUTH_REQUIRED"
  | "CALENDAR_WRITE_FORBIDDEN"
  | "CALENDAR_EVENT_EXISTS"
  | "CALENDAR_API_ERROR";

export class CalendarError extends Error {
  constructor(
    public readonly code: CalendarErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CalendarError";
  }
}

interface OAuthRow {
  user_id: number;
  account_email: string;
  scopes: string;
  encrypted_refresh_token: string | null;
  encrypted_access_token: string;
  access_token_expires_at: string;
  token_type: string;
  last_synced_at: string | null;
  connected_at: string;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
}

function scopesToArray(value: string): string[] {
  return value.split(/\s+/).filter(Boolean);
}

function safeConnection(row: OAuthRow): CalendarConnection {
  const scopes = scopesToArray(row.scopes);
  return {
    accountEmail: row.account_email,
    scopes,
    canRead: scopes.includes(CALENDAR_SCOPES.readonly),
    canWrite: scopes.includes(CALENDAR_SCOPES.events),
    connectedAt: row.connected_at,
    lastCheckedAt: row.last_synced_at,
  };
}

function getOAuthRow(userId: number): OAuthRow | null {
  const row = getDb()
    .prepare(
      "SELECT * FROM oauth_accounts WHERE user_id = ? AND provider = 'google_calendar'",
    )
    .get(userId) as OAuthRow | undefined;
  return row ?? null;
}

export function getCalendarConnection(userId: number): CalendarConnection | null {
  const row = getOAuthRow(userId);
  return row ? safeConnection(row) : null;
}

export function getCalendarIntegrationStatus(
  userId: number,
): CalendarIntegrationStatus {
  const connection = getCalendarConnection(userId);
  return {
    configured: getCalendarConfigStatus().configured,
    connected: Boolean(connection),
    canWrite: connection?.canWrite ?? false,
    accountEmail: connection?.accountEmail ?? null,
  };
}

function setIntegrationStatus(
  userId: number,
  status: "connected" | "disconnected",
  connectedAt: string | null,
) {
  getDb()
    .prepare(
      `INSERT INTO integrations (user_id, provider, status, connected_at)
       VALUES (?, 'google_calendar', ?, ?)
       ON CONFLICT(user_id, provider)
       DO UPDATE SET status = excluded.status, connected_at = excluded.connected_at`,
    )
    .run(userId, status, connectedAt);
}

function storeTokens(
  userId: number,
  accountEmail: string,
  tokens: TokenResponse,
  previousEncryptedRefreshToken: string | null,
) {
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + Math.max(tokens.expires_in || 0, 0) * 1000,
  ).toISOString();
  const encryptedRefreshToken = tokens.refresh_token
    ? encryptToken(tokens.refresh_token)
    : previousEncryptedRefreshToken;

  getDb()
    .prepare(
      `INSERT INTO oauth_accounts
         (user_id, provider, account_email, scopes, encrypted_refresh_token,
          encrypted_access_token, access_token_expires_at, token_type,
          last_synced_at, connected_at, updated_at)
       VALUES (?, 'google_calendar', ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(user_id, provider)
       DO UPDATE SET
         account_email = excluded.account_email,
         scopes = excluded.scopes,
         encrypted_refresh_token = excluded.encrypted_refresh_token,
         encrypted_access_token = excluded.encrypted_access_token,
         access_token_expires_at = excluded.access_token_expires_at,
         token_type = excluded.token_type,
         updated_at = excluded.updated_at`,
    )
    .run(
      userId,
      accountEmail,
      (tokens.scope ?? "").trim(),
      encryptedRefreshToken,
      encryptToken(tokens.access_token),
      expiresAt,
      tokens.token_type ?? "Bearer",
      now.toISOString(),
      now.toISOString(),
    );

  setIntegrationStatus(userId, "connected", now.toISOString());
}

function invalidateConnection(userId: number) {
  getDb()
    .prepare(
      "DELETE FROM oauth_accounts WHERE user_id = ? AND provider = 'google_calendar'",
    )
    .run(userId);
  setIntegrationStatus(userId, "disconnected", null);
}

async function exchangeCode(code: string, codeVerifier: string) {
  const config = getCalendarConfig();
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    code,
    grant_type: "authorization_code",
    code_verifier: codeVerifier,
  });

  let response: Response;
  try {
    response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Could not reach Google to complete the Calendar connection.",
    );
  }

  if (!response.ok) {
    console.error(`[calendar] token exchange failed with status ${response.status}`);
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Google rejected the Calendar authorization code. Please try again.",
    );
  }

  const tokens = (await response.json()) as TokenResponse;
  if (typeof tokens.access_token !== "string" || !tokens.access_token) {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Google did not return a usable Calendar access token.",
    );
  }
  return tokens;
}

async function fetchPrimaryCalendar(accessToken: string) {
  const config = getCalendarConfig();
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}/calendars/primary`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Could not reach the Google Calendar API.",
    );
  }
  if (!response.ok) {
    console.error(`[calendar] primary calendar lookup failed with status ${response.status}`);
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Google Calendar did not return the primary calendar.",
    );
  }
  const data = (await response.json()) as { id?: unknown; summary?: unknown };
  const id =
    typeof data.id === "string" && data.id
      ? data.id
      : typeof data.summary === "string" && data.summary
        ? data.summary
        : "";
  if (!id) {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Google Calendar did not return an account identifier.",
    );
  }
  return id;
}

export async function connectCalendarAccount(
  userId: number,
  code: string,
  codeVerifier: string,
): Promise<CalendarConnection> {
  const tokens = await exchangeCode(code, codeVerifier);
  const scopes = tokens.scope?.trim()
    ? scopesToArray(tokens.scope)
    : [...CALENDAR_REQUESTED_SCOPES];
  if (!scopes.includes(CALENDAR_SCOPES.readonly)) {
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Calendar read permission was not granted. Please reconnect and allow read access.",
    );
  }

  const accountEmail = await fetchPrimaryCalendar(tokens.access_token);
  const existing = getOAuthRow(userId);
  storeTokens(
    userId,
    accountEmail,
    { ...tokens, scope: scopes.join(" ") },
    existing?.encrypted_refresh_token ?? null,
  );

  const saved = getCalendarConnection(userId);
  if (!saved) {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "The Google Calendar connection could not be saved.",
    );
  }
  return saved;
}

async function refreshAccessToken(userId: number, row: OAuthRow): Promise<string> {
  const config = getCalendarConfig();
  if (!row.encrypted_refresh_token) {
    invalidateConnection(userId);
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Google Calendar access expired and no refresh token is available. Please reconnect.",
    );
  }

  let refreshToken: string;
  try {
    refreshToken = decryptToken(row.encrypted_refresh_token);
  } catch {
    invalidateConnection(userId);
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Stored Google Calendar credentials can no longer be read. Please reconnect.",
    );
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  let response: Response;
  try {
    response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Could not reach Google to refresh the Calendar connection.",
    );
  }

  if (!response.ok) {
    console.error(`[calendar] token refresh failed with status ${response.status}`);
    invalidateConnection(userId);
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Google Calendar authorization expired or was revoked. Please reconnect.",
    );
  }

  const tokens = (await response.json()) as TokenResponse;
  if (!tokens.access_token) {
    invalidateConnection(userId);
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Google did not return a new Calendar access token. Please reconnect.",
    );
  }

  storeTokens(
    userId,
    row.account_email,
    { ...tokens, scope: tokens.scope ?? row.scopes },
    row.encrypted_refresh_token,
  );
  return tokens.access_token;
}

export async function getCalendarAccessToken(
  userId: number,
  force = false,
): Promise<string> {
  const row = getOAuthRow(userId);
  if (!row) {
    throw new CalendarError(
      "CALENDAR_NOT_CONNECTED",
      "Google Calendar is not connected for this account.",
    );
  }

  if (
    !force &&
    new Date(row.access_token_expires_at).getTime() > Date.now() + ACCESS_TOKEN_SKEW_MS
  ) {
    try {
      return decryptToken(row.encrypted_access_token);
    } catch {
      return refreshAccessToken(userId, row);
    }
  }
  return refreshAccessToken(userId, row);
}

async function calendarRequest(
  userId: number,
  path: string,
  init: RequestInit = {},
  allowRetry = true,
): Promise<Response> {
  const config = getCalendarConfig();
  let token = await getCalendarAccessToken(userId);

  const doFetch = (accessToken: string) =>
    fetch(`${config.apiBase}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

  let response: Response;
  try {
    response = await doFetch(token);
  } catch {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Could not reach the Google Calendar API.",
    );
  }

  if (response.status === 401 && allowRetry) {
    token = await getCalendarAccessToken(userId, true);
    try {
      response = await doFetch(token);
    } catch {
      throw new CalendarError(
        "CALENDAR_API_ERROR",
        "Could not reach the Google Calendar API.",
      );
    }
  }

  if (response.status === 401) {
    invalidateConnection(userId);
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Google Calendar authorization expired or was revoked. Please reconnect.",
    );
  }

  if (!response.ok) {
    console.error(`[calendar] API request failed with status ${response.status}`);
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      `Google Calendar returned an error (HTTP ${response.status}). Please try again.`,
    );
  }

  return response;
}

export interface BusyInterval {
  start: string;
  end: string;
}

export async function getCalendarAvailability(userId: number, days = 7) {
  const connection = getCalendarConnection(userId);
  if (!connection) {
    throw new CalendarError(
      "CALENDAR_NOT_CONNECTED",
      "Google Calendar is not connected for this account.",
    );
  }
  if (!connection.canRead) {
    throw new CalendarError(
      "CALENDAR_REAUTH_REQUIRED",
      "Calendar read permission is missing. Please reconnect Google Calendar.",
    );
  }

  const span = Math.min(Math.max(Number(days) || 7, 1), MAX_DAYS);
  const timeMin = new Date();
  const timeMax = new Date(timeMin.getTime() + span * 86400000);

  const response = await calendarRequest(userId, "/freeBusy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      timeZone: "UTC",
      items: [{ id: "primary" }],
    }),
  });

  const data = (await response.json()) as {
    calendars?: Record<
      string,
      {
        busy?: Array<{ start?: unknown; end?: unknown }>;
        errors?: Array<{ reason?: unknown }>;
      }
    >;
  };
  const primary = data.calendars?.primary;
  if (!primary) {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Google Calendar returned an unexpected availability response.",
    );
  }
  if (Array.isArray(primary.errors) && primary.errors.length > 0) {
    console.error("[calendar] freebusy returned calendar errors");
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Google Calendar could not return availability for the primary calendar.",
    );
  }

  const busy: BusyInterval[] = Array.isArray(primary.busy)
    ? primary.busy
        .map((interval) => ({
          start: typeof interval.start === "string" ? interval.start : "",
          end: typeof interval.end === "string" ? interval.end : "",
        }))
        .filter((interval) => interval.start && interval.end)
    : [];

  const now = new Date().toISOString();
  getDb()
    .prepare(
      "UPDATE oauth_accounts SET last_synced_at = ?, updated_at = ? WHERE user_id = ? AND provider = 'google_calendar'",
    )
    .run(now, now, userId);

  return {
    busy,
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    checkedAt: now,
  };
}

export async function createCalendarEvent(userId: number, meeting: Meeting) {
  const connection = getCalendarConnection(userId);
  if (!connection) {
    throw new CalendarError(
      "CALENDAR_NOT_CONNECTED",
      "Google Calendar is not connected for this account.",
    );
  }
  if (!connection.canWrite) {
    throw new CalendarError(
      "CALENDAR_WRITE_FORBIDDEN",
      "Google Calendar was connected without event permission. Reconnect and allow event access.",
    );
  }
  if (meeting.google_event_id) {
    throw new CalendarError(
      "CALENDAR_EVENT_EXISTS",
      "This meeting is already linked to a Google Calendar event.",
    );
  }

  const descriptionParts = [meeting.description.trim()];
  if (meeting.attendees.trim()) {
    descriptionParts.push(`Attendees (MailMind): ${meeting.attendees.trim()}`);
  }
  descriptionParts.push("Created from MailMind AI.");

  const response = await calendarRequest(
    userId,
    "/calendars/primary/events?sendUpdates=none",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: meeting.title,
        description: descriptionParts.filter(Boolean).join("\n\n"),
        location: meeting.location || undefined,
        start: { dateTime: meeting.start_time, timeZone: "UTC" },
        end: { dateTime: meeting.end_time, timeZone: "UTC" },
      }),
    },
  );

  const data = (await response.json()) as { id?: unknown; htmlLink?: unknown };
  if (typeof data.id !== "string" || !data.id) {
    throw new CalendarError(
      "CALENDAR_API_ERROR",
      "Google Calendar did not confirm the new event.",
    );
  }

  return {
    id: data.id,
    link: typeof data.htmlLink === "string" ? data.htmlLink : null,
  };
}

export async function disconnectCalendar(userId: number) {
  const row = getOAuthRow(userId);
  if (!row) {
    setIntegrationStatus(userId, "disconnected", null);
    return;
  }

  if (row.encrypted_refresh_token) {
    try {
      const config = getCalendarConfig();
      const refreshToken = decryptToken(row.encrypted_refresh_token);
      await fetch(config.revokeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      // Local disconnect proceeds even if Google is unreachable.
    }
  }

  invalidateConnection(userId);
}
