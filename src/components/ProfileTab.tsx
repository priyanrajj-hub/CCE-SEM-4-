"use client";

import { useState } from "react";
import {
  Download,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { verifyCollegeEmailFormat } from "@/lib/auth/email-check";
import { CampusPhoto } from "@/components/CampusPhoto";
import { toIstDateString } from "@/lib/seed/cce-sem4";
import { maskEmail, maskName, maskRollNo } from "@/lib/security";
import { useAppStore } from "@/lib/store/app-store";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";
import { createBrowserSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  generateAttendanceCsv,
  generateTimetableIcs,
  getFreePeriodsForDate,
} from "@/lib/timetable/schedule";
import type { LabGroup } from "@/lib/types";

export function ProfileTab({ onReopenOnboarding }: { onReopenOnboarding: () => void }) {
  const {
    state,
    activeGroup,
    evaluations,
    toggleTheme,
    setLabGroup,
    updateProfileFields,
    toggleShareOptIn,
    requestConnection,
    respondConnection,
    logOut,
    deleteMyAccount,
  } = useAppStore();

  const [email, setEmail] = useState(state.profile.collegeEmail ?? "");
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [peerName, setPeerName] = useState("");
  const [peerEmail, setPeerEmail] = useState("");
  const [peerGroup, setPeerGroup] = useState<LabGroup>("A");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [revealPii, setRevealPii] = useState(false);

  const supabaseEnabled = isSupabaseConfigured();
  const todayIso = toIstDateString();

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    const check = verifyCollegeEmailFormat(email);
    if (!check.valid) {
      setAuthMsg(check.reason ?? "Please use your Amrita college email.");
      return;
    }
    updateProfileFields({
      collegeEmail: check.normalizedEmail,
      ...(check.inferredRollHint && !state.profile.rollNo
        ? { rollNo: check.inferredRollHint }
        : {}),
    });
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setAuthMsg(
        `Connected ${check.inferredCampus} email (${check.normalizedEmail}) locally — attendance stays private to this account. Add Supabase keys to sync across devices.`
      );
      return;
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: check.normalizedEmail,
      options: { emailRedirectTo: window.location.origin },
    });
    setAuthMsg(error ? error.message : `Magic sign-in link sent to ${check.normalizedEmail}! Check your Amrita inbox.`);
  }

  function handleExportAllJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cce-sem4-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportCsv() {
    const csv = generateAttendanceCsv(evaluations);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cce-sem4-attendance-group-${activeGroup}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportIcs() {
    const ics = generateTimetableIcs(activeGroup, state.overrides);
    const blob = new Blob([ics], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cce-sem4-group-${activeGroup}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Profile & Preferences */}
      <div className="card-3d space-y-4 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CampusPhoto
              src={AMRITA_MEDIA.embeddedHub.src}
              fallback={AMRITA_MEDIA.embeddedHub.fallback}
              alt="Amrita ECE/CCE Hub"
              className="h-11 w-14 rounded-2xl border border-[#a4123f]/30 object-cover shadow-sm"
            />
            <div>
              <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                {state.profile.name
                  ? revealPii
                    ? state.profile.name
                    : maskName(state.profile.name)
                  : "CCE Sem IV Student"}
              </h2>
              <p className="font-mono text-xs text-[var(--text-secondary)]">
                {state.profile.rollNo
                  ? revealPii
                    ? state.profile.rollNo
                    : maskRollNo(state.profile.rollNo)
                  : "Local Privacy Profile"}{" "}
                · Lab Group {activeGroup}
                {state.profile.collegeEmail && (
                  <> · {revealPii ? state.profile.collegeEmail : maskEmail(state.profile.collegeEmail)}</>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRevealPii((v) => !v)}
              aria-label={revealPii ? "Hide personal details" : "Reveal personal details"}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-bold text-[var(--text-primary)]"
            >
              {revealPii ? <EyeOff className="h-4 w-4 text-amber-500" /> : <Eye className="h-4 w-4 text-sky-500" />}
              <span>{revealPii ? "Mask" : "Reveal"}</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-bold text-[var(--text-primary)]"
            >
              {state.theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              <span>{state.theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
            </button>
            <button
              type="button"
              onClick={onReopenOnboarding}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#a4123f] px-3 py-2 text-xs font-bold text-white"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Edit Baselines</span>
            </button>
            <button
              type="button"
              onClick={() => void logOut()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] hover:border-rose-500/40"
            >
              <LogOut className="h-4 w-4 text-[#a4123f]" />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">Switch ML Lab Group:</span>
          {(["A", "B"] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setLabGroup(g)}
              className={`min-h-[40px] rounded-xl px-4 font-mono font-bold ${
                activeGroup === g
                  ? "bg-[#a4123f] text-white"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
              }`}
            >
              Group {g}
            </button>
          ))}
        </div>
      </div>

      {/* College Email Auth */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <Mail className="h-4 w-4 text-sky-500" />
          <span>College Email Sign-In ({supabaseEnabled ? "Supabase Active" : "Local Mode"})</span>
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          Sign in with your Amrita college email (no portal password ever asked or stored).
        </p>
        <form onSubmit={handleMagicLink} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@ch.students.amrita.edu"
            className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-base text-[var(--text-primary)] sm:text-xs"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-sky-600 px-4 text-xs font-bold text-white"
          >
            Send Sign-In Link
          </button>
        </form>
        {authMsg && <p className="text-xs font-medium text-sky-600 dark:text-sky-400">{authMsg}</p>}
      </div>

      {/* Classmates (Mutual approval, shares group & free periods ONLY) */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Users className="h-4 w-4 text-emerald-500" />
              Classmates (Free-Slot Sharing)
            </h3>
            <p className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
              <Lock className="h-3 w-3" />
              Shares timetable group &amp; free periods ONLY. Your attendance is private and never visible.
            </p>
          </div>
          <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--bg-elevated)] px-3 text-xs font-semibold">
            <input
              type="checkbox"
              checked={state.profile.shareOptIn}
              onChange={(e) => toggleShareOptIn(e.target.checked)}
              className="accent-[#a4123f]"
            />
            <span>Opt-in to share group</span>
          </label>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!peerName.trim() || !peerEmail.trim()) return;
            requestConnection(peerName, peerEmail, peerGroup);
            setPeerName("");
            setPeerEmail("");
          }}
          className="grid gap-2 sm:grid-cols-4"
        >
          <input
            type="text"
            value={peerName}
            onChange={(e) => setPeerName(e.target.value)}
            placeholder="Classmate name"
            className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs"
          />
          <input
            type="email"
            value={peerEmail}
            onChange={(e) => setPeerEmail(e.target.value)}
            placeholder="peer@ch.students.amrita.edu"
            className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs"
          />
          <select
            value={peerGroup}
            onChange={(e) => setPeerGroup(e.target.value as LabGroup)}
            className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-xs"
          >
            <option value="A">Group A</option>
            <option value="B">Group B</option>
          </select>
          <button
            type="submit"
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#a4123f] px-3 text-xs font-bold text-white"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Connect</span>
          </button>
        </form>

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
          <span className="font-bold text-emerald-700 dark:text-emerald-300">Classmate View Preview: </span>
          <span className="font-mono font-semibold text-[var(--text-primary)]">
            {maskName(state.profile.name || "CCE Student")} · Group {activeGroup}
          </span>{" "}
          (Roll No, Email &amp; Attendance hidden)
        </div>

        <div className="space-y-2">
          {state.connections.map((c) => {
            const peerFree =
              c.status === "accepted" && state.profile.shareOptIn
                ? getFreePeriodsForDate(todayIso, c.labGroup, state.overrides)
                : [];
            return (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
              >
                <div>
                  <div className="font-bold text-[var(--text-primary)]">
                    {maskName(c.peerName)}{" "}
                    <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400">
                      (Group {c.labGroup})
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {c.status === "accepted"
                      ? state.profile.shareOptIn
                        ? `Free today (${todayIso}): ${
                            peerFree.length > 0
                              ? peerFree.map((f) => f.label).join(", ")
                              : "None / Holiday"
                          }`
                        : "Enable opt-in above to compare free periods"
                      : c.status === "pending_incoming"
                      ? "Incoming connection request"
                      : "Waiting for mutual approval"}
                  </div>
                </div>
                {c.status === "pending_incoming" && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => respondConnection(c.id, true)}
                      className="min-h-[36px] rounded-lg bg-emerald-600 px-3 font-bold text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => respondConnection(c.id, false)}
                      className="min-h-[36px] rounded-lg bg-red-600 px-3 font-bold text-white"
                    >
                      Decline
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Data Export & Delete My Account */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-sm">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">
          Data Portability &amp; Account Deletion
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold"
          >
            <Download className="h-4 w-4" /> Export Attendance CSV
          </button>
          <button
            type="button"
            onClick={handleExportIcs}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold"
          >
            <Download className="h-4 w-4" /> Export Timetable .ics
          </button>
          <button
            type="button"
            onClick={handleExportAllJson}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold"
          >
            <Download className="h-4 w-4" /> Export Full JSON
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-3">
          <button
            type="button"
            onClick={() => void logOut()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-bold text-[var(--text-primary)] hover:border-[#a4123f]/40"
          >
            <LogOut className="h-4 w-4 text-[#a4123f]" /> Log Out (Switch Student)
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 text-xs font-bold text-red-600 dark:text-red-300"
            >
              <Trash2 className="h-4 w-4" /> Delete My Account &amp; Clear Data
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-red-500/10 p-3 text-xs">
              <span className="font-bold text-red-600 dark:text-red-300">
                Permanently erase all local baselines, marks, and sign out?
              </span>
              <button
                type="button"
                onClick={async () => {
                  await deleteMyAccount();
                  setConfirmDelete(false);
                }}
                className="min-h-[40px] rounded-lg bg-red-600 px-3 font-bold text-white"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 font-semibold"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
