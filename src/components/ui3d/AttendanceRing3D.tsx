"use client";

import type { RiskLevel } from "@/lib/types";

interface AttendanceRing3DProps {
  percent: number | null;
  riskLevel: RiskLevel;
  size?: number;
}

/**
 * 3D-styled radial progress gauge showing percentage relative to the 75% college floor
 * and 80% app safety target notches.
 */
export function AttendanceRing3D({
  percent,
  riskLevel,
  size = 72,
}: AttendanceRing3DProps) {
  const strokeWidth = 7;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const pct = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - pct / 100);

  const strokeColor =
    riskLevel === "safe"
      ? "#10b981"
      : riskLevel === "risk"
      ? "#ef4444"
      : riskLevel === "very_risky"
      ? "#be123c"
      : "#64748b";

  // Angle positions (from top = -90deg) for 75% floor & 80% target markers
  const markPoint = (value: number) => {
    const rad = ((value / 100) * 360 - 90) * (Math.PI / 180);
    return {
      x: size / 2 + (r + 1) * Math.cos(rad),
      y: size / 2 + (r + 1) * Math.sin(rad),
    };
  };
  const m75 = markPoint(75);
  const m80 = markPoint(80);

  return (
    <div
      className="relative flex shrink-0 items-center justify-center rounded-full shadow-inner"
      style={{ width: size, height: size }}
      aria-label={percent === null ? "No attendance data yet" : `${percent.toFixed(1)} percent`}
    >
      <svg width={size} height={size} className="-rotate-90 drop-shadow-sm">
        <defs>
          <linearGradient id={`grad-${riskLevel}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="1" />
            <stop offset="100%" stopColor={riskLevel === "safe" ? "#38bdf8" : "#f59e0b"} stopOpacity="0.95" />
          </linearGradient>
        </defs>
        {/* Recessed track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        {/* Active progress arc */}
        {percent !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`url(#grad-${riskLevel})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500 ease-out"
          />
        )}
      </svg>

      {/* 75% floor & 80% target markers */}
      <span
        title="75% College Minimum Floor"
        style={{ left: m75.x - 2.5, top: m75.y - 2.5 }}
        className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-rose-400 ring-1 ring-white/80"
      />
      <span
        title="80% App Safety Target"
        style={{ left: m80.x - 2.5, top: m80.y - 2.5 }}
        className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-emerald-400 ring-1 ring-white/80"
      />

      {/* Center readout */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center font-mono leading-none">
        <span className="text-xs font-extrabold text-[var(--text-primary)]">
          {percent === null ? "—" : `${Math.floor(percent)}%`}
        </span>
        {percent !== null && (
          <span className="mt-0.5 text-[9px] text-[var(--text-secondary)]">
            .{Math.floor((percent % 1) * 10)}
          </span>
        )}
      </div>
    </div>
  );
}
