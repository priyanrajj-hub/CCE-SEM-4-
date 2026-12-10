import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createLiveGeminiCaller,
  createLiveOpenAiCaller,
  handleStudentChat,
} from "@/lib/ai/chat-orchestrator";
import type { StudentToolContext } from "@/lib/ai/tools";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { AttendanceRecordSchemaPlaceholder } from "@/lib/api-schemas";
import { isAllowedSameOrigin, sanitizeUserText } from "@/lib/security";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 25;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(800),
  state: AttendanceRecordSchemaPlaceholder.optional(),
});

export async function POST(req: NextRequest) {
  if (!isAllowedSameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > 65_536) {
    return NextResponse.json({ error: "Request body too large." }, { status: 413 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = checkRateLimit(ip);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before sending more questions." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    const rawText = await req.text();
    if (rawText.length > 65_536) {
      return NextResponse.json({ error: "Request body too large." }, { status: 413 });
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400 }
    );
  }
  const cleanMessage = sanitizeUserText(parsed.data.message);
  if (!cleanMessage) {
    return NextResponse.json({ error: "Message cannot be empty." }, { status: 400 });
  }

  // Resolve user identity from session when Supabase is active; NEVER trust userId from request/LLM
  let userId = "local-student";
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      userId = user.id;
    }
  }

  const state = parsed.data.state;
  const ctx: StudentToolContext = {
    userId,
    group: state?.labGroup ?? "A",
    baselines: state?.baselines ?? [],
    records: state?.records ?? [],
    overrides: state?.overrides ?? [],
  };

  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  const primaryCaller = geminiKey
    ? await createLiveGeminiCaller(geminiKey, process.env.GEMINI_MODEL || "gemini-2.5-flash")
    : openAiKey
    ? createLiveOpenAiCaller(openAiKey, process.env.OPENAI_MODEL || "gpt-4o-mini")
    : undefined;

  // Notice: we do NOT log chat content by default (Section 9 Privacy)
  try {
    const response = await handleStudentChat(cleanMessage, ctx, primaryCaller);
    return NextResponse.json(response);
  } catch {
    if (geminiKey && openAiKey) {
      try {
        const openAiFallback = createLiveOpenAiCaller(
          openAiKey,
          process.env.OPENAI_MODEL || "gpt-4o-mini"
        );
        const response = await handleStudentChat(cleanMessage, ctx, openAiFallback);
        return NextResponse.json(response);
      } catch {
        // Fall through to deterministic verified tools
      }
    }
    const fallback = await handleStudentChat(cleanMessage, ctx, undefined);
    return NextResponse.json(fallback);
  }
}
