import { describe, expect, it } from "vitest";
import {
  evaluateCourseAttendance,
  mergeDuplicatePortalRows,
  parsePortalPaste,
  reconcilePortalSnapshot,
} from "@/lib/attendance/engine";
import type { AttendanceBaseline, AttendanceRecord } from "@/lib/types";

describe("Section 5A: Lagging Faculty & Portal Reconciliation", () => {
  it("shows Confirmed, Expected, and Worst Case with lagging faculty & unmarked classes", () => {
    const baseline: AttendanceBaseline = {
      courseCode: "23CCE211",
      attended: 8,
      conducted: 10,
      asOfDate: "2026-12-03",
      asOfPeriod: 7,
      syncedAt: "2026-12-03T16:30:00+05:30",
    };
    // Mon 2026-12-07 P1 (present by student), Tue 2026-12-08 P3 (unmarked), Thu 2026-12-10 P1 (present by student)
    const records: AttendanceRecord[] = [
      {
        date: "2026-12-07",
        periodNo: 1,
        courseCode: "23CCE211",
        status: "present",
        source: "student",
        updatedAt: "2026-12-07T09:20:00+05:30",
      },
      {
        date: "2026-12-10",
        periodNo: 1,
        courseCode: "23CCE211",
        status: "present",
        source: "student",
        updatedAt: "2026-12-10T09:20:00+05:30",
      },
    ];

    const res = evaluateCourseAttendance({
      courseCode: "23CCE211",
      group: "A",
      baseline,
      records,
      now: new Date("2026-12-10T16:00:00+05:30"),
    });

    expect(res.confirmed).toEqual({
      attended: 8,
      conducted: 10,
      percent: 80,
      displayPercent: "80.0%",
    });
    // Expected excludes the 1 unmarked class (Dec 8), counts 2 marked present
    expect(res.expected).toEqual({
      attended: 10,
      conducted: 12,
      percent: 83.3,
      displayPercent: "83.3%",
    });
    // Worst case counts ALL 3 pending classes as absent
    expect(res.worstCase).toEqual({
      attended: 8,
      conducted: 13,
      percent: 61.5,
      displayPercent: "61.5%",
    });
    expect(res.pendingCount).toBe(3);
    expect(res.pendingUnmarkedCount).toBe(1);
    expect(res.riskLevel).toBe("very_risky");
  });

  it("replaces confirmed counts on re-sync without adding, and is idempotent when importing same snapshot twice", () => {
    const prev: AttendanceBaseline[] = [
      {
        courseCode: "23CCE212",
        attended: 9,
        conducted: 10,
        asOfDate: "2026-12-08",
        asOfPeriod: 7,
        syncedAt: "2026-12-08T16:30:00+05:30",
      },
    ];

    const first = reconcilePortalSnapshot({
      group: "A",
      previousBaselines: prev,
      previousRecords: [],
      incomingRows: [
        { courseCode: "23CCE212", attended: 10, conducted: 11, asOfDate: "2026-12-10", asOfPeriod: 7 },
      ],
      now: new Date("2026-12-10T17:00:00+05:30"),
    });

    expect(first.updatedBaselines[0].attended).toBe(10);
    expect(first.updatedBaselines[0].conducted).toBe(11);

    // Import identical snapshot a second time
    const second = reconcilePortalSnapshot({
      group: "A",
      previousBaselines: first.updatedBaselines,
      previousRecords: first.updatedRecords,
      incomingRows: [
        { courseCode: "23CCE212", attended: 10, conducted: 11, asOfDate: "2026-12-10", asOfPeriod: 7 },
      ],
      now: new Date("2026-12-10T17:05:00+05:30"),
    });

    expect(second.updatedBaselines[0].attended).toBe(10);
    expect(second.updatedBaselines[0].conducted).toBe(11);
    expect(second.ambiguousCourses).toHaveLength(0);
    expect(second.timetableDiscrepancies).toHaveLength(0);
  });

  it("handles late update of an old date and correction from absent to present", () => {
    const prevRecords: AttendanceRecord[] = [
      {
        date: "2026-12-01",
        periodNo: 2,
        courseCode: "23CCE212",
        status: "confirmed_absent",
        source: "portal",
        portalStatus: "absent",
        updatedAt: "2026-12-01T16:00:00+05:30",
      },
    ];

    const res = reconcilePortalSnapshot({
      group: "A",
      previousBaselines: [
        {
          courseCode: "23CCE212",
          attended: 5,
          conducted: 6,
          asOfDate: "2026-12-01",
          asOfPeriod: 7,
          syncedAt: "2026-12-01T16:00:00+05:30",
        },
      ],
      previousRecords: prevRecords,
      incomingRows: [
        {
          courseCode: "23CCE212",
          attended: 6,
          conducted: 6,
          asOfDate: "2026-12-01",
          asOfPeriod: 7,
          hourMarks: [{ date: "2026-12-01", periodNo: 2, portalStatus: "present" }],
        },
      ],
      now: new Date("2026-12-10T17:00:00+05:30"),
    });

    expect(res.updatedBaselines[0].attended).toBe(6);
    expect(res.updatedRecords[0].status).toBe("confirmed_present");
    expect(res.disputes).toHaveLength(0);
  });

  it("raises a 'Check with faculty' dispute with polite copyable message when self-mark is present but portal says absent", () => {
    const res = reconcilePortalSnapshot({
      group: "A",
      previousBaselines: [
        {
          courseCode: "23CCE213",
          attended: 8,
          conducted: 9,
          asOfDate: "2026-12-08",
          asOfPeriod: 7,
          syncedAt: "2026-12-08T16:00:00+05:30",
        },
      ],
      previousRecords: [
        {
          date: "2026-12-10",
          periodNo: 2,
          courseCode: "23CCE213",
          status: "present",
          source: "student",
          updatedAt: "2026-12-10T10:10:00+05:30",
        },
      ],
      incomingRows: [
        {
          courseCode: "23CCE213",
          attended: 8,
          conducted: 10,
          asOfDate: "2026-12-10",
          asOfPeriod: 7,
          hourMarks: [{ date: "2026-12-10", periodNo: 2, portalStatus: "absent" }],
        },
      ],
      now: new Date("2026-12-10T18:00:00+05:30"),
    });

    expect(res.disputes).toHaveLength(1);
    expect(res.disputes[0].faculty).toBe("Dr. M. Gayathri");
    expect(res.disputes[0].politeMessage).toContain("2026-12-10");
    expect(res.disputes[0].politeMessage).toContain("Period 2");
  });

  it("detects swapped/extra class discrepancy where portal total disagrees with timetable (portal wins)", () => {
    const res = reconcilePortalSnapshot({
      group: "A",
      previousBaselines: [
        {
          courseCode: "23CCE215",
          attended: 8,
          conducted: 8,
          asOfDate: "2026-12-08",
          asOfPeriod: 7,
          syncedAt: "2026-12-08T16:00:00+05:30",
        },
      ],
      previousRecords: [],
      incomingRows: [
        // Timetable has 0 hours for 23CCE215 on Wed/Thu, yet portal added +2 (extra classes)
        { courseCode: "23CCE215", attended: 10, conducted: 10, asOfDate: "2026-12-10", asOfPeriod: 7 },
      ],
      now: new Date("2026-12-10T18:00:00+05:30"),
    });

    expect(res.timetableDiscrepancies).toHaveLength(1);
    expect(res.timetableDiscrepancies[0].difference).toBe(2);
    expect(res.updatedBaselines[0].conducted).toBe(10); // portal total wins
  });

  it("parses portal paste and detects duplicate lab rows for student confirmation", () => {
    const raw = `
23CCE211\t14\t16
23CCE285 (Batch 1)\t6\t6
23CCE285 (Batch 2)\t3\t6
`;
    const parsed = parsePortalPaste(raw);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.duplicateCourseCodes).toEqual(["23CCE285"]);
    const merged = mergeDuplicatePortalRows(parsed.rows, ["23CCE285"]);
    const lab = merged.find((r) => r.courseCode === "23CCE285");
    expect(lab?.attended).toBe(9);
    expect(lab?.conducted).toBe(12);
  });
});
