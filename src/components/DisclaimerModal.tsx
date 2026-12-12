"use client";

import { useState } from "react";
import { ShieldAlert, Cpu } from "lucide-react";
import { DISCLAIMER_TEXT } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";

export function DisclaimerModal() {
  const { state, hydrated, acceptDisclaimer } = useAppStore();
  const [consentChecked, setConsentChecked] = useState(true);

  if (!hydrated || state.profile.disclaimerAcceptedAt) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="disclaimer-title"
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-rose-500/30 bg-[var(--bg-card)] shadow-2xl">
        <div className="circuit-hero px-5 py-4 text-white">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-sky-300">
            <Cpu className="h-4 w-4" />
            <span>Amrita Chennai · II B.Tech CCE (ECE Dept)</span>
          </div>
          <h2 id="disclaimer-title" className="mt-1 text-lg font-bold">
            Unofficial Student Tool — Important Notice
          </h2>
        </div>

        <div className="space-y-4 p-5 text-sm leading-relaxed text-[var(--text-secondary)]">
          <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-900 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>{DISCLAIMER_TEXT}</p>
          </div>

          <ul className="list-disc space-y-1.5 pl-5 text-xs">
            <li>We never ask for or store your college portal password, and never scrape students.amrita.edu.</li>
            <li>Your name, roll number, and email are never sent to the AI model.</li>
            <li>You can export or delete all your data anytime from the Profile tab.</li>
          </ul>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="h-4 w-4 accent-[#a4123f]"
            />
            <span>I consent to local/account storage of my entered attendance & timetable group.</span>
          </label>

          <button
            type="button"
            disabled={!consentChecked}
            onClick={acceptDisclaimer}
            className="min-h-[48px] w-full rounded-xl bg-[#a4123f] px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#7d0d2f] disabled:cursor-not-allowed disabled:opacity-50"
          >
            I understand
          </button>
        </div>
      </div>
    </div>
  );
}
