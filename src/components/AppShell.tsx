"use client";

import { useEffect, useState } from "react";
import {
  BarChart3,
  Bot,
  CalendarDays,
  Clock,
  Cloud,
  Cpu,
  LogOut,
  Moon,
  PlayCircle,
  Sun,
  User,
  WifiOff,
} from "lucide-react";
import { AttendanceTab } from "@/components/AttendanceTab";
import { CalendarTab } from "@/components/CalendarTab";
import { CampusPhoto } from "@/components/CampusPhoto";
import { ChatTab } from "@/components/ChatTab";
import { DisclaimerModal } from "@/components/DisclaimerModal";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { ProfileTab } from "@/components/ProfileTab";
import { TodayTab } from "@/components/TodayTab";
import { VideoGuideModal } from "@/components/VideoGuideModal";
import { DEPARTMENT_METADATA, DISCLAIMER_TEXT } from "@/lib/seed/cce-sem4";
import { maskEmail } from "@/lib/security";
import { useAppStore } from "@/lib/store/app-store";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";

type TabKey = "today" | "attendance" | "calendar" | "chat" | "profile";

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "today", label: "Today", icon: Clock },
  { key: "attendance", label: "Attendance", icon: BarChart3 },
  { key: "calendar", label: "Calendar", icon: CalendarDays },
  { key: "chat", label: "Chat", icon: Bot },
  { key: "profile", label: "Profile", icon: User },
];

