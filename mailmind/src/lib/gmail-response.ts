import "server-only";
import { NextResponse } from "next/server";
import { GmailConfigError, getGmailConfigStatus } from "./gmail-config";
import { GmailError, type GmailErrorCode } from "./gmail";

const STATUS: Record<GmailErrorCode, number> = {
  GMAIL_NOT_CONFIGURED: 503,
  GMAIL_NOT_CONNECTED: 409,
  GMAIL_REAUTH_REQUIRED: 409,
  GMAIL_SEND_FORBIDDEN: 403,
  GMAIL_API_ERROR: 502,
};

export function gmailErrorResponse(error: unknown) {
  if (error instanceof GmailError) {
    const body: Record<string, unknown> = {
      error: error.message,
      code: error.code,
    };
    if (error.code === "GMAIL_NOT_CONFIGURED" || error.code === "GMAIL_REAUTH_REQUIRED") {
      const status = getGmailConfigStatus();
      body.setup = {
        configured: status.configured,
        problems: status.problems,
        redirectUri: status.redirectUri,
      };
    }
    return NextResponse.json(body, { status: STATUS[error.code] });
  }

  if (error instanceof GmailConfigError) {
    const status = getGmailConfigStatus();
    return NextResponse.json(
      {
        error: "Gmail OAuth is not configured on this server.",
        code: "GMAIL_NOT_CONFIGURED",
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
    "[gmail] unexpected error:",
    error instanceof Error ? error.name : "unknown",
  );
  return NextResponse.json(
    { error: "The Gmail request failed. Please try again.", code: "GMAIL_ERROR" },
    { status: 500 },
  );
}
