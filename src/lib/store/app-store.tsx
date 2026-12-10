"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  evaluateAllCourses,
  reconcilePortalSnapshot,
  type PortalSnapshotRow,
} from "@/lib/attendance/engine";
import { countsFromHistory, type HistorySlot } from "@/lib/attendance/history";
import { marksFromPortal } from "@/lib/attendance/portal-grab";
import { COURSE_MAP, COURSES, toIstDateString } from "@/lib/seed/cce-sem4";
import { isValidAmr1Payload } from "@/lib/security";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { getDaySchedule } from "@/lib/timetable/schedule";
import type {
  AttendanceBaseline,
  AttendanceRecord,
  ClassOverride,
  ClassStatus,
  CourseEvaluation,
  FacultyDispute,
  LabGroup,
  ReconciliationResult,
  StudentProfile,
} from "@/lib/types";

export interface ClassmateConnection {
  id: string;
  peerName: string;
  peerEmail: string;
  labGroup: LabGroup;
  status: "pending_incoming" | "pending_outgoing" | "accepted";
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  detail: string;
  timestamp: string;
}

export interface PersistedAppState {
  profile: StudentProfile;
  baselines: AttendanceBaseline[];
  records: AttendanceRecord[];
  overrides: ClassOverride[];
  disputes: FacultyDispute[];
  ambiguousCourses: ReconciliationResult["ambiguousCourses"];
  timetableDiscrepancies: ReconciliationResult["timetableDiscrepancies"];
  reminders: string[];
  connections: ClassmateConnection[];
  auditLog: AuditEntry[];
  theme: "light" | "dark";
  themeVersion?: number;
  alertsEnabled: boolean;
}

const STORAGE_KEY = "cce-sem4-app-state-v1";

function createDefaultState(): PersistedAppState {
  return {
    profile: {
      id: "local-student",
      name: "",
      rollNo: "",
      collegeEmail: "",
      labGroup: null,
      shareOptIn: false,
      isClassRep: false,
      disclaimerAcceptedAt: null,
      consentAcceptedAt: null,
      onboardingCompleted: false,
    },
    baselines: [],
    records: [],
    overrides: [],
    disputes: [],
    ambiguousCourses: [],
    timetableDiscrepancies: [],
    reminders: [],
    connections: [
      {
        id: "demo-peer-1",
        peerName: "Ananya R (CCE)",
        peerEmail: "ananya.r@ch.students.amrita.edu",
        labGroup: "A",
        status: "pending_incoming",
      },
      {
        id: "demo-peer-2",
        peerName: "Karthik S (CCE)",
        peerEmail: "karthik.s@ch.students.amrita.edu",
        labGroup: "B",
        status: "accepted",
      },
    ],
    auditLog: [],
    theme: "light",
    themeVersion: 2,
    alertsEnabled: false,
  };
}

