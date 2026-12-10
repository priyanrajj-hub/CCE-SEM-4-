import {
  CALENDAR_DAYS,
  COURSE_MAP,
  COURSES,
  getPlannedHours,
  INSTRUCTIONAL_DAYS,
  PERIODS,
  resolveCourseCode,
  toIstDateString,
  toIstTimeString,
} from "@/lib/seed/cce-sem4";
import { countScheduledHoursInRange, getDaySchedule } from "@/lib/timetable/schedule";
import type {
  AbsenceCourseDelta,
  AbsenceSimulationResult,
  AbsenceSimulationTarget,
  AttendanceBaseline,
  AttendanceRecord,
  ClassOverride,
  ClassStatus,
  CourseEvaluation,
  CourseFigures,
  FacultyDispute,
  LabGroup,
  ReconciliationResult,
  RiskLevel,
} from "@/lib/types";

const RISK_SEVERITY: Record<RiskLevel, number> = {
  not_updated: 0,
  safe: 1,
  risk: 2,
  very_risky: 3,
};

/** Format percentage without EVER rounding 74.99 up to 75.0 or 79.99 up to 80.0. */
export function formatFloorPercent(attended: number, conducted: number): {
  percent: number | null;
  displayPercent: string;
} {
  if (conducted <= 0) {
    return { percent: null, displayPercent: "Not updated yet" };
  }
  const raw = (attended / conducted) * 100;
  // Floor to 1 decimal place so 79.99 -> 79.9 and 74.99 -> 74.9
  const floored = Math.floor(raw * 10 + 1e-9) / 10;
  return {
    percent: floored,
    displayPercent: `${floored.toFixed(1)}%`,
  };
}

export function isAtLeast80(attended: number, conducted: number): boolean {
  return conducted > 0 && 5 * attended >= 4 * conducted;
}

export function isAtLeast75(attended: number, conducted: number): boolean {
  return conducted > 0 && 4 * attended >= 3 * conducted;
}

export function calcCanMiss80(attended: number, conducted: number): number {
  if (conducted <= 0) return 0;
  return Math.max(0, Math.floor((5 * attended - 4 * conducted) / 4));
}

export function calcCanMiss75(attended: number, conducted: number): number {
  if (conducted <= 0) return 0;
  return Math.max(0, Math.floor((4 * attended - 3 * conducted) / 3));
}

export function calcNeedFor80(attended: number, conducted: number): number {
  return Math.max(0, 4 * conducted - 5 * attended);
}

export function calcNeedFor75(attended: number, conducted: number): number {
  return Math.max(0, 3 * conducted - 4 * attended);
}

/** Semester-long miss budget out of total planned hours (Table 4.5). */
export function calcSemesterBudget80(planned: number): number {
  return Math.max(0, Math.floor(planned / 5));
}

export function calcSemesterBudget75(planned: number): number {
  return Math.max(0, Math.floor(planned / 4));
}

export function makeCourseFigures(attended: number, conducted: number): CourseFigures {
  const { percent, displayPercent } = formatFloorPercent(attended, conducted);
  return { attended, conducted, percent, displayPercent };
}

export function classifyRisk(
  worstAttended: number,
  worstConducted: number
): {
  riskLevel: RiskLevel;
  riskLabel: string;
  riskMessage: string;
  canMissNow: number;
  canMissAt75: number;
  needFor80: number;
  needFor75: number;
} {
  if (worstConducted <= 0) {
    return {
      riskLevel: "not_updated",
      riskLabel: "Not updated",
      riskMessage: "Waiting for portal data.",
      canMissNow: 0,
      canMissAt75: 0,
      needFor80: 0,
      needFor75: 0,
    };
  }

  const canMissNow = calcCanMiss80(worstAttended, worstConducted);
  const canMissAt75 = calcCanMiss75(worstAttended, worstConducted);
  const needFor80 = calcNeedFor80(worstAttended, worstConducted);
  const needFor75 = calcNeedFor75(worstAttended, worstConducted);

  if (isAtLeast80(worstAttended, worstConducted)) {
    return {
      riskLevel: "safe",
      riskLabel: "Safe",
      riskMessage:
        canMissNow === 0
          ? "No classes to spare."
          : `You can miss ${canMissNow} more ${canMissNow === 1 ? "class" : "classes"}.`,
      canMissNow,
      canMissAt75,
      needFor80,
      needFor75,
    };
  }

  if (isAtLeast75(worstAttended, worstConducted)) {
    return {
      riskLevel: "risk",
      riskLabel: "RISK",
      riskMessage: `Below the 80% target. Attend the next ${needFor80} ${needFor80 === 1 ? "class" : "classes"}.`,
      canMissNow: 0,
      canMissAt75,
      needFor80,
      needFor75,
    };
  }

  return {
    riskLevel: "very_risky",
    riskLabel: "VERY RISKY: ATTEND CLASS",
    riskMessage: `Below the exam minimum. Attend the next ${needFor75} ${needFor75 === 1 ? "class" : "classes"} to reach 75%.`,
    canMissNow: 0,
    canMissAt75: 0,
    needFor80,
    needFor75,
  };
}

