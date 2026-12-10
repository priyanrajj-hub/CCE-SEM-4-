import calendarJson from "@/data/calendar-ay2026-27.json";
import type {
  CalendarDay,
  CourseDef,
  LabGroup,
  PeriodDef,
  TeachingWeekday,
  TimetableSlot,
} from "@/lib/types";

export const APP_TIMEZONE = "Asia/Kolkata";
export const ATTENDANCE_TARGET_NUM = 4; // 80% = 4/5
export const ATTENDANCE_TARGET_DEN = 5;
export const ATTENDANCE_FLOOR_NUM = 3; // 75% = 3/4
export const ATTENDANCE_FLOOR_DEN = 4;
export const AUTHORISED_LEAVE_CAP_PERCENT = 20; // R.12.4
export const DEFAULT_CLASSROOM = "AB-005";
export const TIMETABLE_EFFECTIVE_FROM = "2026-11-18";

export const DISCLAIMER_TEXT =
  "Unofficial student tool, not affiliated with or approved by Amrita Vishwa Vidyapeetham. Figures depend on what you enter and may lag behind faculty updates. Projections and AI answers can be wrong. The official portal and your faculty have the final record. College rules require at least 75% in every course; 80% is this app's safety target.";

export const DEPARTMENT_METADATA = {
  institution: "Amrita Vishwa Vidyapeetham, Chennai Campus",
  school: "Amrita School of Engineering",
  department: "Department of Electronics and Communication Engineering (ECE)",
  branch: "B.Tech Computer and Communication Engineering (CCE)",
  semester: "II Year / Semester IV (Even Semester, AY 2026-27)",
  classroom: DEFAULT_CLASSROOM,
  classAdvisor: "Dr. Amirthalakshmi T M",
  mentors: ["Dr. Amirthalakshmi T M", "Dr. P. Jothilakshmi"],
  classCommitteeChair: "Dr. S. Suthir",
  effectiveFrom: TIMETABLE_EFFECTIVE_FROM,
};

export const BREAK_WINDOWS = [
  { label: "Prayer", startTime: "08:20", endTime: "08:25" },
  { label: "Tea Break", startTime: "10:05", endTime: "10:20" },
  { label: "Lunch Break", startTime: "12:00", endTime: "12:50" },
] as const;

export const PERIODS: PeriodDef[] = [
  { periodNo: 1, label: "P1", startTime: "08:25", endTime: "09:15" },
  { periodNo: 2, label: "P2", startTime: "09:15", endTime: "10:05" },
  { periodNo: 3, label: "P3", startTime: "10:20", endTime: "11:10" },
  { periodNo: 4, label: "P4", startTime: "11:10", endTime: "12:00" },
  { periodNo: 5, label: "P5", startTime: "12:50", endTime: "13:40" },
  { periodNo: 6, label: "P6", startTime: "13:40", endTime: "14:30" },
  { periodNo: 7, label: "P7", startTime: "14:30", endTime: "15:20" },
  { periodNo: 8, label: "P8 (Remedial)", startTime: "15:20", endTime: "16:10", isRemedial: true },
];

