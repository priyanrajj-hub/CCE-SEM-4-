import { z } from "zod";
import {
  evaluateAllCourses,
  evaluateCourseAttendance,
  getFinalisationCountdown,
  simulateAbsence,
} from "@/lib/attendance/engine";
import { searchCollegeDocsLocal } from "@/lib/ai/rag";
import {
  CALENDAR_DAYS,
  COURSE_MAP,
  resolveCourseCode,
  toIstDateString,
} from "@/lib/seed/cce-sem4";
import { getDaySchedule, getExamCountdowns } from "@/lib/timetable/schedule";
import type {
  AttendanceBaseline,
  AttendanceRecord,
  ClassOverride,
  ClassStatus,
  LabGroup,
} from "@/lib/types";

export interface StudentToolContext {
  userId: string; // Always injected from server session, NEVER from model!
  group: LabGroup;
  baselines: AttendanceBaseline[];
  records: AttendanceRecord[];
  overrides: ClassOverride[];
  now?: Date;
}

export const GetTimetableArgs = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const GetAttendanceArgs = z.object({
  course: z.string().optional(),
});

export const SimulateAbsenceArgs = z.object({
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  periods: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodNo: z.number().int().min(1).max(8),
      })
    )
    .optional(),
});

export const GetSafeSkipsArgs = z.object({
  course: z.string(),
});

export const GetCalendarArgs = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const SearchDocsArgs = z.object({
  query: z.string().min(2).max(300),
});

export const ProposeAttendanceUpdateArgs = z.object({
  entries: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodNo: z.number().int().min(1).max(8),
        courseCode: z.string(),
        status: z.enum(["present", "absent", "od", "medical_leave", "other_leave", "cancelled"]),
      })
    )
    .min(1)
    .max(20),
});

export type ToolName =
  | "get_timetable"
  | "get_attendance"
  | "simulate_absence"
  | "get_safe_skips"
  | "get_calendar"
  | "search_docs"
  | "propose_attendance_update";

export function executeTool(
  toolName: ToolName,
  rawArgs: unknown,
  ctx: StudentToolContext
): Record<string, unknown> {
  const now = ctx.now ?? new Date();

  switch (toolName) {
    case "get_timetable": {
      const args = GetTimetableArgs.parse(rawArgs);
      const sched = getDaySchedule(args.date, ctx.group, ctx.overrides);
      return {
        date: sched.date,
        weekday: sched.calendarDay?.weekday ?? null,
        cdCode: sched.calendarDay?.cdCode ?? null,
        dayType: sched.calendarDay?.dayType ?? "non_instructional",
        effectiveWeekday: sched.effectiveWeekday,
        isHoliday: sched.isHoliday,
        noClassesReason: sched.noClassesReason,
        group: ctx.group,
        classes: sched.classes.map((c) => ({
          periodNo: c.periodNo,
          time: `${c.startTime}-${c.endTime}`,
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          faculty: c.faculty,
          room: c.room,
          isCancelled: c.isCancelled,
          overrideNote: c.overrideNote ?? null,
        })),
      };
    }

    case "get_attendance": {
      const args = GetAttendanceArgs.parse(rawArgs ?? {});
      if (args.course) {
        const code = resolveCourseCode(args.course);
        if (!code) {
          return { error: `Unknown course "${args.course}".` };
        }
        const ev = evaluateCourseAttendance({
          courseCode: code,
          group: ctx.group,
          baseline: ctx.baselines.find((b) => b.courseCode === code),
          records: ctx.records,
          overrides: ctx.overrides,
          now,
        });
        return {
          userScope: "current_authenticated_student",
          finalisation: getFinalisationCountdown(now),
          courses: [ev],
        };
      }
      const all = evaluateAllCourses(ctx.group, ctx.baselines, ctx.records, ctx.overrides, now);
      return {
        userScope: "current_authenticated_student",
        finalisation: getFinalisationCountdown(now),
        courses: all,
      };
    }

    case "simulate_absence": {
      const args = SimulateAbsenceArgs.parse(rawArgs);
      const targetMap = new Map<string, number[]>();
      for (const d of args.dates ?? []) {
        if (!targetMap.has(d)) targetMap.set(d, []);
      }
      for (const p of args.periods ?? []) {
        const list = targetMap.get(p.date) ?? [];
        list.push(p.periodNo);
        targetMap.set(p.date, list);
      }
      const targets = Array.from(targetMap.entries()).map(([date, periods]) => ({
        date,
        periods: periods.length > 0 ? periods : undefined,
      }));
      if (targets.length === 0) {
        targets.push({ date: toIstDateString(now), periods: undefined });
      }
      const sim = simulateAbsence({
        group: ctx.group,
        baselines: ctx.baselines,
        records: ctx.records,
        targets,
        overrides: ctx.overrides,
        now,
      });
      return {
        isProjection: true,
        label: "projection",
        targets: sim.targets,
        anyWorsenedRisk: sim.anyWorsenedRisk,
        warningMessages: sim.warningMessages,
        courses: sim.courses.map((c) => ({
          courseCode: c.courseCode,
          courseTitle: c.courseTitle,
          hoursAdded: c.hoursAdded,
          beforePercent: c.before.worstCase.displayPercent,
          beforeAttended: c.before.worstCase.attended,
          beforeConducted: c.before.worstCase.conducted,
          beforeRisk: c.before.riskLabel,
          afterPercent: c.after.worstCase.displayPercent,
          afterAttended: c.after.worstCase.attended,
          afterConducted: c.after.worstCase.conducted,
          afterRisk: c.after.riskLabel,
          canMissAfter: c.after.canMissNow,
          needFor80After: c.after.needFor80,
          needFor75After: c.after.needFor75,
          worsenedRisk: c.worsenedRisk,
        })),
      };
    }

    case "get_safe_skips": {
      const args = GetSafeSkipsArgs.parse(rawArgs);
      const code = resolveCourseCode(args.course);
      if (!code) return { error: `Unknown course "${args.course}".` };
      const ev = evaluateCourseAttendance({
        courseCode: code,
        group: ctx.group,
        baseline: ctx.baselines.find((b) => b.courseCode === code),
        records: ctx.records,
        overrides: ctx.overrides,
        now,
      });
      return {
        courseCode: ev.courseCode,
        courseTitle: ev.courseTitle,
        worstCasePercent: ev.worstCase.displayPercent,
        worstCaseAttended: ev.worstCase.attended,
        worstCaseConducted: ev.worstCase.conducted,
        canMissAt80Target: ev.canMissNow,
        canMissAt75Floor: ev.canMissAt75,
        needFor80: ev.needFor80,
        needFor75: ev.needFor75,
        riskLabel: ev.riskLabel,
        riskMessage: ev.riskMessage,
        recoverable80: ev.recoverable80,
        recoverable75: ev.recoverable75,
      };
    }

    case "get_calendar": {
      const args = GetCalendarArgs.parse(rawArgs);
      const days = CALENDAR_DAYS.filter(
        (d) => d.date >= args.startDate && d.date <= args.endDate
      );
      return {
        days,
        countdowns: getExamCountdowns(now),
      };
    }

    case "search_docs": {
      const args = SearchDocsArgs.parse(rawArgs);
      const hits = searchCollegeDocsLocal(args.query, 4);
      if (hits.length === 0) {
        return {
          found: false,
          message: "I couldn't find that in the college documents.",
          chunks: [],
        };
      }
      return {
        found: true,
        chunks: hits.map((h) => ({
          file: h.chunk.file,
          page: h.chunk.page,
          version: h.chunk.version,
          semester: h.chunk.semester,
          section: h.chunk.section,
          score: h.score,
          citation: h.citation,
          content: h.chunk.content,
        })),
      };
    }

    case "propose_attendance_update": {
      const args = ProposeAttendanceUpdateArgs.parse(rawArgs);
      // NEVER write to DB here! Only return a preview requiring explicit user tap.
      const resolvedEntries = args.entries.map((e) => {
        const code = resolveCourseCode(e.courseCode) ?? e.courseCode;
        return {
          date: e.date,
          periodNo: e.periodNo,
          courseCode: code,
          courseTitle: COURSE_MAP[code]?.title ?? code,
          status: e.status as ClassStatus,
        };
      });
      return {
        requiresConfirmation: true,
        saved: false,
        message: "Preview only — tap 'Confirm & Save' in the UI to save these attendance entries.",
        proposedEntries: resolvedEntries,
      };
    }
  }
}

