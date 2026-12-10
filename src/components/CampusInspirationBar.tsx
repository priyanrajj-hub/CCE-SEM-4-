"use client";

import { useState } from "react";
import { Compass, Quote, RefreshCw, Sparkles } from "lucide-react";

interface CampusQuote {
  text: string;
  author: string;
  tag: string;
}

const CAMPUS_QUOTES: CampusQuote[] = [
  {
    text: "Śraddhāvān Labhate Jñānam — True dedication and consistency unlock mastery.",
    author: "Amrita Vishwa Vidyapeetham Motto (Bhagavad Gita 4.39)",
    tag: "Amrita Ethos",
  },
  {
    text: "கற்க கசடறக் கற்பவை கற்றபின் நிற்க அதற்குத் தக — Learn deeply without flaw, and live up to what you learn.",
    author: "Thiruvalluvar · Thirukkural 391",
    tag: "Chennai · Tamil Heritage",
  },
  {
    text: "Dream is not that which you see while sleeping; it is something that does not let you sleep.",
    author: "Dr. A.P.J. Abdul Kalam",
    tag: "Aerospace & Systems Icon",
  },
  {
    text: "Information is the resolution of uncertainty — every single class attended sharpens the signal above the noise.",
    author: "Inspired by Claude Shannon · Communication Theory (23CCE214)",
    tag: "CCE Core",
  },
  {
    text: "An algorithm must be seen to be believed — show up, trace the edge cases, and keep your margin above 80%.",
    author: "Inspired by Donald Knuth & 23CCE211",
    tag: "Algorithms & Discipline",
  },
  {
    text: "Education is for life, not just for a living.",
    author: "Mata Amritanandamayi Devi (Amma)",
    tag: "Amrita Values",
  },
];

/**
 * Interactive Amrita Chennai & CCE inspiration deck — cycles student motivation quotes
 * and displays live Campus / Safe-Buffer flair without cluttering calculation data.
 */
export function CampusInspirationBar({
  safeCount,
  totalCount,
}: {
  safeCount: number;
  totalCount: number;
}) {
  const [idx, setIdx] = useState(() => {
    const day = new Date().getDate();
    return day % CAMPUS_QUOTES.length;
  });

  const quote = CAMPUS_QUOTES[idx] ?? CAMPUS_QUOTES[0];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-amber-500/25 bg-gradient-to-r from-[#a4123f]/10 via-[var(--bg-card)] to-sky-500/10 p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#a4123f] to-amber-500 text-white shadow">
            <Quote className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                <Compass className="h-3 w-3" />
                {quote.tag}
              </span>
              {totalCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  {safeCount}/{totalCount} courses ≥80% safe
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-medium leading-relaxed text-[var(--text-primary)]">
              &ldquo;{quote.text}&rdquo;
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              — {quote.author}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIdx((i) => (i + 1) % CAMPUS_QUOTES.length)}
          title="Next campus quote"
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[11px] font-bold text-[var(--text-primary)] transition hover:border-amber-500/50 active:scale-95"
        >
          <RefreshCw className="h-3.5 w-3.5 text-amber-500" />
          <span>Inspire</span>
        </button>
      </div>
    </div>
  );
}
