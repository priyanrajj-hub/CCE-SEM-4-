import {
  CALENDAR_BY_DATE,
  CALENDAR_DAYS,
  COURSE_MAP,
  DEFAULT_CLASSROOM,
  getEffectiveWeekday,
  INSTRUCTIONAL_DAYS,
  PERIODS,
  TIMETABLE_SLOTS,
  toIstDateString,
  toIstTimeString,
} from "@/lib/seed/cce-sem4";
import type { CalendarDay, ClassOverride, CourseEvaluation, LabGroup, PeriodDef, TeachingWeekday } from "@/lib/types";

export interface ScheduledClassItem {
  date: string;
  periodNo: number;
  label: string;
  startTime: string;
  endTime: string;
  courseCode: string;
  courseTitle: string;
  faculty: string;
  room: string;
  isLab: boolean;
  labGroup: LabGroup | null;
  isCancelled: boolean;
  overrideNote?: string;
}

export interface DaySchedule {
  date: string;
  calendarDay: CalendarDay | null;
  effectiveWeekday: TeachingWeekday | null;
  isHoliday: boolean;
  noClassesReason: string | null;
  classes: ScheduledClassItem[];
}

export function getDaySchedule(
  date: string,
  group: LabGroup,
  overrides: ClassOverride[] = []
): DaySchedule {
  const calDay = CALENDAR_BY_DATE[date] ?? null;
  const approvedOverrides = overrides.filter(
    (o) => o.date === date && o.status === "approved" && (o.labGroup == null || o.labGroup === group)
  );

  if (!calDay) {
    return {
      date,
      calendarDay: null,
      effectiveWeekday: null,
      isHoliday: false,
      noClassesReason: "Date outside AY 2026-27 Sem IV calendar window (18 Nov 2026 – 23 Apr 2027).",
      classes: [],
    };
  }

  const effectiveWeekday = getEffectiveWeekday(calDay);

  if (!effectiveWeekday) {
    const reason =
      calDay.dayType === "holiday"
        ? calDay.note || "Holiday — no classes"
        : calDay.dayType === "endsem_exam"
        ? calDay.note || "End Semester Exam period — no regular classes"
        : calDay.note || "Non-instructional day — no classes";

    // Allow approved extra classes even on non-instructional days if explicitly scheduled
    const extraClasses = buildExtraOverrides(date, approvedOverrides);
    return {
      date,
      calendarDay: calDay,
      effectiveWeekday: null,
      isHoliday: calDay.dayType === "holiday",
      noClassesReason: extraClasses.length === 0 ? reason : null,
      classes: extraClasses,
    };
  }

  const baseSlots = TIMETABLE_SLOTS.filter(
    (s) => s.weekday === effectiveWeekday && (s.labGroup === null || s.labGroup === group)
  );

  const items: ScheduledClassItem[] = [];
  for (const slot of baseSlots) {
    const period = PERIODS.find((p) => p.periodNo === slot.periodNo);
    const course = COURSE_MAP[slot.courseCode];
    if (!period || !course) continue;

    const matchingOverride = approvedOverrides.find((o) => o.periodNo === slot.periodNo);
    if (matchingOverride?.action === "cancel") {
      items.push({
        date,
        periodNo: slot.periodNo,
        label: period.label,
        startTime: period.startTime,
        endTime: period.endTime,
        courseCode: course.code,
        courseTitle: course.title,
        faculty: course.faculty,
        room: slot.roomOverride ?? course.room ?? DEFAULT_CLASSROOM,
        isLab: course.ltp.startsWith("0-0-"),
        labGroup: slot.labGroup,
        isCancelled: true,
        overrideNote: matchingOverride.reason || "Cancelled",
      });
      continue;
    }

    const swappedCourse =
      matchingOverride?.action === "swap" && matchingOverride.courseCode
        ? COURSE_MAP[matchingOverride.courseCode] ?? course
        : course;

    items.push({
      date,
      periodNo: slot.periodNo,
      label: period.label,
      startTime: period.startTime,
      endTime: period.endTime,
      courseCode: swappedCourse.code,
      courseTitle: swappedCourse.title,
      faculty: swappedCourse.faculty,
      room:
        matchingOverride?.room ??
        (matchingOverride?.action === "swap" ? swappedCourse.room : slot.roomOverride ?? course.room) ??
        DEFAULT_CLASSROOM,
      isLab: swappedCourse.ltp.startsWith("0-0-"),
      labGroup: slot.labGroup,
      isCancelled: false,
      overrideNote: matchingOverride
        ? `${matchingOverride.action.replace("_", " ")}: ${matchingOverride.reason}`
        : undefined,
    });
  }

  // Add extra classes on periods not already in baseSlots
  for (const extra of buildExtraOverrides(date, approvedOverrides)) {
    if (!items.some((i) => i.periodNo === extra.periodNo)) {
      items.push(extra);
    }
  }

  items.sort((a, b) => a.periodNo - b.periodNo);

  return {
    date,
    calendarDay: calDay,
    effectiveWeekday,
    isHoliday: false,
    noClassesReason: items.filter((i) => !i.isCancelled).length === 0 ? "No classes scheduled" : null,
    classes: items,
  };
}