export const GEMINI_TOOL_DECLARATIONS = [
  {
    name: "get_timetable",
    description: "Get the student's class timetable for a specific YYYY-MM-DD date in Asia/Kolkata.",
    parameters: {
      type: "OBJECT",
      properties: {
        date: { type: "STRING", description: "Date in YYYY-MM-DD format." },
      },
      required: ["date"],
    },
  },
  {
    name: "get_attendance",
    description: "Get confirmed, expected, and worst-case attendance for all courses or a specific course.",
    parameters: {
      type: "OBJECT",
      properties: {
        course: { type: "STRING", description: "Optional course code or short name like 23CCE214." },
      },
    },
  },
  {
    name: "simulate_absence",
    description: "Simulate being absent on one or more YYYY-MM-DD dates or specific periods without saving.",
    parameters: {
      type: "OBJECT",
      properties: {
        dates: { type: "ARRAY", items: { type: "STRING" } },
        periods: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              date: { type: "STRING" },
              periodNo: { type: "INTEGER" },
            },
            required: ["date", "periodNo"],
          },
        },
      },
    },
  },
  {
    name: "get_safe_skips",
    description: "Get exact number of classes a student can miss at 80% target and 75% floor for a course.",
    parameters: {
      type: "OBJECT",
      properties: {
        course: { type: "STRING", description: "Course code or title." },
      },
      required: ["course"],
    },
  },
  {
    name: "get_calendar",
    description: "Look up academic calendar dates, holidays, and exams between startDate and endDate.",
    parameters: {
      type: "OBJECT",
      properties: {
        startDate: { type: "STRING" },
        endDate: { type: "STRING" },
      },
      required: ["startDate", "endDate"],
    },
  },
  {
    name: "search_docs",
    description: "Search Amrita CCE curriculum, syllabus, academic calendar, timetable, and R.12 regulations PDFs.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING" },
      },
      required: ["query"],
    },
  },
  {
    name: "propose_attendance_update",
    description: "Return an unsaved attendance update preview for the user to confirm via UI tap. Never writes automatically.",
    parameters: {
      type: "OBJECT",
      properties: {
        entries: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              date: { type: "STRING" },
              periodNo: { type: "INTEGER" },
              courseCode: { type: "STRING" },
              status: {
                type: "STRING",
                enum: ["present", "absent", "od", "medical_leave", "other_leave", "cancelled"],
              },
            },
            required: ["date", "periodNo", "courseCode", "status"],
          },
        },
      },
      required: ["entries"],
    },
  },
];
