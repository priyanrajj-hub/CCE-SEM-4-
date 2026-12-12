"use client";

import { useState } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardPaste,
  Download,
  ExternalLink,
  Grid,
  Layers,
  Mail,
  PlayCircle,
  Sparkles,
  Upload,
} from "lucide-react";
import { CampusPhoto } from "@/components/CampusPhoto";
import { QuickHistory } from "@/components/QuickHistory";
import { VideoGuideModal } from "@/components/VideoGuideModal";
import { CircuitOrb3D } from "@/components/ui3d/CircuitOrb3D";
import { Tilt3DCard } from "@/components/ui3d/Tilt3DCard";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";
import { celebrate } from "@/lib/ui/celebrate";
import {
  inferEffectiveAsOfFromPortalCounts,
  mergeDuplicatePortalRows,
  parsePortalPaste,
} from "@/lib/attendance/engine";
import { verifyCollegeEmailFormat } from "@/lib/auth/email-check";
import {
  COURSES,
  COURSE_MAP,
  INSTRUCTIONAL_DAYS,
  PERIODS,
  toIstDateString,
} from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import { getDaySchedule } from "@/lib/timetable/schedule";
import type { AttendanceBaseline, AttendanceRecord, LabGroup } from "@/lib/types";

interface CourseInputState {
  attended: string;
  conducted: string;
  skipped: boolean;
}

