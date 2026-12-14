import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getEmailById } from "@/lib/queries";
import { aiErrorResponse } from "@/lib/ai-response";
import {
  AiError,
  assertAiRateLimit,
  getAiStatus,
  summarizeEmailWithAi,
} from "@/lib/llm";
import { notFound, parseId, unauthorized } from "@/lib/api";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid email id.");

  const email = getEmailById(user.id, id);
  if (!email) return notFound("That email could not be found.");

  if (!getAiStatus().configured) {
    return aiErrorResponse(
      new AiError("AI_NOT_CONFIGURED", "AI features are not configured on this server."),
    );
  }

  try {
    assertAiRateLimit(user.id);
    const insights = await summarizeEmailWithAi(email, user.name);
    return NextResponse.json({ insights });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
