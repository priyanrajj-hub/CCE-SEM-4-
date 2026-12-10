"use client";

import { useState } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  Grid,
  Layers,
  Mail,
  Sparkles,
  Upload,
} from "lucide-react";
import { QuickHistory } from "@/components/QuickHistory";
import { CircuitOrb3D } from "@/components/ui3d/CircuitOrb3D";
import { Tilt3DCard } from "@/components/ui3d/Tilt3DCard";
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
    <div className="mx-auto max-w-4xl space-y-5">
      <Tilt3DCard intensity={4} className="overflow-hidden rounded-3xl shadow-2xl">
        <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-slate-950 p-5 text-white sm:p-7">
          <img
            src="/images/amrita-chennai-campus.jpg"
            alt="Amrita Vishwa Vidyapeetham Chennai Campus at dusk"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#580820]/95 via-[#7d0d2f]/80 to-slate-950/85"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/30 bg-black/30 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-sky-300 backdrop-blur-sm">
                <span>Amrita Chennai · Vengal · ECE / CCE</span>
              </div>
              <p className="mt-2 font-mono text-[11px] uppercase tracking-wider text-amber-300">
                Amrita School of Engineering · ECE / CCE
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                II Year B.Tech CCE (Sem IV) Setup
              </h1>
              <p className="mt-1.5 text-xs text-rose-100/90 sm:text-sm">
                Step {step} of 2 · Configure your ML Lab batch &amp; portal baseline counts
              </p>
              <p className="mt-2 text-[11px] italic text-amber-200/90">
                &ldquo;Śraddhāvān Labhate Jñānam&rdquo; — Consistency turns 75% rules into an effortless 80%+ buffer.
              </p>
            </div>

            <div className="flex flex-col items-center gap-2 sm:items-end">
              <CircuitOrb3D size={92} className="hidden sm:block" />
              <button
                type="button"
                onClick={() => {
                  void celebrate();
                  loadSampleStarterData(labGroup);
                  onDone?.();
                }}
                className="btn-3d inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/25 bg-[#a4123f] px-4 py-2 text-xs font-bold text-white"
              >
                <Sparkles className="h-4 w-4 text-amber-300" />
                <span>Load Sample Sem IV Data</span>
              </button>
            </div>
          </div>
        </div>
      </Tilt3DCard>

      {step === 1 && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Tilt3DCard className="card-3d overflow-hidden rounded-2xl">
            <div className="relative h-24 overflow-hidden">
              <img
                src="/images/amrita-chennai-campus.jpg"
                alt="Amrita Chennai Campus"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <span className="absolute bottom-2 left-3 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Chennai Campus · AB-005
              </span>
            </div>
            <div className="p-3 text-xs">
              <div className="font-bold text-[var(--text-primary)]">90-Day Sem IV Calendar</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                CD01–CD90 schedule, Saturday Friday-TT swap &amp; exam countdowns.
              </p>
            </div>
          </Tilt3DCard>

          <Tilt3DCard className="card-3d overflow-hidden rounded-2xl">
            <div className="relative h-24 overflow-hidden">
              <img
                src="/images/cce-3d-chip.jpg"
                alt="3D CCE Microchip Core"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <span className="absolute bottom-2 left-3 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
                3D Signal Shield · R.12
              </span>
            </div>
            <div className="p-3 text-xs">
              <div className="font-bold text-[var(--text-primary)]">80% Safety Target</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Deterministic math tracks Confirmed, Expected &amp; Worst Case skips.
              </p>
            </div>
          </Tilt3DCard>

          <Tilt3DCard className="card-3d overflow-hidden rounded-2xl">
            <div className="relative h-24 overflow-hidden">
              <img
                src="/images/ece-lab-bench.jpg"
                alt="ECE & ML Lab Workstation"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <span className="absolute bottom-2 left-3 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                SINE · CNET · ASTRA Labs
              </span>
            </div>
            <div className="p-3 text-xs">
              <div className="font-bold text-[var(--text-primary)]">Grounded RAG Copilot</div>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Zero hallucinations: cites official PDF page + tested TypeScript outputs.
              </p>
            </div>
          </Tilt3DCard>
        </div>
      )}

      {step === 1 ? (
        <div className="card-3d space-y-5 rounded-3xl p-5">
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

          {/* Direct College Email + Amrita Portal Redirect */}
          <div className="space-y-2.5 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Connect Amrita Email &amp; Auto-Collect Your Attendance
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Sign in with your college email, open your Amrita Class Attendance portal tab, and use
              the zero-password <strong>amrita-sync</strong> browser extension (or bookmarklet) to
              auto-collect only your own class marks up to today.
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="https://students.amrita.edu/client/class-attendance?academic_term_id=16"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white"
              >
                <span>Open Amrita Attendance Portal</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <a
                href="/amrita-sync-extension.zip"
                download="amrita-sync-extension.zip"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)]"
              >
                <Download className="h-3.5 w-3.5 text-[#a4123f]" />
                <span>Download Sync Extension (.zip)</span>
              </a>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Extension install: unzip → open <code className="font-mono">chrome://extensions</code>{" "}
              (or <code className="font-mono">edge://extensions</code>) → enable Developer Mode →{" "}
              <strong>Load unpacked</strong> → open your Amrita portal months, then return here.
            </p>
          </div>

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
                        : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-sky-500/40"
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
                <Mail className="h-3.5 w-3.5 text-sky-500" /> Amrita Email (optional)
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

          <button
            type="button"
            onClick={() => setStep(2)}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#a4123f] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#7d0d2f]"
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
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setEntryMode("history")}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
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
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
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
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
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
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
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
              <p className="text-xs text-[var(--text-secondary)]">
                Paste rows from your portal table or CSV (e.g.{" "}
                <code className="font-mono">23CCE211, 14, 16</code>). We never store your password or
                scrape the portal.
              </p>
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
                        min={0}
                        disabled={val.skipped}
                        value={val.attended}
                        onChange={(e) =>
                          setCourseInputs((prev) => ({
                            ...prev,
                            [c.code]: { ...prev[c.code], attended: e.target.value },
                          }))
                        }
                        className="mt-0.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 font-mono text-sm text-[var(--text-primary)] disabled:opacity-40"
                      />
                    </label>
                    <label className="sm:col-span-3">
                      <span className="text-[11px] text-[var(--text-secondary)]">Total held (hrs)</span>
                      <input
                        type="number"
                        min={0}
                        disabled={val.skipped}
                        value={val.conducted}
                        onChange={(e) =>
                          setCourseInputs((prev) => ({
                            ...prev,
                            [c.code]: { ...prev[c.code], conducted: e.target.value },
                          }))
                        }
                        className="mt-0.5 min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 font-mono text-sm text-[var(--text-primary)] disabled:opacity-40"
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
    </div>
  );
}
