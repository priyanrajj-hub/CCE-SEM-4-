import { describe, expect, it } from "vitest";
import {
  evaluateCourseAttendance,
  inferEffectiveAsOfFromPortalCounts,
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

  it("parses full Ctrl+A copy-paste from Amrita Student Portal (Beta) including Gr1 duplicates", () => {
    const portalDump = `Student Portal (Beta)
PRIYANRAJ J
Sl No
Class Name
Course
Faculty
Total
Present
Duty Leave
Absent
Percentage
Medical
1
B.Tech..2025.R.CCE.1.23CCE286
23CCE286Algorithms Lab
ASHWINI K
9
6
0
3
66.67
0
2
B.Tech..2025.R.CCE.1.22ADM211
22ADM211Leadership Lessons from Ramayana
SESHADRI R
3
1
0
2
33.33
0
3
B.Tech..2025.R.CCE.1.23CCE285 Gr1
23CCE285Machine Learning Laboratory
Veluchamy S
12
9
0
3
75
0
4
B.Tech..2025.R.CCE.1.23CCE214
23CCE214Communication Theory
Sita Devi Bharatula
14
9
0
5
64.29
0
5
B.Tech..2025.R.CCE.1.23LSE211
23LSE211Life Skills for Engineers II
Gayathri B
9
7
0
2
77.78
0
6
B.Tech..2025.R.CCE.1.23CCE212
23CCE212Database Management Systems
K.Venkatesan
4
4
0
0
100
0
7
B.Tech..2025.R.CCE.1.23CCE213
23CCE213Computer Systems and Architecture
Gayathri M
10
5
0
5
50
0
8
B.Tech..2025.R.CCE.1.23CCE285
23CCE285Machine Learning Laboratory
Veluchamy S
0
0
0
0
0
0
9
B.Tech..2025.R.CCE.1.23CCE286 Gr1
23CCE286Algorithms Lab
ASHWINI K
0
0
0
0
0
0
10
B.Tech..2025.R.CCE.1.23CCE284
23CCE284Database Management Systems Laboratory
K.Venkatesan
9
6
0
3
66.67
0
11
B.Tech..2025.R.CCE.1.23CCE215
23CCE215Machine Learning
Veluchamy S
8
4
0
4
50
0
12
B.Tech..2025.R.CCE.1.23LAW300
23LAW300Indian Constitution
S Ambadi Narayanan
2
2
0
0
100
0
13
B.Tech..2025.R.CCE.1.23CCE211
23CCE211Design and Analysis of Algorithms
ASHWINI K
10
7
0
3
70
0
14
B.Tech..2025.R.CCE.1.23CCE284 Gr1
23CCE284Database Management Systems Laboratory
K.Venkatesan
0
0
0
0
0
0`;

    const parsed = parsePortalPaste(portalDump);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.detectedFormat).toBe("amrita_portal");
    expect(parsed.detectedStudentName).toBe("PRIYANRAJ J");
    expect(parsed.detectedGroupHint).toBe("A");
    expect(parsed.rows).toHaveLength(14);
    expect(parsed.duplicateCourseCodes).toEqual(["23CCE286", "23CCE285", "23CCE284"]);

    const merged = mergeDuplicatePortalRows(parsed.rows, parsed.duplicateCourseCodes);
    expect(merged).toHaveLength(11);
    expect(merged.find((r) => r.courseCode === "23CCE285")).toMatchObject({ attended: 9, conducted: 12 });
    expect(merged.find((r) => r.courseCode === "23CCE214")).toMatchObject({ attended: 9, conducted: 14 });
    expect(merged.find((r) => r.courseCode === "23CCE211")).toMatchObject({ attended: 7, conducted: 10 });
  });

  it("parses Chrome Ctrl+A wrapped-tab HTML table copy-paste from Amrita Student Portal (screenshot format)", () => {
    const chromePaste = `Student Portal (Beta)
PRIYANRAJ J
Sl No\tClass Name\tCourse\tFaculty\tTotal\tPresent\tDuty Leave\tAbsent\tPercentage\tMedical
1\tB.Tech..2025.R.CCE.1.23CCE286\t23CCE286
Algorithms Lab\tASHWINI K
9\t6\t0\t3\t66.67\t0
3\tB.Tech..2025.R.CCE.1.23CCE285 Gr1\t23CCE285
Machine Learning Laboratory\tVeluchamy S
12\t9\t0\t3\t75\t0
5\tB.Tech..2025.R.CCE.1.23LSE211\t23LSE211
Life Skills for Engineers II\tGayathri BSaptarshi ChatterjeeKAMALPRASAD E V
9\t7\t0\t2\t77.78\t0
14\tB.Tech..2025.R.CCE.1.23CCE284 Gr1\t23CCE284
Database Management Systems Laboratory\tK.Venkatesan
0\t0\t0\t0\t0\t0
2026 © E-Governance`;

    const parsed = parsePortalPaste(chromePaste);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.detectedGroupHint).toBe("A");
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[0]).toMatchObject({ courseCode: "23CCE286", attended: 6, conducted: 9 });
    expect(parsed.rows[1]).toMatchObject({ courseCode: "23CCE285", attended: 9, conducted: 12 });
    expect(parsed.rows[2]).toMatchObject({ courseCode: "23LSE211", attended: 7, conducted: 9 });
    expect(parsed.rows[3]).toMatchObject({ courseCode: "23CCE284", attended: 0, conducted: 0 });
  });

  it("infers per-course asOfDate so lagging portal courses keep today's classes pending for user marks", () => {
    // Up to 2026-12-10 (CD17): 23CCE211 had 10 classes (today P1 is #10),
    // 23LSE211 had 12 classes (portal 9 means only up to Thu 2026-12-03 P7!),
    // 23CCE212 had 10 classes (portal 4 means only up to Tue 2026-11-24 P2!).
    expect(inferEffectiveAsOfFromPortalCounts("23CCE211", 10, "A", "2026-12-10", 7)).toEqual({
      asOfDate: "2026-12-10",
      asOfPeriod: 1,
    });
    const lseAsOf = inferEffectiveAsOfFromPortalCounts("23LSE211", 9, "A", "2026-12-10", 7);
    expect(lseAsOf).toEqual({ asOfDate: "2026-12-03", asOfPeriod: 7 });

    const dbmsAsOf = inferEffectiveAsOfFromPortalCounts("23CCE212", 4, "A", "2026-12-10", 7);
    expect(dbmsAsOf).toEqual({ asOfDate: "2026-11-26", asOfPeriod: 4 });

    // Tapping Present on today's 23LSE211 P5-P7 updates Expected to 10/12 (83.3%)!
    const evalLse = evaluateCourseAttendance({
      courseCode: "23LSE211",
      group: "A",
      baseline: {
        courseCode: "23LSE211",
        attended: 7,
        conducted: 9,
        asOfDate: lseAsOf.asOfDate,
        asOfPeriod: lseAsOf.asOfPeriod,
        syncedAt: "2026-12-10T18:00:00+05:30",
      },
      records: [
        { date: "2026-12-10", periodNo: 5, courseCode: "23LSE211", status: "present", source: "student", updatedAt: "2026-12-10T18:10:00+05:30" },
        { date: "2026-12-10", periodNo: 6, courseCode: "23LSE211", status: "present", source: "student", updatedAt: "2026-12-10T18:10:00+05:30" },
        { date: "2026-12-10", periodNo: 7, courseCode: "23LSE211", status: "present", source: "student", updatedAt: "2026-12-10T18:10:00+05:30" },
      ],
      now: new Date("2026-12-10T18:15:00+05:30"),
    });
    expect(evalLse.confirmed.displayPercent).toBe("77.7%");
    expect(evalLse.expected.attended).toBe(10);
    expect(evalLse.expected.conducted).toBe(12);
    expect(evalLse.expected.displayPercent).toBe("83.3%");
    expect(evalLse.worstCase.attended).toBe(7);
    expect(evalLse.worstCase.conducted).toBe(12);
  });
});