function isAfterBaseline(
  date: string,
  periodNo: number,
  baseline?: AttendanceBaseline
): boolean {
  if (!baseline) return true;
  if (date > baseline.asOfDate) return true;
  if (date < baseline.asOfDate) return false;
  return periodNo > baseline.asOfPeriod;
}

function hasClassPassed(date: string, periodNo: number, nowDate: string, nowTime: string): boolean {
  if (date < nowDate) return true;
  if (date > nowDate) return false;
  const period = PERIODS.find((p) => p.periodNo === periodNo);
  if (!period) return false;
  return nowTime >= period.endTime;
}

function daysBetween(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00+05:30`);
  const b = Date.parse(`${dateB}T00:00:00+05:30`);
  return Math.floor((b - a) / (1000 * 60 * 60 * 24));
}

export interface EvaluateCourseInput {
  courseCode: string;
  group: LabGroup;
  baseline?: AttendanceBaseline;
  records: AttendanceRecord[];
  overrides?: ClassOverride[];
  now?: Date;
}

export function evaluateCourseAttendance(input: EvaluateCourseInput): CourseEvaluation {
  const { courseCode, group, baseline, records, overrides = [], now = new Date() } = input;
  const course = COURSE_MAP[courseCode];
  if (!course) {
    throw new Error(`Unknown course code: ${courseCode}`);
  }

  const nowDate = toIstDateString(now);
  const nowTime = toIstTimeString(now);
  const plannedHours = getPlannedHours(courseCode, group);

  // Confirmed starts from baseline portal figures
  let confirmedAttended = baseline?.attended ?? 0;
  let confirmedConducted = baseline?.conducted ?? 0;

  // Track post-baseline records strictly after baseline as_of
  const postRecords = records.filter(
    (r) => r.courseCode === courseCode && isAfterBaseline(r.date, r.periodNo, baseline)
  );
  const recordByKey = new Map<string, AttendanceRecord>(
    postRecords.map((r) => [`${r.date}#${r.periodNo}`, r])
  );

  // Determine scheduled classes for this course after baseline up to today (passed classes)
  const hasAnyCourseData = Boolean(baseline) || postRecords.length > 0;
  const startDate = baseline?.asOfDate ?? "2026-11-18";
  const startPeriod = baseline ? baseline.asOfPeriod : 0;

  const passedScheduled = hasAnyCourseData
    ? countScheduledHoursInRange(
        courseCode,
        group,
        startDate,
        startPeriod,
        nowDate,
        8,
        overrides
      ).filter((slot) => hasClassPassed(slot.date, slot.periodNo, nowDate, nowTime))
    : [];

  // Merge scheduled passed slots + any extra manual/confirmed records post-baseline
  const allSlotKeys = new Set<string>([
    ...passedScheduled.map((s) => `${s.date}#${s.periodNo}`),
    ...postRecords.map((r) => `${r.date}#${r.periodNo}`),
  ]);

  let expectedDeltaAttended = 0;
  let expectedDeltaConducted = 0;
  let worstDeltaAttended = 0;
  let worstDeltaConducted = 0;

  let pendingCount = 0;
  let pendingUnmarkedCount = 0;
  let stalePendingCount = 0;
  let odPendingCount = 0;
  let authorisedLeaveHours = 0;

  for (const key of allSlotKeys) {
    const [slotDate, periodStr] = key.split("#");
    const rec = recordByKey.get(key);

    if (!rec || rec.status === "unknown") {
      // Class passed, not on portal yet, unmarked by student -> pending
      pendingCount += 1;
      pendingUnmarkedCount += 1;
      if (daysBetween(slotDate, nowDate) > 3) {
        stalePendingCount += 1;
      }
      // Expected excludes unmarked pending classes; worst case counts them absent
      worstDeltaConducted += 1;
      continue;
    }

    if (rec.status === "cancelled") {
      // Cancelled changes nothing
      continue;
    }

    if (rec.status === "confirmed_present") {
      confirmedAttended += 1;
      confirmedConducted += 1;
      expectedDeltaAttended += 1;
      expectedDeltaConducted += 1;
      worstDeltaAttended += 1;
      worstDeltaConducted += 1;
      continue;
    }

    if (rec.status === "confirmed_absent") {
      confirmedConducted += 1;
      expectedDeltaConducted += 1;
      worstDeltaConducted += 1;
      continue;
    }

    // Remaining statuses are pending portal confirmation (student marks)
    pendingCount += 1;
    if (daysBetween(slotDate, nowDate) > 3) {
      stalePendingCount += 1;
    }

    if (rec.status === "present") {
      expectedDeltaAttended += 1;
      expectedDeltaConducted += 1;
      worstDeltaConducted += 1;
    } else if (rec.status === "od") {
      // OD is pending approval until portal credits it; expected counts present, worst case counts absent
      odPendingCount += 1;
      authorisedLeaveHours += 1;
      expectedDeltaAttended += 1;
      expectedDeltaConducted += 1;
      worstDeltaConducted += 1;
    } else if (rec.status === "medical_leave" || rec.status === "other_leave") {
      // R.12.3: Medical and other leave count as absent!
      authorisedLeaveHours += 1;
      expectedDeltaConducted += 1;
      worstDeltaConducted += 1;
    } else if (rec.status === "absent") {
      expectedDeltaConducted += 1;
      worstDeltaConducted += 1;
    }
  }

  // Note: confirmedAttended / confirmedConducted already include confirmed_* post-baseline records,
  // while expectedDelta and worstDelta computed from allSlotKeys include those same confirmed_* deltas
  // over the baseline. So add pending deltas separately from baseline to avoid double counting!
  const baseAttended = baseline?.attended ?? 0;
  const baseConducted = baseline?.conducted ?? 0;

  const expectedAttended = baseAttended + expectedDeltaAttended;
  const expectedConducted = baseConducted + expectedDeltaConducted;
  const worstAttended = baseAttended + worstDeltaAttended;
  const worstConducted = baseConducted + worstDeltaConducted;

  const confirmed = makeCourseFigures(confirmedAttended, confirmedConducted);
  const expected = makeCourseFigures(expectedAttended, expectedConducted);
  const worstCase = makeCourseFigures(worstAttended, worstConducted);

  // Remaining hours after today (or strictly future slots from now)
  const futureSlots = countScheduledHoursInRange(
    courseCode,
    group,
    nowDate,
    0,
    "2027-03-31",
    8,
    overrides
  ).filter((slot) => !hasClassPassed(slot.date, slot.periodNo, nowDate, nowTime));

  const remainingHours = futureSlots.length;
  const risk = classifyRisk(worstAttended, worstConducted);

  const missedWorst = Math.max(0, worstConducted - worstAttended);
  const semesterBudgetRemaining = Math.floor(plannedHours / 5) - missedWorst;

  const totalFinalConducted = worstConducted + remainingHours;
  const totalFinalAttended = worstAttended + remainingHours;
  const recoverable80 =
    totalFinalConducted === 0 ? true : 5 * totalFinalAttended >= 4 * totalFinalConducted;
  const recoverable75 =
    totalFinalConducted === 0 ? true : 4 * totalFinalAttended >= 3 * totalFinalConducted;

  const leaveDenominator = Math.max(plannedHours, worstConducted);
  const authorisedLeavePercent =
    leaveDenominator > 0 ? Math.floor((authorisedLeaveHours / leaveDenominator) * 1000) / 10 : 0;
  const authorisedLeaveExceeded =
    leaveDenominator > 0 && 5 * authorisedLeaveHours > leaveDenominator; // > 20% (R.12.4)

  return {
    courseCode: course.code,
    courseTitle: course.title,
    faculty: course.faculty,
    room: course.room,
    plannedHours,
    remainingHours,
    confirmed,
    expected,
    worstCase,
    pendingCount,
    pendingUnmarkedCount,
    stalePendingCount,
    odPendingCount,
    authorisedLeaveHours,
    authorisedLeavePercent,
    authorisedLeaveExceeded,
    canMissNow: risk.canMissNow,
    canMissAt75: risk.canMissAt75,
    needFor80: risk.needFor80,
    needFor75: risk.needFor75,
    semesterBudgetRemaining,
    recoverable80,
    recoverable75,
    riskLevel: risk.riskLevel,
    riskLabel: risk.riskLabel,
    riskMessage: risk.riskMessage,
    lastSyncedAt: baseline?.syncedAt ?? null,
  };
}

