import "server-only";
import { NextResponse } from "next/server";
import { AiError, type AiErrorCode } from "./llm";

const STATUS_BY_CODE: Record<AiErrorCode, number> = {
  AI_NOT_CONFIGURED: 503,
  AI_RATE_LIMITED: 429,
  AI_PROVIDER_ERROR: 502,
  AI_TIMEOUT: 504,
  AI_BAD_RESPONSE: 502,
};

export function aiErrorResponse(error: unknown) {
  if (error instanceof AiError) {
    const body: Record<string, unknown> = {
      error: error.message,
      code: error.code,
    };
    if (error.code === "AI_NOT_CONFIGURED") {
      body.setup = {
        envVars: ["LLM_API_KEY"],
        aliases: ["OPENAI_API_KEY"],
        optional: ["LLM_MODEL", "LLM_BASE_URL"],
      };
    }
    return NextResponse.json(body, { status: STATUS_BY_CODE[error.code] });
  }

  console.error(
    "[ai] unexpected error:",
    error instanceof Error ? error.name : "unknown",
  );
  return NextResponse.json(
    {
      error: "The AI request failed. Please try again.",
      code: "AI_ERROR",
    },
    { status: 500 },
  );
}