export const COURSES: CourseDef[] = [
  {
    code: "23CCE211",
    shortCode: "211",
    title: "Design and Analysis of Algorithms",
    faculty: "Dr. K. Ashwini",
    ltp: "3-0-0",
    credits: 3,
    room: "AB-005",
    plannedHoursGroupA: 55,
    plannedHoursGroupB: 55,
  },
  {
    code: "23CCE212",
    shortCode: "212",
    title: "Database Management Systems",
    faculty: "Dr. K. Venkatesan",
    ltp: "3-0-0",
    credits: 3,
    room: "AB-005",
    plannedHoursGroupA: 55,
    plannedHoursGroupB: 55,
  },
  {
    code: "23CCE213",
    shortCode: "213",
    title: "Computer Systems and Architecture",
    faculty: "Dr. M. Gayathri",
    ltp: "3-0-0",
    credits: 3,
    room: "AB-005",
    plannedHoursGroupA: 52,
    plannedHoursGroupB: 52,
  },
  {
    code: "23CCE214",
    shortCode: "214",
    title: "Communication Theory",
    faculty: "Dr. Sitadevi Bharatula",
    ltp: "3-1-0",
    credits: 4,
    room: "AB-005",
    plannedHoursGroupA: 72,
    plannedHoursGroupB: 72,
  },
  {
    code: "23CCE215",
    shortCode: "215",
    title: "Machine Learning",
    faculty: "Dr. Veluchamy S",
    ltp: "3-0-0",
    credits: 3,
    room: "AB-005",
    plannedHoursGroupA: 53,
    plannedHoursGroupB: 53,
  },
  {
    code: "23CCE284",
    shortCode: "284",
    title: "DBMS Lab (CNET Lab3)",
    faculty: "Dr. K. Venkatesan",
    ltp: "0-0-3",
    credits: 1,
    room: "CNET Lab3",
    plannedHoursGroupA: 57,
    plannedHoursGroupB: 57,
  },
  {
    code: "23CCE285",
    shortCode: "285",
    title: "Machine Learning Lab (SINE Lab)",
    faculty: "Dr. Veluchamy S",
    ltp: "0-0-3",
    credits: 1,
    room: "SINE Lab",
    plannedHoursGroupA: 57,
    plannedHoursGroupB: 48,
  },
  {
    code: "23CCE286",
    shortCode: "286",
    title: "Algorithms Lab (ASTRA Lab)",
    faculty: "Dr. K. Ashwini",
    ltp: "0-0-3",
    credits: 1,
    room: "ASTRA Lab",
    plannedHoursGroupA: 54,
    plannedHoursGroupB: 54,
  },
  {
    code: "23LSE211",
    shortCode: "23LSE211",
    title: "Life Skills for Engineers II",
    faculty: "E V Kamal Prasad, B. Gayathri, Saptarshi Chatterjee",
    ltp: "1-0-2",
    credits: 2,
    room: "AB-005",
    plannedHoursGroupA: 54,
    plannedHoursGroupB: 54,
  },
  {
    code: "22ADM211",
    shortCode: "22ADM211",
    title: "Leadership from Ramayana",
    faculty: "Dr. R. Seshadri",
    ltp: "1-0-0",
    credits: 1,
    room: "AB-005",
    plannedHoursGroupA: 16,
    plannedHoursGroupB: 16,
  },
  {
    code: "23LAW300",
    shortCode: "23LAW300",
    title: "Indian Constitution",
    faculty: "Dr. S. Ambadi Narayanan",
    ltp: "-",
    credits: null,
    isPassFail: true,
    room: "AB-005",
    plannedHoursGroupA: 19,
    plannedHoursGroupB: 19,
  },
  {
    code: "25IPT01",
    shortCode: "25IPT01",
    title: "Code Launch",
    faculty: "Dr. V. Damodaran, Dr. T M Amirthalakshmi",
    ltp: "2-0-0",
    credits: null,
    room: "AB-005",
    plannedHoursGroupA: 38,
    plannedHoursGroupB: 38,
  },
];

export const COURSE_MAP: Record<string, CourseDef> = Object.fromEntries(
  COURSES.map((c) => [c.code, c])
);