interface AppContextValue {
  state: PersistedAppState;
  hydrated: boolean;
  evaluations: CourseEvaluation[];
  lastSyncedAt: string | null;
  activeGroup: LabGroup;
  acceptDisclaimer: () => void;
  toggleTheme: () => void;
  setLabGroup: (group: LabGroup) => void;
  updateProfileFields: (patch: Partial<StudentProfile>) => void;
  completeOnboarding: (input: {
    labGroup: LabGroup;
    name: string;
    rollNo: string;
    baselines: AttendanceBaseline[];
    extraRecords?: AttendanceRecord[];
  }) => void;
  markClassStatus: (input: {
    date: string;
    periodNo: number;
    courseCode: string;
    status: ClassStatus;
  }) => void;
  saveMultipleRecords: (
    entries: Array<{ date: string; periodNo: number; courseCode: string; status: ClassStatus }>
  ) => void;
  applyPortalImport: (rows: PortalSnapshotRow[]) => ReconciliationResult;
  dismissDispute: (id: string) => void;
  resolveAmbiguousCourse: (
    courseCode: string,
    selectedSlots: Array<{ date: string; periodNo: number; portalStatus: "present" | "absent" }>
  ) => void;
  proposeOverride: (ov: Omit<ClassOverride, "id" | "status" | "proposedBy" | "createdAt">) => void;
  decideOverride: (id: string, decision: "approved" | "rejected") => void;
  toggleShareOptIn: (val: boolean) => void;
  requestConnection: (peerName: string, peerEmail: string, labGroup: LabGroup) => void;
  respondConnection: (id: string, accept: boolean) => void;
  setAlertsEnabled: (val: boolean) => void;
  pendingExtensionSync: { payload: string; count: number; syncedAt: number } | null;
  applyExtensionSync: (groupOverride?: LabGroup) => { matched: number; coursesCount: number };
  dismissExtensionSync: () => void;
  loadSampleStarterData: (group?: LabGroup) => void;
  logOut: () => Promise<void>;
  deleteMyAccount: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedAppState>(() => createDefaultState());
  const [hydrated, setHydrated] = useState(false);
  const [pendingExtensionSync, setPendingExtensionSync] = useState<{
    payload: string;
    count: number;
    syncedAt: number;
  } | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
        const upgradeTheme = (parsed.themeVersion ?? 1) < 2;
        setState((prev) => ({
          ...prev,
          ...parsed,
          theme: upgradeTheme ? "light" : (parsed.theme ?? prev.theme),
          themeVersion: 2,
          profile: { ...prev.profile, ...(parsed.profile ?? {}) },
        }));
      }
    } catch {
      // Ignore corrupt storage and fall back cleanly
    } finally {
      setHydrated(true);
    }

    // Listen for live data pushed from the amrita-sync Chrome/Edge extension
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const d = event.data as {
        source?: string;
        payload?: string;
        count?: number;
        syncedAt?: number;
      } | null;
      if (
        d?.source === "amrita-sync-extension" &&
        typeof d.payload === "string" &&
        isValidAmr1Payload(d.payload)
      ) {
        setPendingExtensionSync({
          payload: d.payload,
          count: Number(d.count ?? 0),
          syncedAt: Number(d.syncedAt ?? Date.now()),
        });
      }
    };
    window.addEventListener("message", onMessage);

    // Also hydrate from Supabase session when configured & signed in
    fetch("/api/student-state")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !data.authenticated) return;
        setState((prev) => ({
          ...prev,
          profile: data.profile
            ? {
                ...prev.profile,
                id: data.user?.id ?? prev.profile.id,
                name: data.profile.name ?? prev.profile.name,
                rollNo: data.profile.roll_no ?? prev.profile.rollNo,
                labGroup: data.profile.lab_group ?? prev.profile.labGroup,
                shareOptIn: Boolean(data.profile.share_opt_in),
                isClassRep: Boolean(data.profile.is_class_rep),
                disclaimerAcceptedAt: data.profile.disclaimer_accepted_at ?? prev.profile.disclaimerAcceptedAt,
                consentAcceptedAt: data.profile.consent_accepted_at ?? prev.profile.consentAcceptedAt,
                onboardingCompleted: Boolean(data.profile.lab_group),
              }
            : prev.profile,
          baselines: Array.isArray(data.baselines) && data.baselines.length > 0
            ? data.baselines.map((b: Record<string, unknown>) => ({
                courseCode: String(b.course_code),
                attended: Number(b.attended),
                conducted: Number(b.conducted),
                asOfDate: String(b.as_of_date),
                asOfPeriod: Number(b.as_of_period ?? 7),
                syncedAt: String(b.synced_at ?? new Date().toISOString()),
              }))
            : prev.baselines,
          records: Array.isArray(data.records) && data.records.length > 0
            ? data.records.map((r: Record<string, unknown>) => ({
                date: String(r.date),
                periodNo: Number(r.period_no),
                courseCode: String(r.course_code),
                status: r.status as ClassStatus,
                source: (r.source as AttendanceRecord["source"]) ?? "student",
                portalStatus: (r.portal_status as AttendanceRecord["portalStatus"]) ?? null,
                note: r.note ? String(r.note) : undefined,
                updatedAt: String(r.updated_at ?? new Date().toISOString()),
              }))
            : prev.records,
        }));
      })
      .catch(() => undefined);

    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage quota ignored
    }
    const root = document.documentElement;
    if (state.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    // Debounced background sync to Supabase when authenticated (no-op in Local Mode)
    const timer = setTimeout(() => {
      fetch("/api/student-state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          labGroup: state.profile.labGroup ?? "A",
          baselines: state.baselines,
          records: state.records,
          overrides: state.overrides,
          profile: {
            name: state.profile.name,
            rollNo: state.profile.rollNo,
            labGroup: state.profile.labGroup,
            shareOptIn: state.profile.shareOptIn,
            isClassRep: state.profile.isClassRep,
            disclaimerAcceptedAt: state.profile.disclaimerAcceptedAt,
            consentAcceptedAt: state.profile.consentAcceptedAt,
          },
        }),
      }).catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [state, hydrated]);

  const activeGroup: LabGroup = state.profile.labGroup ?? "A";

  const evaluations = useMemo(
    () => evaluateAllCourses(activeGroup, state.baselines, state.records, state.overrides),
    [activeGroup, state.baselines, state.records, state.overrides]
  );

  const lastSyncedAt = useMemo(() => {
    const timestamps = state.baselines
      .map((b) => b.syncedAt)
      .filter(Boolean)
      .sort()
      .reverse();
    return timestamps[0] ?? null;
  }, [state.baselines]);

  const value: AppContextValue = {
    state,
    hydrated,
    evaluations,
    lastSyncedAt,
    activeGroup,

    acceptDisclaimer() {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          disclaimerAcceptedAt: nowIso,
          consentAcceptedAt: prev.profile.consentAcceptedAt ?? nowIso,
        },
      }));
    },

    toggleTheme() {
      setState((prev) => ({
        ...prev,
        theme: prev.theme === "dark" ? "light" : "dark",
      }));
    },

    setLabGroup(group) {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, labGroup: group },
      }));
    },

    updateProfileFields(patch) {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
    },

    completeOnboarding({ labGroup, name, rollNo, baselines, extraRecords = [] }) {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          name: name.trim(),
          rollNo: rollNo.trim().toUpperCase(),
          labGroup,
          onboardingCompleted: true,
          consentAcceptedAt: prev.profile.consentAcceptedAt ?? nowIso,
          disclaimerAcceptedAt: prev.profile.disclaimerAcceptedAt ?? nowIso,
        },
        baselines,
        records: extraRecords.length > 0 ? extraRecords : prev.records,
      }));
    },

    markClassStatus({ date, periodNo, courseCode, status }) {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const filtered = prev.records.filter(
          (r) => !(r.date === date && r.periodNo === periodNo)
        );
        return {
          ...prev,
          records: [
            ...filtered,
            {
              date,
              periodNo,
              courseCode,
              status,
              source: "student",
              updatedAt: nowIso,
            },
          ],
        };
      });
    },

    saveMultipleRecords(entries) {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const map = new Map(prev.records.map((r) => [`${r.date}#${r.periodNo}`, r]));
        for (const e of entries) {
          map.set(`${e.date}#${e.periodNo}`, {
            date: e.date,
            periodNo: e.periodNo,
            courseCode: e.courseCode,
            status: e.status,
            source: "student",
            updatedAt: nowIso,
          });
        }
        return { ...prev, records: Array.from(map.values()) };
      });
    },

    applyPortalImport(rows) {
      const result = reconcilePortalSnapshot({
        group: activeGroup,
        previousBaselines: state.baselines,
        previousRecords: state.records,
        incomingRows: rows,
        overrides: state.overrides,
      });

      setState((prev) => ({
        ...prev,
        baselines: result.updatedBaselines,
        records: result.updatedRecords,
        disputes: result.disputes,
        ambiguousCourses: result.ambiguousCourses,
        timetableDiscrepancies: result.timetableDiscrepancies,
        reminders: result.reminders,
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            actor: prev.profile.name || "Student",
            action: "portal_sync",
            detail: `Synced ${rows.length} course row(s) from portal snapshot`,
            timestamp: new Date().toISOString(),
          },
          ...prev.auditLog,
        ],
      }));

      return result;
    },

    dismissDispute(id) {
      setState((prev) => ({
        ...prev,
        disputes: prev.disputes.filter((d) => d.id !== id),
      }));
    },

    resolveAmbiguousCourse(courseCode, selectedSlots) {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const map = new Map(prev.records.map((r) => [`${r.date}#${r.periodNo}`, r]));
        for (const s of selectedSlots) {
          map.set(`${s.date}#${s.periodNo}`, {
            date: s.date,
            periodNo: s.periodNo,
            courseCode,
            status: s.portalStatus === "present" ? "confirmed_present" : "confirmed_absent",
            source: "portal",
            portalStatus: s.portalStatus,
            updatedAt: nowIso,
          });
        }
        return {
          ...prev,
          records: Array.from(map.values()),
          ambiguousCourses: prev.ambiguousCourses.filter((a) => a.courseCode !== courseCode),
        };
      });
    },

    proposeOverride(ov) {
      const nowIso = new Date().toISOString();
      const autoApprove = state.profile.isClassRep;
      const item: ClassOverride = {
        ...ov,
        id: `ov-${Date.now()}`,
        status: autoApprove ? "approved" : "pending",
        proposedBy: state.profile.name || "Student",
        approvedBy: autoApprove ? state.profile.name || "Class Rep" : undefined,
        createdAt: nowIso,
      };
      setState((prev) => ({
        ...prev,
        overrides: [item, ...prev.overrides],
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            actor: prev.profile.name || "Student",
            action: `override_${item.action}`,
            detail: `${item.date} P${item.periodNo}: ${item.action} (${item.reason || "no reason"}) [${item.status}]`,
            timestamp: nowIso,
          },
          ...prev.auditLog,
        ],
      }));
    },

    decideOverride(id, decision) {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const target = prev.overrides.find((o) => o.id === id);
        return {
          ...prev,
          overrides: prev.overrides.map((o) =>
            o.id === id
              ? { ...o, status: decision, approvedBy: prev.profile.name || "Class Rep" }
              : o
          ),
          auditLog: [
            {
              id: `audit-${Date.now()}`,
              actor: prev.profile.name || "Class Rep",
              action: `override_${decision}`,
              detail: target
                ? `${target.date} P${target.periodNo} ${target.action} marked ${decision}`
                : `Override ${id} marked ${decision}`,
              timestamp: nowIso,
            },
            ...prev.auditLog,
          ],
        };
      });
    },

    toggleShareOptIn(val) {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, shareOptIn: val },
      }));
    },

    requestConnection(peerName, peerEmail, labGroup) {
      setState((prev) => ({
        ...prev,
        connections: [
          {
            id: `conn-${Date.now()}`,
            peerName: peerName.trim(),
            peerEmail: peerEmail.trim().toLowerCase(),
            labGroup,
            status: "pending_outgoing",
          },
          ...prev.connections,
        ],
      }));
    },

    respondConnection(id, accept) {
      setState((prev) => ({
        ...prev,
        connections: accept
          ? prev.connections.map((c) => (c.id === id ? { ...c, status: "accepted" } : c))
          : prev.connections.filter((c) => c.id !== id),
      }));
    },

    setAlertsEnabled(val) {
      setState((prev) => ({ ...prev, alertsEnabled: val }));
    },

    pendingExtensionSync,

    applyExtensionSync(groupOverride) {
      if (!pendingExtensionSync) return { matched: 0, coursesCount: 0 };
      const grp = groupOverride ?? activeGroup;
      const upto = toIstDateString();
      const slots: HistorySlot[] = [];
      for (
        let t = Date.parse("2026-11-18T12:00:00Z");
        t <= Date.parse(`${upto}T12:00:00Z`);
        t += 86400000
      ) {
        const date = new Date(t).toISOString().slice(0, 10);
        const sched = getDaySchedule(date, grp, state.overrides);
        for (const c of sched.classes) {
          if (!c.isCancelled && COURSE_MAP[c.courseCode]) {
            slots.push({ date, periodNo: c.periodNo, courseCode: c.courseCode });
          }
        }
      }
      const { marks, matched } = marksFromPortal(pendingExtensionSync.payload, slots);
      if (matched === 0) return { matched: 0, coursesCount: 0 };
      try {
        const existing = JSON.parse(localStorage.getItem("cce-history-marks") ?? "{}") as Record<
          string,
          unknown
        >;
        localStorage.setItem("cce-history-marks", JSON.stringify({ ...existing, ...marks }));
      } catch {
        // ignore
      }
      const rows = countsFromHistory(slots, marks);
      const result = reconcilePortalSnapshot({
        group: grp,
        previousBaselines: state.baselines,
        previousRecords: state.records,
        incomingRows: rows,
        overrides: state.overrides,
      });
      setState((prev) => ({
        ...prev,
        baselines: result.updatedBaselines,
        records: result.updatedRecords,
        disputes: result.disputes,
        ambiguousCourses: result.ambiguousCourses,
        timetableDiscrepancies: result.timetableDiscrepancies,
        reminders: result.reminders,
        profile: {
          ...prev.profile,
          labGroup: grp,
          onboardingCompleted: true,
        },
        auditLog: [
          {
            id: `audit-${Date.now()}`,
            actor: prev.profile.name || "Student",
            action: "extension_sync",
            detail: `Auto-imported ${matched} class marks across ${rows.length} courses from Amrita portal extension`,
            timestamp: new Date().toISOString(),
          },
          ...prev.auditLog,
        ],
      }));
      setPendingExtensionSync(null);
      return { matched, coursesCount: rows.length };
    },

    dismissExtensionSync() {
      setPendingExtensionSync(null);
    },

    loadSampleStarterData(group = "A") {
      const today = toIstDateString();
      const nowIso = new Date().toISOString();
      const sampleCounts: Record<string, [number, number]> = {
        "23CCE211": [14, 16],
        "23CCE212": [12, 16],
        "23CCE213": [10, 14], // 71.4% VERY RISKY
        "23CCE214": [16, 20], // 80.0% Safe (0 spare)
        "23CCE215": [13, 15],
        "23CCE284": [12, 12],
        "23CCE285": [12, 15],
        "23CCE286": [12, 12],
        "23LSE211": [9, 12], // 75.0% RISK
        "22ADM211": [3, 3],
        "23LAW300": [4, 4],
        "25IPT01": [8, 8],
      };
      const baselines: AttendanceBaseline[] = COURSES.map((c) => {
        const [att, cond] = sampleCounts[c.code] ?? [0, 0];
        return {
          courseCode: c.code,
          attended: att,
          conducted: cond,
          asOfDate: today,
          asOfPeriod: 0,
          syncedAt: nowIso,
        };
      });
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          labGroup: group,
          onboardingCompleted: true,
          disclaimerAcceptedAt: prev.profile.disclaimerAcceptedAt ?? nowIso,
          consentAcceptedAt: prev.profile.consentAcceptedAt ?? nowIso,
        },
        baselines,
        records: [],
      }));
    },

    async logOut() {
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch {
          // ignore
        }
      }
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          name: "",
          rollNo: "",
          collegeEmail: "",
          onboardingCompleted: false,
        },
        auditLog: [
          ...prev.auditLog,
          {
            id: `audit-${Date.now()}`,
            actor: "Student",
            action: "log_out",
            detail: "Signed out of active session",
            timestamp: new Date().toISOString(),
          },
        ],
      }));
    },

    async deleteMyAccount() {
      try {
        await fetch("/api/student-state", { method: "DELETE" });
      } catch {
        // ignore
      }
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch {
          // ignore
        }
      }
      localStorage.removeItem(STORAGE_KEY);
      setState(createDefaultState());
    },
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppStore() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppStore must be used within AppStoreProvider");
  return ctx;
}