export function AppShell() {
  const {
    state,
    hydrated,
    evaluations,
    activeGroup,
    lastSyncedAt,
    pendingExtensionSync,
    applyExtensionSync,
    dismissExtensionSync,
    toggleTheme,
    logOut,
  } = useAppStore();
  const [activeTab, setActiveTab] = useState<TabKey>("today");
  const [editingOnboarding, setEditingOnboarding] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [dismissedEmailNudge, setDismissedEmailNudge] = useState(false);
  const cloudEnabled = isSupabaseConfigured();

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    const updateOnline = () => setIsOffline(!navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  const veryRiskyCount = evaluations.filter((e) => e.riskLevel === "very_risky").length;
  const riskCount = evaluations.filter((e) => e.riskLevel === "risk").length;

  const showOnboarding =
    hydrated && (!state.profile.onboardingCompleted || editingOnboarding);

  return (
    <div className="depth-stage min-h-screen pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-10">
      <DisclaimerModal />
      <VideoGuideModal open={videoOpen} onClose={() => setVideoOpen(false)} />

      {/* Top Amrita ECE / CCE Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-card)]/90 pt-[env(safe-area-inset-top)] shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
            <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-[#a4123f]/30 bg-white shadow-sm sm:h-10 sm:w-10">
              <CampusPhoto
                src={AMRITA_MEDIA.campusCourtyard.src}
                fallback={AMRITA_MEDIA.campusCourtyard.fallback}
                alt="Amrita Chennai Campus"
                className="h-full w-full object-cover"
              />
              <Cpu className="sr-only" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="truncate font-display text-sm font-extrabold tracking-tight text-[var(--text-primary)] sm:text-base">
                  Amrita CCE Sem IV
                </span>
                <span className="whitespace-nowrap rounded-md bg-[#a4123f]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#a4123f] dark:text-rose-300">
                  <span className="hidden sm:inline">Chennai · AB-005 · </span>Grp {activeGroup}
                </span>
              </div>
              <p className="hidden text-[11px] text-[var(--text-secondary)] sm:block">
                {DEPARTMENT_METADATA.institution} · {DEPARTMENT_METADATA.department}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!showOnboarding && (
              <button
                type="button"
                onClick={() => setActiveTab("profile")}
                className="hidden items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:inline-flex"
                title="Storage & College Email Sign-In"
              >
                <Cloud className="h-3 w-3 text-sky-500" />
                <span>
                  {state.profile.collegeEmail
                    ? maskEmail(state.profile.collegeEmail).split("@")[0]
                    : cloudEnabled
                    ? "Connect Email"
                    : "Local Mode"}
                </span>
                <span>·</span>
                <span>
                  {lastSyncedAt
                    ? `Synced ${new Date(lastSyncedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                    : "Not synced"}
                </span>
              </button>
            )}
            {isOffline && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </span>
            )}
            {!showOnboarding && veryRiskyCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("attendance")}
                className="whitespace-nowrap rounded-full bg-rose-900 px-2 py-1 text-[10px] font-extrabold text-rose-50 sm:px-2.5 sm:text-[11px]"
              >
                {veryRiskyCount} <span className="hidden xs:inline">VERY </span>RISKY
              </button>
            )}
            {!showOnboarding && riskCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("attendance")}
                className="hidden rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] font-bold text-red-700 dark:text-red-300 sm:inline-flex"
              >
                {riskCount} RISK
              </button>
            )}
            <button
              type="button"
              onClick={() => setVideoOpen(true)}
              aria-label="Watch How-To Walkthrough Video"
              className="inline-flex h-10 min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] hover:border-[#a4123f]/50"
            >
              <PlayCircle className="h-4 w-4 text-[#a4123f]" />
              <span className="hidden sm:inline">Guide Video</span>
            </button>
            {!showOnboarding && (
              <button
                type="button"
                onClick={() => void logOut()}
                aria-label="Log Out"
                title="Log Out & Switch Student"
                className="hidden h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-bold text-[var(--text-primary)] hover:border-red-500/40 sm:inline-flex"
              >
                <LogOut className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <span className="hidden md:inline">Log Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            >
              {state.theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Desktop Tab Bar */}
        {!showOnboarding && (
          <nav
            aria-label="Primary navigation"
            className="mx-auto hidden max-w-6xl gap-1 px-4 pb-2 sm:flex"
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                    active
                      ? "btn-3d bg-[#a4123f] text-white"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4 sm:py-5">
        {!hydrated ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">
            Loading CCE Sem IV workspace...
          </div>
        ) : showOnboarding ? (
          <OnboardingWizard onDone={() => setEditingOnboarding(false)} />
        ) : (
          <>
            {pendingExtensionSync && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs shadow-sm">
                <div>
                  <strong className="text-emerald-800 dark:text-emerald-300">
                    Amrita Sync Extension ready: {pendingExtensionSync.count} portal class marks read
                  </strong>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Tap Apply to reconcile your attendance up to today for Group {activeGroup}.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => applyExtensionSync()}
                    className="min-h-[40px] rounded-xl bg-emerald-600 px-3.5 py-1.5 font-bold text-white"
                  >
                    Apply &amp; Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={dismissExtensionSync}
                    className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 font-semibold"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
            {!state.profile.collegeEmail && activeTab !== "profile" && !dismissedEmailNudge && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs">
                <span className="min-w-0 flex-1 text-[var(--text-primary)]">
                  Connect your <strong>@ch.students.amrita.edu</strong> email to link and sync only
                  your own class attendance data.
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab("profile")}
                    className="min-h-[36px] rounded-xl bg-sky-600 px-3 py-1 font-bold text-white"
                  >
                    Connect Email
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedEmailNudge(true)}
                    aria-label="Dismiss email reminder"
                    className="min-h-[36px] rounded-xl px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-card)]"
                  >
                    Later
                  </button>
                </div>
              </div>
            )}
            {activeTab === "today" && <TodayTab />}
            {activeTab === "attendance" && <AttendanceTab />}
            {activeTab === "calendar" && <CalendarTab />}
            {activeTab === "chat" && <ChatTab />}
            {activeTab === "profile" && (
              <ProfileTab onReopenOnboarding={() => setEditingOnboarding(true)} />
            )}
          </>
        )}
      </main>

      {/* Dashboard Footer Disclaimer */}
      <footer className="mx-auto max-w-6xl px-4 pb-6 pt-2 text-center text-[11px] leading-relaxed text-[var(--text-secondary)]">
        <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/80 px-4 py-3">
          {DISCLAIMER_TEXT}
        </p>
        <p className="mt-2 font-mono text-[10px]">
          Class Advisor: {DEPARTMENT_METADATA.classAdvisor} · Mentors:{" "}
          {DEPARTMENT_METADATA.mentors.join(", ")} · Chair: {DEPARTMENT_METADATA.classCommitteeChair}
        </p>
      </footer>

      {/* Mobile Bottom Navigation Bar */}
      {!showOnboarding && (
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-card)]/95 px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_-8px_rgba(0,0,0,0.12)] backdrop-blur-xl sm:hidden"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            const alertCount = t.key === "attendance" ? veryRiskyCount + riskCount : 0;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition active:scale-95 ${
                  active
                    ? "bg-[#a4123f]/10 text-[#a4123f] dark:bg-amber-400/10 dark:text-amber-400"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {alertCount > 0 && (
                    <span
                      className={`absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-extrabold text-white ${
                        veryRiskyCount > 0 ? "bg-rose-700" : "bg-red-600"
                      }`}
                    >
                      {alertCount}
                    </span>
                  )}
                </div>
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
