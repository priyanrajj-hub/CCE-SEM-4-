"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Radio,
  RotateCcw,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { CampusInspirationBar } from "@/components/CampusInspirationBar";
import { CampusPhoto } from "@/components/CampusPhoto";
import { RiskBadge } from "@/components/RiskBadge";
import { CircuitOrb3D } from "@/components/ui3d/CircuitOrb3D";
import { Tilt3DCard } from "@/components/ui3d/Tilt3DCard";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";
import { celebrate } from "@/lib/ui/celebrate";
import {
  getFinalisationCountdown,
  simulateAbsence,
} from "@/lib/attendance/engine";
import { APP_TIMEZONE, toIstDateString } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import {
  getDaySchedule,
  getFreePeriodsForDate,
  getLiveClassStatus,
} from "@/lib/timetable/schedule";
import type { ClassStatus } from "@/lib/types";

function formatDurationMinutes(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function shiftIsoDate(dateIso: string, deltaDays: number): string {
  const dt = new Date(`${dateIso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateIso;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function TodayTab() {
  const {
    state,
    activeGroup,
    evaluations,
    markClassStatus,
    saveMultipleRecords,
    setAlertsEnabled,
  } = useAppStore();

  const [now, setNow] = useState(() => new Date());
  const [manualDateSelected, setManualDateSelected] = useState(false);

  const initialLive = useMemo(
    () => getLiveClassStatus(new Date(), activeGroup, state.overrides),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [selectedDate, setSelectedDate] = useState(() =>
    initialLive.dayCompleted && initialLive.nextTeachingDay
      ? initialLive.nextTeachingDay.date
      : initialLive.todayDate
  );

  const [pendingWarning, setPendingWarning] = useState<{
    date: string;
    periodNo: number;
    courseCode: string;
    status: ClassStatus;
    warnings: string[];
  } | null>(null);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [todayConfirmNote, setTodayConfirmNote] = useState<string | null>(null);

  // Live 1-second IST clock
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const todayIso = toIstDateString(now);

  const liveIstClock = useMemo(() => {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: APP_TIMEZONE,
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(now);
  }, [now]);

  const liveStatus = useMemo(
    () => getLiveClassStatus(now, activeGroup, state.overrides),
    [now, activeGroup, state.overrides]
  );

  // If user hasn't manually chosen a date and today transitions to completed, switch to next teaching day
  useEffect(() => {
    if (!manualDateSelected && liveStatus.dayCompleted && liveStatus.nextTeachingDay) {
      setSelectedDate(liveStatus.nextTeachingDay.date);
    }
  }, [manualDateSelected, liveStatus.dayCompleted, liveStatus.nextTeachingDay]);

  const nextTeachingIso = liveStatus.nextTeachingDay?.date ?? todayIso;

  const schedule = useMemo(
    () => getDaySchedule(selectedDate, activeGroup, state.overrides),
    [selectedDate, activeGroup, state.overrides]
  );

  const todaySchedule = useMemo(
    () => getDaySchedule(todayIso, activeGroup, state.overrides),
    [todayIso, activeGroup, state.overrides]
  );

  const nextSchedule = useMemo(
    () => getDaySchedule(nextTeachingIso, activeGroup, state.overrides),
    [nextTeachingIso, activeGroup, state.overrides]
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

  const baselineMap = useMemo(
    () => new Map(state.baselines.map((b) => [b.courseCode, b])),
    [state.baselines]
  );

  // Check today's classes that have passed and are not yet marked post-baseline
  const todayUnmarkedClasses = useMemo(() => {
    if (!liveStatus.dayCompleted) return [];
    return todaySchedule.classes.filter((cls) => {
      if (cls.isCancelled) return false;
      const base = baselineMap.get(cls.courseCode);
      const coveredByBaseline =
        base &&
        (base.asOfDate > todayIso ||
          (base.asOfDate === todayIso && base.asOfPeriod >= cls.periodNo));
      if (coveredByBaseline) return false;
      const rec = recordMap.get(`${todayIso}#${cls.periodNo}`);
      return !rec || rec.status === "unknown";
    });
  }, [liveStatus.dayCompleted, todaySchedule.classes, baselineMap, todayIso, recordMap]);

  // Evening-before alert summary
  const tomorrowAlertSummary = useMemo(() => {
    const active = nextSchedule.classes.filter((c) => !c.isCancelled);
    if (active.length === 0) {
      return `Next (${nextTeachingIso}): No classes (${nextSchedule.noClassesReason ?? "holiday"}).`;
    }
    const uniqueCodes = Array.from(new Set(active.map((c) => c.courseCode)));
    const tightest = uniqueCodes
      .map((code) => evalByCode.get(code))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .sort((a, b) => a.canMissNow - b.canMissNow)[0];

    return tightest
      ? `Next (${nextTeachingIso}): ${uniqueCodes.length} courses; ${tightest.courseTitle} has ${tightest.canMissNow} skip(s) left (${tightest.worstCase.displayPercent}).`
      : `Next (${nextTeachingIso}): ${uniqueCodes.length} courses scheduled.`;
  }, [nextSchedule, nextTeachingIso, evalByCode]);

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

  function handleMarkAllTodayPresent() {
    const targets = todayUnmarkedClasses.length > 0
      ? todayUnmarkedClasses
      : todaySchedule.classes.filter((c) => !c.isCancelled);
    if (targets.length === 0) return;
    saveMultipleRecords(
      targets.map((c) => ({
        date: todayIso,
        periodNo: c.periodNo,
        courseCode: c.courseCode,
        status: "present",
      }))
    );
    void celebrate();
    setTodayConfirmNote(`Marked ${targets.length} class(es) on ${todayIso} as Present.`);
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

  const showingTomorrowAuto =
    liveStatus.dayCompleted &&
    liveStatus.nextTeachingDay &&
    selectedDate === liveStatus.nextTeachingDay.date;

  const safeCount = evaluations.filter((e) => e.riskLevel === "safe").length;
  const activeHeroCourse = liveStatus.currentClass ?? liveStatus.nextClass;
  const activeHeroEval = activeHeroCourse ? evalByCode.get(activeHeroCourse.courseCode) : undefined;
  const currentProgressPct = useMemo(() => {
    if (!liveStatus.currentClass || liveStatus.minutesRemaining === null) return null;
    const [sh, sm] = liveStatus.currentClass.startTime.split(":").map(Number);
    const [eh, em] = liveStatus.currentClass.endTime.split(":").map(Number);
    const total = eh * 60 + em - (sh * 60 + sm);
    if (total <= 0) return null;
    const elapsed = Math.max(0, total - liveStatus.minutesRemaining);
    return Math.min(100, Math.max(4, Math.round((elapsed / total) * 100)));
  }, [liveStatus.currentClass, liveStatus.minutesRemaining]);

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Live Campus Telemetry Split Hero */}
      <div className="card-3d overflow-hidden rounded-2xl sm:rounded-3xl">
        <div className="grid items-stretch md:grid-cols-12">
          <div className="flex flex-col justify-between bg-gradient-to-br from-[#7d0d2f] via-[#a4123f] to-[#580820] p-4 text-white sm:p-6 md:col-span-8">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/25 bg-black/25 px-2.5 py-1 font-mono text-[10px] leading-snug text-amber-200 backdrop-blur-sm sm:rounded-full sm:px-3 sm:text-[11px]">
                  <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />
                  <span className="truncate">
                    {liveIstClock} IST · Grp {activeGroup} ·{" "}
                    {schedule.calendarDay?.cdCode ?? schedule.calendarDay?.dayType ?? "Sem IV"}
                  </span>
                </div>

                {liveStatus.currentClass ? (
                  <>
                    <h2 className="mt-2.5 font-display text-base font-extrabold leading-snug sm:text-2xl">
                      Now: {liveStatus.currentClass.courseCode} {liveStatus.currentClass.courseTitle}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rose-100/95">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-amber-300" />
                        {liveStatus.minutesRemaining} min left (ends {liveStatus.currentClass.endTime} IST)
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MapPin className="h-3.5 w-3.5 text-sky-200" />
                        {liveStatus.currentClass.room}
                      </span>
                    </p>
                    {currentProgressPct !== null && (
                      <div className="mt-2.5 max-w-sm">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/30">
                          <div
                            className="h-full rounded-full bg-amber-300 transition-all duration-500"
                            style={{ width: `${currentProgressPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </>
                ) : liveStatus.nextClass ? (
                  <>
                    <h2 className="mt-2.5 font-display text-base font-extrabold leading-snug sm:text-2xl">
                      Next Today: {liveStatus.nextClass.courseCode} {liveStatus.nextClass.courseTitle}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rose-100/95">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-amber-300" />
                        Starts in {formatDurationMinutes(liveStatus.minutesUntilNext ?? 0)} (
                        {liveStatus.nextClass.startTime} IST)
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MapPin className="h-3.5 w-3.5 text-sky-200" />
                        {liveStatus.nextClass.room}
                      </span>
                    </p>
                  </>
                ) : liveStatus.dayCompleted && liveStatus.nextTeachingDay?.firstClass ? (
                  <>
                    <h2 className="mt-2.5 font-display text-base font-extrabold leading-snug sm:text-2xl">
                      Today&apos;s classes are over — Next: {liveStatus.nextTeachingDay.weekday},{" "}
                      {liveStatus.nextTeachingDay.date} ({liveStatus.nextTeachingDay.cdCode ?? "Next"})
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rose-100/95">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-amber-300" />
                        {liveStatus.lastClassEndTime
                          ? `Today ended at ${liveStatus.lastClassEndTime} IST · `
                          : ""}
                        Next P1 starts in{" "}
                        {formatDurationMinutes(liveStatus.nextTeachingDay.minutesUntilFirst ?? 0)} (
                        {liveStatus.nextTeachingDay.firstClass.startTime} IST)
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MapPin className="h-3.5 w-3.5 text-sky-200" />
                        {liveStatus.nextTeachingDay.firstClass.courseCode} (
                        {liveStatus.nextTeachingDay.firstClass.room})
                      </span>
                    </p>
                  </>
                ) : (
                  <h2 className="mt-2.5 font-display text-base font-extrabold sm:text-2xl">
                    No live class running right now
                  </h2>
                )}

                {activeHeroEval && (
                  <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 rounded-xl bg-black/20 px-2.5 py-1 font-mono text-[11px] text-rose-100">
                    <span>Worst Case: {activeHeroEval.worstCase.displayPercent}</span>
                    <span>·</span>
                    <span className="text-amber-200">
                      {activeHeroEval.riskLevel === "safe"
                        ? `${activeHeroEval.canMissNow} skip(s) left`
                        : activeHeroEval.riskLevel === "risk"
                        ? `Need ${activeHeroEval.needFor80} for 80%`
                        : activeHeroEval.riskLevel === "very_risky"
                        ? `Need ${activeHeroEval.needFor75} for 75%`
                        : "Portal 0/0"}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-white/20 bg-black/25 px-3.5 py-2 font-mono text-xs sm:block sm:py-2.5 sm:text-right">
                <div>
                  <div className="text-[10px] uppercase text-amber-200">R.12.5 Finalisation</div>
                  <div className="text-[10px] text-rose-100/85 sm:hidden">{finalisation.finalisationDate}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-extrabold text-amber-300 sm:text-base">
                    {finalisation.daysRemaining >= 0
                      ? `${finalisation.daysRemaining}d left`
                      : "Finalised"}
                  </div>
                  <div className="hidden text-[10px] text-rose-100/85 sm:block">
                    {finalisation.finalisationDate}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative h-28 overflow-hidden bg-slate-100 dark:bg-slate-900 md:col-span-4 md:h-auto md:min-h-[150px]">
            <CampusPhoto
              src={AMRITA_MEDIA.campusCourtyard.src}
              fallback={AMRITA_MEDIA.campusCourtyard.fallback}
              alt={AMRITA_MEDIA.campusCourtyard.alt}
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-3 text-white">
              <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                Amrita Chennai · AB-005
              </div>
              <div className="text-[11px] font-medium">Real-time IST Campus Schedule</div>
            </div>
            <CircuitOrb3D size={64} className="sr-only" />
            <Tilt3DCard className="sr-only">
              <span />
            </Tilt3DCard>
          </div>
        </div>
      </div>

      <CampusInspirationBar safeCount={safeCount} totalCount={evaluations.length} />

      {/* End-of-day Maintenance Card when today's timing is over */}
      {liveStatus.dayCompleted && todaySchedule.classes.length > 0 && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
            todayUnmarkedClasses.length > 0
              ? "border-amber-500/40 bg-amber-500/10"
              : "border-emerald-500/35 bg-emerald-500/10"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {todayUnmarkedClasses.length > 0 ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <div>
              <div className="font-bold text-[var(--text-primary)]">
                Today ({todayIso}) timing is over —{" "}
                {todayUnmarkedClasses.length > 0
                  ? `${todayUnmarkedClasses.length} class(es) not yet on portal or marked by you`
                  : "today's data verified from you / portal"}
              </div>
              <p className="text-[var(--text-secondary)]">
                {todayUnmarkedClasses.length > 0
                  ? `Waiting on you or students.amrita.edu for: ${todayUnmarkedClasses
                      .map((c) => `${c.courseCode} P${c.periodNo}`)
                      .join(", ")}. Tap Mark Today Present or Review Today.`
                  : todayConfirmNote ??
                    (selectedDate === todayIso
                      ? "Showing today's classes below. Tap Next to plan tomorrow."
                      : `Showing ${nextTeachingIso}'s upcoming classes below.`)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {todayUnmarkedClasses.length > 0 && (
              <button
                type="button"
                onClick={handleMarkAllTodayPresent}
                className="min-h-[40px] rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white"
              >
                Mark Today Present
              </button>
            )}
            {selectedDate !== todayIso ? (
              <button
                type="button"
                onClick={() => {
                  setManualDateSelected(true);
                  setSelectedDate(todayIso);
                }}
                className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 font-semibold text-[var(--text-primary)]"
              >
                Review Today ({todayIso})
              </button>
            ) : (
              liveStatus.nextTeachingDay && (
                <button
                  type="button"
                  onClick={() => {
                    setManualDateSelected(true);
                    setSelectedDate(liveStatus.nextTeachingDay!.date);
                  }}
                  className="min-h-[40px] rounded-xl bg-sky-600 px-3 py-1.5 font-bold text-white"
                >
                  Show Tomorrow ({liveStatus.nextTeachingDay.date.slice(5)})
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Evening-before alert preview */}
      <div className="card-3d flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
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
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3.5 shadow-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setManualDateSelected(true);
                setSelectedDate((d) => shiftIsoDate(d, -1));
              }}
              aria-label="Previous day"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              aria-label="Schedule date (IST)"
              value={selectedDate}
              onChange={(e) => {
                setManualDateSelected(true);
                setSelectedDate(e.target.value);
              }}
              className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-base text-[var(--text-primary)] sm:text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setManualDateSelected(true);
                setSelectedDate((d) => shiftIsoDate(d, 1));
              }}
              aria-label="Next day"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] active:scale-95"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setManualDateSelected(true);
              setSelectedDate(todayIso);
            }}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold ${
              selectedDate === todayIso
                ? "bg-[#a4123f] text-white"
                : "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            }`}
          >
            Today{liveStatus.dayCompleted ? " (Over)" : ""}
          </button>
          {liveStatus.nextTeachingDay && (
            <button
              type="button"
              onClick={() => {
                setManualDateSelected(true);
                setSelectedDate(liveStatus.nextTeachingDay!.date);
              }}
              className={`inline-flex min-h-[40px] items-center gap-1 rounded-lg px-3 text-xs font-semibold ${
                showingTomorrowAuto || selectedDate === liveStatus.nextTeachingDay.date
                  ? "bg-sky-600 text-white"
                  : "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              }`}
            >
              <CalendarArrowUp className="h-3.5 w-3.5" />
              <span>
                Next ({liveStatus.nextTeachingDay.weekday} {liveStatus.nextTeachingDay.date.slice(5)})
              </span>
            </button>
          )}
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
            const base = baselineMap.get(cls.courseCode);
            const portalCovered = Boolean(
              base &&
                (base.asOfDate > selectedDate ||
                  (base.asOfDate === selectedDate && base.asOfPeriod >= cls.periodNo))
            );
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
                className={`card-3d rounded-2xl p-4 transition ${
                  cls.isCancelled
                    ? "border-slate-500/30 bg-[var(--bg-elevated)] opacity-70"
                    : ""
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
                      {portalCovered && (
                        <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Portal synced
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
                        Worst: {ev.worstCase.displayPercent} ({ev.worstCase.attended}/
                        {ev.worstCase.conducted})
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                        {ev.riskLevel === "safe"
                          ? `${ev.canMissNow} skip(s) left`
                          : ev.riskLevel === "risk"
                          ? `Need ${ev.needFor80} for 80%`
                          : ev.riskLevel === "very_risky"
                          ? `Need ${ev.needFor75} for 75%`
                          : "No portal data"}
                      </span>
                    </div>
                  )}
                </div>

                {/* One-tap Attendance Marks */}
                <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5" />
                      Tap to mark hour:
                    </span>
                    {rec && rec.status !== "unknown" && rec.source === "student" && (
                      <button
                        type="button"
                        onClick={() =>
                          markClassStatus({
                            date: selectedDate,
                            periodNo: cls.periodNo,
                            courseCode: cls.courseCode,
                            status: "unknown",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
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
                          className={`min-h-[44px] rounded-xl px-1.5 py-1.5 text-[11px] font-bold transition active:scale-95 sm:px-3.5 sm:text-xs ${
                            active
                              ? qs.key === "present"
                                ? "bg-emerald-600 text-white shadow-sm"
                                : qs.key === "absent" || qs.key === "medical_leave"
                                ? "bg-red-600 text-white shadow-sm"
                                : qs.key === "od"
                                ? "bg-amber-600 text-white shadow-sm"
                                : "bg-slate-600 text-white shadow-sm"
                              : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {qs.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
