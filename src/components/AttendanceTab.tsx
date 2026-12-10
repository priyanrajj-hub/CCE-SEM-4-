"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CalendarCheck2,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { CampusPhoto } from "@/components/CampusPhoto";
import { QuickHistory } from "@/components/QuickHistory";
import { RiskBadge } from "@/components/RiskBadge";
import { AttendanceRing3D } from "@/components/ui3d/AttendanceRing3D";
import { Tilt3DCard } from "@/components/ui3d/Tilt3DCard";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";
import { celebrate } from "@/lib/ui/celebrate";
import {
  inferEffectiveAsOfFromPortalCounts,
  mergeDuplicatePortalRows,
  parsePortalPaste,
  simulateAbsence,
  type PortalSnapshotRow,
} from "@/lib/attendance/engine";
import { COURSE_MAP, toIstDateString } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import { generateAttendanceCsv } from "@/lib/timetable/schedule";
import type { AttendanceRecord } from "@/lib/types";

export function AttendanceTab() {
  const {
    state,
    activeGroup,
    evaluations,
    lastSyncedAt,
    applyPortalImport,
    dismissDispute,
    saveMultipleRecords,
    updateProfileFields,
  } = useAppStore();

  // What-If Simulator State
  const [simDates, setSimDates] = useState<string[]>(() => {
    // Default to upcoming Friday in IST
    const now = new Date();
    const todayIso = toIstDateString(now);
    const dt = new Date(`${todayIso}T12:00:00+05:30`);
    const day = dt.getUTCDay();
    const delta = (5 - day + 7) % 7 || 7;
    dt.setUTCDate(dt.getUTCDate() + delta);
    return [toIstDateString(dt)];
  });
  const [newSimDate, setNewSimDate] = useState("");
  const [showWhatIf, setShowWhatIf] = useState(true);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Portal Import & QuickHistory Modal State
  const [showImport, setShowImport] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [pasteRaw, setPasteRaw] = useState("");
  const [importAsOfDate, setImportAsOfDate] = useState(toIstDateString());
  const [confirmMergeCodes, setConfirmMergeCodes] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const simResult = useMemo(
    () =>
      simulateAbsence({
        group: activeGroup,
        baselines: state.baselines,
        records: state.records,
        targets: simDates.map((d) => ({ date: d })),
        overrides: state.overrides,
      }),
    [activeGroup, state.baselines, state.records, simDates, state.overrides]
  );

  const parsedImport = useMemo(
    () => (pasteRaw.trim() ? parsePortalPaste(pasteRaw, importAsOfDate) : null),
    [pasteRaw, importAsOfDate]
  );

  function handleSaveSimulatedAbsence() {
    const entries: Array<{
      date: string;
      periodNo: number;
      courseCode: string;
      status: AttendanceRecord["status"];
    }> = [];
    for (const t of simResult.targets) {
      for (const cls of t.classesImpacted) {
        entries.push({
          date: t.date,
          periodNo: cls.periodNo,
          courseCode: cls.courseCode,
          status: "absent",
        });
      }
    }
    if (entries.length > 0) {
      saveMultipleRecords(entries);
    }
    setConfirmSaveOpen(false);
  }

  function handleConfirmImport() {
    if (!parsedImport || parsedImport.errors.length > 0) return;
    const effectiveMerge =
      confirmMergeCodes.length > 0 ? confirmMergeCodes : parsedImport.duplicateCourseCodes;
    const merged = mergeDuplicatePortalRows(parsedImport.rows, effectiveMerge);
    const effectiveGroup = parsedImport.detectedGroupHint ?? activeGroup;
    const snapshotRows: PortalSnapshotRow[] = merged
      .filter((r) => r.courseCode !== null)
      .map((r) => {
        const eff = inferEffectiveAsOfFromPortalCounts(
          r.courseCode!,
          r.conducted,
          effectiveGroup,
          importAsOfDate,
          7,
          state.overrides
        );
        return {
          courseCode: r.courseCode!,
          attended: r.attended,
          conducted: r.conducted,
          asOfDate: eff.asOfDate,
          asOfPeriod: eff.asOfPeriod,
        };
      });
    if (parsedImport.detectedStudentName && !state.profile.name) {
      updateProfileFields({ name: parsedImport.detectedStudentName });
    }
    if (parsedImport.detectedGroupHint) {
      updateProfileFields({ labGroup: parsedImport.detectedGroupHint });
    }
    applyPortalImport(snapshotRows);
    void celebrate();
    setShowImport(false);
    setPasteRaw("");
  }

  function handleExportCsv() {
    const csv = generateAttendanceCsv(evaluations);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cce-sem4-attendance-group-${activeGroup}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  const safeCourses = evaluations.filter((e) => e.riskLevel === "safe").length;
  const riskCourses = evaluations.filter((e) => e.riskLevel === "risk").length;
  const veryRiskyCourses = evaluations.filter((e) => e.riskLevel === "very_risky").length;
  const pendingPortalCourses = evaluations.filter((e) => e.riskLevel === "not_updated").length;

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="card-3d flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <CampusPhoto
            src={AMRITA_MEDIA.sineLab.src}
            fallback={AMRITA_MEDIA.sineLab.fallback}
            alt={AMRITA_MEDIA.sineLab.alt}
            className="hidden h-12 w-16 rounded-xl border border-[var(--border-subtle)] object-cover sm:block"
          />
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Course-Wise Attendance (80% Target · 75% R.12 Floor)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Last synced:{" "}
              <span className="font-mono">
                {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString("en-IN") : "Not synced yet"}
              </span>{" "}
              · Warnings &amp; skips use <strong>Worst Case</strong>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowWhatIf((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-700 dark:text-sky-300"
          >
            <Calculator className="h-4 w-4" />
            <span>What-If Simulator</span>
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300"
          >
            <CalendarCheck2 className="h-4 w-4" />
            <span>Fill Past Classes</span>
          </button>
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#a4123f] px-3 py-2 text-xs font-bold text-white"
          >
            <Upload className="h-4 w-4" />
            <span>Sync Portal</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]"
          >
            <Download className="h-4 w-4" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {showHistory && <QuickHistory onDone={() => setShowHistory(false)} />}

      {/* Reminders & Discrepancies */}
      {(state.reminders.length > 0 || state.timetableDiscrepancies.length > 0) && (
        <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
            <ShieldAlert className="h-4 w-4" />
            <span>Faculty Lag &amp; Portal Reconciliation Notices</span>
          </div>
          {state.reminders.map((rem, idx) => (
            <p key={idx} className="text-[var(--text-primary)]">
              • {rem}
            </p>
          ))}
          {state.timetableDiscrepancies.map((d, idx) => (
            <p key={idx} className="text-[var(--text-primary)]">
              • {d.message}
            </p>
          ))}
        </div>
      )}

      {/* Faculty Disputes ("Check with faculty") */}
      {state.disputes.map((d) => (
        <div
          key={d.id}
          className="space-y-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-rose-700 dark:text-rose-300">
              Check with faculty: {d.courseCode} {d.courseTitle} ({d.date} P{d.periodNo})
            </span>
            <button
              type="button"
              onClick={() => dismissDispute(d.id)}
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:underline"
            >
              Dismiss
            </button>
          </div>
          <p className="text-[var(--text-primary)]">
            You marked <strong>{d.studentStatus}</strong>, but portal recorded{" "}
            <strong>{d.portalStatus}</strong>. Faculty: <strong>{d.faculty}</strong>.
          </p>
          <div className="rounded-xl bg-[var(--bg-card)] p-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
            {d.politeMessage}
          </div>
          <button
            type="button"
            onClick={() => copyText(d.id, d.politeMessage)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--bg-card)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] shadow-sm"
          >
            {copiedId === d.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedId === d.id ? "Copied!" : "Copy polite message"}</span>
          </button>
        </div>
      ))}

      {/* Portal Paste / CSV Import Modal Panel */}
      {showImport && (
        <div className="space-y-3 rounded-2xl border border-sky-500/40 bg-[var(--bg-card)] p-4 shadow-md">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <FileSpreadsheet className="h-4 w-4 text-sky-500" />
              Portal Sync &amp; Reconciliation Preview
            </h3>
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="text-xs text-[var(--text-secondary)]"
            >
              Close
            </button>
          </div>
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-[var(--text-primary)]">
                3-Step Safe Portal Sync (No Password Shared, No Scraping)
              </strong>
              <a
                href="https://students.amrita.edu/client/class-attendance?academic_term_id=16"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <span>Open Amrita Portal</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <p className="mt-1">
              1. Log into your open Amrita Student Portal tab. · 2. Select &amp; copy your
              Sem IV attendance table. · 3. Paste below — re-syncing <strong>replaces</strong>{" "}
              confirmed counts (never adds twice).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Snapshot As-Of Date:
              <input
                type="date"
                value={importAsOfDate}
                onChange={(e) => setImportAsOfDate(e.target.value)}
                className="ml-2 min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
              />
            </label>
          </div>
          <textarea
            rows={5}
            value={pasteRaw}
            onChange={(e) => setPasteRaw(e.target.value)}
            placeholder={"23CCE211\t15\t17\n23CCE214\t16\t20"}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3 font-mono text-xs text-[var(--text-primary)]"
          />
          {parsedImport && (
            <div className="space-y-2 rounded-xl bg-[var(--bg-elevated)] p-3 text-xs">
              <div className="font-bold text-[var(--text-primary)]">
                Preview ({parsedImport.rows.length} row(s))
              </div>
              {parsedImport.duplicateCourseCodes.map((code) => (
                <label key={code} className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={confirmMergeCodes.includes(code)}
                    onChange={(e) =>
                      setConfirmMergeCodes((prev) =>
                        e.target.checked ? [...prev, code] : prev.filter((x) => x !== code)
                      )
                    }
                  />
                  <span>
                    Group duplicate portal rows for {code} ({COURSE_MAP[code]?.title})?
                  </span>
                </label>
              ))}
              {parsedImport.errors.map((err, i) => (
                <p key={i} className="text-red-500">
                  {err}
                </p>
              ))}
              <div className="grid gap-1 sm:grid-cols-2">
                {parsedImport.rows.map((r, i) => (
                  <div key={i} className="font-mono text-[11px] text-[var(--text-secondary)]">
                    {r.courseCode ?? "UNMATCHED"} ({r.rawCourseLabel}): {r.attended}/{r.conducted}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={parsedImport.rows.length === 0 || parsedImport.errors.length > 0}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#a4123f] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Confirm &amp; Reconcile Portal Counts</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* What-If Simulator */}
      {showWhatIf && (
        <div className="space-y-3 rounded-2xl border border-sky-500/30 bg-[var(--bg-card)] p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                What-If Absence Simulator{" "}
                <span className="ml-1 rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] uppercase text-sky-600 dark:text-sky-300">
                  Projection (Unsaved)
                </span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Pick date(s) to preview before/after percentages for Group {activeGroup}. Nothing saves
                until you confirm.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={newSimDate}
                onChange={(e) => setNewSimDate(e.target.value)}
                className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => {
                  if (newSimDate && !simDates.includes(newSimDate)) {
                    setSimDates([...simDates, newSimDate]);
                  }
                }}
                className="min-h-[40px] rounded-lg bg-sky-600 px-3 text-xs font-bold text-white"
              >
                Add Date
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {simDates.map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-3 py-1 font-mono text-xs text-[var(--text-primary)]"
              >
                {d}
                <button
                  type="button"
                  onClick={() => setSimDates(simDates.filter((x) => x !== d))}
                  className="text-red-500"
                  aria-label={`Remove ${d}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          {simResult.courses.length === 0 ? (
            <p className="rounded-xl bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
              No classes scheduled on the selected date(s) — attendance stays unchanged.
            </p>
          ) : (
            <div className="space-y-2">
              {simResult.anyWorsenedRisk && (
                <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-bold">Risk warning (projection):</div>
                    {simResult.warningMessages.map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {simResult.courses.map((c) => (
                  <div
                    key={c.courseCode}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[var(--text-primary)]">
                        {c.courseCode} (+{c.hoursAdded}h missed)
                      </span>
                      <RiskBadge level={c.after.riskLevel} label={c.after.riskLabel} compact />
                    </div>
                    <div className="mt-0.5 text-[var(--text-secondary)]">{c.courseTitle}</div>
                    <div className="mt-1.5 flex items-center gap-2 font-mono text-sm font-bold">
                      <span className="text-[var(--text-secondary)]">
                        {c.before.worstCase.displayPercent}
                      </span>
                      <span className="text-sky-500">→</span>
                      <span
                        className={
                          c.worsenedRisk ? "text-red-600 dark:text-red-400" : "text-[var(--text-primary)]"
                        }
                      >
                        {c.after.worstCase.displayPercent}
                      </span>
                      <span className="text-[10px] font-normal text-[var(--text-secondary)]">
                        (projection)
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {!confirmSaveOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmSaveOpen(true)}
                  className="min-h-[44px] rounded-xl border border-[#a4123f]/40 bg-[#a4123f]/10 px-4 py-2 text-xs font-bold text-[#a4123f] dark:text-rose-300"
                >
                  Save Simulated Absence...
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {simResult.anyWorsenedRisk
                      ? "This drops at least one course into a worse risk level. Confirm saving?"
                      : "Save these absences to your attendance log?"}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveSimulatedAbsence}
                    className="min-h-[40px] rounded-lg bg-[#a4123f] px-3 py-1.5 font-bold text-white"
                  >
                    Confirm &amp; Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSaveOpen(false)}
                    className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4-Tile Bento Risk Summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="card-3d rounded-2xl p-3">
          <div className="font-mono text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
            Safe (≥80%)
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-[var(--text-primary)]">
            {safeCourses}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">With skip buffer</div>
        </div>
        <div className="card-3d rounded-2xl p-3">
          <div className="font-mono text-[10px] font-bold uppercase text-red-600 dark:text-red-400">
            Risk (75–79.9%)
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-[var(--text-primary)]">
            {riskCourses}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Below 80% target</div>
        </div>
        <div className="card-3d rounded-2xl p-3">
          <div className="font-mono text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400">
            Very Risky (&lt;75%)
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-rose-600 dark:text-rose-400">
            {veryRiskyCourses}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Pinned priority</div>
        </div>
        <div className="card-3d rounded-2xl p-3">
          <div className="font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)]">
            Not Updated
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold text-[var(--text-primary)]">
            {pendingPortalCourses}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">Awaiting 0/0 portal</div>
        </div>
      </div>

      {/* Course Cards (VERY RISKY pinned to top) */}
      <div className="grid gap-3 md:grid-cols-2">
        {evaluations.map((ev) => {
          const isVeryRisky = ev.riskLevel === "very_risky";
          return (
            <Tilt3DCard
              key={ev.courseCode}
              intensity={4}
              className={`card-3d rounded-2xl p-4 ${
                isVeryRisky
                  ? "border-2 border-rose-700 bg-rose-950/15 dark:bg-rose-950/35"
                  : ev.riskLevel === "risk"
                  ? "border-red-500/40"
                  : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs font-bold text-[#a4123f] dark:text-sky-400">
                    {ev.courseCode} · {ev.room}
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{ev.courseTitle}</h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">{ev.faculty}</p>
                  <div className="mt-1.5">
                    <RiskBadge level={ev.riskLevel} label={ev.riskLabel} />
                  </div>
                </div>
                <AttendanceRing3D
                  percent={ev.worstCase.conducted > 0 ? ev.worstCase.percent : null}
                  riskLevel={ev.riskLevel}
                />
              </div>

              {/* Three required figures: Confirmed, Expected, Worst Case */}
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-elevated)] p-2.5 text-center font-mono">
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">Confirmed</div>
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    {ev.confirmed.displayPercent}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    {ev.confirmed.attended}/{ev.confirmed.conducted}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">Expected</div>
                  <div className="text-sm font-bold text-sky-600 dark:text-sky-400">
                    {ev.expected.displayPercent}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    {ev.expected.attended}/{ev.expected.conducted}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-secondary)]">Worst Case</div>
                  <div
                    className={`text-sm font-extrabold ${
                      isVeryRisky
                        ? "text-rose-600 dark:text-rose-400"
                        : ev.riskLevel === "risk"
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {ev.worstCase.displayPercent}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">
                    {ev.worstCase.attended}/{ev.worstCase.conducted}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)]">{ev.riskMessage}</span>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                  Rem: {ev.remainingHours}h · Planned: {ev.plannedHours}h
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                {ev.pendingCount > 0 && (
                  <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                    {ev.pendingCount} pending portal update
                  </span>
                )}
                {ev.odPendingCount > 0 && (
                  <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-sky-700 dark:text-sky-300">
                    {ev.odPendingCount} OD pending approval
                  </span>
                )}
                {ev.authorisedLeaveExceeded && (
                  <span className="rounded-md bg-red-500/15 px-2 py-0.5 font-semibold text-red-600 dark:text-red-300">
                    R.12.4: Leave {ev.authorisedLeavePercent}% &gt; 20% cap
                  </span>
                )}
                {!ev.recoverable80 && (
                  <span className="rounded-md bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-600 dark:text-rose-300">
                    {ev.recoverable75
                      ? "80% unreachable; 75% still reachable"
                      : "Even 75% floor unreachable with remaining hours"}
                  </span>
                )}
              </div>
            </Tilt3DCard>
          );
        })}
      </div>
    </div>
  );
}
