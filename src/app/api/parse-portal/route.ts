import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mergeDuplicatePortalRows, parsePortalPaste } from "@/lib/attendance/engine";
import { COURSE_MAP, resolveCourseCode } from "@/lib/seed/cce-sem4";
import { isAllowedSameOrigin, sanitizeUserText } from "@/lib/security";

const ParsePortalRequestSchema = z.object({
  rawText: z.string().min(2).max(50_000),
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const AiExtractedSchema = z.object({
  rows: z.array(
    z.object({
      courseCode: z.string(),
      attended: z.number().int().min(0),
      conducted: z.number().int().min(0),
    })
  ),
});

async function tryAiPortalExtraction(anonymizedText: string) {
  const prompt = `Extract Amrita B.Tech CCE Sem IV course attendance counts from the pasted table text below.
Return ONLY valid JSON matching: {"rows":[{"courseCode":"23CCE211","attended":7,"conducted":10}]}.
Use "Total" as conducted and "Present" as attended. Do NOT invent rows or numbers.

TEXT:
${anonymizedText.slice(0, 12000)}`;

  const openAiKey = process.env.OPENAI_API_KEY;
  if (openAiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (content) {
          const parsed = AiExtractedSchema.safeParse(JSON.parse(content));
          if (parsed.success) return parsed.data.rows;
        }
      }
    } catch {
      // fall through
    }
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-2.5-flash"}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0, responseMimeType: "application/json" },
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const txt = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) {
          const parsed = AiExtractedSchema.safeParse(JSON.parse(txt));
          if (parsed.success) return parsed.data.rows;
        }
      }
    } catch {
      // fall through
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  if (!isAllowedSameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 65_536) {
      return NextResponse.json({ error: "Payload too large." }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsedReq = ParsePortalRequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const cleanText = sanitizeUserText(parsedReq.data.rawText);
  const det = parsePortalPaste(cleanText, parsedReq.data.asOfDate);

  if (det.rows.length > 0 && det.errors.length === 0) {
    const merged = mergeDuplicatePortalRows(det.rows, det.duplicateCourseCodes);
    return NextResponse.json({
      via: "deterministic",
      rows: merged,
      duplicateCourseCodes: det.duplicateCourseCodes,
      detectedStudentName: det.detectedStudentName,
      detectedGroupHint: det.detectedGroupHint,
      errors: [],
    });
  }

  // Strip personal header lines before optional AI structured extraction
  const anonymized = cleanText
    .replace(/Student Portal[^\n]*\n[^\n]*/i, "")
    .replace(/\bCH\.EN\.U\d[A-Z]{3}\d{5}\b/gi, "[ROLL]");

  const aiRows = await tryAiPortalExtraction(anonymized);
  if (aiRows && aiRows.length > 0) {
    const validatedRows = aiRows
      .map((r) => {
        const code = resolveCourseCode(r.courseCode);
        if (!code || !COURSE_MAP[code] || r.attended > r.conducted) return null;
        return {
          rawCourseLabel: code,
          courseCode: code,
          attended: r.attended,
          conducted: r.conducted,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (validatedRows.length > 0) {
      const merged = mergeDuplicatePortalRows(
        validatedRows,
        Array.from(new Set(validatedRows.map((v) => v.courseCode)))
      );
      return NextResponse.json({
        via: "ai",
        rows: merged,
        duplicateCourseCodes: [],
        detectedStudentName: det.detectedStudentName,
        detectedGroupHint: det.detectedGroupHint,
        errors: [],
      });
    }
  }

  return NextResponse.json(
    {
      via: "deterministic",
      rows: [],
      duplicateCourseCodes: [],
      errors: det.errors.length > 0 ? det.errors : ["Could not parse attendance rows."],
    },
    { status: 422 }
  );
}
