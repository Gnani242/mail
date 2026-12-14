import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { connectGmailAccount, GmailError } from "@/lib/gmail";
import { getGmailConfigStatus } from "@/lib/gmail-config";
import { appUrl } from "@/lib/app-url";

const COOKIE_PATH = "/api/integrations/gmail";
const STATE_COOKIE = "gmail_oauth_state";
const VERIFIER_COOKIE = "gmail_oauth_verifier";
const USER_COOKIE = "gmail_oauth_user";

function redirectTo(request: NextRequest, query: string) {
  return NextResponse.redirect(appUrl(request, `/settings?${query}`));
}

function clearCookies(response: NextResponse) {
  for (const name of [STATE_COOKIE, VERIFIER_COOKIE, USER_COOKIE]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: COOKIE_PATH,
      maxAge: 0,
    });
  }
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(appUrl(request, "/login"));
  }

  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const oauthError = request.nextUrl.searchParams.get("error");
  const savedState = request.cookies.get(STATE_COOKIE)?.value;
  const verifier = request.cookies.get(VERIFIER_COOKIE)?.value;
  const savedUser = request.cookies.get(USER_COOKIE)?.value;

  if (oauthError) {
    const response = redirectTo(request, "gmail=denied");
    clearCookies(response);
    return response;
  }

  if (!getGmailConfigStatus().configured) {
    const response = redirectTo(request, "gmail=not_configured");
    clearCookies(response);
    return response;
  }

  if (
    !state ||
    !savedState ||
    state !== savedState ||
    !verifier ||
    !code ||
    savedUser !== String(user.id)
  ) {
    const response = redirectTo(request, "gmail=error&reason=state");
    clearCookies(response);
    return response;
  }

  try {
    await connectGmailAccount(user.id, code, verifier);
    const response = redirectTo(request, "gmail=connected");
    clearCookies(response);
    return response;
  } catch (error) {
    if (error instanceof GmailError) {
      console.error(`[gmail] connection failed: ${error.code}`);
    } else {
      console.error(
        "[gmail] connection failed:",
        error instanceof Error ? error.name : "unknown",
      );
    }
    const response = redirectTo(request, "gmail=error&reason=connection");
    clearCookies(response);
    return response;
  }
}