function buildExtraOverrides(date: string, overrides: ClassOverride[]): ScheduledClassItem[] {
  const result: ScheduledClassItem[] = [];
  for (const ov of overrides) {
    if (ov.action !== "extra" || !ov.courseCode) continue;
    const period = PERIODS.find((p) => p.periodNo === ov.periodNo);
    const course = COURSE_MAP[ov.courseCode];
    if (!period || !course) continue;
    result.push({
      date,
      periodNo: ov.periodNo,
      label: period.label,
      startTime: period.startTime,
      endTime: period.endTime,
      courseCode: course.code,
      courseTitle: course.title,
      faculty: course.faculty,
      room: ov.room ?? course.room ?? DEFAULT_CLASSROOM,
      isLab: course.ltp.startsWith("0-0-"),
      labGroup: ov.labGroup ?? null,
      isCancelled: false,
      overrideNote: ov.reason ? `Extra class: ${ov.reason}` : "Extra class",
    });
  }
  return result;
}

export function getFreePeriodsForDate(
  date: string,
  group: LabGroup,
  overrides: ClassOverride[] = []
): PeriodDef[] {
  const sched = getDaySchedule(date, group, overrides);
  if (sched.isHoliday || !sched.effectiveWeekday) {
    return [];
  }
  const busy = new Set(sched.classes.filter((c) => !c.isCancelled).map((c) => c.periodNo));
  return PERIODS.filter((p) => !p.isRemedial && !busy.has(p.periodNo));
}

export interface NextTeachingDayInfo {
  date: string;
  cdCode: string | null;
  weekday: string;
  firstClass: ScheduledClassItem | null;
  minutesUntilFirst: number | null;
  classCount: number;
}

