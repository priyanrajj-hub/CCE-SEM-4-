import { describe, expect, it } from "vitest";
import {
  BREAK_WINDOWS,
  COURSES,
  DEPARTMENT_METADATA,
  PERIODS,
  TIMETABLE_SLOTS,
} from "@/lib/seed/cce-sem4";
import { getLiveClassStatus } from "@/lib/timetable/schedule";
import type { TeachingWeekday } from "@/lib/types";

describe("Timetable PDF Cross-Verification (II CCE 2026-27 EVEN)", () => {
  it("matches exact metadata, periods, and break timings from the PDF", () => {
    expect(DEPARTMENT_METADATA.classroom).toBe("AB-005");
    expect(DEPARTMENT_METADATA.effectiveFrom).toBe("2026-11-18");
    expect(DEPARTMENT_METADATA.classAdvisor).toBe("Dr. Amirthalakshmi T M");
    expect(DEPARTMENT_METADATA.classCommitteeChair).toBe("Dr. S. Suthir");

    expect(BREAK_WINDOWS).toEqual([
      { label: "Prayer", startTime: "08:20", endTime: "08:25" },
      { label: "Tea Break", startTime: "10:05", endTime: "10:20" },
      { label: "Lunch Break", startTime: "12:00", endTime: "12:50" },
    ]);

    expect(PERIODS.map((p) => [p.periodNo, p.startTime, p.endTime])).toEqual([
      [1, "08:25", "09:15"],
      [2, "09:15", "10:05"],
      [3, "10:20", "11:10"],
      [4, "11:10", "12:00"],
      [5, "12:50", "13:40"],
      [6, "13:40", "14:30"],
      [7, "14:30", "15:20"],
      [8, "15:20", "16:10"],
    ]);
  });

  it("matches all 12 courses, 22 total credits, and 32 weekly contact hours per group", () => {
    expect(COURSES).toHaveLength(12);
    const totalCredits = COURSES.reduce((acc, c) => acc + (c.credits ?? 0), 0);
    expect(totalCredits).toBe(22);

    const groupASlots = TIMETABLE_SLOTS.filter((s) => s.labGroup === null || s.labGroup === "A");
    const groupBSlots = TIMETABLE_SLOTS.filter((s) => s.labGroup === null || s.labGroup === "B");
    expect(groupASlots).toHaveLength(32);
    expect(groupBSlots).toHaveLength(32);
  });

  it("matches every weekday period assignment in the PDF grid for Group A and Group B", () => {
    const getDay = (day: TeachingWeekday, grp: "A" | "B") =>
      TIMETABLE_SLOTS.filter(
        (s) => s.weekday === day && (s.labGroup === null || s.labGroup === grp)
      )
        .sort((a, b) => a.periodNo - b.periodNo)
        .map((s) => `${s.periodNo}:${s.courseCode}`);

    expect(getDay("Mon", "A")).toEqual([
      "1:23CCE211",
      "2:23CCE212",
      "3:23CCE214",
      "4:23CCE215",
      "5:23CCE284",
      "6:23CCE284",
      "7:23CCE284",
    ]);
    expect(getDay("Tue", "A")).toEqual([
      "1:23CCE215",
      "2:23CCE212",
      "3:23CCE211",
      "4:23CCE213",
      "5:23CCE286",
      "6:23CCE286",
      "7:23CCE286",
    ]);
    expect(getDay("Wed", "A")).toEqual([
      "1:23CCE214",
      "2:23CCE285",
      "3:23CCE285",
      "4:23CCE285",
      "5:25IPT01",
      "6:25IPT01",
      "7:23LAW300",
    ]);
    expect(getDay("Wed", "B")).toEqual([
      "1:23CCE214",
      "5:25IPT01",
      "6:25IPT01",
      "7:23LAW300",
    ]);
    expect(getDay("Thu", "A")).toEqual([
      "1:23CCE211",
      "2:23CCE213",
      "3:23CCE214",
      "4:23CCE212",
      "5:23LSE211",
      "6:23LSE211",
      "7:23LSE211",
    ]);
    expect(getDay("Fri", "A")).toEqual([
      "1:23CCE213",
      "5:22ADM211",
      "6:23CCE214",
      "7:23CCE215",
    ]);
    expect(getDay("Fri", "B")).toEqual([
      "1:23CCE213",
      "2:23CCE285",
      "3:23CCE285",
      "4:23CCE285",
      "5:22ADM211",
      "6:23CCE214",
      "7:23CCE215",
    ]);
  });

  it("detects when today's classes are over and points to the next teaching day in IST", () => {
    // 10 Dec 2026 18:08 IST -> Thursday classes ended at 15:20, next day is Friday 11 Dec (CD18)
    const evening = getLiveClassStatus(new Date("2026-12-10T18:08:00+05:30"), "A");
    expect(evening.todayDate).toBe("2026-12-10");
    expect(evening.dayCompleted).toBe(true);
    expect(evening.lastClassEndTime).toBe("15:20");
    expect(evening.nextTeachingDay?.date).toBe("2026-12-11");
    expect(evening.nextTeachingDay?.cdCode).toBe("CD18");
    expect(evening.nextTeachingDay?.firstClass?.courseCode).toBe("23CCE213");

    // 24 Dec 2026 17:00 IST -> skips 25 Dec (Christmas) and weekend -> next is 28 Dec (Mon CD28)
    const preHoliday = getLiveClassStatus(new Date("2026-12-24T17:00:00+05:30"), "A");
    expect(preHoliday.dayCompleted).toBe(true);
    expect(preHoliday.nextTeachingDay?.date).toBe("2026-12-28");
    expect(preHoliday.nextTeachingDay?.cdCode).toBe("CD28");

    // 10 Dec 2026 09:30 IST -> currently in P2 (23CCE213)
    const morning = getLiveClassStatus(new Date("2026-12-10T09:30:00+05:30"), "A");
    expect(morning.dayCompleted).toBe(false);
    expect(morning.currentClass?.courseCode).toBe("23CCE213");
    expect(morning.minutesRemaining).toBe(35);
  });
});