export function evaluateAllCourses(
  group: LabGroup,
  baselines: AttendanceBaseline[],
  records: AttendanceRecord[],
  overrides: ClassOverride[] = [],
  now: Date = new Date()
): CourseEvaluation[] {
  const baselineMap = new Map(baselines.map((b) => [b.courseCode, b]));
  const evals = COURSES.map((c) =>
    evaluateCourseAttendance({
      courseCode: c.code,
      group,
      baseline: baselineMap.get(c.code),
      records,
      overrides,
      now,
    })
  );

  // Pin VERY RISKY courses to top (Section 5B), then RISK, then Safe, then Not updated
  const sortOrder: Record<RiskLevel, number> = {
    very_risky: 0,
    risk: 1,
    safe: 2,
    not_updated: 3,
  };
  return evals.sort((a, b) => sortOrder[a.riskLevel] - sortOrder[b.riskLevel]);
}

/** Deterministic What-If absence simulator (never mutates stored state). */
export function simulateAbsence(input: {
  group: LabGroup;
  baselines: AttendanceBaseline[];
  records: AttendanceRecord[];
  targets: AbsenceSimulationTarget[];
  overrides?: ClassOverride[];
  now?: Date;
}): AbsenceSimulationResult {
  const { group, baselines, records, targets, overrides = [], now = new Date() } = input;
  const baselineMap = new Map(baselines.map((b) => [b.courseCode, b]));
  const additionalMissedByCourse = new Map<string, number>();

  const targetSummaries: AbsenceSimulationResult["targets"] = [];

  for (const t of targets) {
    const daySched = getDaySchedule(t.date, group, overrides);
    const active = daySched.classes.filter((c) => !c.isCancelled);
    const filtered =
      t.periods && t.periods.length > 0
        ? active.filter((c) => t.periods!.includes(c.periodNo))
        : active;

    for (const cls of filtered) {
      additionalMissedByCourse.set(
        cls.courseCode,
        (additionalMissedByCourse.get(cls.courseCode) ?? 0) + 1
      );
    }

    targetSummaries.push({
      date: t.date,
      cdCode: daySched.calendarDay?.cdCode ?? null,
      dayType: daySched.calendarDay?.dayType ?? "non_instructional",
      classesImpacted: filtered.map((c) => ({
        periodNo: c.periodNo,
        courseCode: c.courseCode,
        courseTitle: c.courseTitle,
        room: c.room,
      })),
      note: daySched.noClassesReason ?? undefined,
    });
  }

  const courseDeltas: AbsenceCourseDelta[] = [];
  const warningMessages: string[] = [];

  for (const [courseCode, hoursAdded] of additionalMissedByCourse.entries()) {
    const before = evaluateCourseAttendance({
      courseCode,
      group,
      baseline: baselineMap.get(courseCode),
      records,
      overrides,
      now,
    });

    // Apply simulated missed hours to worstCase / expected / confirmed consistently
    const afterAttended = before.worstCase.attended;
    const afterConducted = before.worstCase.conducted + hoursAdded;
    const afterWorstFigures = makeCourseFigures(afterAttended, afterConducted);
    const afterConfirmedFigures = makeCourseFigures(
      before.confirmed.attended,
      before.confirmed.conducted + hoursAdded
    );
    const afterExpectedFigures = makeCourseFigures(
      before.expected.attended,
      before.expected.conducted + hoursAdded
    );
    const afterRisk = classifyRisk(afterAttended, afterConducted);
    const worsenedRisk =
      RISK_SEVERITY[afterRisk.riskLevel] > RISK_SEVERITY[before.riskLevel];

    const after: CourseEvaluation = {
      ...before,
      confirmed: afterConfirmedFigures,
      expected: afterExpectedFigures,
      worstCase: afterWorstFigures,
      remainingHours: Math.max(0, before.remainingHours - hoursAdded),
      canMissNow: afterRisk.canMissNow,
      canMissAt75: afterRisk.canMissAt75,
      needFor80: afterRisk.needFor80,
      needFor75: afterRisk.needFor75,
      semesterBudgetRemaining: before.semesterBudgetRemaining - hoursAdded,
      riskLevel: afterRisk.riskLevel,
      riskLabel: afterRisk.riskLabel,
      riskMessage: afterRisk.riskMessage,
    };

    if (worsenedRisk) {
      warningMessages.push(
        `${before.courseTitle} (${before.courseCode}) drops from ${before.riskLabel} (${before.worstCase.displayPercent}) to ${after.riskLabel} (${after.worstCase.displayPercent}).`
      );
    }

    courseDeltas.push({
      courseCode,
      courseTitle: before.courseTitle,
      hoursAdded,
      before,
      after,
      worsenedRisk,
      isProjection: true,
    });
  }

  return {
    isProjection: true,
    targets: targetSummaries,
    courses: courseDeltas,
    anyWorsenedRisk: courseDeltas.some((c) => c.worsenedRisk),
    warningMessages,
  };
}

