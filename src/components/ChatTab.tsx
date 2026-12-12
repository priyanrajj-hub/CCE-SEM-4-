"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Bot, CheckCircle2, Send, ShieldAlert, Trash2 } from "lucide-react";
import { CampusPhoto } from "@/components/CampusPhoto";
import { CircuitOrb3D } from "@/components/ui3d/CircuitOrb3D";
import { Tilt3DCard } from "@/components/ui3d/Tilt3DCard";
import type { ChatResponsePayload } from "@/lib/ai/chat-orchestrator";
import { AMRITA_MEDIA } from "@/lib/ui/amrita-media";
import { DISCLAIMER_TEXT } from "@/lib/seed/cce-sem4";
import { useAppStore } from "@/lib/store/app-store";
import type { ClassStatus } from "@/lib/types";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  payload?: ChatResponsePayload;
  savedProposal?: boolean;
}

const SUGGESTED_PROMPTS = [
  "Can I skip Friday?",
  "Which subjects are very risky?",
  "How many classes to reach 80%?",
  "What is my timetable tomorrow?",
  "What are the R.12 attendance rules?",
];

export function ChatTab() {
  const { state, activeGroup, saveMultipleRecords } = useAppStore();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  async function sendQuestion(question: string) {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          state: {
            labGroup: activeGroup,
            baselines: state.baselines,
            records: state.records,
            overrides: state.overrides,
          },
        }),
      });
      const data = (await res.json()) as ChatResponsePayload & { error?: string };
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: data.error ?? "Unable to process chat request right now.",
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: data.answer,
            payload: data,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: "Network error reaching assistant API.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleConfirmProposal(msgId: string, entries: NonNullable<ChatResponsePayload["proposedEntries"]>) {
    saveMultipleRecords(
      entries.map((e) => ({
        date: e.date,
        periodNo: e.periodNo,
        courseCode: e.courseCode,
        status: e.status as ClassStatus,
      }))
    );
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, savedProposal: true } : m))
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Persistent Chat Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p>{DISCLAIMER_TEXT}</p>
      </div>

      {/* Suggested prompts (horizontal swipeable strip on mobile) */}
      <div className="flex items-center justify-between gap-2">
        <div className="no-scrollbar flex flex-1 gap-2 overflow-x-auto pb-1 sm:flex-wrap">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => sendQuestion(prompt)}
              className="min-h-[40px] shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] shadow-sm transition hover:border-[#a4123f] active:scale-95"
            >
              {prompt}
            </button>
          ))}
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            aria-label="Clear chat"
            title="Clear chat"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        )}
      </div>

      {/* Chat Transcript */}
      <div
        ref={scrollRef}
        className="card-3d h-[calc(100dvh-23rem)] min-h-[260px] max-h-[540px] space-y-3 overflow-y-auto overscroll-contain rounded-2xl p-3.5 sm:rounded-3xl sm:p-4"
      >
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center py-6 text-center text-xs text-[var(--text-secondary)]">
            <Tilt3DCard intensity={4} className="mb-4 overflow-hidden rounded-2xl border border-[var(--border-subtle)] shadow-md">
              <div className="flex w-80 max-w-full items-center gap-3 bg-[var(--bg-elevated)] p-3 text-left">
                <CampusPhoto
                  src={AMRITA_MEDIA.aiStudentsLab.src}
                  fallback={AMRITA_MEDIA.aiStudentsLab.fallback}
                  alt={AMRITA_MEDIA.aiStudentsLab.alt}
                  className="h-20 w-24 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-[10px] font-bold uppercase text-[#a4123f] dark:text-sky-400">
                    Amrita CCE RAG Engine
                  </span>
                  <div className="font-display text-sm font-extrabold text-[var(--text-primary)]">
                    Grounded Copilot
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    47 PDF chunks · Tested TypeScript math
                  </div>
                </div>
                <CircuitOrb3D size={40} className="sr-only" />
              </div>
            </Tilt3DCard>
            <Bot className="sr-only" />
            <p className="font-semibold text-[var(--text-primary)]">
              Ask about attendance, skips, timetables, syllabus, or R.12 rules
            </p>
            <p className="mt-1 max-w-md">
              All numbers come from tested functions, never LLM guesses. Every document claim cites
              its PDF file and page number.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-xs leading-relaxed sm:max-w-[80%] sm:text-sm ${
                m.role === "user"
                  ? "bg-[#a4123f] text-white"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              }`}
            >
              {m.text}
            </div>

            {m.payload && (
              <div className="mt-1.5 flex max-w-[92%] flex-wrap items-center gap-1.5 text-[11px]">
                {m.payload.citations.map((c, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-sky-700 dark:text-sky-300"
                  >
                    <BookOpen className="h-3 w-3" />
                    {c.file} · p.{c.page}
                  </span>
                ))}
                {m.payload.usedNumbers.length > 0 && (
                  <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                    Numbers used: {m.payload.usedNumbers.slice(0, 6).join(", ")}
                  </span>
                )}
              </div>
            )}

            {m.payload?.proposedEntries && m.payload.proposedEntries.length > 0 && (
              <div className="mt-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                <div className="font-bold text-[var(--text-primary)]">
                  Proposed Attendance Update (unsaved preview):
                </div>
                {m.payload.proposedEntries.map((e, i) => (
                  <div key={i} className="font-mono text-[11px]">
                    {e.date} P{e.periodNo} {e.courseCode} → {e.status}
                  </div>
                ))}
                {m.savedProposal ? (
                  <div className="mt-2 inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Saved!</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConfirmProposal(m.id, m.payload!.proposedEntries!)}
                    className="mt-2 min-h-[40px] rounded-xl bg-emerald-600 px-3 py-1.5 font-bold text-white"
                  >
                    Confirm &amp; Save
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="text-xs font-mono text-[var(--text-secondary)]">
            Running verified tools &amp; document retrieval...
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion(input);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask e.g. 'I am absent on Friday' or '23CCE214 textbook'..."
          className="min-h-[48px] min-w-0 flex-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 text-base text-[var(--text-primary)] sm:px-4 sm:text-sm"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex min-h-[48px] min-w-[52px] items-center justify-center rounded-2xl bg-[#a4123f] px-4 text-white transition hover:bg-[#7d0d2f] disabled:opacity-50"
          aria-label="Send message"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
