import { describe, expect, it } from "vitest";
import {
  CALENDAR_BY_DATE,
  COURSES,
  INSTRUCTIONAL_DAYS,
  PLANNED_HOURS_FIXTURE,
} from "@/lib/seed/cce-sem4";
import { calcSemesterBudget75, calcSemesterBudget80 } from "@/lib/attendance/engine";
import { countScheduledHoursInRange, getDaySchedule } from "@/lib/timetable/schedule";

describe("Academic Calendar AY 2026-27 Sem IV & Seed Fixture 4.5", () => {
  it("contains exactly 90 instructional days (CD01 to CD90) from 18 Nov 2026 to 31 Mar 2027", () => {
    expect(INSTRUCTIONAL_DAYS).toHaveLength(90);
    expect(INSTRUCTIONAL_DAYS[0].date).toBe("2026-11-18");
    expect(INSTRUCTIONAL_DAYS[0].cdCode).toBe("CD01");
    expect(INSTRUCTIONAL_DAYS[89].date).toBe("2027-03-31");
    expect(INSTRUCTIONAL_DAYS[89].cdCode).toBe("CD90");
  });

  it("marks all 7 weekday holidays as holiday with no classes", () => {
    const holidays = [
      "2026-12-25",
      "2027-01-01",
      "2027-01-14",
      "2027-01-15",
      "2027-01-26",
      "2027-03-10",
      "2027-03-26",
    ];
    for (const d of holidays) {
      expect(CALENDAR_BY_DATE[d]?.dayType).toBe("holiday");
      const sched = getDaySchedule(d, "A");
      expect(sched.isHoliday).toBe(true);
      expect(sched.classes).toHaveLength(0);
    }
  });

  it("configures Saturday 30 Jan 2027 (CD49) to follow Friday timetable", () => {
    const schedA = getDaySchedule("2027-01-30", "A");
    const schedB = getDaySchedule("2027-01-30", "B");
    expect(schedA.effectiveWeekday).toBe("Fri");
    expect(schedA.calendarDay?.cdCode).toBe("CD49");
    expect(schedA.classes.map((c) => c.courseCode)).toEqual([
      "23CCE213",
      "22ADM211",
      "23CCE214",
      "23CCE215",
    ]);
    expect(schedB.classes.map((c) => c.courseCode)).toEqual([
      "23CCE213",
      "23CCE285",
      "23CCE285",
      "23CCE285",
      "22ADM211",
      "23CCE214",
      "23CCE215",
    ]);
  });

  it("reproduces Table 4.5 planned hours and safe skip counts for Group A and Group B", () => {
    for (const course of COURSES) {
      const fixture = PLANNED_HOURS_FIXTURE[course.code];
      expect(fixture).toBeDefined();

      const hoursA = countScheduledHoursInRange(
        course.code,
        "A",
        "2026-11-17",
        0,
        "2027-03-31"
      ).length;
      const hoursB = countScheduledHoursInRange(
        course.code,
        "B",
        "2026-11-17",
        0,
        "2027-03-31"
      ).length;

      expect(hoursA).toBe(fixture.plannedA);
      expect(hoursB).toBe(fixture.plannedB);
      expect(calcSemesterBudget80(hoursA)).toBe(fixture.canMiss80A);
      expect(calcSemesterBudget80(hoursB)).toBe(fixture.canMiss80B);
      expect(calcSemesterBudget75(hoursA)).toBe(fixture.canMiss75A);
      expect(calcSemesterBudget75(hoursB)).toBe(fixture.canMiss75B);
    }
  });
});