/** R.12.5: Attendance is finalised 3 working days before the last instruction day (CD90). */
export function getFinalisationCountdown(now: Date = new Date()): {
  lastInstructionDate: string;
  finalisationDate: string;
  finalisationCdCode: string | null;
  daysRemaining: number;
  isWithin7Days: boolean;
} {
  const cd90 = INSTRUCTIONAL_DAYS[INSTRUCTIONAL_DAYS.length - 1];
  const workingDaysUpToCd90 = CALENDAR_DAYS.filter(
    (d) => d.hw === "W" && d.date <= cd90.date && d.cdCode !== null
  );
  // 3 working days before CD90 (CD90 is index n-1, so 3 working days prior is index n-4)
  const targetIdx = Math.max(0, workingDaysUpToCd90.length - 4);
  const finalDay = workingDaysUpToCd90[targetIdx] ?? cd90;

  const today = toIstDateString(now);
  const daysRemaining = daysBetween(today, finalDay.date);
  return {
    lastInstructionDate: cd90.date,
    finalisationDate: finalDay.date,
    finalisationCdCode: finalDay.cdCode,
    daysRemaining,
    isWithin7Days: daysRemaining >= 0 && daysRemaining <= 7,
  };
}

export interface PortalSnapshotRow {
  courseCode: string;
  attended: number;
  conducted: number;
  asOfDate: string;
  asOfPeriod?: number;
  hourMarks?: Array<{
    date: string;
    periodNo: number;
    portalStatus: "present" | "absent" | "od" | "cancelled";
  }>;
}

