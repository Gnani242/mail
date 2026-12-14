import "server-only";
import { getDb } from "./db";
import {
  getGmailConfig,
  GMAIL_REQUESTED_SCOPES,
  GMAIL_SCOPES,
} from "./gmail-config";
import { decryptToken, encryptToken } from "./token-crypto";
import type { GmailConnection, MailboxStatus } from "./types";

const ACCESS_TOKEN_SKEW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_SYNC_MESSAGES = 15;

export type GmailErrorCode =
  | "GMAIL_NOT_CONFIGURED"
  | "GMAIL_NOT_CONNECTED"
  | "GMAIL_REAUTH_REQUIRED"
  | "GMAIL_SEND_FORBIDDEN"
  | "GMAIL_API_ERROR";

export class GmailError extends Error {
  constructor(
    public readonly code: GmailErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "GmailError";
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

function safeConnection(row: OAuthRow): GmailConnection {
  const scopes = scopesToArray(row.scopes);
  return {
    accountEmail: row.account_email,
    scopes,
    canRead: scopes.includes(GMAIL_SCOPES.readonly),
    canSend: scopes.includes(GMAIL_SCOPES.send),
    lastSyncedAt: row.last_synced_at,
    connectedAt: row.connected_at,
  };
}

export function getMailboxStatus(userId: number): MailboxStatus {
  const connection = getGmailConnection(userId);
  const imported = getDb()
    .prepare("SELECT COUNT(*) AS n FROM emails WHERE user_id = ? AND is_demo = 0")
    .get(userId) as { n: number };
  return {
    connected: Boolean(connection),
    accountEmail: connection?.accountEmail ?? null,
    canSend: connection?.canSend ?? false,
    lastSyncedAt: connection?.lastSyncedAt ?? null,
    hasImportedEmail: Number(imported.n) > 0,
  };
}

export function getGmailConnection(userId: number): GmailConnection | null {
  const row = getDb()
    .prepare("SELECT * FROM oauth_accounts WHERE user_id = ? AND provider = 'gmail'")
    .get(userId) as OAuthRow | undefined;
  return row ? safeConnection(row) : null;
}

function getOAuthRow(userId: number): OAuthRow | null {
  const row = getDb()
    .prepare("SELECT * FROM oauth_accounts WHERE user_id = ? AND provider = 'gmail'")
    .get(userId) as OAuthRow | undefined;
  return row ?? null;
}

function setIntegrationStatus(
  userId: number,
  status: "connected" | "disconnected",
  connectedAt: string | null,
) {
  getDb()
    .prepare(
      `INSERT INTO integrations (user_id, provider, status, connected_at)
       VALUES (?, 'gmail', ?, ?)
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
  const db = getDb();

  db.prepare(
    `INSERT INTO oauth_accounts
       (user_id, provider, account_email, scopes, encrypted_refresh_token,
        encrypted_access_token, access_token_expires_at, token_type,
        last_synced_at, connected_at, updated_at)
     VALUES (?, 'gmail', ?, ?, ?, ?, ?, ?, NULL, ?, ?)
     ON CONFLICT(user_id, provider)
     DO UPDATE SET
       account_email = excluded.account_email,
       scopes = excluded.scopes,
       encrypted_refresh_token = excluded.encrypted_refresh_token,
       encrypted_access_token = excluded.encrypted_access_token,
       access_token_expires_at = excluded.access_token_expires_at,
       token_type = excluded.token_type,
       updated_at = excluded.updated_at`,
  ).run(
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
    .prepare("DELETE FROM oauth_accounts WHERE user_id = ? AND provider = 'gmail'")
    .run(userId);
  setIntegrationStatus(userId, "disconnected", null);
}

export async function exchangeGmailCode(code: string, codeVerifier: string) {
  const config = getGmailConfig();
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
    throw new GmailError(
      "GMAIL_API_ERROR",
      "Could not reach Google to complete the connection.",
    );
  }

  if (!response.ok) {
    console.error(`[gmail] token exchange failed with status ${response.status}`);
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Google rejected the authorization code. Please try connecting again.",
    );
  }

  const tokens = (await response.json()) as TokenResponse;
  if (typeof tokens.access_token !== "string" || !tokens.access_token) {
    throw new GmailError(
      "GMAIL_API_ERROR",
      "Google did not return a usable access token. Please try again.",
    );
  }
  return tokens;
}

export async function fetchGmailProfile(accessToken: string) {
  const config = getGmailConfig();
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}/users/me/profile`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GmailError("GMAIL_API_ERROR", "Could not reach the Gmail API.");
  }
  if (!response.ok) {
    console.error(`[gmail] profile request failed with status ${response.status}`);
    throw new GmailError("GMAIL_API_ERROR", "Gmail did not return the account profile.");
  }
  const data = (await response.json()) as { emailAddress?: unknown };
  if (typeof data.emailAddress !== "string" || !data.emailAddress) {
    throw new GmailError("GMAIL_API_ERROR", "Gmail did not return an account address.");
  }
  return data.emailAddress;
}

export async function connectGmailAccount(
  userId: number,
  code: string,
  codeVerifier: string,
): Promise<GmailConnection> {
  const tokens = await exchangeGmailCode(code, codeVerifier);
  // Google omits `scope` when the granted scopes exactly match the request.
  const scopes = tokens.scope?.trim()
    ? scopesToArray(tokens.scope)
    : [...GMAIL_REQUESTED_SCOPES];
  if (!scopes.includes(GMAIL_SCOPES.readonly)) {
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Gmail read permission was not granted. Please reconnect and allow read access.",
    );
  }

  const accountEmail = await fetchGmailProfile(tokens.access_token);
  const existing = getOAuthRow(userId);
  storeTokens(
    userId,
    accountEmail,
    { ...tokens, scope: scopes.join(" ") },
    existing?.encrypted_refresh_token ?? null,
  );

  const saved = getGmailConnection(userId);
  if (!saved) {
    throw new GmailError("GMAIL_API_ERROR", "The Gmail connection could not be saved.");
  }
  return saved;
}

async function refreshAccessToken(userId: number, row: OAuthRow): Promise<string> {
  const config = getGmailConfig();
  if (!row.encrypted_refresh_token) {
    invalidateConnection(userId);
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Gmail access expired and no refresh token is available. Please reconnect Gmail.",
    );
  }

