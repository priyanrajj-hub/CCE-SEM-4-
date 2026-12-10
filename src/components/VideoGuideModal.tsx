"use client";

import { useRef, useState } from "react";
import { Download, PlayCircle, X } from "lucide-react";

const CHAPTERS = [
  { label: "01 · Setup & Group A/B", time: 0 },
  { label: "02 · Amrita Ctrl+A Import", time: 8 },
  { label: "03 · Today & Over-Day View", time: 18 },
  { label: "04 · Attendance & What-If", time: 24 },
  { label: "05 · Calendar & Exams", time: 31 },
  { label: "06 · Cited AI Assistant", time: 36 },
  { label: "07 · Privacy Mask & Log Out", time: 42 },
];

export function VideoGuideModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeChapter, setActiveChapter] = useState(0);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-4xl overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <PlayCircle className="h-5 w-5 text-[#a4123f]" />
            <div>
              <h2 className="font-display text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                Complete Walkthrough Video — Amrita CCE Sem IV
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Group &amp; Email setup → Portal Ctrl+A / Ctrl+C import → All features &amp; Log Out
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/videos/amrita-cce-sem4-walkthrough.webm"
              download="amrita-cce-sem4-walkthrough.webm"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-bold text-[var(--text-primary)]"
            >
              <Download className="h-3.5 w-3.5 text-[#a4123f]" />
              <span className="hidden sm:inline">Download Video</span>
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
            src="/videos/amrita-cce-sem4-walkthrough.webm"
            controls
            autoPlay
            playsInline
            className="aspect-video w-full"
          />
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
