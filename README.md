# Amrita Chennai II B.Tech CCE (Sem IV) — Attendance, Timetable & AI Assistant PWA

Unofficial mobile-first PWA for **II Year B.Tech Computer and Communication Engineering (Semester IV)**, **Department of Electronics and Communication Engineering (ECE)**, Amrita School of Engineering, Chennai Campus (AY 2026–27).

> **Disclaimer:** Unofficial student tool, not affiliated with or approved by Amrita Vishwa Vidyapeetham. Figures depend on what you enter and may lag behind faculty updates. Projections and AI answers can be wrong. The official portal and your faculty have the final record. College rules require at least **75%** in every course (B.Tech Regulations 2023, R.12); **80%** is this app's safety target.

## Walkthrough Video (With Narration & Captions)

- **Watch Live in App:** [https://cce-sem4-attendance-ai.vercel.app](https://cce-sem4-attendance-ai.vercel.app) (click **Guide Video** in header)
- **Download 1080p MP4 (Voice + Synced Captions):** [`public/videos/amrita-cce-sem4-walkthrough.mp4`](https://github.com/priyanrajj-hub/CCE-SEM-4-/raw/main/public/videos/amrita-cce-sem4-walkthrough.mp4)
- **Captions File (`.vtt`):** [`public/videos/amrita-cce-sem4-walkthrough.vtt`](https://github.com/priyanrajj-hub/CCE-SEM-4-/raw/main/public/videos/amrita-cce-sem4-walkthrough.vtt)

---

## Key Features Implemented

1. **Deterministic Attendance Engine (`src/lib/attendance/engine.ts`)**
   - Enforces **80% safety target** and **75% R.12 exam-eligibility floor** using exact integer comparisons (`5*attended >= 4*conducted`, `4*attended >= 3*conducted`) — never rounds `74.9%` up to `75%` or `79.9%` up to `80%`.
   - Displays **three figures per course**: **Confirmed** (portal only), **Expected** (with student self-marks), and **Worst Case** (all pending classes counted absent). Warnings and safe-skip counts use Worst Case.
   - Handles **0 of 0** as `"Not updated yet"` (never `NaN%`, `0%`, or `100%`).
   - Supports **R.12.3** (`medical_leave` & `other_leave` count as absent), **R.12.4** (20% authorised leave cap check), **R.12.5** (finalisation countdown 3 working days before CD90), **OD** (`pending approval`), and **cancelled** (neutral).
   - **Portal Sync & Lag Reconciliation**: replaces confirmed counts without double-counting, reconciles hour-wise marks, prompts on total-only ambiguity, detects portal vs timetable discrepancies, reminds on >3-day pending marks, and raises **"Check with faculty"** dispute cards with a copyable polite message.

2. **AY 2026–27 Sem IV Calendar & Timetable (`src/lib/timetable/schedule.ts`)**
   - Extracted directly from `docs/Academic Calendar - AY2026-27.pdf` and `docs/II CCE CLASS Time Table - 2026-27 (EVEN).pdf`.
   - Verified **90 instructional days (`CD01`–`CD90`)** from `18 Nov 2026` to `31 Mar 2027`, all 7 weekday holidays (`25 Dec`, `1 Jan`, `14 Jan`, `15 Jan`, `26 Jan`, `10 Mar`, `26 Mar`), Saturday `30 Jan 2027 (CD49)` following Friday timetable, and Group A vs Group B `23CCE285` ML Lab slots.
   - Reproduces Table 4.5 planned hours and safe skip budgets for all 12 courses.

3. **Cited AI Chatbot, Hybrid RAG & Output Guard (`src/lib/ai/`)**
   - Server-side Gemini function calling (`get_timetable`, `get_attendance`, `simulate_absence`, `get_safe_skips`, `get_calendar`, `search_docs`, `propose_attendance_update`).
   - **Zero PII sent to LLM** (no name, roll no, or email).
   - **Output Verification Guard**: checks every number and date in the model's reply against tool results and cited chunks; rejects and regenerates up to 2 times, falling back to raw verified tool output if ungrounded.
   - Replies `"I couldn't find that in the college documents."` when RAG confidence is below threshold.

4. **Amrita ECE/CCE/CSE Mobile-First PWA (`src/components/`)**
   - Five tabs: **Today**, **Attendance**, **Calendar**, **Chat**, **Profile**.
   - Light & Dark themes, offline service worker (`public/sw.js`), `.ics` timetable export, CSV attendance export, Class Rep override proposals with audit log, mutual-approval Classmates free-slot sharing (attendance strictly private), and Delete My Account.

---

## Local Setup

```bash
npm install
python scripts/extract_docs.py   # Extracts calendar-ay2026-27.json (90 CDs) & rag-chunks.json
npm run dev
```

Open `http://localhost:3000`. The app works immediately in Local Privacy Mode without any external API keys.

### Optional Cloud & Live Gemini Setup (`.env.local`)

Copy `.env.example` to `.env.local` and configure:
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY` (server-side only)

Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor, then seed reference data & pgvector chunks:

```bash
npx tsx scripts/seed-supabase.ts
```

---

## Verification & Tests

```bash
npm run typecheck   # TypeScript strict check
npm test            # Vitest unit, reconciliation, RLS & 52-question AI eval suite
npm run build       # Production Next.js build
npm run test:e2e    # Playwright mobile-viewport end-to-end tests
```
