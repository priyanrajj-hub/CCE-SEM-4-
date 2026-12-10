import { NextResponse } from "next/server";
import { RAG_CHUNKS } from "@/lib/ai/rag";
import { APP_TIMEZONE, INSTRUCTIONAL_DAYS } from "@/lib/seed/cce-sem4";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    timezone: APP_TIMEZONE,
    instructionalDays: INSTRUCTIONAL_DAYS.length,
    ragChunks: RAG_CHUNKS.length,
    supabaseConfigured: isSupabaseServerConfigured(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}
