import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listEmails } from "@/lib/queries";
import { unauthorized } from "@/lib/api";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { searchParams } = new URL(request.url);
  const emails = listEmails(user.id, {
    q: searchParams.get("q") ?? undefined,
    category: searchParams.get("category") ?? undefined,
    priority: searchParams.get("priority") ?? undefined,
    unreadOnly: searchParams.get("unread") === "true",
  });

  return NextResponse.json({ emails });
}
