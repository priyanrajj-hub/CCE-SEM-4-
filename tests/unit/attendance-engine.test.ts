import { describe, expect, it } from "vitest";
import {
  calcCanMiss80,
  calcNeedFor75,
  calcNeedFor80,
  classifyRisk,
  evaluateCourseAttendance,
  formatFloorPercent,
  getFinalisationCountdown,
  simulateAbsence,
} from "@/lib/attendance/engine";
import type { AttendanceBaseline, AttendanceRecord } from "@/lib/types";

describe("Attendance Engine — Boundaries, Rules R.12 & What-If", () => {
  it("handles 0 of 0 without NaN, 0%, or 100%", () => {
    const res = formatFloorPercent(0, 0);
    expect(res.percent).toBeNull();
    expect(res.displayPercent).toBe("Not updated yet");

    const evalRes = evaluateCourseAttendance({
      courseCode: "23CCE211",
      group: "A",
      baseline: {
        courseCode: "23CCE211",
        attended: 0,
        conducted: 0,
        asOfDate: "2026-12-10",
        asOfPeriod: 7,
        syncedAt: "2026-12-10T10:00:00+05:30",
      },
      records: [],
      now: new Date("2026-12-10T10:00:00+05:30"),
    });

    expect(evalRes.riskLevel).toBe("not_updated");
    expect(evalRes.riskLabel).toBe("Not updated");
    expect(evalRes.riskMessage).toBe("Waiting for portal data.");
    expect(evalRes.worstCase.displayPercent).toBe("Not updated yet");

    // Brand new user with NO baseline and NO records yet must also be not_updated (never VERY RISKY)
    const freshRes = evaluateCourseAttendance({
      courseCode: "23CCE211",
      group: "A",
      baseline: undefined,
      records: [],
      now: new Date("2026-12-10T17:00:00+05:30"),
    });
    expect(freshRes.riskLevel).toBe("not_updated");
    expect(freshRes.worstCase.conducted).toBe(0);
  });

  it("never rounds 74.99 up to 75 or 79.99 up to 80 and classifies exact boundaries", () => {
    // 749 / 1000 = 74.9% -> VERY RISKY
    const r749 = classifyRisk(749, 1000);
    expect(r749.riskLevel).toBe("very_risky");
    expect(r749.riskLabel).toBe("VERY RISKY: ATTEND CLASS");
    expect(formatFloorPercent(7499, 10000).displayPercent).toBe("74.9%");

    // 750 / 1000 = 75.0% -> RISK (between 75 and < 80)
    const r750 = classifyRisk(75, 100);
    expect(r750.riskLevel).toBe("risk");
    expect(r750.riskLabel).toBe("RISK");

    // 799 / 1000 = 79.9% -> RISK
    const r799 = classifyRisk(799, 1000);
    expect(r799.riskLevel).toBe("risk");
    expect(formatFloorPercent(7999, 10000).displayPercent).toBe("79.9%");

    // 80 / 100 = 80.0% with 0 spare -> Safe ("No classes to spare.")
    const r800 = classifyRisk(8, 10);
    expect(r800.riskLevel).toBe("safe");
    expect(r800.canMissNow).toBe(0);
    expect(r800.riskMessage).toBe("No classes to spare.");

    // 10 / 10 -> can miss 2 classes at 80%
    const r100 = classifyRisk(10, 10);
    expect(r100.canMissNow).toBe(2);
    expect(r100.riskMessage).toBe("You can miss 2 more classes.");
  });

  it("computes canMiss80, needFor80, and needFor75 with exact integer math", () => {
    expect(calcCanMiss80(16, 20)).toBe(0);
    expect(calcCanMiss80(20, 20)).toBe(5);
    expect(calcNeedFor80(15, 20)).toBe(5); // (15+5)/(20+5) = 20/25 = 80%
    expect(calcNeedFor75(14, 20)).toBe(4); // (14+4)/(20+4) = 18/24 = 75%
  });

  it("treats medical_leave and other_leave as absent (R.12.3), OD as pending approval, and cancelled as neutral", () => {
    const baseline: AttendanceBaseline = {
      courseCode: "23CCE214",
      attended: 16,
      conducted: 20,
      asOfDate: "2026-12-07",
      asOfPeriod: 7,
      syncedAt: "2026-12-07T16:00:00+05:30",
    };

    // After 2026-12-07:
    // Wed 2026-12-09 P1 = 23CCE214 -> OD (pending approval)
    // Thu 2026-12-10 P3 = 23CCE214 -> medical_leave (counts as absent)
    // Fri 2026-12-11 P6 = 23CCE214 -> cancelled
    const records: AttendanceRecord[] = [
      {
        date: "2026-12-09",
        periodNo: 1,
        courseCode: "23CCE214",
        status: "od",
        source: "student",
        updatedAt: "2026-12-09T10:00:00+05:30",
      },
      {
        date: "2026-12-10",
        periodNo: 3,
        courseCode: "23CCE214",
        status: "medical_leave",
        source: "student",
        updatedAt: "2026-12-10T12:00:00+05:30",
      },
      {
        date: "2026-12-11",
        periodNo: 6,
        courseCode: "23CCE214",
        status: "cancelled",
        source: "override",
        updatedAt: "2026-12-11T10:00:00+05:30",
      },
    ];

    const res = evaluateCourseAttendance({
      courseCode: "23CCE214",
      group: "A",
      baseline,
      records,
      now: new Date("2026-12-11T17:00:00+05:30"),
    });

    // Confirmed: 16/20 (80.0%)
    expect(res.confirmed.attended).toBe(16);
    expect(res.confirmed.conducted).toBe(20);
    // Expected: 16 + 1 (OD) = 17 / 22 (OD + medical)
    expect(res.expected.attended).toBe(17);
    expect(res.expected.conducted).toBe(22);
    // Worst case: 16 / 22 (OD pending counted absent, medical counted absent, cancelled ignored)
    expect(res.worstCase.attended).toBe(16);
    expect(res.worstCase.conducted).toBe(22);
    expect(res.odPendingCount).toBe(1);
    expect(res.authorisedLeaveHours).toBe(2);
    expect(res.riskLevel).toBe("very_risky"); // 16/22 = 72.7% < 75%
  });

  it("ignores records on or before baseline asOfDate/period so nothing is counted twice", () => {
    const baseline: AttendanceBaseline = {
      courseCode: "23CCE211",
      attended: 10,
      conducted: 10,
      asOfDate: "2026-12-10",
      asOfPeriod: 7,
      syncedAt: "2026-12-10T16:00:00+05:30",
    };
    const records: AttendanceRecord[] = [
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
    expect(res.expected.attended).toBe(10);
    expect(res.expected.conducted).toBe(10);
  });

  it("simulates 'absent on Friday' differently for Group A vs Group B (3-hour ML Lab)", () => {
    const baseline285: AttendanceBaseline = {
      courseCode: "23CCE285",
      attended: 12,
      conducted: 15,
      asOfDate: "2026-12-10",
      asOfPeriod: 7,
      syncedAt: "2026-12-10T16:00:00+05:30",
    };

    const simA = simulateAbsence({
      group: "A",
      baselines: [baseline285],
      records: [],
      targets: [{ date: "2026-12-11" }], // Friday
      now: new Date("2026-12-10T16:00:00+05:30"),
    });
    // Group A does NOT have 23CCE285 on Friday
    expect(simA.courses.find((c) => c.courseCode === "23CCE285")).toBeUndefined();

    const simB = simulateAbsence({
      group: "B",
      baselines: [baseline285],
      records: [],
      targets: [{ date: "2026-12-11" }], // Friday
      now: new Date("2026-12-10T16:00:00+05:30"),
    });
    const mlLab = simB.courses.find((c) => c.courseCode === "23CCE285");
    expect(mlLab).toBeDefined();
    expect(mlLab!.hoursAdded).toBe(3); // 3-period lab = 3 hours!
    expect(mlLab!.before.worstCase.displayPercent).toBe("80.0%");
    expect(mlLab!.after.worstCase.attended).toBe(12);
    expect(mlLab!.after.worstCase.conducted).toBe(18);
    expect(mlLab!.after.worstCase.displayPercent).toBe("66.6%");
    expect(mlLab!.worsenedRisk).toBe(true);
    expect(simB.isProjection).toBe(true);
  });

  it("computes R.12.5 finalisation date 3 working days before CD90", () => {
    const f = getFinalisationCountdown(new Date("2027-03-20T10:00:00+05:30"));
    expect(f.lastInstructionDate).toBe("2027-03-31");
    expect(f.finalisationCdCode).toBe("CD87");
    expect(f.finalisationDate).toBe("2027-03-25");
    expect(f.isWithin7Days).toBe(true);
  });
});
