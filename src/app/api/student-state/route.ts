import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AttendanceRecordSchemaPlaceholder } from "@/lib/api-schemas";
import { isAllowedSameOrigin } from "@/lib/security";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const SaveStateSchema = AttendanceRecordSchemaPlaceholder.extend({
  profile: z.object({
    name: z.string().max(120).default(""),
    rollNo: z.string().max(40).default(""),
    labGroup: z.enum(["A", "B"]).nullable().default("A"),
    shareOptIn: z.boolean().default(false),
    isClassRep: z.boolean().default(false),
    disclaimerAcceptedAt: z.string().nullable().default(null),
    consentAcceptedAt: z.string().nullable().default(null),
  }),
});

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", authenticated: false });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ mode: "supabase", authenticated: false });
  }

  const [profileRes, baselineRes, recordsRes, overridesRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("attendance_baseline").select("*").eq("user_id", user.id),
    supabase.from("attendance_records").select("*").eq("user_id", user.id),
    supabase.from("class_overrides").select("*").order("created_at", { ascending: false }),
  ]);

  return NextResponse.json({
    mode: "supabase",
    authenticated: true,
    user: { id: user.id, email: user.email },
    profile: profileRes.data,
    baselines: baselineRes.data ?? [],
    records: recordsRes.data ?? [],
    overrides: overridesRes.data ?? [],
  });
}

export async function PUT(req: NextRequest) {
  if (!isAllowedSameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", saved: false }, { status: 200 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 262_144) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = SaveStateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation error" }, { status: 400 });
  }

  const { profile, baselines, records } = parsed.data;

  const { error: pErr } = await supabase.from("profiles").upsert({
    id: user.id,
    name: profile.name,
    roll_no: profile.rollNo,
    lab_group: profile.labGroup,
    share_opt_in: profile.shareOptIn,
    is_class_rep: profile.isClassRep,
    disclaimer_accepted_at: profile.disclaimerAcceptedAt,
    consent_accepted_at: profile.consentAcceptedAt,
    updated_at: new Date().toISOString(),
  });
  if (pErr) {
    return NextResponse.json({ error: pErr.message }, { status: 500 });
  }

  if (baselines.length > 0) {
    const { error: bErr } = await supabase.from("attendance_baseline").upsert(
      baselines.map((b) => ({
        user_id: user.id,
        course_code: b.courseCode,
        attended: b.attended,
        conducted: b.conducted,
        as_of_date: b.asOfDate,
        as_of_period: b.asOfPeriod,
        synced_at: b.syncedAt,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "user_id,course_code" }
    );
    if (bErr) {
      return NextResponse.json({ error: bErr.message }, { status: 500 });
    }
  }

  if (records.length > 0) {
    const { error: rErr } = await supabase.from("attendance_records").upsert(
      records.map((r) => ({
        user_id: user.id,
        date: r.date,
        period_no: r.periodNo,
        course_code: r.courseCode,
        status: r.status,
        source: r.source,
        portal_status: r.portalStatus ?? null,
        note: r.note ?? "",
        updated_at: r.updatedAt,
      })),
      { onConflict: "user_id,date,period_no" }
    );
    if (rErr) {
      return NextResponse.json({ error: rErr.message }, { status: 500 });
    }
  }

  return NextResponse.json({ mode: "supabase", saved: true });
}

export async function DELETE(req: NextRequest) {
  if (!isAllowedSameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ mode: "local", deleted: true });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Delete all user-owned attendance & profile rows under RLS
  await Promise.all([
    supabase.from("attendance_records").delete().eq("user_id", user.id),
    supabase.from("attendance_baseline").delete().eq("user_id", user.id),
    supabase.from("connections").delete().or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`),
    supabase.from("profiles").delete().eq("id", user.id),
  ]);
  await supabase.auth.signOut();
  return NextResponse.json({ mode: "supabase", deleted: true });
}
