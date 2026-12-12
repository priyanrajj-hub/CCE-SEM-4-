"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ClipboardPaste, Clock, Copy, ExternalLink, HelpCircle, X } from "lucide-react";
import {
  classifyRisk,
  formatFloorPercent,
  inferEffectiveAsOfFromPortalCounts,
  mergeDuplicatePortalRows,
  parsePortalPaste,
} from "@/lib/attendance/engine";
import {
  countsFromHistory,
  slotKey,
  type HistorySlot,
  type Mark,
} from "@/lib/attendance/history";
import { BOOKMARKLET, marksFromPortal } from "@/lib/attendance/portal-grab";
import { CALENDAR_BY_DATE, COURSE_MAP, toIstDateString } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import { getDaySchedule } from "@/lib/timetable/schedule";

const KEY = "cce-history-marks";

const STYLE: Record<Mark, string> = {
  P: "border-emerald-600/40 bg-emerald-600 text-white",
  A: "border-red-600/50 bg-red-600 text-white",
  U: "border-slate-400/40 bg-slate-500/20 text-[var(--text-secondary)]",
};

const NEXT: Record<Mark, Mark> = { P: "A", A: "U", U: "P" };

export function QuickHistory({
  onDone,
  compactConfirm = false,
}: {
  onDone: () => void;
  compactConfirm?: boolean;
}) {
  const { activeGroup, state, applyPortalImport, updateProfileFields } = useAppStore();
  const [upto, setUpto] = useState(toIstDateString());
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [confirming, setConfirming] = useState(false);
  const [paste, setPaste] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) setMarks(JSON.parse(saved) as Record<string, Mark>);
    } catch {
      // ignore invalid storage
    }
  }, []);

  const days = useMemo(() => {
    const out: { date: string; cdCode: string | null; slots: HistorySlot[] }[] = [];
    for (let t = Date.parse("2026-11-18T12:00:00Z"); t <= Date.parse(`${upto}T12:00:00Z`); t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      const sched = getDaySchedule(date, activeGroup, state.overrides);
      const slots = sched.classes
        .filter((c) => !c.isCancelled)
        .map((c) => ({ date, periodNo: c.periodNo, courseCode: c.courseCode }))
        .filter((s) => Boolean(COURSE_MAP[s.courseCode]));
      if (slots.length > 0) {
        out.push({
          date,
          cdCode: CALENDAR_BY_DATE[date]?.cdCode ?? null,
          slots,
        });
      }
    }
    return out.reverse();
  }, [upto, activeGroup, state.overrides]);

  const allSlots = useMemo(() => days.flatMap((d) => d.slots), [days]);

  const livePreviewRows = useMemo(
    () => countsFromHistory(allSlots, marks),
    [allSlots, marks]
  );

  function update(patch: Record<string, Mark>) {
    const next = { ...marks, ...patch };
    setMarks(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  const setDay = (slots: HistorySlot[], m: Mark) =>
    update(Object.fromEntries(slots.map((s) => [slotKey(s), m])));

  async function importPortal() {
    if (paste.trim().startsWith("AMR1")) {
      const r = marksFromPortal(paste, allSlots);
      if (r.matched === 0) {
        setNote("Nothing matched your timetable. Check the pasted AMR1 code and your lab group.");
        return;
      }
      update(r.marks);
      setPaste("");
      setNote(`${r.matched} classes filled from the portal. Review the grid below, then save.`);
      return;
    }

    // 1) Local deterministic parse (handles full Chrome Ctrl+A wrapped-tab Amrita Portal dump)
    const parsed = parsePortalPaste(paste, upto);
    let rowsToApply =
      parsed.rows.length > 0 && parsed.errors.length === 0
        ? mergeDuplicatePortalRows(parsed.rows, parsed.duplicateCourseCodes)
        : null;
    let studentName = parsed.detectedStudentName;
    let groupHint = parsed.detectedGroupHint;

    // 2) Fallback to /api/parse-portal (deterministic + AI structured extraction) if needed
    if (!rowsToApply) {
      try {
        setNote("Parsing portal table via API + AI...");
        const res = await fetch("/api/parse-portal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawText: paste, asOfDate: upto }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            rows?: typeof parsed.rows;
            detectedStudentName?: string;
            detectedGroupHint?: "A" | "B";
          };
          if (data.rows && data.rows.length > 0) {
            rowsToApply = data.rows;
            studentName = data.detectedStudentName;
            groupHint = data.detectedGroupHint;
          }
        }
      } catch {
        // ignore network error and show error message below
      }
    }

    if (rowsToApply && rowsToApply.length > 0) {
      const targetGroup = groupHint ?? activeGroup;
      const snapshot = rowsToApply
        .filter((r) => r.courseCode !== null)
        .map((r) => {
          const eff = inferEffectiveAsOfFromPortalCounts(
            r.courseCode!,
            r.conducted,
            targetGroup,
            upto,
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
      if (snapshot.length > 0) {
        if (studentName && !state.profile.name) {
          updateProfileFields({ name: studentName });
        }
        if (groupHint) {
          updateProfileFields({ labGroup: groupHint });
        }
        applyPortalImport(snapshot);
        setPaste("");
        setNote(
          `Imported ${snapshot.length} course totals directly from Amrita Student Portal${
            groupHint ? ` (Group ${groupHint} detected)` : ""
          }!`
        );
        onDone();
        return;
      }
    }

    setNote(
      parsed.errors[0] ??
        "Nothing matched. Paste either AMR1 ... from the bookmarklet or Ctrl+A text from students.amrita.edu."
    );
  }

  function handleSave() {
    if (livePreviewRows.length === 0) return;
    if (compactConfirm) {
      applyPortalImport(livePreviewRows);
      onDone();
      return;
    }
    setConfirming(true);
  }

  function handleConfirmedSave() {
    applyPortalImport(livePreviewRows);
    setConfirming(false);
    onDone();
  }

  return (
    <div className="space-y-3 rounded-2xl border border-sky-500/30 bg-[var(--bg-card)] p-4 text-xs shadow-sm">
      <details open className="rounded-xl border border-[#a4123f]/25 bg-[var(--bg-elevated)] p-3.5 text-xs">
        <summary className="min-h-[32px] cursor-pointer font-bold text-[var(--text-primary)]">
          Import directly from your logged-in students.amrita.edu tab
        </summary>
        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          <strong>3-Step Sync:</strong> 1. Click <strong>Open portal</strong> and sign in to Amrita ·
          2. Press <kbd className="rounded border px-1 font-mono">Ctrl+A</kbd> then{" "}
          <kbd className="rounded border px-1 font-mono">Ctrl+C</kbd> on Class Attendance · 3. Paste
          into the box below and tap <strong>Import &amp; Fill</strong>. (Or use the bookmarklet for{" "}
          <code className="font-mono">AMR1</code> marks.)
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 font-bold text-[var(--text-primary)]"
            onClick={() =>
              navigator.clipboard
                ?.readText()
                .then((t) => {
                  if (t) {
                    setPaste(t);
                    setNote("Pasted from clipboard — tap Import & Fill.");
                  }
                })
                .catch(() => setNote("Clipboard read blocked; paste manually into the box."))
            }
          >
            <ClipboardPaste className="h-3.5 w-3.5 text-emerald-500" />
            <span>Paste</span>
          </button>
          <button
            type="button"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 font-bold text-[var(--text-primary)]"
            onClick={() =>
              navigator.clipboard
                ?.writeText(BOOKMARKLET)
                .then(() => setNote("Bookmarklet code copied — save it as a bookmark URL."))
                .catch(() => setNote("Could not access clipboard; copy manually if blocked."))
            }
          >
            <Copy className="h-3.5 w-3.5 text-sky-500" />
            <span>Copy button code</span>
          </button>
          <a
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-3 font-bold text-white"
            href="https://students.amrita.edu/client/class-attendance?academic_term_id=16"
            target="_blank"
            rel="noreferrer"
          >
            <span>Open portal</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
        <textarea
          rows={3}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="Paste Ctrl+A from students.amrita.edu OR AMR1 2026-12-04#1=A ..."
          className="mt-2 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] p-2 font-mono text-[11px] text-[var(--text-primary)]"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={importPortal}
            className="min-h-[42px] rounded-xl bg-[#a4123f] px-4 font-bold text-white"
          >
            Import &amp; Fill
          </button>
          <p role="status" className="text-[11px] font-medium text-sky-600 dark:text-sky-300">
            {note}
          </p>
        </div>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Fill Past Classes (18 Nov 2026 → Today)
          </h3>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Every class starts as <strong>Present (✓)</strong>. Tap once for{" "}
            <strong>Absent (✗)</strong>, twice for <strong>Not updated (?)</strong>.
          </p>
        </div>
        <label className="flex items-center gap-2 font-medium text-[var(--text-secondary)]">
          Up to:
          <input
            type="date"
            min="2026-11-18"
            max={toIstDateString()}
            value={upto}
            onChange={(e) => setUpto(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-xs text-[var(--text-primary)]"
          />
        </label>
      </div>

      {/* Live Per-Course Preview Strip */}
      {livePreviewRows.length > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Live Calculated Totals Preview
          </div>
          <div className="flex flex-wrap gap-1.5">
            {livePreviewRows.map((r) => {
              const totalAtt =
                r.attended +
                (r.hourMarks?.filter((h) => h.portalStatus === "present").length ?? 0);
              const totalCond = r.conducted + (r.hourMarks?.length ?? 0);
              const pct = formatFloorPercent(totalAtt, totalCond);
              const risk = classifyRisk(totalAtt, totalCond);
              return (
                <span
                  key={r.courseCode}
                  className={`rounded-lg px-2 py-1 font-mono text-[11px] font-bold ${
                    risk.riskLevel === "very_risky"
                      ? "bg-rose-900 text-rose-50"
                      : risk.riskLevel === "risk"
                      ? "bg-red-500/20 text-red-700 dark:text-red-300"
                      : risk.riskLevel === "safe"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-500/15 text-[var(--text-secondary)]"
                  }`}
                >
                  {COURSE_MAP[r.courseCode]?.shortCode ?? r.courseCode}: {totalAtt}/{totalCond} (
                  {pct.displayPercent})
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Day-by-day grid */}
      <div className="max-h-[55vh] space-y-2.5 overflow-y-auto overscroll-contain pr-1">
        {days.map(({ date, cdCode, slots }) => (
          <div
            key={date}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                {new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                })}
                {cdCode && (
                  <span className="ml-1.5 rounded bg-[#a4123f]/15 px-1.5 py-0.5 text-[10px] text-[#a4123f] dark:text-rose-300">
                    {cdCode}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDay(slots, "P")}
                  className="min-h-[34px] rounded-md bg-emerald-600/15 px-2.5 py-1 text-emerald-700 dark:text-emerald-300"
                >
                  All Present
                </button>
                <button
                  type="button"
                  onClick={() => setDay(slots, "A")}
                  className="min-h-[34px] rounded-md bg-red-600/15 px-2.5 py-1 text-red-700 dark:text-red-300"
                >
                  All Absent
                </button>
                <button
                  type="button"
                  onClick={() => setDay(slots, "U")}
                  className="min-h-[34px] rounded-md bg-slate-500/15 px-2.5 py-1 text-[var(--text-secondary)]"
                >
                  Not Updated
                </button>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
              {slots.map((s) => {
                const m = marks[slotKey(s)] ?? "P";
                const course = COURSE_MAP[s.courseCode];
                return (
                  <button
                    key={s.periodNo}
                    type="button"
                    onClick={() => update({ [slotKey(s)]: NEXT[m] })}
                    aria-label={`${date} period ${s.periodNo} ${course?.title ?? s.courseCode} ${m}`}
                    title={`${course?.code} ${course?.title}`}
                    className={`inline-flex min-h-[44px] items-center justify-between gap-1 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-bold transition active:scale-95 sm:justify-start ${STYLE[m]}`}
                  >
                    <span className="truncate">
                      P{s.periodNo}·{course?.shortCode ?? s.courseCode}
                    </span>
                    {m === "P" ? (
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    ) : m === "A" ? (
                      <X className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {!confirming ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={livePreviewRows.length === 0}
            className="min-h-[46px] flex-1 rounded-xl bg-[#a4123f] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#7d0d2f] disabled:opacity-50"
          >
            Save &amp; Sync Totals ({livePreviewRows.length} courses)
          </button>
          <button
            type="button"
            onClick={onDone}
            className="min-h-[46px] rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            Close
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <Clock className="h-4 w-4 text-amber-500" />
            Replace your current course totals with the totals from this grid?
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirmedSave}
              className="min-h-[40px] rounded-lg bg-[#a4123f] px-3.5 font-bold text-white"
            >
              Confirm &amp; Save
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
