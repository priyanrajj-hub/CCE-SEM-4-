import type { PortalSnapshotRow } from "@/lib/attendance/engine";

export type Mark = "P" | "A" | "U"; // present, absent, not updated

export interface HistorySlot {
  date: string;
  periodNo: number;
  courseCode: string;
}

export const slotKey = (s: HistorySlot) => `${s.date}#${s.periodNo}`;

function compareSlots(a: HistorySlot, b: HistorySlot): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.periodNo - b.periodNo;
}

/**
 * Per-course counts from an hour-wise grid. Unmarked slots default to present ("P").
 * Computes asOfDate/asOfPeriod per course up to the last contiguous known slot before
 * any "U" (not updated) gap, and emits hourMarks for any known slots after a "U" gap
 * so pending "U" classes are never silently dropped.
 */
export function countsFromHistory(
  slots: HistorySlot[],
  marks: Record<string, Mark>
): PortalSnapshotRow[] {
  const byCourseSlots = new Map<string, HistorySlot[]>();
  for (const s of slots) {
    const list = byCourseSlots.get(s.courseCode) ?? [];
    list.push(s);
    byCourseSlots.set(s.courseCode, list);
  }

  const rows: PortalSnapshotRow[] = [];

  for (const [courseCode, courseSlots] of byCourseSlots.entries()) {
    const sorted = [...courseSlots].sort(compareSlots);
    const known = sorted.filter((s) => (marks[slotKey(s)] ?? "P") !== "U");
    if (known.length === 0) continue;

    // Find the first "U" slot; baseline covers up to the last known slot before that first "U"
    const firstUnknownIdx = sorted.findIndex((s) => (marks[slotKey(s)] ?? "P") === "U");
    const preUnknownKnown =
      firstUnknownIdx === -1
        ? known
        : sorted.slice(0, firstUnknownIdx).filter((s) => (marks[slotKey(s)] ?? "P") !== "U");
    const postUnknownKnown =
      firstUnknownIdx === -1
        ? []
        : sorted.slice(firstUnknownIdx + 1).filter((s) => (marks[slotKey(s)] ?? "P") !== "U");

    const anchor =
      preUnknownKnown.length > 0
        ? preUnknownKnown[preUnknownKnown.length - 1]
        : sorted[0];

    let attended = 0;
    let conducted = 0;
    for (const s of preUnknownKnown) {
      conducted += 1;
      if ((marks[slotKey(s)] ?? "P") === "P") attended += 1;
    }

    const hourMarks =
      postUnknownKnown.length > 0
        ? postUnknownKnown.map((s) => ({
            date: s.date,
            periodNo: s.periodNo,
            portalStatus: (marks[slotKey(s)] === "A" ? "absent" : "present") as
              | "present"
              | "absent",
          }))
        : undefined;

    // If all known slots occurred AFTER an earlier "U", set baseline 0/0 before first "U" and attach hourMarks
    if (preUnknownKnown.length === 0 && postUnknownKnown.length > 0) {
      rows.push({
        courseCode,
        attended: 0,
        conducted: 0,
        asOfDate: "2026-11-17",
        asOfPeriod: 0,
        hourMarks,
      });
    } else {
      rows.push({
        courseCode,
        attended,
        conducted,
        asOfDate: anchor.date,
        asOfPeriod: anchor.periodNo,
        ...(hourMarks ? { hourMarks } : {}),
      });
    }
  }

  return rows;
}
