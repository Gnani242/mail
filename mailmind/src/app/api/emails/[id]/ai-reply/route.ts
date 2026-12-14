import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getEmailById } from "@/lib/queries";
import { aiErrorResponse } from "@/lib/ai-response";
import {
  AiError,
  assertAiRateLimit,
  draftReplyWithAi,
  getAiStatus,
} from "@/lib/llm";
import { badRequest, notFound, parseId, readJson, unauthorized } from "@/lib/api";
import { aiReplySchema, firstError } from "@/lib/validation";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const id = parseId((await params).id);
  if (!id) return notFound("Invalid email id.");

  const email = getEmailById(user.id, id);
  if (!email) return notFound("That email could not be found.");

  const parsed = aiReplySchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) return badRequest(firstError(parsed.error));

  if (!getAiStatus().configured) {
    return aiErrorResponse(
      new AiError("AI_NOT_CONFIGURED", "AI features are not configured on this server."),
    );
  }

  try {
    assertAiRateLimit(user.id);
    const reply = await draftReplyWithAi(email, user.name, parsed.data.instructions);
    return NextResponse.json({ reply });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
