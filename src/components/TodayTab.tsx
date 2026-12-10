"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Clock,
  MapPin,
  Radio,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { RiskBadge } from "@/components/RiskBadge";
import {
  getFinalisationCountdown,
  simulateAbsence,
} from "@/lib/attendance/engine";
import { toIstDateString } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import {
  getDaySchedule,
  getFreePeriodsForDate,
  getLiveClassStatus,
} from "@/lib/timetable/schedule";
import type { ClassStatus } from "@/lib/types";

export function TodayTab() {
  const { state, activeGroup, evaluations, markClassStatus, setAlertsEnabled } = useAppStore();
  const [now, setNow] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => toIstDateString());
  const [pendingWarning, setPendingWarning] = useState<{
    date: string;
    periodNo: number;
    courseCode: string;
    status: ClassStatus;
    warnings: string[];
  } | null>(null);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const todayIso = toIstDateString(now);
  const tomorrowIso = useMemo(() => {
    const dt = new Date(`${todayIso}T12:00:00+05:30`);
    dt.setUTCDate(dt.getUTCDate() + 1);
    return toIstDateString(dt);
  }, [todayIso]);

  const schedule = useMemo(
    () => getDaySchedule(selectedDate, activeGroup, state.overrides),
    [selectedDate, activeGroup, state.overrides]
  );

  const tomorrowSchedule = useMemo(
    () => getDaySchedule(tomorrowIso, activeGroup, state.overrides),
    [tomorrowIso, activeGroup, state.overrides]
  );

  const liveStatus = useMemo(
    () => getLiveClassStatus(now, activeGroup, state.overrides),
    [now, activeGroup, state.overrides]
  );

  const freePeriods = useMemo(
    () => getFreePeriodsForDate(selectedDate, activeGroup, state.overrides),
    [selectedDate, activeGroup, state.overrides]
  );

  const finalisation = useMemo(() => getFinalisationCountdown(now), [now]);

  const evalByCode = useMemo(
    () => new Map(evaluations.map((e) => [e.courseCode, e])),
    [evaluations]
  );

  const recordMap = useMemo(
    () => new Map(state.records.map((r) => [`${r.date}#${r.periodNo}`, r])),
    [state.records]
  );

  // Evening-before alert summary
  const tomorrowAlertSummary = useMemo(() => {
    const active = tomorrowSchedule.classes.filter((c) => !c.isCancelled);
    if (active.length === 0) {
      return `Tomorrow (${tomorrowIso}): No classes (${tomorrowSchedule.noClassesReason ?? "holiday"}).`;
    }
    const uniqueCodes = Array.from(new Set(active.map((c) => c.courseCode)));
    const tightest = uniqueCodes
      .map((code) => evalByCode.get(code))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .sort((a, b) => a.canMissNow - b.canMissNow)[0];

    return tightest
      ? `Tomorrow (${tomorrowIso}): ${uniqueCodes.length} courses; ${tightest.courseTitle} has ${tightest.canMissNow} skip(s) left (${tightest.worstCase.displayPercent}).`
      : `Tomorrow (${tomorrowIso}): ${uniqueCodes.length} courses scheduled.`;
  }, [tomorrowSchedule, tomorrowIso, evalByCode]);

  function handleMarkTap(date: string, periodNo: number, courseCode: string, status: ClassStatus) {
    if (status === "absent" || status === "medical_leave" || status === "other_leave") {
      const sim = simulateAbsence({
        group: activeGroup,
        baselines: state.baselines,
        records: state.records,
        targets: [{ date, periods: [periodNo] }],
        overrides: state.overrides,
        now,
      });
      if (sim.anyWorsenedRisk) {
        setPendingWarning({
          date,
          periodNo,
          courseCode,
          status,
          warnings: sim.warningMessages,
        });
        return;
      }
    }
    markClassStatus({ date, periodNo, courseCode, status });
  }

  async function handleEnableAlerts() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPushStatus("Browser notifications are not supported in this browser.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setAlertsEnabled(true);
      setPushStatus("Evening alerts enabled! Preview notification sent.");
      try {
        const reg = await navigator.serviceWorker?.ready;
        if (reg) {
          await reg.showNotification("Amrita CCE Sem 4 — Evening Alert", {
            body: tomorrowAlertSummary,
            icon: "/icon.svg",
          });
        } else {
          new Notification("Amrita CCE Sem 4 — Evening Alert", { body: tomorrowAlertSummary });
        }
      } catch {
        // Notification API fallback ignored
      }
    } else {
      setPushStatus("Notification permission denied.");
    }
  }

  return (
    <div className="space-y-4">
      {/* Live Signal Banner */}
      <div className="circuit-hero rounded-2xl p-4 text-white shadow-lg sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11px] text-sky-300">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              <span>
                IST {todayIso} · Group {activeGroup} ·{" "}
                {schedule.calendarDay?.cdCode ?? schedule.calendarDay?.dayType ?? "Sem IV"}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-bold sm:text-xl">
              {liveStatus.currentClass
                ? `Now: ${liveStatus.currentClass.courseCode} ${liveStatus.currentClass.courseTitle}`
                : liveStatus.nextClass
                ? `Next: ${liveStatus.nextClass.courseCode} ${liveStatus.nextClass.courseTitle}`
                : "No live class running right now"}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-rose-100/90">
              {liveStatus.currentClass && (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    {liveStatus.minutesRemaining} min left (ends {liveStatus.currentClass.endTime})
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <MapPin className="h-3.5 w-3.5 text-sky-300" />
                    {liveStatus.currentClass.room}
                  </span>
                </>
              )}
              {!liveStatus.currentClass && liveStatus.nextClass && (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    Starts in {liveStatus.minutesUntilNext} min ({liveStatus.nextClass.startTime})
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <MapPin className="h-3.5 w-3.5 text-sky-300" />
                    {liveStatus.nextClass.room}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="rounded-xl border border-white/15 bg-black/25 px-3 py-2 text-right font-mono text-xs">
            <div className="text-[10px] uppercase text-sky-300">R.12.5 Finalisation</div>
            <div className="font-bold text-amber-300">
              {finalisation.daysRemaining >= 0
                ? `${finalisation.daysRemaining}d left`
                : "Finalised"}
            </div>
            <div className="text-[10px] text-rose-100/80">{finalisation.finalisationDate}</div>
          </div>
        </div>
      </div>

      {/* Evening-before alert preview */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-sm">
        <div className="flex items-start gap-2.5 text-xs">
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#a4123f] dark:text-amber-400" />
          <div>
            <span className="font-bold text-[var(--text-primary)]">Evening Alert Preview: </span>
            <span className="text-[var(--text-secondary)]">{tomorrowAlertSummary}</span>
            {pushStatus && (
              <div className="mt-1 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                {pushStatus}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleEnableAlerts}
          className="min-h-[40px] rounded-xl border border-[#a4123f]/40 bg-[#a4123f]/10 px-3 py-1.5 text-xs font-bold text-[#a4123f] dark:text-rose-300"
        >
          {state.alertsEnabled ? "Test Push Alert" : "Enable Alerts"}
        </button>
      </div>

      {/* Date switcher + Free slots */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-sm">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-[var(--text-secondary)]">
            View Date (IST):
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="ml-2 min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
            />
          </label>
          <button
            type="button"
            onClick={() => setSelectedDate(todayIso)}
            className="min-h-[40px] rounded-lg bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 text-sky-500" />
          <span className="text-[var(--text-secondary)]">Free slots:</span>
          {freePeriods.length === 0 ? (
            <span className="font-mono text-[var(--text-secondary)]">None</span>
          ) : (
            freePeriods.map((fp) => (
              <span
                key={fp.periodNo}
                className="rounded-md bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300"
              >
                {fp.label} ({fp.startTime})
              </span>
            ))
          )}
        </div>
      </div>

      {/* Warning Dialog before saving risk-worsening absence */}
      {pendingWarning && (
        <div className="rounded-2xl border-2 border-red-500 bg-red-500/10 p-4 shadow-md">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
            <div className="flex-1 space-y-2 text-xs">
              <div className="font-bold text-red-700 dark:text-red-300">
                Warning: Marking this absence worsens your risk level (projection)
              </div>
              {pendingWarning.warnings.map((w, i) => (
                <p key={i} className="text-[var(--text-primary)]">
                  {w}
                </p>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    markClassStatus({
                      date: pendingWarning.date,
                      periodNo: pendingWarning.periodNo,
                      courseCode: pendingWarning.courseCode,
                      status: pendingWarning.status,
                    });
                    setPendingWarning(null);
                  }}
                  className="min-h-[44px] rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Confirm &amp; Save Absence
                </button>
                <button
                  type="button"
                  onClick={() => setPendingWarning(null)}
                  className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scheduled Classes List */}
      {schedule.classes.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center shadow-sm">
          <p className="text-base font-bold text-[var(--text-primary)]">
            No classes on {selectedDate}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {schedule.noClassesReason ?? "Holiday / Non-instructional day"}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {schedule.classes.map((cls) => {
            const ev = evalByCode.get(cls.courseCode);
            const rec = recordMap.get(`${selectedDate}#${cls.periodNo}`);
            const currentMark = rec?.status ?? (cls.isCancelled ? "cancelled" : "unknown");

            const quickStatuses: Array<{ key: ClassStatus; label: string }> = [
              { key: "present", label: "Present" },
              { key: "absent", label: "Absent" },
              { key: "od", label: "OD" },
              { key: "medical_leave", label: "Med" },
              { key: "cancelled", label: "Cancelled" },
            ];

            return (
              <div
                key={`${cls.periodNo}-${cls.courseCode}`}
                className={`rounded-2xl border p-4 shadow-sm transition ${
                  cls.isCancelled
                    ? "border-slate-500/30 bg-[var(--bg-elevated)] opacity-70"
                    : "border-[var(--border-subtle)] bg-[var(--bg-card)]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#a4123f]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#a4123f] dark:text-rose-300">
                        {cls.label} · {cls.startTime}–{cls.endTime}
                      </span>
                      <span className="rounded-md bg-sky-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-sky-700 dark:text-sky-300">
                        {cls.room}
                      </span>
                      {cls.isLab && (
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          LAB{cls.labGroup ? ` · Group ${cls.labGroup}` : ""}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-[var(--text-primary)] sm:text-base">
                      <span className="font-mono">{cls.courseCode}</span> · {cls.courseTitle}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {cls.faculty}
                      {cls.overrideNote ? ` · ${cls.overrideNote}` : ""}
                    </p>
                  </div>

                  {ev && (
                    <div className="flex flex-col items-end gap-1">
                      <RiskBadge level={ev.riskLevel} label={ev.riskLabel} compact />
                      <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
                        Worst: {ev.worstCase.displayPercent}
                      </span>
                    </div>
                  )}
                </div>

                {/* One-tap Attendance Marks */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                  <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
                    <UserCheck className="h-3.5 w-3.5" />
                    Mark:
                  </span>
                  {quickStatuses.map((qs) => {
                    const active =
                      currentMark === qs.key ||
                      (qs.key === "present" && currentMark === "confirmed_present") ||
                      (qs.key === "absent" && currentMark === "confirmed_absent");
                    return (
                      <button
                        key={qs.key}
                        type="button"
                        onClick={() =>
                          handleMarkTap(selectedDate, cls.periodNo, cls.courseCode, qs.key)
                        }
                        className={`min-h-[42px] rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          active
                            ? qs.key === "present"
                              ? "bg-emerald-600 text-white"
                              : qs.key === "absent" || qs.key === "medical_leave"
                              ? "bg-red-600 text-white"
                              : qs.key === "od"
                              ? "bg-amber-600 text-white"
                              : "bg-slate-600 text-white"
                            : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {qs.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
