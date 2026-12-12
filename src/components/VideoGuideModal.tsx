"use client";

import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, PlayCircle, Volume2, X } from "lucide-react";

const CHAPTERS = [
  { label: "01 · Setup & Group A/B", time: 0 },
  { label: "02 · Ctrl+A Portal Import", time: 26 },
  { label: "03 · Today & Over-Day", time: 52 },
  { label: "04 · Attendance & What-If", time: 63 },
  { label: "05 · Calendar & Exams", time: 81 },
  { label: "06 · Cited AI Chat", time: 91 },
  { label: "07 · Privacy & Log Out", time: 102 },
];

const GITHUB_VIDEO_URL =
  "https://github.com/priyanrajj-hub/CCE-SEM-4-/blob/main/public/videos/amrita-cce-sem4-walkthrough.mp4";

export function VideoGuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeChapter, setActiveChapter] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function jumpTo(index: number, seconds: number) {
    setActiveChapter(index);
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
      void videoRef.current.play();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How to use Amrita CCE Sem 4 Guide Video"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
    >
      <div className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl sm:rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <PlayCircle className="h-5 w-5 text-[#a4123f]" />
            <div>
              <h2 className="flex items-center gap-2 font-display text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                <span>Complete Walkthrough Video — Amrita CCE Sem IV</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Volume2 className="h-3 w-3" /> Voice + CC
                </span>
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Group &amp; Email setup → Portal Ctrl+A / Ctrl+C import → All features &amp; Log Out
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={GITHUB_VIDEO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-bold text-[var(--text-primary)]"
            >
              <ExternalLink className="h-3.5 w-3.5 text-sky-600" />
              <span className="hidden sm:inline">GitHub Video</span>
            </a>
            <a
              href="/videos/amrita-cce-sem4-walkthrough.mp4"
              download="amrita-cce-sem4-walkthrough.mp4"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#a4123f] px-3 text-xs font-bold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Download MP4</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close video guide"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="bg-slate-950">
          <video
            ref={videoRef}
            src="/videos/amrita-cce-sem4-walkthrough.mp4"
            controls
            autoPlay
            playsInline
            className="aspect-video w-full"
          >
            <track
              kind="captions"
              src="/videos/amrita-cce-sem4-walkthrough.vtt"
              srcLang="en"
              label="English Captions"
              default
            />
          </video>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          {CHAPTERS.map((ch, idx) => (
            <button
              key={ch.label}
              type="button"
              onClick={() => jumpTo(idx, ch.time)}
              className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition ${
                activeChapter === idx
                  ? "bg-[#a4123f] text-white"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