export function OnboardingWizard({ onDone }: { onDone?: () => void }) {
  const {
    state,
    completeOnboarding,
    updateProfileFields,
    pendingExtensionSync,
    applyExtensionSync,
    loadSampleStarterData,
  } = useAppStore();

  const [step, setStep] = useState<1 | 2>(1);
  const [labGroup, setLabGroup] = useState<LabGroup>(state.profile.labGroup ?? "A");
  const [name, setName] = useState(state.profile.name);
  const [rollNo, setRollNo] = useState(state.profile.rollNo);
  const [collegeEmail, setCollegeEmail] = useState(state.profile.collegeEmail ?? "");
  const [emailCheckNote, setEmailCheckNote] = useState<string | null>(null);
  const [entryMode, setEntryMode] = useState<"history" | "counts" | "grid" | "paste">("history");
  const [asOfDate, setAsOfDate] = useState(toIstDateString());
  const [asOfPeriod, setAsOfPeriod] = useState<number>(7);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);

  const [courseInputs, setCourseInputs] = useState<Record<string, CourseInputState>>(() => {
    const initial: Record<string, CourseInputState> = {};
    for (const c of COURSES) {
      const existing = state.baselines.find((b) => b.courseCode === c.code);
      initial[c.code] = {
        attended: existing ? String(existing.attended) : "0",
        conducted: existing ? String(existing.conducted) : "0",
        skipped: Boolean(existing?.skipped),
      };
    }
    return initial;
  });

  // Hour-wise Day Grid (when student only knows percentage; never guesses counts from %)
  const recentCdDays = INSTRUCTIONAL_DAYS.filter((d) => d.date <= toIstDateString()).slice(-10);
  const [gridMarks, setGridMarks] = useState<Record<string, "present" | "absent">>({});

  // Paste portal snapshot inside onboarding
  const [pasteText, setPasteText] = useState("");
  const [pasteConfirmMerge, setPasteConfirmMerge] = useState<string[]>([]);
  const parsedPaste = pasteText.trim() ? parsePortalPaste(pasteText, asOfDate) : null;

  function handleApplyPasteToCounts() {
    if (!parsedPaste || parsedPaste.errors.length > 0) return;
    const effectiveMerge =
      pasteConfirmMerge.length > 0 ? pasteConfirmMerge : parsedPaste.duplicateCourseCodes;
    const merged = mergeDuplicatePortalRows(parsedPaste.rows, effectiveMerge);
    if (parsedPaste.detectedStudentName && !name) {
      setName(parsedPaste.detectedStudentName);
    }
    if (parsedPaste.detectedGroupHint) {
      setLabGroup(parsedPaste.detectedGroupHint);
    }
    const next = { ...courseInputs };
    for (const r of merged) {
      if (r.courseCode && next[r.courseCode]) {
        next[r.courseCode] = {
          attended: String(r.attended),
          conducted: String(r.conducted),
          skipped: false,
        };
      }
    }
    setCourseInputs(next);
    setEntryMode("counts");
  }

  function handleFinish() {
    setErrorMsg(null);
    const nowIso = new Date().toISOString();

    if (entryMode === "grid") {
      // Compute exact counts from explicitly marked hour-wise grid cells
      const counts = new Map<string, { attended: number; conducted: number }>();
      const extraRecords: AttendanceRecord[] = [];
      for (const [key, status] of Object.entries(gridMarks)) {
        const [date, pStr, code] = key.split("#");
        const curr = counts.get(code) ?? { attended: 0, conducted: 0 };
        curr.conducted += 1;
        if (status === "present") curr.attended += 1;
        counts.set(code, curr);
        extraRecords.push({
          date,
          periodNo: Number(pStr),
          courseCode: code,
          status: status === "present" ? "confirmed_present" : "confirmed_absent",
          source: "portal",
          portalStatus: status,
          updatedAt: nowIso,
        });
      }
      const latestGridDate = recentCdDays[recentCdDays.length - 1]?.date ?? asOfDate;
      const baselines: AttendanceBaseline[] = COURSES.map((c) => {
        const cnt = counts.get(c.code) ?? { attended: 0, conducted: 0 };
        return {
          courseCode: c.code,
          attended: cnt.attended,
          conducted: cnt.conducted,
          asOfDate: latestGridDate,
          asOfPeriod: 7,
          syncedAt: nowIso,
        };
      });
      completeOnboarding({ labGroup, name, rollNo, baselines, extraRecords });
      if (collegeEmail.trim()) {
        updateProfileFields({ collegeEmail: collegeEmail.trim().toLowerCase() });
      }
      onDone?.();
      return;
    }

    const baselines: AttendanceBaseline[] = [];
    for (const c of COURSES) {
      const row = courseInputs[c.code];
      if (row.skipped) {
        baselines.push({
          courseCode: c.code,
          attended: 0,
          conducted: 0,
          asOfDate,
          asOfPeriod,
          syncedAt: nowIso,
          skipped: true,
        });
        continue;
      }
      if (!/^\d+$/.test(row.attended.trim()) || !/^\d+$/.test(row.conducted.trim())) {
        setErrorMsg(`${c.code} (${c.title}): enter whole non-negative numbers or click Skip.`);
        return;
      }
      const attended = Number(row.attended.trim());
      const conducted = Number(row.conducted.trim());
      if (attended > conducted) {
        setErrorMsg(
          `${c.code} (${c.title}): present (${attended}) cannot exceed total held (${conducted}).`
        );
        return;
      }
      const eff = inferEffectiveAsOfFromPortalCounts(
        c.code,
        conducted,
        labGroup,
        asOfDate,
        asOfPeriod,
        state.overrides
      );
      baselines.push({
        courseCode: c.code,
        attended,
        conducted,
        asOfDate: eff.asOfDate,
        asOfPeriod: eff.asOfPeriod,
        syncedAt: nowIso,
      });
    }

    completeOnboarding({ labGroup, name, rollNo, baselines });
    if (collegeEmail.trim()) {
      updateProfileFields({ collegeEmail: collegeEmail.trim().toLowerCase() });
    }
    onDone?.();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <VideoGuideModal open={videoOpen} onClose={() => setVideoOpen(false)} />
      {/* Editorial Real-Photo Split Hero */}
      <div className="card-3d overflow-hidden rounded-3xl">
        <div className="grid items-stretch md:grid-cols-12">
          <div className="flex flex-col justify-between p-5 sm:p-7 md:col-span-7">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#a4123f]/10 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#a4123f] dark:bg-[#a4123f]/25 dark:text-rose-300">
                <span>Amrita Vishwa Vidyapeetham · Chennai</span>
              </div>
              <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                II Year B.Tech CCE (Sem IV) Setup
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                Step {step} of 2 ·{" "}
                {step === 1
                  ? "Pick your SINE Lab batch, enter student details, then sync your entire portal attendance in one Ctrl+A paste."
                  : "Open students.amrita.edu, press Ctrl+A then Ctrl+C, and paste below to auto-fill all courses."}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setVideoOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-bold text-[var(--text-primary)] transition hover:border-[#a4123f]/50"
              >
                <PlayCircle className="h-4 w-4 text-[#a4123f]" />
                <span>How-To Video</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void celebrate();
                  loadSampleStarterData(labGroup);
                  onDone?.();
                }}
                className="btn-3d inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#a4123f] px-4 py-2 text-xs font-bold text-white"
              >
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span>Load Sample Sem IV Data</span>
              </button>
            </div>
          </div>

          <div className="relative min-h-[210px] overflow-hidden bg-slate-100 dark:bg-slate-900 md:col-span-5">
            <CampusPhoto
              src={AMRITA_MEDIA.campusCourtyard.src}
              fallback={AMRITA_MEDIA.campusCourtyard.fallback}
              alt={AMRITA_MEDIA.campusCourtyard.alt}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-3.5 text-white">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Vengal · Chennai Campus
              </div>
              <div className="text-xs font-semibold">ECE &amp; Computer Communication Engg.</div>
            </div>
            <CircuitOrb3D size={56} className="sr-only" />
          </div>
        </div>
      </div>

      {step === 1 ? (
        <div className="card-3d space-y-5 rounded-3xl p-5 sm:p-6">
          {pendingExtensionSync && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 p-3.5 text-xs">
              <div>
                <div className="font-bold text-emerald-800 dark:text-emerald-300">
                  Detected {pendingExtensionSync.count} classes from your logged-in Amrita Portal!
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Select Group A or B below, then click Apply to auto-fill all courses up to today.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (collegeEmail.trim()) {
                    updateProfileFields({ collegeEmail: collegeEmail.trim().toLowerCase() });
                  }
                  applyExtensionSync(labGroup);
                  onDone?.();
                }}
                className="min-h-[42px] rounded-xl bg-emerald-600 px-4 font-bold text-white"
              >
                Apply &amp; Open Dashboard
              </button>
            </div>
          )}

          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              1. Which ML Lab batch (23CCE285) are you in?
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Your lab group determines whether SINE Lab runs on Wednesday P2–P4 or Friday P2–P4.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(["A", "B"] as const).map((grp) => {
                const active = labGroup === grp;
                return (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setLabGroup(grp)}
                    className={`min-h-[68px] rounded-xl border p-4 text-left transition ${
                      active
                        ? "border-[#a4123f] bg-[#a4123f]/10 ring-2 ring-[#a4123f]/40"
                        : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[#a4123f]/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                        Group {grp}
                      </span>
                      {active && <Check className="h-4 w-4 text-[#a4123f]" />}
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {grp === "A"
                        ? "23CCE285 ML Lab on Wednesday (P2–P4, SINE Lab) · 57 planned hrs"
                        : "23CCE285 ML Lab on Friday (P2–P4, SINE Lab) · 48 planned hrs"}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Name (optional, local only — never sent to AI)
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Student Name"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </label>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Roll No (optional, private)
              <input
                type="text"
                value={rollNo}
                onChange={(e) => setRollNo(e.target.value)}
                placeholder="e.g. CH.EN.U4CCE25XXX"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
              />
            </label>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-[#a4123f]" /> Amrita Email (optional)
              </span>
              <input
                type="email"
                value={collegeEmail}
                onChange={(e) => {
                  const v = e.target.value;
                  setCollegeEmail(v);
                  if (!v.trim()) {
                    setEmailCheckNote(null);
                    return;
                  }
                  const res = verifyCollegeEmailFormat(v);
                  if (res.valid) {
                    setEmailCheckNote(`Verified ${res.inferredCampus} student domain`);
                    if (res.inferredRollHint && !rollNo) setRollNo(res.inferredRollHint);
                  } else {
                    setEmailCheckNote(res.reason ?? "Invalid email");
                  }
                }}
                placeholder="roll@ch.students.amrita.edu"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              {emailCheckNote && (
                <span className="mt-1 block text-[11px] font-medium text-sky-600 dark:text-sky-400">
                  {emailCheckNote}
                </span>
              )}
            </label>
          </div>

          <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs">
            <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
              Optional: Open Amrita Portal now or install Chrome Auto-Sync Extension (.zip)
            </summary>
            <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
              Step 2 supports direct <strong>Ctrl+A → Ctrl+C → Paste</strong> from{" "}
              <code className="font-mono">students.amrita.edu</code> with zero extensions needed, or
              you can install the zero-password extension below.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <a
                href="https://students.amrita.edu/client/class-attendance?academic_term_id=16"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white"
              >
                <span>Open Amrita Attendance Portal</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href="/amrita-sync-extension.zip"
                download="amrita-sync-extension.zip"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)]"
              >
                <Download className="h-3.5 w-3.5 text-[#a4123f]" />
                <span>Download Sync Extension (.zip)</span>
              </a>
            </div>
          </details>

          <button
            type="button"
            onClick={() => setStep(2)}
            className="btn-3d inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#a4123f] px-4 py-3 text-sm font-bold text-white"
          >
            <span>Continue to Portal Counts</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                2. Enter Portal Counts (classes/hours, not days)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Enter &ldquo;0 of 0&rdquo; or Skip for courses not yet updated on students.amrita.edu.
              </p>
            </div>
            <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap">
              <button
                type="button"
                onClick={() => setEntryMode("history")}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  entryMode === "history"
                    ? "bg-[#a4123f] text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <CalendarCheck2 className="h-3.5 w-3.5" />
                Fill Past Classes
              </button>
              <button
                type="button"
                onClick={() => setEntryMode("counts")}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  entryMode === "counts"
                    ? "bg-[#a4123f] text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Counts
              </button>
              <button
                type="button"
                onClick={() => setEntryMode("grid")}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  entryMode === "grid"
                    ? "bg-[#a4123f] text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <Grid className="h-3.5 w-3.5" />
                Hour-wise Grid
              </button>
              <button
                type="button"
                onClick={() => setEntryMode("paste")}
                className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  entryMode === "paste"
                    ? "bg-[#a4123f] text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Paste Table
              </button>
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" /> As of date (IST)
              </span>
              <input
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)]"
              />
            </label>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              As of period
              <select
                value={asOfPeriod}
                onChange={(e) => setAsOfPeriod(Number(e.target.value))}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-sm text-[var(--text-primary)]"
              >
                <option value={0}>Before P1 (start of day)</option>
                {PERIODS.map((p) => (
                  <option key={p.periodNo} value={p.periodNo}>
                    After {p.label} ({p.endTime})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {entryMode === "history" && (
            <QuickHistory
              compactConfirm
              onDone={() => {
                updateProfileFields({
                  labGroup,
                  name: name.trim(),
                  rollNo: rollNo.trim().toUpperCase(),
                  collegeEmail: collegeEmail.trim().toLowerCase(),
                  onboardingCompleted: true,
                });
                onDone?.();
              }}
            />
          )}

          {entryMode === "paste" && (
            <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 flex-1 text-xs text-[var(--text-secondary)]">
                  Paste rows from your portal table or CSV (e.g.{" "}
                  <code className="font-mono">23CCE211, 14, 16</code>). We never store your password or
                  scrape the portal.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    navigator.clipboard
                      ?.readText()
                      .then((t) => {
                        if (t) setPasteText(t);
                      })
                      .catch(() => undefined)
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-bold text-[var(--text-primary)]"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-sky-500" />
                  <span>Paste</span>
                </button>
              </div>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"23CCE211\t14\t16\n23CCE212\t12\t16"}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3 font-mono text-xs text-[var(--text-primary)]"
              />
              {parsedPaste?.duplicateCourseCodes.map((code) => (
                <label
                  key={code}
                  className="flex items-center gap-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200"
                >
                  <input
                    type="checkbox"
                    checked={pasteConfirmMerge.includes(code)}
                    onChange={(e) =>
                      setPasteConfirmMerge((prev) =>
                        e.target.checked ? [...prev, code] : prev.filter((x) => x !== code)
                      )
                    }
                  />
                  <span>
                    Found multiple portal rows for <strong>{code}</strong> ({COURSE_MAP[code]?.title}).
                    Group them into one course?
                  </span>
                </label>
              ))}
              {parsedPaste?.errors.map((err, idx) => (
                <p key={idx} className="text-xs text-red-500">
                  {err}
                </p>
              ))}
              <button
                type="button"
                onClick={handleApplyPasteToCounts}
                disabled={!parsedPaste || parsedPaste.rows.length === 0 || parsedPaste.errors.length > 0}
                className="min-h-[44px] rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Preview &amp; Fill Course Counts
              </button>
            </div>
          )}

          {entryMode === "grid" && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Only know your portal percentage? Mark the recent hour-wise portal cells below instead
                of guessing counts. Blank cells stay pending.
              </p>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {recentCdDays.map((day) => {
                  const sched = getDaySchedule(day.date, labGroup);
                  if (sched.classes.length === 0) return null;
                  return (
                    <div
                      key={day.date}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                    >
                      <div className="mb-1.5 font-mono text-xs font-bold text-[var(--text-primary)]">
                        {day.date} ({day.weekday} · {day.cdCode})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {sched.classes.map((cls) => {
                          const key = `${day.date}#${cls.periodNo}#${cls.courseCode}`;
                          const val = gridMarks[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                setGridMarks((prev) => {
                                  const next = { ...prev };
                                  if (!val) next[key] = "present";
                                  else if (val === "present") next[key] = "absent";
                                  else delete next[key];
                                  return next;
                                })
                              }
                              className={`min-h-[40px] rounded-lg border px-2.5 py-1 font-mono text-xs ${
                                val === "present"
                                  ? "border-emerald-500 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                                  : val === "absent"
                                  ? "border-red-500 bg-red-500/20 text-red-700 dark:text-red-300"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)]"
                              }`}
                            >
                              P{cls.periodNo} {cls.courseCode.replace("23CCE", "")}{" "}
                              {val === "present" ? "✓" : val === "absent" ? "✗" : "?"}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {entryMode === "counts" && (
            <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
              {COURSES.map((c) => {
                const val = courseInputs[c.code];
                return (
                  <div
                    key={c.code}
                    className="grid items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-5">
                      <div className="font-mono text-xs font-bold text-[#a4123f] dark:text-sky-400">
                        {c.code} · {c.room}
                      </div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">{c.title}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">{c.faculty}</div>
                    </div>
                    <label className="sm:col-span-3">
                      <span className="text-[11px] text-[var(--text-secondary)]">Present (hrs)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        disabled={val.skipped}
                        value={val.attended}
                        onChange={(e) =>
                          setCourseInputs((prev) => ({
                            ...prev,
                            [c.code]: { ...prev[c.code], attended: e.target.value },
                          }))
                        }
                        className="mt-0.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 font-mono text-base text-[var(--text-primary)] disabled:opacity-40 sm:text-sm"
                      />
                    </label>
                    <label className="sm:col-span-3">
                      <span className="text-[11px] text-[var(--text-secondary)]">Total held (hrs)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        disabled={val.skipped}
                        value={val.conducted}
                        onChange={(e) =>
                          setCourseInputs((prev) => ({
                            ...prev,
                            [c.code]: { ...prev[c.code], conducted: e.target.value },
                          }))
                        }
                        className="mt-0.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 font-mono text-base text-[var(--text-primary)] disabled:opacity-40 sm:text-sm"
                      />
                    </label>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCourseInputs((prev) => ({
                            ...prev,
                            [c.code]: { ...prev[c.code], skipped: !prev[c.code].skipped },
                          }))
                        }
                        className={`min-h-[40px] rounded-lg px-2.5 text-xs font-semibold ${
                          val.skipped
                            ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                            : "bg-[var(--bg-card)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {val.skipped ? "Skipped" : "Skip"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-semibold text-red-600 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[48px] rounded-xl border border-[var(--border-subtle)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleFinish}
              className="min-h-[48px] flex-1 rounded-xl bg-[#a4123f] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#7d0d2f]"
            >
              Save &amp; Open Dashboard
            </button>
          </div>
        </div>
      )}

      {/* All Sem IV Features Showcase Gallery with Real Amrita Chennai Photos */}
      <section className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-[var(--text-secondary)]">
            Inside Your CCE Sem IV Workspace
          </h2>
          <span className="font-mono text-[11px] font-semibold text-[#a4123f] dark:text-sky-400">
            Official Chennai Campus &amp; Lab Edition
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Tilt3DCard className="card-3d overflow-hidden rounded-2xl">
            <div className="relative h-36 overflow-hidden bg-slate-200">
              <CampusPhoto
                src={AMRITA_MEDIA.aiStudentsLab.src}
                fallback={AMRITA_MEDIA.aiStudentsLab.fallback}
                alt={AMRITA_MEDIA.aiStudentsLab.alt}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                1 · Ctrl+A Portal Sync
              </span>
            </div>
            <div className="p-3.5 text-xs">
              <div className="font-bold text-[var(--text-primary)]">Zero-Password Import + 80% Shield</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Copy your Amrita attendance page once to track Confirmed, Expected &amp; Worst Case skips.
              </p>
            </div>
          </Tilt3DCard>

          <Tilt3DCard className="card-3d overflow-hidden rounded-2xl">
            <div className="relative h-36 overflow-hidden bg-slate-200">
              <CampusPhoto
                src={AMRITA_MEDIA.sineLab.src}
                fallback={AMRITA_MEDIA.sineLab.fallback}
                alt={AMRITA_MEDIA.sineLab.alt}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                2 · Live Timetable &amp; What-If
              </span>
            </div>
            <div className="p-3.5 text-xs">
              <div className="font-bold text-[var(--text-primary)]">Today IST + Friday Skip Preview</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Shows AB-005 rooms, SINE/ASTRA/CNET labs, tomorrow auto-switch &amp; risk before-after math.
              </p>
            </div>
          </Tilt3DCard>

          <Tilt3DCard className="card-3d overflow-hidden rounded-2xl">
            <div className="relative h-36 overflow-hidden bg-slate-200">
              <CampusPhoto
                src={AMRITA_MEDIA.campusWalkway.src}
                fallback={AMRITA_MEDIA.campusWalkway.fallback}
                alt={AMRITA_MEDIA.campusWalkway.alt}
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                3 · RAG Chat &amp; Peer Privacy
              </span>
            </div>
            <div className="p-3.5 text-xs">
              <div className="font-bold text-[var(--text-primary)]">90-Day Calendar, Cited AI &amp; Log Out</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Official PDF citations, masked classmate free-slot matching, CSV/.ics export &amp; clean Log Out.
              </p>
            </div>
          </Tilt3DCard>
        </div>
      </section>
    </div>
  );
}
