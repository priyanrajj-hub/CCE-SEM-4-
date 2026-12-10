import { z } from "zod";
import { ClassStatusSchema, LabGroupSchema } from "@/lib/types";

export const AttendanceRecordSchemaPlaceholder = z.object({
  labGroup: LabGroupSchema.default("A"),
  baselines: z
    .array(
      z.object({
        courseCode: z.string(),
        attended: z.number().int().min(0),
        conducted: z.number().int().min(0),
        asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        asOfPeriod: z.number().int().min(0).max(8),
        syncedAt: z.string(),
        skipped: z.boolean().optional(),
      })
    )
    .default([]),
  records: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodNo: z.number().int().min(1).max(8),
        courseCode: z.string(),
        status: ClassStatusSchema,
        source: z.enum(["student", "portal", "override"]),
        portalStatus: z.enum(["present", "absent", "od", "cancelled"]).nullable().optional(),
        note: z.string().optional(),
        updatedAt: z.string(),
      })
    )
    .default([]),
  overrides: z
    .array(
      z.object({
        id: z.string(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        periodNo: z.number().int().min(1).max(8),
        action: z.enum(["cancel", "extra", "room_change", "swap"]),
        courseCode: z.string().optional(),
        labGroup: LabGroupSchema.nullable().optional(),
        room: z.string().optional(),
        reason: z.string(),
        status: z.enum(["pending", "approved", "rejected"]),
        proposedBy: z.string(),
        approvedBy: z.string().optional(),
        createdAt: z.string(),
      })
    )
    .default([]),
});
