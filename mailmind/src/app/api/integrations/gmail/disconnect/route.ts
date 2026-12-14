import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { disconnectGmail } from "@/lib/gmail";
import { gmailErrorResponse } from "@/lib/gmail-response";
import { unauthorized } from "@/lib/api";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    await disconnectGmail(user.id);
    return NextResponse.json({ ok: true, message: "Gmail disconnected." });
  } catch (error) {
    return gmailErrorResponse(error);
  }
}
