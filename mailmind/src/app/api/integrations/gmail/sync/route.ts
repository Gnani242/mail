import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getGmailConnection, syncGmailInbox } from "@/lib/gmail";
import { gmailErrorResponse } from "@/lib/gmail-response";
import { unauthorized } from "@/lib/api";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const result = await syncGmailInbox(user.id);
    const connection = getGmailConnection(user.id);
    const parts = [
      `${result.imported} new`,
      `${result.updated} updated`,
      result.failed > 0 ? `${result.failed} skipped` : null,
    ].filter(Boolean);

    return NextResponse.json({
      result,
      connection,
      message: `Gmail sync complete: ${parts.join(", ")}.`,
    });
  } catch (error) {
    return gmailErrorResponse(error);
  }
}
