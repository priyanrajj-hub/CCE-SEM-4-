import { z } from "zod";

export const LabGroupSchema = z.enum(["A", "B"]);
export type LabGroup = z.infer<typeof LabGroupSchema>;

export const WeekdaySchema = z.enum(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
export type Weekday = z.infer<typeof WeekdaySchema>;

export const TeachingWeekdaySchema = z.enum(["Mon", "Tue", "Wed", "Thu", "Fri"]);
export type TeachingWeekday = z.infer<typeof TeachingWeekdaySchema>;

export const DayTypeSchema = z.enum([
  "instructional",
  "holiday",
  "midterm_exam",
  "practical_exam",
  "endsem_exam",
  "non_instructional",
]);
export type DayType = z.infer<typeof DayTypeSchema>;

export const ClassStatusSchema = z.enum([
  "confirmed_present",
  "confirmed_absent",
  "present",
  "absent",
  "od",
  "cancelled",
  "medical_leave",
  "other_leave",
  "unknown",
]);
export type ClassStatus = z.infer<typeof ClassStatusSchema>;

export const RiskLevelSchema = z.enum(["safe", "risk", "very_risky", "not_updated"]);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export interface PeriodDef {
  periodNo: number;
  label: string;
  startTime: string; // HH:mm IST
  endTime: string;   // HH:mm IST
  isBreak?: boolean;
  isRemedial?: boolean;
}

export interface CourseDef {
  code: string;
  shortCode: string;
  title: string;
  faculty: string;
  ltp: string;
  credits: number | null; // null for P/F or non-credit like 25IPT01
  isPassFail?: boolean;
  room: string;
  plannedHoursGroupA: number;
  plannedHoursGroupB: number;
}

export interface TimetableSlot {
  weekday: TeachingWeekday;
  periodNo: number;
  courseCode: string;
  labGroup: LabGroup | null; // null means both A and B
  roomOverride?: string;
}

export interface CalendarDay {
  date: string; // YYYY-MM-DD in Asia/Kolkata
  weekday: Weekday;
  hw: "H" | "W";
  cdCode: string | null;
  dayType: DayType;
  followsWeekday: TeachingWeekday | null;
  note: string;
}

export interface ClassOverride {
  id: string;
  date: string;
  periodNo: number;
  action: "cancel" | "extra" | "room_change" | "swap";
  courseCode?: string;
  labGroup?: LabGroup | null;
  room?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  proposedBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface AttendanceBaseline {
  courseCode: string;
  attended: number;
  conducted: number;
  asOfDate: string; // YYYY-MM-DD
  asOfPeriod: number; // 0..8
  syncedAt: string; // ISO timestamp
  skipped?: boolean;
}

export interface AttendanceRecord {
  date: string; // YYYY-MM-DD
  periodNo: number;
  courseCode: string;
  status: ClassStatus;
  source: "student" | "portal" | "override";
  portalStatus?: "present" | "absent" | "od" | "cancelled" | null;
  note?: string;
  updatedAt: string;
}

export interface CourseFigures {
  attended: number;
  conducted: number;
  percent: number | null; // null if conducted === 0
  displayPercent: string; // e.g. "81.8%" or "Not updated yet"
}

export interface CourseEvaluation {
  courseCode: string;
  courseTitle: string;
  faculty: string;
  room: string;
  plannedHours: number;
  remainingHours: number;
  confirmed: CourseFigures;
  expected: CourseFigures;
  worstCase: CourseFigures;
  pendingCount: number;
  pendingUnmarkedCount: number;
  stalePendingCount: number; // pending > 3 days
  odPendingCount: number;
  authorisedLeaveHours: number;
  authorisedLeavePercent: number;
  authorisedLeaveExceeded: boolean; // R.12.4 (>20%)
  canMissNow: number; // based on worst case at 80% target
  canMissAt75: number; // based on worst case at 75% floor
  needFor80: number;
  needFor75: number;
  semesterBudgetRemaining: number; // floor(0.20 * planned) - missed
  recoverable80: boolean;
  recoverable75: boolean;
  riskLevel: RiskLevel;
  riskLabel: string;
  riskMessage: string;
  lastSyncedAt: string | null;
}

export interface FacultyDispute {
  id: string;
  date: string;
  periodNo: number;
  courseCode: string;
  courseTitle: string;
  faculty: string;
  studentStatus: ClassStatus;
  portalStatus: string;
  politeMessage: string;
}

export interface ReconciliationResult {
  updatedBaselines: AttendanceBaseline[];
  updatedRecords: AttendanceRecord[];
  disputes: FacultyDispute[];
  ambiguousCourses: Array<{
    courseCode: string;
    portalConductedDelta: number;
    portalAttendedDelta: number;
    pendingClasses: Array<{ date: string; periodNo: number; status: ClassStatus }>;
    message: string;
  }>;
  timetableDiscrepancies: Array<{
    courseCode: string;
    expectedConducted: number;
    portalConducted: number;
    difference: number;
    message: string;
  }>;
  reminders: string[];
}

export interface AbsenceSimulationTarget {
  date: string;
  periods?: number[]; // if omitted, whole day's scheduled classes for user's group
}

export interface AbsenceCourseDelta {
  courseCode: string;
  courseTitle: string;
  hoursAdded: number;
  before: CourseEvaluation;
  after: CourseEvaluation;
  worsenedRisk: boolean;
  isProjection: true;
}

export interface AbsenceSimulationResult {
  isProjection: true;
  targets: Array<{
    date: string;
    cdCode: string | null;
    dayType: DayType;
    classesImpacted: Array<{ periodNo: number; courseCode: string; courseTitle: string; room: string }>;
    note?: string;
  }>;
  courses: AbsenceCourseDelta[];
  anyWorsenedRisk: boolean;
  warningMessages: string[];
}

export interface RagChunk {
  id: string;
  file: string;
  page: number;
  version: string;
  semester: string;
  section: string;
  content: string;
}

export interface StudentProfile {
  id: string;
  name: string;
  rollNo: string;
  collegeEmail?: string;
  labGroup: LabGroup | null;
  shareOptIn: boolean;
  isClassRep: boolean;
  disclaimerAcceptedAt: string | null;
  consentAcceptedAt: string | null;
  onboardingCompleted: boolean;
}
