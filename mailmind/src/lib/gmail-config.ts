import "server-only";
import type { GmailConfigStatus } from "./types";
import { tokenEncryptionKeyProblem } from "./token-crypto";

export const GMAIL_SCOPES = {
  readonly: "https://www.googleapis.com/auth/gmail.readonly",
  send: "https://www.googleapis.com/auth/gmail.send",
} as const;

export const GMAIL_REQUESTED_SCOPES = [GMAIL_SCOPES.readonly, GMAIL_SCOPES.send];

export class GmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GmailConfigError";
  }
}

export function getGmailConfigStatus(): GmailConfigStatus {
  const problems: string[] = [];
  if (!process.env.GOOGLE_CLIENT_ID?.trim()) {
    problems.push("GOOGLE_CLIENT_ID is not set.");
  }
  if (!process.env.GOOGLE_CLIENT_SECRET?.trim()) {
    problems.push("GOOGLE_CLIENT_SECRET is not set.");
  }
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || null;
  if (!redirectUri) {
    problems.push("GOOGLE_REDIRECT_URI is not set.");
  }
  const keyProblem = tokenEncryptionKeyProblem();
  if (keyProblem) problems.push(keyProblem);

  return {
    configured: problems.length === 0,
    problems,
    redirectUri,
  };
}

export function getGmailConfig() {
  const status = getGmailConfigStatus();
  if (!status.configured || !status.redirectUri) {
    throw new GmailConfigError("Gmail OAuth is not configured on this server.");
  }

  // Google uses different hosts for authorization vs token/revoke. The single
  // GOOGLE_OAUTH_BASE_URL override exists only for local API testing; real
  // deployments should leave it unset.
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
    process.env.GMAIL_API_BASE_URL?.trim() || "https://gmail.googleapis.com/gmail/v1"
  ).replace(/\/+$/, "");

  return {
    clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
    redirectUri: status.redirectUri,
    tokenUrl: `${tokenBase}/token`,
    revokeUrl: `${tokenBase}/revoke`,
    authorizeUrl: `${authBase}/o/oauth2/v2/auth`,
    apiBase,
    scopes: GMAIL_REQUESTED_SCOPES,
  };
}
