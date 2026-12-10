import { describe, expect, it } from "vitest";
import { countsFromHistory } from "@/lib/attendance/history";

const s = (date: string, periodNo: number, courseCode = "23CCE211") => ({
  date,
  periodNo,
  courseCode,
});

describe("countsFromHistory", () => {
  it("defaults to present, counts absences, skips not-updated", () => {
    const [r] = countsFromHistory(
      [s("2026-11-19", 1), s("2026-11-23", 1), s("2026-11-24", 3)],
      {
        "2026-11-23#1": "A",
        "2026-11-24#3": "U",
      }
    );
    expect(r).toMatchObject({
      courseCode: "23CCE211",
      attended: 1,
      conducted: 2,
      asOfDate: "2026-11-23",
      asOfPeriod: 1,
    });
  });

  it("returns nothing when nothing is known", () => {
    expect(countsFromHistory([s("2026-11-19", 1)], { "2026-11-19#1": "U" })).toEqual([]);
  });

  it("keeps per-course asOfDate independent so a U in one course does not get masked by another course", () => {
    const rows = countsFromHistory(
      [
        s("2026-11-23", 1, "23CCE211"),
        s("2026-11-24", 3, "23CCE211"),
        s("2026-11-24", 5, "23CCE286"),
      ],
      {
        "2026-11-24#3": "U",
      }
    );
    const c211 = rows.find((r) => r.courseCode === "23CCE211");
    const c286 = rows.find((r) => r.courseCode === "23CCE286");
    expect(c211?.asOfDate).toBe("2026-11-23");
    expect(c286?.asOfDate).toBe("2026-11-24");
  });
});