  let refreshToken: string;
  try {
    refreshToken = decryptToken(row.encrypted_refresh_token);
  } catch {
    invalidateConnection(userId);
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Stored Gmail credentials can no longer be read. Please reconnect Gmail.",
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
    throw new GmailError(
      "GMAIL_API_ERROR",
      "Could not reach Google to refresh the Gmail connection.",
    );
  }

  if (!response.ok) {
    console.error(`[gmail] token refresh failed with status ${response.status}`);
    invalidateConnection(userId);
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Gmail authorization expired or was revoked. Please reconnect Gmail.",
    );
  }

  const tokens = (await response.json()) as TokenResponse;
  if (!tokens.access_token) {
    invalidateConnection(userId);
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Google did not return a new access token. Please reconnect Gmail.",
    );
  }

  storeTokens(
    userId,
    row.account_email,
    {
      ...tokens,
      scope: tokens.scope ?? row.scopes,
    },
    row.encrypted_refresh_token,
  );

  return tokens.access_token;
}

export async function getGmailAccessToken(userId: number, force = false): Promise<string> {
  const row = getOAuthRow(userId);
  if (!row) {
    throw new GmailError("GMAIL_NOT_CONNECTED", "Gmail is not connected for this account.");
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

async function gmailRequest(
  userId: number,
  path: string,
  init: RequestInit = {},
  allowRetry = true,
): Promise<Response> {
  const config = getGmailConfig();
  let token = await getGmailAccessToken(userId);

  let response: Response;
  try {
    response = await fetch(`${config.apiBase}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new GmailError("GMAIL_API_ERROR", "Could not reach the Gmail API.");
  }

  if (response.status === 401 && allowRetry) {
    token = await getGmailAccessToken(userId, true);
    try {
      response = await fetch(`${config.apiBase}${path}`, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new GmailError("GMAIL_API_ERROR", "Could not reach the Gmail API.");
    }
  }

  if (response.status === 401) {
    invalidateConnection(userId);
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Gmail authorization expired or was revoked. Please reconnect Gmail.",
    );
  }

  if (!response.ok) {
    console.error(`[gmail] API request failed with status ${response.status}`);
    throw new GmailError(
      "GMAIL_API_ERROR",
      `Gmail returned an error (HTTP ${response.status}). Please try again.`,
    );
  }

  return response;
}

interface ParsedGmailMessage {
  externalId: string;
  externalThreadId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  preview: string;
  body: string;
  category: string;
  priority: string;
  receivedAt: string;
  isRead: number;
}

function decodeBase64Url(data: string): string {
  try {
    return Buffer.from(data, "base64url").toString("utf8");
  } catch {
    return "";
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function collectParts(payload: unknown, result: { plain: string; html: string }) {
  if (!payload || typeof payload !== "object") return;
  const part = payload as {
    mimeType?: string;
    body?: { data?: string };
    parts?: unknown[];
  };
  const data = part.body?.data;
  if (typeof data === "string") {
    const text = decodeBase64Url(data);
    if (part.mimeType === "text/plain" && !result.plain) result.plain = text;
    if (part.mimeType === "text/html" && !result.html) result.html = text;
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) collectParts(child, result);
  }
}

function decodeMimeHeader(value: string): string {
  return value.replace(
    /=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g,
    (_match, charset: string, encoding: string, text: string) => {
      try {
        let bytes: Buffer;
        if (encoding.toLowerCase() === "b") {
          bytes = Buffer.from(text, "base64");
        } else {
          const escaped = text.replace(/_/g, " ");
          const hex = escaped.replace(/=([0-9A-Fa-f]{2})/g, (_m, code) =>
            String.fromCharCode(parseInt(code, 16)),
          );
          bytes = Buffer.from(hex, "binary");
        }
        const decoder = new TextDecoder(charset.toLowerCase(), {
          fatal: false,
        } as TextDecoderOptions);
        return decoder.decode(bytes);
      } catch {
        return text;
      }
    },
  );
}

function parseFromHeader(value: string): { name: string; email: string } {
  const match = value.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (match) {
    return {
      name: match[1].trim() || match[2].trim(),
      email: match[2].trim(),
    };
  }
  const email = value.trim();
  return { name: email.split("@")[0] || email, email };
}

function classifyEmail(subject: string, body: string) {
  const text = `${subject} ${body}`.toLowerCase();
  if (/invoice|receipt|billing|payment|refund|stripe/.test(text)) {
    return { category: "Finance", priority: "medium" };
  }
  if (/newsletter|unsubscribe|digest|weekly issue/.test(text)) {
    return { category: "Newsletter", priority: "low" };
  }
  if (/ticket|support|incident|outage|postmortem/.test(text)) {
    return { category: "Support", priority: "medium" };
  }
  if (/coffee|lunch|birthday|dinner|family|weekend/.test(text)) {
    return { category: "Personal", priority: "low" };
  }
  const priority = /urgent|asap|deadline|action required|immediately|sign by/.test(text)
    ? "high"
    : "medium";
  return { category: "Work", priority };
}

function parseGmailMessage(
  raw: unknown,
  fallbackThreadId: string,
): ParsedGmailMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const message = raw as {
    id?: unknown;
    threadId?: unknown;
    internalDate?: unknown;
    labelIds?: unknown;
    payload?: { headers?: unknown; body?: unknown; parts?: unknown; mimeType?: string };
    snippet?: unknown;
  };
  if (typeof message.id !== "string") return null;

  const headers: Record<string, string> = {};
  if (Array.isArray(message.payload?.headers)) {
    for (const header of message.payload.headers) {
      if (
        header &&
        typeof header === "object" &&
        typeof (header as { name?: unknown }).name === "string" &&
        typeof (header as { value?: unknown }).value === "string"
      ) {
        headers[(header as { name: string }).name.toLowerCase()] = (
          header as { value: string }
        ).value;
      }
    }
  }

  const from = parseFromHeader(
    decodeMimeHeader(headers.from ?? "unknown@example.com"),
  );
  const subject = decodeMimeHeader(headers.subject ?? "").trim() || "(No subject)";
  const parts = { plain: "", html: "" };
  collectParts(message.payload, parts);
  let bodyText = parts.plain || (parts.html ? stripHtml(parts.html) : "");
  if (!bodyText && typeof message.snippet === "string") bodyText = message.snippet;
  bodyText = bodyText.slice(0, 50_000);

  const dateHeader = headers.date ? Date.parse(headers.date) : NaN;
  const internal = Number(message.internalDate);
  const receivedAt = new Date(
    Number.isFinite(dateHeader)
      ? dateHeader
      : Number.isFinite(internal)
        ? internal
        : Date.now(),
  ).toISOString();

  const labels = Array.isArray(message.labelIds)
    ? message.labelIds.filter((label): label is string => typeof label === "string")
    : [];
  const { category, priority } = classifyEmail(subject, bodyText);

  return {
    externalId: message.id,
    externalThreadId:
      typeof message.threadId === "string" ? message.threadId : fallbackThreadId,
    senderName: from.name,
    senderEmail: from.email,
    subject,
    preview: bodyText.replace(/\s+/g, " ").trim().slice(0, 180) || "(No preview)",
    body: bodyText || "(This message has no readable text body.)",
    category,
    priority,
    receivedAt,
    isRead: labels.includes("UNREAD") ? 0 : 1,
  };
}

export interface GmailSyncResult {
  imported: number;
  updated: number;
  removedDemo: number;
  failed: number;
}

export async function syncGmailInbox(userId: number): Promise<GmailSyncResult> {
  const connection = getGmailConnection(userId);
  if (!connection) {
    throw new GmailError("GMAIL_NOT_CONNECTED", "Gmail is not connected for this account.");
  }
  if (!connection.canRead) {
    throw new GmailError(
      "GMAIL_REAUTH_REQUIRED",
      "Gmail read permission is missing. Please reconnect Gmail and allow read access.",
    );
  }

  const listResponse = await gmailRequest(
    userId,
    `/users/me/messages?maxResults=${MAX_SYNC_MESSAGES}&labelIds=INBOX`,
  );
  const list = (await listResponse.json()) as { messages?: unknown };
  const refs = Array.isArray(list.messages)
    ? list.messages
        .map((item) =>
          item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string"
            ? {
                id: (item as { id: string }).id,
                threadId:
                  typeof (item as { threadId?: unknown }).threadId === "string"
                    ? (item as { threadId: string }).threadId
                    : "",
              }
            : null,
        )
        .filter((item): item is { id: string; threadId: string } => Boolean(item))
        .slice(0, MAX_SYNC_MESSAGES)
    : [];

  const parsed: ParsedGmailMessage[] = [];
  let failed = 0;
  for (const ref of refs) {
    try {
      const detailResponse = await gmailRequest(
        userId,
        `/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
      );
      const parsedMessage = parseGmailMessage(await detailResponse.json(), ref.threadId);
      if (parsedMessage) parsed.push(parsedMessage);
      else failed += 1;
    } catch {
      failed += 1;
    }
  }

  if (refs.length > 0 && parsed.length === 0 && failed > 0) {
    throw new GmailError(
      "GMAIL_API_ERROR",
      "Gmail messages could not be read. Please try syncing again.",
    );
  }

  const db = getDb();
  let imported = 0;
  let updated = 0;
  let removedDemo = 0;

  db.exec("BEGIN");
  try {
    removedDemo = Number(
      db
        .prepare("DELETE FROM emails WHERE user_id = ? AND is_demo = 1")
        .run(userId).changes,
    );

    const findExisting = db.prepare(
      "SELECT id FROM emails WHERE user_id = ? AND external_id = ?",
    );
    const update = db.prepare(
      `UPDATE emails
          SET sender_name = ?, sender_email = ?, subject = ?, preview = ?, body = ?,
              category = ?, priority = ?, received_at = ?, external_thread_id = ?
        WHERE id = ? AND user_id = ?`,
    );
    const insert = db.prepare(
      `INSERT INTO emails
         (user_id, sender_name, sender_email, subject, preview, body, category, priority,
          received_at, is_read, is_demo, external_id, external_thread_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    );

    for (const item of parsed) {
      const existing = findExisting.get(userId, item.externalId) as
        | { id: number }
        | undefined;
      if (existing) {
        update.run(
          item.senderName,
          item.senderEmail,
          item.subject,
          item.preview,
          item.body,
          item.category,
          item.priority,
          item.receivedAt,
          item.externalThreadId,
          existing.id,
          userId,
        );
        updated += 1;
      } else {
        insert.run(
          userId,
          item.senderName,
          item.senderEmail,
          item.subject,
          item.preview,
          item.body,
          item.category,
          item.priority,
          item.receivedAt,
          item.isRead,
          item.externalId,
          item.externalThreadId,
        );
        imported += 1;
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE oauth_accounts SET last_synced_at = ?, updated_at = ? WHERE user_id = ? AND provider = 'gmail'",
    ).run(now, now, userId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { imported, updated, removedDemo, failed };
}

function sanitizeHeaderValue(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeSubject(subject: string) {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function buildMimeMessage(to: string, subject: string, body: string) {
  const encodedBody = Buffer.from(body, "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n");
  return [
    `To: ${sanitizeHeaderValue(to)}`,
    `Subject: ${encodeSubject(subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
  ].join("\r\n");
}

export async function sendGmailReply(
  userId: number,
  input: { to: string; subject: string; body: string; threadId?: string | null },
): Promise<{ id: string }> {
  const connection = getGmailConnection(userId);
  if (!connection) {
    throw new GmailError("GMAIL_NOT_CONNECTED", "Gmail is not connected for this account.");
  }
  if (!connection.canSend) {
    throw new GmailError(
      "GMAIL_SEND_FORBIDDEN",
      "Gmail was connected without send permission. Reconnect Gmail and allow sending.",
    );
  }

  const raw = Buffer.from(buildMimeMessage(input.to, input.subject, input.body), "utf8")
    .toString("base64url");
  const response = await gmailRequest(userId, "/users/me/messages/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      raw,
      ...(input.threadId ? { threadId: input.threadId } : {}),
    }),
  });
  const data = (await response.json()) as { id?: unknown };
  if (typeof data.id !== "string" || !data.id) {
    throw new GmailError("GMAIL_API_ERROR", "Gmail did not confirm the sent message.");
  }
  return { id: data.id };
}

export async function disconnectGmail(userId: number) {
  const row = getOAuthRow(userId);
  if (!row) {
    setIntegrationStatus(userId, "disconnected", null);
    return;
  }

  if (row.encrypted_refresh_token) {
    try {
      const config = getGmailConfig();
      const refreshToken = decryptToken(row.encrypted_refresh_token);
      await fetch(config.revokeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      // Local disconnect still proceeds if Google is unreachable.
    }
  }

  invalidateConnection(userId);
}