export interface LiveClassStatus {
  todayDate: string;
  currentIstTime: string;
  currentClass: ScheduledClassItem | null;
  nextClass: ScheduledClassItem | null;
  minutesRemaining: number | null;
  minutesUntilNext: number | null;
  dayCompleted: boolean;
  lastClassEndTime: string | null;
  nextTeachingDay: NextTeachingDayInfo | null;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function getNextTeachingDay(
  afterDate: string,
  group: LabGroup,
  overrides: ClassOverride[] = []
): DaySchedule | null {
  for (const day of CALENDAR_DAYS) {
    if (day.date <= afterDate) continue;
    const sched = getDaySchedule(day.date, group, overrides);
    if (sched.classes.some((c) => !c.isCancelled)) {
      return sched;
    }
  }
  return null;
}

export function getLiveClassStatus(
  now: Date,
  group: LabGroup,
  overrides: ClassOverride[] = []
): LiveClassStatus {
  const today = toIstDateString(now);
  const currentHHMM = toIstTimeString(now);
  const nowMin = toMinutes(currentHHMM);
  const schedule = getDaySchedule(today, group, overrides);
  const active = schedule.classes.filter((c) => !c.isCancelled);

  let currentClass: ScheduledClassItem | null = null;
  let nextClass: ScheduledClassItem | null = null;

  for (const cls of active) {
    const start = toMinutes(cls.startTime);
    const end = toMinutes(cls.endTime);
    if (nowMin >= start && nowMin < end) {
      currentClass = cls;
    } else if (nowMin < start && !nextClass) {
      nextClass = cls;
    }
  }

  const lastClass = active.length > 0 ? active[active.length - 1] : null;
  const lastClassEndTime = lastClass ? lastClass.endTime : null;
  const dayCompleted =
    active.length === 0 || (lastClass !== null && nowMin >= toMinutes(lastClass.endTime));

  const nextSched = getNextTeachingDay(today, group, overrides);
  let nextTeachingDay: NextTeachingDayInfo | null = null;
  if (nextSched) {
    const nextActive = nextSched.classes.filter((c) => !c.isCancelled);
    const firstClass = nextActive[0] ?? null;
    let minutesUntilFirst: number | null = null;
    if (firstClass) {
      const targetMs = Date.parse(`${nextSched.date}T${firstClass.startTime}:00+05:30`);
      minutesUntilFirst = Math.max(0, Math.round((targetMs - now.getTime()) / 60000));
    }
    nextTeachingDay = {
      date: nextSched.date,
      cdCode: nextSched.calendarDay?.cdCode ?? null,
      weekday: nextSched.calendarDay?.weekday ?? "",
      firstClass,
      minutesUntilFirst,
      classCount: nextActive.length,
    };
  }

  return {
    todayDate: today,
    currentIstTime: currentHHMM,
    currentClass,
    nextClass,
    minutesRemaining: currentClass ? toMinutes(currentClass.endTime) - nowMin : null,
    minutesUntilNext: nextClass ? toMinutes(nextClass.startTime) - nowMin : null,
    dayCompleted,
    lastClassEndTime,
    nextTeachingDay,
  };
}

/** Count scheduled non-cancelled class hours for a course after (afterDate, afterPeriod) up to CD90. */
export function countScheduledHoursInRange(
  courseCode: string,
  group: LabGroup,
  startDateExclusive: string,
  startPeriodExclusive: number,
  endDateInclusive: string,
  endPeriodInclusive = 8,
  overrides: ClassOverride[] = []
): Array<{ date: string; periodNo: number }> {
  const out: Array<{ date: string; periodNo: number }> = [];
  for (const day of INSTRUCTIONAL_DAYS) {
    if (day.date < startDateExclusive || day.date > endDateInclusive) continue;
    const sched = getDaySchedule(day.date, group, overrides);
    for (const cls of sched.classes) {
      if (cls.isCancelled || cls.courseCode !== courseCode) continue;
      if (day.date === startDateExclusive && cls.periodNo <= startPeriodExclusive) continue;
      if (day.date === endDateInclusive && cls.periodNo > endPeriodInclusive) continue;
      out.push({ date: day.date, periodNo: cls.periodNo });
    }
  }
  return out;
}

export function getExamCountdowns(now: Date = new Date()) {
  const today = toIstDateString(now);
  const milestones = [
    { label: "Midterm Exams Start", date: "2027-01-27", cdCode: "CD46" },
    { label: "Practical Exams Start", date: "2027-03-17", cdCode: "CD81" },
    { label: "Last Instruction Day (CD90)", date: "2027-03-31", cdCode: "CD90" },
    { label: "End-Semester Exams Start", date: "2027-04-02", cdCode: null },
  ];

  const todayMs = Date.parse(`${today}T00:00:00+05:30`);
  return milestones.map((m) => {
    const targetMs = Date.parse(`${m.date}T00:00:00+05:30`);
    const daysRemaining = Math.ceil((targetMs - todayMs) / (1000 * 60 * 60 * 24));
    return { ...m, daysRemaining };
  });
}

export function generateTimetableIcs(group: LabGroup, overrides: ClassOverride[] = []): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Amrita CCE Sem4//Attendance & Timetable PWA//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Amrita CCE Sem IV (Group " + group + ")",
    "X-WR-TIMEZONE:Asia/Kolkata",
  ];

  for (const day of CALENDAR_DAYS) {
    const sched = getDaySchedule(day.date, group, overrides);
    for (const cls of sched.classes) {
      if (cls.isCancelled) continue;
      const dateCompact = day.date.replace(/-/g, "");
      const startCompact = cls.startTime.replace(":", "") + "00";
      const endCompact = cls.endTime.replace(":", "") + "00";
      lines.push(
        "BEGIN:VEVENT",
        `UID:${dateCompact}-p${cls.periodNo}-${cls.courseCode}@cce-sem4`,
        `DTSTAMP:20261118T025000Z`,
        `DTSTART;TZID=Asia/Kolkata:${dateCompact}T${startCompact}`,
        `DTEND;TZID=Asia/Kolkata:${dateCompact}T${endCompact}`,
        `SUMMARY:${cls.courseCode} ${cls.courseTitle}`,
        `LOCATION:${cls.room}`,
        `DESCRIPTION:Faculty: ${cls.faculty} (${day.cdCode ?? day.dayType})`,
        "END:VEVENT"
      );
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function generateAttendanceCsv(evaluations: CourseEvaluation[]): string {
  const header = [
    "Course Code",
    "Course Title",
    "Faculty",
    "Confirmed Attended",
    "Confirmed Conducted",
    "Confirmed %",
    "Expected Attended",
    "Expected Conducted",
    "Expected %",
    "Worst-Case Attended",
    "Worst-Case Conducted",
    "Worst-Case %",
    "Pending Classes",
    "Can Miss (80% Target)",
    "Need For 80%",
    "Need For 75%",
    "Risk Level",
  ].join(",");

  const rows = evaluations.map((e) =>
    [
      e.courseCode,
      `"${e.courseTitle.replace(/"/g, '""')}"`,
      `"${e.faculty.replace(/"/g, '""')}"`,
      e.confirmed.attended,
      e.confirmed.conducted,
      e.confirmed.displayPercent,
      e.expected.attended,
      e.expected.conducted,
      e.expected.displayPercent,
      e.worstCase.attended,
      e.worstCase.conducted,
      e.worstCase.displayPercent,
      e.pendingCount,
      e.canMissNow,
      e.needFor80,
      e.needFor75,
      e.riskLabel,
    ].join(",")
  );

  return [header, ...rows].join("\n");
}
