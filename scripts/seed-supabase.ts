/**
 * Seeds Supabase tables (courses, periods, timetable_slots, calendar_days, documents, chunks)
 * Usage: npx tsx scripts/seed-supabase.ts
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local
 */
import { createClient } from "@supabase/supabase-js";
import ragChunks from "../src/data/rag-chunks.json";
import {
  CALENDAR_DAYS,
  COURSES,
  PERIODS,
  TIMETABLE_SLOTS,
} from "../src/lib/seed/cce-sem4";

async function embedText(text: string, apiKey: string): Promise<number[] | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { parts: [{ text: text.slice(0, 4000) }] },
        }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: { values?: number[] } };
    return data.embedding?.values ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before running seed.");
  }

  const supabase = createClient(url, serviceKey);

  await supabase.from("courses").upsert(
    COURSES.map((c) => ({
      code: c.code,
      short_code: c.shortCode,
      title: c.title,
      faculty: c.faculty,
      ltp: c.ltp,
      credits: c.credits,
      room: c.room,
      is_pass_fail: Boolean(c.isPassFail),
    }))
  );

  await supabase.from("periods").upsert(
    PERIODS.map((p) => ({
      period_no: p.periodNo,
      label: p.label,
      start_time: p.startTime,
      end_time: p.endTime,
      is_break: Boolean(p.isBreak),
      is_remedial: Boolean(p.isRemedial),
    }))
  );

  await supabase.from("timetable_slots").upsert(
    TIMETABLE_SLOTS.map((s) => ({
      weekday: s.weekday,
      period_no: s.periodNo,
      course_code: s.courseCode,
      lab_group: s.labGroup,
      room_override: s.roomOverride ?? null,
    })),
    { onConflict: "weekday,period_no,lab_group" }
  );

  await supabase.from("calendar_days").upsert(
    CALENDAR_DAYS.map((d) => ({
      date: d.date,
      weekday: d.weekday,
      cd_code: d.cdCode,
      day_type: d.dayType,
      follows_weekday: d.followsWeekday,
      note: d.note,
    }))
  );

  const uniqueFiles = Array.from(new Set(ragChunks.map((c) => c.file)));
  const docIdMap = new Map<string, string>();
  for (const fileName of uniqueFiles) {
    const first = ragChunks.find((c) => c.file === fileName)!;
    const maxPage = Math.max(...ragChunks.filter((c) => c.file === fileName).map((c) => c.page));
    const { data, error } = await supabase
      .from("documents")
      .upsert({ file_name: fileName, version: first.version, semester: first.semester, total_pages: maxPage }, { onConflict: "file_name" })
      .select("id")
      .single();
    if (error) throw error;
    docIdMap.set(fileName, data.id);
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  for (const ch of ragChunks) {
    const embedding = geminiKey ? await embedText(ch.content, geminiKey) : null;
    await supabase.from("chunks").upsert({
      id: ch.id,
      document_id: docIdMap.get(ch.file),
      file_name: ch.file,
      page: ch.page,
      version: ch.version,
      semester: ch.semester,
      section: ch.section,
      content: ch.content,
      embedding,
    });
  }

  console.log(`Seeded ${COURSES.length} courses, ${CALENDAR_DAYS.length} calendar days, and ${ragChunks.length} RAG chunks.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