export const TIMETABLE_SLOTS: TimetableSlot[] = [
  // Monday: 1:211, 2:212, 3:214, 4:215, 5-7:284
  { weekday: "Mon", periodNo: 1, courseCode: "23CCE211", labGroup: null },
  { weekday: "Mon", periodNo: 2, courseCode: "23CCE212", labGroup: null },
  { weekday: "Mon", periodNo: 3, courseCode: "23CCE214", labGroup: null },
  { weekday: "Mon", periodNo: 4, courseCode: "23CCE215", labGroup: null },
  { weekday: "Mon", periodNo: 5, courseCode: "23CCE284", labGroup: null, roomOverride: "CNET Lab3" },
  { weekday: "Mon", periodNo: 6, courseCode: "23CCE284", labGroup: null, roomOverride: "CNET Lab3" },
  { weekday: "Mon", periodNo: 7, courseCode: "23CCE284", labGroup: null, roomOverride: "CNET Lab3" },

  // Tuesday: 1:215, 2:212, 3:211, 4:213, 5-7:286
  { weekday: "Tue", periodNo: 1, courseCode: "23CCE215", labGroup: null },
  { weekday: "Tue", periodNo: 2, courseCode: "23CCE212", labGroup: null },
  { weekday: "Tue", periodNo: 3, courseCode: "23CCE211", labGroup: null },
  { weekday: "Tue", periodNo: 4, courseCode: "23CCE213", labGroup: null },
  { weekday: "Tue", periodNo: 5, courseCode: "23CCE286", labGroup: null, roomOverride: "ASTRA Lab" },
  { weekday: "Tue", periodNo: 6, courseCode: "23CCE286", labGroup: null, roomOverride: "ASTRA Lab" },
  { weekday: "Tue", periodNo: 7, courseCode: "23CCE286", labGroup: null, roomOverride: "ASTRA Lab" },

  // Wednesday: 1:214, 2-4:285 (Group A only), 5-6:25IPT01, 7:23LAW300
  { weekday: "Wed", periodNo: 1, courseCode: "23CCE214", labGroup: null },
  { weekday: "Wed", periodNo: 2, courseCode: "23CCE285", labGroup: "A", roomOverride: "SINE Lab" },
  { weekday: "Wed", periodNo: 3, courseCode: "23CCE285", labGroup: "A", roomOverride: "SINE Lab" },
  { weekday: "Wed", periodNo: 4, courseCode: "23CCE285", labGroup: "A", roomOverride: "SINE Lab" },
  { weekday: "Wed", periodNo: 5, courseCode: "25IPT01", labGroup: null },
  { weekday: "Wed", periodNo: 6, courseCode: "25IPT01", labGroup: null },
  { weekday: "Wed", periodNo: 7, courseCode: "23LAW300", labGroup: null },

  // Thursday: 1:211, 2:213, 3:214, 4:212, 5-7:23LSE211
  { weekday: "Thu", periodNo: 1, courseCode: "23CCE211", labGroup: null },
  { weekday: "Thu", periodNo: 2, courseCode: "23CCE213", labGroup: null },
  { weekday: "Thu", periodNo: 3, courseCode: "23CCE214", labGroup: null },
  { weekday: "Thu", periodNo: 4, courseCode: "23CCE212", labGroup: null },
  { weekday: "Thu", periodNo: 5, courseCode: "23LSE211", labGroup: null },
  { weekday: "Thu", periodNo: 6, courseCode: "23LSE211", labGroup: null },
  { weekday: "Thu", periodNo: 7, courseCode: "23LSE211", labGroup: null },

  // Friday: 1:213, 2-4:285 (Group B only), 5:22ADM211, 6:214, 7:215
  { weekday: "Fri", periodNo: 1, courseCode: "23CCE213", labGroup: null },
  { weekday: "Fri", periodNo: 2, courseCode: "23CCE285", labGroup: "B", roomOverride: "SINE Lab" },
  { weekday: "Fri", periodNo: 3, courseCode: "23CCE285", labGroup: "B", roomOverride: "SINE Lab" },
  { weekday: "Fri", periodNo: 4, courseCode: "23CCE285", labGroup: "B", roomOverride: "SINE Lab" },
  { weekday: "Fri", periodNo: 5, courseCode: "22ADM211", labGroup: null },
  { weekday: "Fri", periodNo: 6, courseCode: "23CCE214", labGroup: null },
  { weekday: "Fri", periodNo: 7, courseCode: "23CCE215", labGroup: null },
];

export const CALENDAR_DAYS: CalendarDay[] = calendarJson as CalendarDay[];

export const INSTRUCTIONAL_DAYS: CalendarDay[] = CALENDAR_DAYS.filter(
  (d) => d.cdCode !== null
);

