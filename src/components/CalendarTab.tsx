"use client";

import { useMemo, useState } from "react";
import { Calendar as CalendarIcon, Download, FileEdit, History, ShieldCheck, Table2 } from "lucide-react";
import { CampusPhoto } from "@/components/CampusPhoto";
import { Tilt3DCard } from "@/components/ui3d/Tilt3DCard";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";
import { CALENDAR_DAYS, COURSES, COURSE_MAP, PERIODS, TIMETABLE_SLOTS, toIstDateString } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import {
  generateTimetableIcs,
  getDaySchedule,
  getExamCountdowns,
} from "@/lib/timetable/schedule";
import type { ClassOverride } from "@/lib/types";

type WeekdayShort = "Mon" | "Tue" | "Wed" | "Thu" | "Fri";
const WEEKDAYS: WeekdayShort[] = ["Mon", "Tue", "Wed", "Thu", "Fri"];

function getDefaultWeekday(): WeekdayShort {
  const iso = toIstDateString();
  const d = new Date(`${iso}T12:00:00Z`).getUTCDay();
  if (d >= 1 && d <= 5) return WEEKDAYS[d - 1];
  return "Mon";
}

export function CalendarTab() {
  const { state, activeGroup, updateProfileFields, proposeOverride, decideOverride } = useAppStore();
  const [selectedDate, setSelectedDate] = useState(() => toIstDateString());
  const [selectedMonth, setSelectedMonth] = useState("2026-12");
  const [mobileMatrixDay, setMobileMatrixDay] = useState<WeekdayShort>(getDefaultWeekday);
  const [monthFilter, setMonthFilter] = useState<"all" | "holiday" | "exam" | "special">("all");

  // Override proposal form
  const [ovAction, setOvAction] = useState<ClassOverride["action"]>("cancel");
  const [ovPeriod, setOvPeriod] = useState(1);
  const [ovCourse, setOvCourse] = useState("23CCE211");
  const [ovRoom, setOvRoom] = useState("AB-005");
  const [ovReason, setOvReason] = useState("");

  const schedule = useMemo(
    () => getDaySchedule(selectedDate, activeGroup, state.overrides),
    [selectedDate, activeGroup, state.overrides]
  );

  const monthDays = useMemo(() => {
    const base = CALENDAR_DAYS.filter((d) => d.date.startsWith(selectedMonth));
    if (monthFilter === "holiday") return base.filter((d) => d.dayType === "holiday");
    if (monthFilter === "exam") {
      return base.filter(
        (d) =>
          d.dayType === "midterm_exam" ||
          d.dayType === "practical_exam" ||
          d.dayType === "endsem_exam"
      );
    }
    if (monthFilter === "special") return base.filter((d) => Boolean(d.followsWeekday));
    return base;
  }, [selectedMonth, monthFilter]);

  const countdowns = useMemo(() => getExamCountdowns(), []);

  function handleExportIcs() {
    const ics = generateTimetableIcs(activeGroup, state.overrides);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amrita-cce-sem4-group-${activeGroup}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleSubmitOverride(e: React.FormEvent) {
    e.preventDefault();
    proposeOverride({
      date: selectedDate,
      periodNo: ovPeriod,
      action: ovAction,
      courseCode: ovAction === "extra" || ovAction === "swap" ? ovCourse : undefined,
      labGroup: null,
      room: ovAction === "room_change" || ovAction === "extra" ? ovRoom : undefined,
      reason: ovReason.trim() || "Timetable update",
    });
    setOvReason("");
  }

  return (
    <div className="space-y-4">
      {/* Exam Countdowns & .ics export */}
      <Tilt3DCard intensity={3} className="overflow-hidden rounded-3xl shadow-lg">
        <div className="card-3d relative overflow-hidden rounded-3xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CampusPhoto
                src={AMRITA_MEDIA.campusWalkway.src}
                fallback={AMRITA_MEDIA.campusWalkway.fallback}
                alt={AMRITA_MEDIA.campusWalkway.alt}
                className="hidden h-14 w-24 rounded-xl border border-[var(--border-subtle)] object-cover shadow-sm sm:block"
              />
              <div>
                <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                  AY 2026-27 Sem IV Academic Calendar (90 CDs)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  18 Nov 2026 (CD01) → 31 Mar 2027 (CD90) · 30 Jan 2027 follows Friday TT
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExportIcs}
              className="btn-3d inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#a4123f] px-3.5 py-2 text-xs font-bold text-white"
            >
              <Download className="h-4 w-4" />
              <span>Export .ics Timetable</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {countdowns.map((m) => (
              <div
                key={m.label}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs shadow-inner"
              >
                <div className="text-[11px] font-medium text-[var(--text-secondary)]">{m.label}</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#a4123f] dark:text-amber-300">
                  {m.daysRemaining >= 0 ? `${m.daysRemaining} days` : "Passed"}
                </div>
                <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                  {m.date} {m.cdCode ? `(${m.cdCode})` : ""}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Tilt3DCard>

      {/* Weekly Timetable Matrix (Mobile Day Cards + Desktop Mon-Fri x P1-P8 Table) */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
            <Table2 className="h-4 w-4 text-[#a4123f] dark:text-sky-400" />
            Official II CCE Weekly Timetable Matrix (Group {activeGroup} · AB-005)
          </h3>
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            Prayer 08:20–08:25 · Tea 10:05–10:20 · Lunch 12:00–12:50
          </span>
        </div>

        {/* Mobile-native Day Selector + Period Cards */}
        <div className="space-y-3 md:hidden">
          <div className="grid grid-cols-5 gap-1.5">
            {WEEKDAYS.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => setMobileMatrixDay(day)}
                className={`min-h-[40px] rounded-xl font-mono text-xs font-bold transition ${
                  mobileMatrixDay === day
                    ? "bg-[#a4123f] text-white shadow-sm"
                    : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                {day}
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {PERIODS.map((p) => {
              const slot = TIMETABLE_SLOTS.find(
                (s) =>
                  s.weekday === mobileMatrixDay &&
                  s.periodNo === p.periodNo &&
                  (s.labGroup === null || s.labGroup === activeGroup)
              );
              if (!slot) {
                return (
                  <div
                    key={p.periodNo}
                    className="flex items-center justify-between rounded-xl border border-dashed border-[var(--border-subtle)] px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]"
                  >
                    <span>
                      {p.label} · {p.startTime}–{p.endTime}
                    </span>
                    <span>{p.isRemedial ? "Remedial / Free" : "Free Slot"}</span>
                  </div>
                );
              }
              const course = COURSE_MAP[slot.courseCode];
              const isLab = course?.ltp.startsWith("0-0-");
              return (
                <div
                  key={p.periodNo}
                  className={`rounded-xl border p-2.5 text-xs ${
                    isLab
                      ? "border-sky-500/30 bg-sky-500/10"
                      : "border-[#a4123f]/25 bg-[#a4123f]/5"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                    <span className="text-[#a4123f] dark:text-rose-300">
                      {p.label} · {p.startTime}–{p.endTime}
                    </span>
                    <span className="text-sky-700 dark:text-sky-300">
                      {slot.roomOverride ?? course?.room}
                    </span>
                  </div>
                  <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                    <span className="font-mono">{slot.courseCode}</span> · {course?.title}
                  </div>
                  {course?.faculty && (
                    <div className="text-[11px] text-[var(--text-secondary)]">{course.faculty}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Desktop / Tablet Matrix */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[680px] border-collapse text-left font-mono text-[11px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                <th className="p-2">Day</th>
                {PERIODS.map((p) => (
                  <th key={p.periodNo} className="p-2">
                    <div>{p.label}</div>
                    <div className="text-[9px] font-normal">
                      {p.startTime}–{p.endTime}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(["Mon", "Tue", "Wed", "Thu", "Fri"] as const).map((day) => (
                <tr key={day} className="border-b border-[var(--border-subtle)] last:border-0">
                  <td className="p-2 font-bold text-[var(--text-primary)]">{day}</td>
                  {PERIODS.map((p) => {
                    const slot = TIMETABLE_SLOTS.find(
                      (s) =>
                        s.weekday === day &&
                        s.periodNo === p.periodNo &&
                        (s.labGroup === null || s.labGroup === activeGroup)
                    );
                    if (!slot) {
                      return (
                        <td key={p.periodNo} className="p-2 text-[var(--text-secondary)]/50">
                          {p.isRemedial ? "Remedial" : "—"}
                        </td>
                      );
                    }
                    const course = COURSE_MAP[slot.courseCode];
                    const isLab = course?.ltp.startsWith("0-0-");
                    return (
                      <td key={p.periodNo} className="p-1.5">
                        <div
                          className={`rounded-lg px-2 py-1 ${
                            isLab
                              ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                              : "bg-[#a4123f]/10 text-[#a4123f] dark:text-rose-200"
                          }`}
                          title={course?.title}
                        >
                          <div className="font-bold">{slot.courseCode}</div>
                          <div className="truncate text-[9px] opacity-80">
                            {slot.roomOverride ?? course?.room}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Month grid & selected date inspection */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <CalendarIcon className="h-4 w-4 text-sky-500" />
              Browse Month
            </h3>
            <div className="flex flex-wrap gap-1">
              {[
                { key: "2026-11", label: "Nov" },
                { key: "2026-12", label: "Dec" },
                { key: "2027-01", label: "Jan" },
                { key: "2027-02", label: "Feb" },
                { key: "2027-03", label: "Mar" },
                { key: "2027-04", label: "Apr" },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setSelectedMonth(m.key)}
                  className={`min-h-[36px] rounded-lg px-2.5 text-xs font-bold ${
                    selectedMonth === m.key
                      ? "bg-[#a4123f] text-white"
                      : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: "All Days" },
                { key: "holiday", label: "Holidays" },
                { key: "exam", label: "Exams" },
                { key: "special", label: "Special Sat" },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setMonthFilter(f.key)}
                className={`min-h-[32px] rounded-full px-2.5 text-[11px] font-semibold ${
                  monthFilter === f.key
                    ? "bg-sky-600 text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {monthDays.length === 0 ? (
            <p className="rounded-xl bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
              No matching days in {selectedMonth} for this filter.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {monthDays.map((day) => {
                const isSelected = day.date === selectedDate;
                const isHol = day.dayType === "holiday";
                const isExam =
                  day.dayType === "midterm_exam" ||
                  day.dayType === "practical_exam" ||
                  day.dayType === "endsem_exam";
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    className={`min-h-[60px] rounded-xl border p-2 text-left text-xs transition ${
                      isSelected
                        ? "border-[#a4123f] ring-2 ring-[#a4123f]/40"
                        : "border-[var(--border-subtle)]"
                    } ${
                      isHol
                        ? "bg-amber-500/10"
                        : isExam
                        ? "bg-sky-500/10"
                        : day.cdCode
                        ? "bg-[var(--bg-elevated)]"
                        : "bg-[var(--bg-page)] opacity-70"
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                      <span>
                        {day.date.slice(5)} ({day.weekday})
                      </span>
                      {day.cdCode && (
                        <span className="rounded bg-[#a4123f]/15 px-1.5 text-[10px] text-[#a4123f] dark:text-rose-300">
                          {day.cdCode}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 truncate text-[10px] text-[var(--text-secondary)]">
                      {day.followsWeekday
                        ? `Follows ${day.followsWeekday} TT`
                        : day.note || day.dayType.replace("_", " ")}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Day Schedule + Class Rep Overrides */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-sm font-bold text-[var(--text-primary)]">
                {selectedDate} · {schedule.calendarDay?.cdCode ?? schedule.calendarDay?.dayType ?? ""}
              </h3>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 font-mono text-base sm:text-xs"
              />
            </div>

            {schedule.classes.length === 0 ? (
              <p className="mt-3 rounded-xl bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
                No classes ({schedule.noClassesReason ?? "Holiday"}).
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {schedule.classes.map((cls) => (
                  <div
                    key={`${cls.periodNo}-${cls.courseCode}`}
                    className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs ${
                      cls.isCancelled ? "line-through opacity-60" : ""
                    }`}
                  >
                    <div className="flex justify-between font-mono text-[11px] font-bold">
                      <span>
                        {cls.label} ({cls.startTime}–{cls.endTime})
                      </span>
                      <span className="text-sky-600 dark:text-sky-400">{cls.room}</span>
                    </div>
                    <div className="font-semibold text-[var(--text-primary)]">
                      {cls.courseCode} · {cls.courseTitle}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {cls.faculty} {cls.overrideNote ? `· ${cls.overrideNote}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Admin / Class Rep Override Proposal & Audit Log */}
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                <FileEdit className="h-4 w-4 text-[#a4123f]" />
                Class Rep / Timetable Overrides
              </h3>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={state.profile.isClassRep}
                  onChange={(e) => updateProfileFields({ isClassRep: e.target.checked })}
                  className="accent-[#a4123f]"
                />
                Class Rep Mode
              </label>
            </div>

            <form onSubmit={handleSubmitOverride} className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={ovAction}
                  onChange={(e) => setOvAction(e.target.value as ClassOverride["action"])}
                  className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2"
                >
                  <option value="cancel">Cancel Class</option>
                  <option value="extra">Extra Class</option>
                  <option value="room_change">Room Change</option>
                  <option value="swap">Swap Course</option>
                </select>
                <select
                  value={ovPeriod}
                  onChange={(e) => setOvPeriod(Number(e.target.value))}
                  className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2"
                >
                  {PERIODS.map((p) => (
                    <option key={p.periodNo} value={p.periodNo}>
                      {p.label} ({p.startTime})
                    </option>
                  ))}
                </select>
              </div>

              {(ovAction === "extra" || ovAction === "swap") && (
                <select
                  value={ovCourse}
                  onChange={(e) => setOvCourse(e.target.value)}
                  className="min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2"
                >
                  {COURSES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.title}
                    </option>
                  ))}
                </select>
              )}

              {(ovAction === "room_change" || ovAction === "extra") && (
                <input
                  type="text"
                  value={ovRoom}
                  onChange={(e) => setOvRoom(e.target.value)}
                  placeholder="Room (e.g. AB-006)"
                  className="min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5"
                />
              )}

              <input
                type="text"
                value={ovReason}
                onChange={(e) => setOvReason(e.target.value)}
                placeholder="Reason (e.g. Midterm slot / Faculty swap)"
                className="min-h-[40px] w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5"
              />
              <button
                type="submit"
                className="min-h-[42px] w-full rounded-xl bg-sky-600 px-3 py-2 font-bold text-white"
              >
                {state.profile.isClassRep ? "Apply & Log Override" : "Propose Override"}
              </button>
            </form>

            {state.overrides.filter((o) => o.status === "pending").length > 0 && (
              <div className="space-y-1.5 pt-2">
                <div className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
                  Pending Approval:
                </div>
                {state.overrides
                  .filter((o) => o.status === "pending")
                  .map((o) => (
                    <div
                      key={o.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] p-2 text-[11px]"
                    >
                      <span>
                        {o.date} P{o.periodNo} {o.action} ({o.reason}) by {o.proposedBy}
                      </span>
                      {state.profile.isClassRep && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => decideOverride(o.id, "approved")}
                            className="rounded bg-emerald-600 px-2 py-1 font-bold text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => decideOverride(o.id, "rejected")}
                            className="rounded bg-red-600 px-2 py-1 font-bold text-white"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            )}

            {state.auditLog.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-2">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-[var(--text-secondary)]">
                  <History className="h-3.5 w-3.5" />
                  Audit Log (who changed what)
                </div>
                <div className="max-h-28 space-y-1 overflow-y-auto text-[11px] text-[var(--text-secondary)]">
                  {state.auditLog.slice(0, 8).map((a) => (
                    <div key={a.id} className="flex items-start gap-1">
                      <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-sky-500" />
                      <span>
                        <strong>{a.actor}</strong>: {a.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