/** Reconcile a new portal snapshot against existing baselines & student self-marks (Section 5A). */
export function reconcilePortalSnapshot(input: {
  group: LabGroup;
  previousBaselines: AttendanceBaseline[];
  previousRecords: AttendanceRecord[];
  incomingRows: PortalSnapshotRow[];
  overrides?: ClassOverride[];
  now?: Date;
}): ReconciliationResult {
  const {
    group,
    previousBaselines,
    previousRecords,
    incomingRows,
    overrides = [],
    now = new Date(),
  } = input;

  const nowIso = now.toISOString();
  const nowDate = toIstDateString(now);
  const prevBaselineMap = new Map(previousBaselines.map((b) => [b.courseCode, b]));
  const updatedBaselineMap = new Map(previousBaselines.map((b) => [b.courseCode, { ...b }]));
  const recordMap = new Map(
    previousRecords.map((r) => [`${r.courseCode}#${r.date}#${r.periodNo}`, { ...r }])
  );

  const disputes: FacultyDispute[] = [];
  const ambiguousCourses: ReconciliationResult["ambiguousCourses"] = [];
  const timetableDiscrepancies: ReconciliationResult["timetableDiscrepancies"] = [];
  const reminders: string[] = [];

  for (const row of incomingRows) {
    const course = COURSE_MAP[row.courseCode];
    if (!course) continue;
    const asOfPeriod = row.asOfPeriod ?? 7;
    const prev = prevBaselineMap.get(row.courseCode);

    // Replace confirmed baseline with new portal counts (NEVER add!)
    const nextBaseline: AttendanceBaseline = {
      courseCode: row.courseCode,
      attended: row.attended,
      conducted: row.conducted,
      asOfDate: row.asOfDate,
      asOfPeriod,
      syncedAt: nowIso,
    };
    updatedBaselineMap.set(row.courseCode, nextBaseline);

    // Case 1: Hour-wise portal marks provided -> settle matching records directly
    if (row.hourMarks && row.hourMarks.length > 0) {
      for (const hm of row.hourMarks) {
        const key = `${row.courseCode}#${hm.date}#${hm.periodNo}`;
        const existing = recordMap.get(key);
        const mappedStatus: ClassStatus =
          hm.portalStatus === "present" || hm.portalStatus === "od"
            ? "confirmed_present"
            : hm.portalStatus === "cancelled"
            ? "cancelled"
            : "confirmed_absent";

        if (
          existing &&
          (existing.status === "present" || existing.status === "od") &&
          hm.portalStatus === "absent"
        ) {
          disputes.push({
            id: `${row.courseCode}-${hm.date}-p${hm.periodNo}`,
            date: hm.date,
            periodNo: hm.periodNo,
            courseCode: row.courseCode,
            courseTitle: course.title,
            faculty: course.faculty,
            studentStatus: existing.status,
            portalStatus: hm.portalStatus,
            politeMessage: `Respected ${course.faculty}, I attended ${course.title} (${row.courseCode}) on ${hm.date} (Period ${hm.periodNo}), but the portal shows absent. Could you please verify and update my attendance when convenient? Thank you.`,
          });
        }

        recordMap.set(key, {
          date: hm.date,
          periodNo: hm.periodNo,
          courseCode: row.courseCode,
          status: mappedStatus,
          source: "portal",
          portalStatus: hm.portalStatus,
          note: existing?.note,
          updatedAt: nowIso,
        });
      }
      continue;
    }

    // Case 2: Totals only -> compare delta against pending classes in (prev.asOf .. row.asOf]
    const prevDate = prev?.asOfDate ?? "2026-11-17";
    const prevPeriod = prev?.asOfPeriod ?? 0;
    const prevConducted = prev?.conducted ?? 0;
    const prevAttended = prev?.attended ?? 0;

    const deltaConducted = row.conducted - prevConducted;
    const deltaAttended = row.attended - prevAttended;

    // If same snapshot imported twice (delta = 0, same asOfDate), idempotent: nothing changes
    if (deltaConducted === 0 && deltaAttended === 0 && prev?.asOfDate === row.asOfDate) {
      continue;
    }

    const scheduledInWindow = countScheduledHoursInRange(
      row.courseCode,
      group,
      prevDate,
      prevPeriod,
      row.asOfDate,
      asOfPeriod,
      overrides
    );

    // Check portal vs timetable discrepancy (swaps, extra, or cancelled classes)
    if (prev && deltaConducted !== scheduledInWindow.length) {
      timetableDiscrepancies.push({
        courseCode: row.courseCode,
        expectedConducted: prevConducted + scheduledInWindow.length,
        portalConducted: row.conducted,
        difference: deltaConducted - scheduledInWindow.length,
        message: `${course.title} (${row.courseCode}): portal added ${deltaConducted} conducted hour(s) since ${prevDate}, while timetable scheduled ${scheduledInWindow.length}. Portal total wins — check if a class was swapped, extra, or cancelled.`,
      });
    }

    if (deltaConducted > 0) {
      const pendingInWindow = scheduledInWindow.map((slot) => {
        const rec = recordMap.get(`${row.courseCode}#${slot.date}#${slot.periodNo}`);
        return {
          date: slot.date,
          periodNo: slot.periodNo,
          status: rec?.status ?? ("unknown" as ClassStatus),
        };
      });

      const canAutoSettleAllPresent =
        pendingInWindow.length === deltaConducted && deltaAttended === deltaConducted;
      const canAutoSettleAllAbsent =
        pendingInWindow.length === deltaConducted && deltaAttended === 0;

      if (canAutoSettleAllPresent || canAutoSettleAllAbsent) {
        const settledPortalStatus = canAutoSettleAllPresent ? "present" : "absent";
        const settledClassStatus: ClassStatus = canAutoSettleAllPresent
          ? "confirmed_present"
          : "confirmed_absent";

        for (const p of pendingInWindow) {
          if (p.status === "present" && settledPortalStatus === "absent") {
            disputes.push({
              id: `${row.courseCode}-${p.date}-p${p.periodNo}`,
              date: p.date,
              periodNo: p.periodNo,
              courseCode: row.courseCode,
              courseTitle: course.title,
              faculty: course.faculty,
              studentStatus: p.status,
              portalStatus: "absent",
              politeMessage: `Respected ${course.faculty}, I attended ${course.title} (${row.courseCode}) on ${p.date} (Period ${p.periodNo}), but the portal shows absent. Could you please verify and update my attendance when convenient? Thank you.`,
            });
          }
          recordMap.set(`${row.courseCode}#${p.date}#${p.periodNo}`, {
            date: p.date,
            periodNo: p.periodNo,
            courseCode: row.courseCode,
            status: settledClassStatus,
            source: "portal",
            portalStatus: settledPortalStatus,
            updatedAt: nowIso,
          });
        }
      } else if (pendingInWindow.length > 0) {
        // Cannot be matched uniquely -> ask the student which classes were updated
        ambiguousCourses.push({
          courseCode: row.courseCode,
          portalConductedDelta: deltaConducted,
          portalAttendedDelta: deltaAttended,
          pendingClasses: pendingInWindow,
          message: `${course.title} (${row.courseCode}) increased by ${deltaAttended}/${deltaConducted} on the portal across ${pendingInWindow.length} pending slot(s). Please confirm which classes were updated.`,
        });
      }
    }
  }

  // Generate reminders: >3 days pending and <=7 days before finalisation
  const finalisation = getFinalisationCountdown(now);
  if (finalisation.isWithin7Days) {
    reminders.push(
      `Attendance finalises on ${finalisation.finalisationDate} (${finalisation.daysRemaining} days left). Resolve all pending and OD entries now.`
    );
  }

  const staleByCourse = new Map<string, number>();
  for (const r of recordMap.values()) {
    if (
      r.status !== "confirmed_present" &&
      r.status !== "confirmed_absent" &&
      r.status !== "cancelled" &&
      daysBetween(r.date, nowDate) > 3
    ) {
      staleByCourse.set(r.courseCode, (staleByCourse.get(r.courseCode) ?? 0) + 1);
    }
  }
  for (const [code, count] of staleByCourse.entries()) {
    reminders.push(
      `${COURSE_MAP[code]?.title ?? code} (${code}) has ${count} class(es) pending portal confirmation for more than 3 days.`
    );
  }

  return {
    updatedBaselines: Array.from(updatedBaselineMap.values()),
    updatedRecords: Array.from(recordMap.values()),
    disputes,
    ambiguousCourses,
    timetableDiscrepancies,
    reminders,
  };
}