export const CALENDAR_BY_DATE: Record<string, CalendarDay> = Object.fromEntries(
  CALENDAR_DAYS.map((d) => [d.date, d])
);

/** Table 4.5 test fixture from the Master Specification */
export const PLANNED_HOURS_FIXTURE: Record<
  string,
  {
    plannedA: number;
    plannedB: number;
    canMiss80A: number;
    canMiss80B: number;
    canMiss75A: number;
    canMiss75B: number;
  }
> = {
  "23CCE211": { plannedA: 55, plannedB: 55, canMiss80A: 11, canMiss80B: 11, canMiss75A: 13, canMiss75B: 13 },
  "23CCE212": { plannedA: 55, plannedB: 55, canMiss80A: 11, canMiss80B: 11, canMiss75A: 13, canMiss75B: 13 },
  "23CCE213": { plannedA: 52, plannedB: 52, canMiss80A: 10, canMiss80B: 10, canMiss75A: 13, canMiss75B: 13 },
  "23CCE214": { plannedA: 72, plannedB: 72, canMiss80A: 14, canMiss80B: 14, canMiss75A: 18, canMiss75B: 18 },
  "23CCE215": { plannedA: 53, plannedB: 53, canMiss80A: 10, canMiss80B: 10, canMiss75A: 13, canMiss75B: 13 },
  "23CCE284": { plannedA: 57, plannedB: 57, canMiss80A: 11, canMiss80B: 11, canMiss75A: 14, canMiss75B: 14 },
  "23CCE285": { plannedA: 57, plannedB: 48, canMiss80A: 11, canMiss80B: 9, canMiss75A: 14, canMiss75B: 12 },
  "23CCE286": { plannedA: 54, plannedB: 54, canMiss80A: 10, canMiss80B: 10, canMiss75A: 13, canMiss75B: 13 },
  "23LSE211": { plannedA: 54, plannedB: 54, canMiss80A: 10, canMiss80B: 10, canMiss75A: 13, canMiss75B: 13 },
  "22ADM211": { plannedA: 16, plannedB: 16, canMiss80A: 3, canMiss80B: 3, canMiss75A: 4, canMiss75B: 4 },
  "23LAW300": { plannedA: 19, plannedB: 19, canMiss80A: 3, canMiss80B: 3, canMiss75A: 4, canMiss75B: 4 },
  "25IPT01": { plannedA: 38, plannedB: 38, canMiss80A: 7, canMiss80B: 7, canMiss75A: 9, canMiss75B: 9 },
};

export function getPlannedHours(courseCode: string, group: LabGroup): number {
  const course = COURSE_MAP[courseCode];
  if (!course) return 0;
  return group === "A" ? course.plannedHoursGroupA : course.plannedHoursGroupB;
}

export function resolveCourseCode(input: string): string | null {
  const cleaned = input.trim().toUpperCase();
  if (COURSE_MAP[cleaned]) return cleaned;
  const byShort = COURSES.find((c) => c.shortCode.toUpperCase() === cleaned);
  if (byShort) return byShort.code;
  const byTitle = COURSES.find((c) => c.title.toUpperCase().includes(cleaned));
  return byTitle ? byTitle.code : null;
}

/** Format a Date into YYYY-MM-DD in Asia/Kolkata */
export function toIstDateString(date: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(date);
}

/** Get current HH:mm in Asia/Kolkata */
export function toIstTimeString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hh}:${mm}`;
}

export function getEffectiveWeekday(calDay: CalendarDay): TeachingWeekday | null {
  if (calDay.dayType === "holiday" || calDay.dayType === "non_instructional" || calDay.dayType === "endsem_exam") {
    return null;
  }
  if (calDay.followsWeekday) return calDay.followsWeekday;
  if (
    calDay.weekday === "Mon" ||
    calDay.weekday === "Tue" ||
    calDay.weekday === "Wed" ||
    calDay.weekday === "Thu" ||
    calDay.weekday === "Fri"
  ) {
    return calDay.weekday;
  }
  return null;
}
