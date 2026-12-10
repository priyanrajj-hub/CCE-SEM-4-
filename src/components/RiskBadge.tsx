"use client";

import { AlertTriangle, CheckCircle2, Clock, OctagonAlert } from "lucide-react";
import type { RiskLevel } from "@/lib/types";

interface RiskBadgeProps {
  level: RiskLevel;
  label: string;
  compact?: boolean;
}

export function RiskBadge({ level, label, compact = false }: RiskBadgeProps) {
  if (level === "safe") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (level === "risk") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-xs font-bold text-red-700 dark:text-red-300">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (level === "very_risky") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-700 bg-rose-900 px-2.5 py-1 text-xs font-extrabold tracking-wide text-rose-50 shadow-sm">
        <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? "VERY RISKY" : label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-400/30 bg-slate-500/15 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