export interface ParsedPortalImport {
  rows: Array<{
    rawCourseLabel: string;
    courseCode: string | null;
    attended: number;
    conducted: number;
    dutyLeave?: number;
    medical?: number;
    faculty?: string;
  }>;
  duplicateCourseCodes: string[];
  errors: string[];
  detectedFormat: "amrita_portal" | "table";
  detectedStudentName?: string;
  detectedGroupHint?: LabGroup;
}

const COURSE_CODE_RE = /(23CCE\d{3}|23LSE\d{3}|22ADM\d{3}|23LAW\d{3}|25IPT\d{2})/i;

/**
 * Parse pasted portal attendance data:
 * 1) Full Ctrl+A copy-paste (or 10-col TSV) from Amrita Student Portal (Beta)
 * 2) Simple CSV/TSV/line rows like "23CCE211, 14, 16"
 */
export function parsePortalPaste(rawText: string, asOfDate?: string): ParsedPortalImport {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: ParsedPortalImport["rows"] = [];
  const errors: string[] = [];

  const isAmritaPortalDump =
    /Student Portal|Class Name|Duty Leave|B\.Tech\.\./i.test(rawText) ||
    lines.some((l) => /^\d{1,2}\tB\.Tech/i.test(l));

  let detectedStudentName: string | undefined;
  let detectedGroupHint: LabGroup | undefined;

  if (isAmritaPortalDump) {
    // Extract optional student name from "[NAME](https://students.amrita.edu/...)" or line after Student Portal (Beta)
    const linkName = rawText.match(/^\[([A-Z][A-Z\s.]{2,40})\]\(https:\/\/students\.amrita\.edu/m);
    if (linkName) {
      detectedStudentName = linkName[1].trim();
    } else {
      const idxPortal = lines.findIndex((l) => /Student Portal/i.test(l));
      if (idxPortal >= 0 && lines[idxPortal + 1] && !/^(Home|Client|Attendance)/i.test(lines[idxPortal + 1])) {
        detectedStudentName = lines[idxPortal + 1].replace(/^\[|\]\(.*$/g, "").trim();
      }
    }

    // Universal Amrita Student Portal row extractor:
    // Handles Chrome Ctrl+A (mixed tabs + <br> wrapped lines), 10-col TSV, AND 10-line vertical paste!
    const cleanedBody = rawText
      .replace(/\r?\n/g, "\n")
      .replace(/^\d{4}\s*©.*$/gim, "")
      .trim();

    const rowMarkerRe = new RegExp(
      `(?:^|\\n)\\s*(\\d{1,2})[\\t ]+(B\\.Tech\\.\\.[^\\n]*?${COURSE_CODE_RE.source}[^\\n]*)`,
      "gi"
    );
    const markers = Array.from(cleanedBody.matchAll(rowMarkerRe));

    for (let mIdx = 0; mIdx < markers.length; mIdx++) {
      const match = markers[mIdx];
      const startPos = match.index ?? 0;
      const endPos =
        mIdx + 1 < markers.length
          ? markers[mIdx + 1].index ?? cleanedBody.length
          : cleanedBody.length;
      const segment = cleanedBody.slice(startPos, endPos);

      const slNo = match[1];
      const classCell = match[2].trim();
      const codeMatch = segment.match(COURSE_CODE_RE);
      const resolved = codeMatch ? resolveCourseCode(codeMatch[1]) : null;

      // Strip the SlNo + ClassName prefix and look for the 6 trailing numeric portal columns:
      // Total, Present, Duty Leave, Absent, Percentage, Medical
      const afterClass = segment.slice(match[0].length);
      const sixNums = afterClass.match(
        /(\d+)[\t ]+(\d+)[\t ]+(\d+)[\t ]+(\d+)[\t ]+(\d+(?:\.\d+)?)[\t ]+(\d+)/
      );
      if (!sixNums) continue;

      const conducted = Number(sixNums[1]);
      const attended = Number(sixNums[2]);
      const dutyLeave = Number(sixNums[3]);
      const medical = Number(sixNums[6]);

      const classNameOnly = classCell.split("\t")[0].trim();
      if (/23CCE285.*Gr1/i.test(classNameOnly) && conducted > 0) detectedGroupHint = "A";
      if (/23CCE285.*Gr2/i.test(classNameOnly) && conducted > 0) detectedGroupHint = "B";

      if (attended > conducted) {
        errors.push(`Row ${slNo} (${classNameOnly}): Present (${attended}) exceeds Total (${conducted}).`);
      } else {
        rows.push({
          rawCourseLabel: classNameOnly,
          courseCode: resolved,
          attended,
          conducted,
          dutyLeave,
          medical,
        });
      }
    }

    // Fallback for multi-line where SlNo is alone on a line (SlNo \n B.Tech.. \n ...)
    if (rows.length === 0) {
      for (let i = 0; i + 9 < lines.length; i++) {
        if (!/^\d{1,2}$/.test(lines[i])) continue;
        const className = lines[i + 1];
        const courseLine = lines[i + 2];
        if (!COURSE_CODE_RE.test(className) && !COURSE_CODE_RE.test(courseLine)) continue;

        const faculty = lines[i + 3];
        const totalStr = lines[i + 4];
        const presentStr = lines[i + 5];
        const dutyStr = lines[i + 6];
        const absentStr = lines[i + 7];
        const pctStr = lines[i + 8];
        const medStr = lines[i + 9];

        if (
          !/^\d+$/.test(totalStr) ||
          !/^\d+$/.test(presentStr) ||
          !/^\d+$/.test(dutyStr) ||
          !/^\d+$/.test(absentStr) ||
          !/^\d+(?:\.\d+)?$/.test(pctStr) ||
          !/^\d+$/.test(medStr)
        ) {
          continue;
        }

        const conducted = Number(totalStr);
        const attended = Number(presentStr);
        const dutyLeave = Number(dutyStr);
        const medical = Number(medStr);
        const codeMatch = `${className} ${courseLine}`.match(COURSE_CODE_RE);
        const resolved = codeMatch ? resolveCourseCode(codeMatch[1]) : null;

        if (/23CCE285.*Gr1/i.test(className) && conducted > 0) detectedGroupHint = "A";
        if (/23CCE285.*Gr2/i.test(className) && conducted > 0) detectedGroupHint = "B";

        if (attended > conducted) {
          errors.push(`Row ${lines[i]} (${className}): Present (${attended}) exceeds Total (${conducted}).`);
        } else {
          rows.push({
            rawCourseLabel: className,
            courseCode: resolved,
            attended,
            conducted,
            dutyLeave,
            medical,
            faculty,
          });
        }
        i += 9;
      }
    }

    if (rows.length === 0 && errors.length === 0) {
      errors.push("Detected Amrita Portal header, but could not find any course attendance rows.");
    }
  } else {
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      if (/course|subject|attended|conducted|total|present/i.test(line) && !/\d/.test(line)) {
        continue;
      }

      const cells = line.split(/[\t,|]+/).map((c) => c.trim()).filter(Boolean);
      let label = "";
      let nums: number[] = [];

      if (cells.length >= 3) {
        label = cells[0];
        const numericCells = cells.slice(1).filter((c) => /^\d+$/.test(c));
        nums = numericCells.map(Number);
        if (nums.length < 2) {
          const slashMatch = line.match(/(\d+)\s*(?:\/|of)\s*(\d+)/i);
          if (slashMatch) {
            nums = [Number(slashMatch[1]), Number(slashMatch[2])];
          }
        }
      } else {
        const m = line.match(/^([A-Za-z0-9\s().-]+?)[\s:,-]+(\d+)\s*(?:\/|of|\s)\s*(\d+)/i);
        if (m) {
          label = m[1].trim();
          nums = [Number(m[2]), Number(m[3])];
        }
      }

      if (!label || nums.length < 2) {
        errors.push(`Line ${idx + 1}: Could not parse course and present/total numbers ("${line}").`);
        continue;
      }

      const [attended, conducted] = nums;
      if (!Number.isInteger(attended) || !Number.isInteger(conducted) || attended < 0 || conducted < 0) {
        errors.push(`Line ${idx + 1}: Counts must be whole non-negative numbers.`);
        continue;
      }
      if (attended > conducted) {
        errors.push(`Line ${idx + 1}: Present (${attended}) cannot exceed total held (${conducted}).`);
        continue;
      }

      const codeMatch = label.match(COURSE_CODE_RE);
      const resolved = resolveCourseCode(codeMatch ? codeMatch[1] : label);

      rows.push({
        rawCourseLabel: label,
        courseCode: resolved,
        attended,
        conducted,
      });
    }
  }

  // Detect duplicate rows for the same course (e.g., lab split across portal batches)
  const countsByCode = new Map<string, number>();
  for (const r of rows) {
    if (r.courseCode) {
      countsByCode.set(r.courseCode, (countsByCode.get(r.courseCode) ?? 0) + 1);
    }
  }
  const duplicateCourseCodes = Array.from(countsByCode.entries())
    .filter(([, count]) => count > 1)
    .map(([code]) => code);

  void asOfDate;
  return {
    rows,
    duplicateCourseCodes,
    errors,
    detectedFormat: isAmritaPortalDump ? "amrita_portal" : "table",
    detectedStudentName,
    detectedGroupHint,
  };
}

export function mergeDuplicatePortalRows(
  rows: ParsedPortalImport["rows"],
  confirmMergeCodes: string[]
): ParsedPortalImport["rows"] {
  const mergeSet = new Set(confirmMergeCodes);
  const merged = new Map<string, ParsedPortalImport["rows"][number]>();
  const passthrough: ParsedPortalImport["rows"] = [];

  for (const row of rows) {
    if (row.courseCode && mergeSet.has(row.courseCode)) {
      const existing = merged.get(row.courseCode);
      if (existing) {
        existing.attended += row.attended;
        existing.conducted += row.conducted;
        existing.rawCourseLabel = COURSE_MAP[row.courseCode]?.title ?? existing.rawCourseLabel;
      } else {
        merged.set(row.courseCode, { ...row });
      }
    } else {
      passthrough.push(row);
    }
  }

  return [...passthrough, ...Array.from(merged.values())];
}

/**
 * Given a portal course total `conducted` imported on `maxDate`, infer which scheduled
 * date & period the portal has actually updated through so lagging courses (e.g. 4/4
 * when 10 classes ran) accurately leave newer classes as pending for student marking.
 */
export function inferEffectiveAsOfFromPortalCounts(
  courseCode: string,
  conducted: number,
  group: LabGroup,
  maxDate: string,
  maxPeriod = 7,
  overrides: ClassOverride[] = []
): { asOfDate: string; asOfPeriod: number } {
  if (conducted <= 0) {
    return { asOfDate: "2026-11-17", asOfPeriod: 0 };
  }
  const scheduled = countScheduledHoursInRange(
    courseCode,
    group,
    "2026-11-17",
    0,
    maxDate,
    maxPeriod,
    overrides
  );
  if (scheduled.length === 0) {
    return { asOfDate: maxDate, asOfPeriod: maxPeriod };
  }
  if (conducted >= scheduled.length) {
    const last = scheduled[scheduled.length - 1];
    return { asOfDate: last.date, asOfPeriod: last.periodNo };
  }
  const nth = scheduled[conducted - 1];
  return { asOfDate: nth.date, asOfPeriod: nth.periodNo };
}
