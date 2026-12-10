-- Phase 1 & 2: CCE Sem 4 Attendance + Timetable + AI Assistant Schema
-- Timezone convention: Asia/Kolkata dates stored as DATE, timestamps as TIMESTAMPTZ

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Profiles (College email sign-in via Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  roll_no TEXT NOT NULL DEFAULT '',
  lab_group TEXT CHECK (lab_group IN ('A', 'B')) DEFAULT NULL,
  share_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  is_class_rep BOOLEAN NOT NULL DEFAULT FALSE,
  consent_accepted_at TIMESTAMPTZ,
  disclaimer_accepted_at TIMESTAMPTZ,
  push_subscription JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Courses (Reference seed table)
CREATE TABLE IF NOT EXISTS public.courses (
  code TEXT PRIMARY KEY,
  short_code TEXT NOT NULL,
  title TEXT NOT NULL,
  faculty TEXT NOT NULL,
  ltp TEXT NOT NULL,
  credits NUMERIC(3,1),
  room TEXT NOT NULL DEFAULT 'AB-005',
  is_pass_fail BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Periods
CREATE TABLE IF NOT EXISTS public.periods (
  period_no INT PRIMARY KEY,
  label TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_break BOOLEAN NOT NULL DEFAULT FALSE,
  is_remedial BOOLEAN NOT NULL DEFAULT FALSE
);

-- 4. Weekly Timetable Slots
CREATE TABLE IF NOT EXISTS public.timetable_slots (
  id SERIAL PRIMARY KEY,
  weekday TEXT NOT NULL CHECK (weekday IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri')),
  period_no INT NOT NULL REFERENCES public.periods(period_no) ON DELETE CASCADE,
  course_code TEXT NOT NULL REFERENCES public.courses(code) ON DELETE CASCADE,
  lab_group TEXT CHECK (lab_group IN ('A', 'B')) DEFAULT NULL,
  room_override TEXT,
  UNIQUE (weekday, period_no, lab_group)
);

-- 5. Academic Calendar Days (90 CDs + holidays + exams)
CREATE TABLE IF NOT EXISTS public.calendar_days (
  date DATE PRIMARY KEY,
  weekday TEXT NOT NULL CHECK (weekday IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')),
  cd_code TEXT,
  day_type TEXT NOT NULL CHECK (day_type IN ('instructional', 'holiday', 'midterm_exam', 'practical_exam', 'endsem_exam', 'non_instructional')),
  follows_weekday TEXT CHECK (follows_weekday IN ('Mon', 'Tue', 'Wed', 'Thu', 'Fri')) DEFAULT NULL,
  note TEXT NOT NULL DEFAULT ''
);

-- 6. Class Overrides (cancellations, extra classes, room changes, swaps)
CREATE TABLE IF NOT EXISTS public.class_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE NOT NULL REFERENCES public.calendar_days(date) ON DELETE CASCADE,
  period_no INT NOT NULL REFERENCES public.periods(period_no),
  action TEXT NOT NULL CHECK (action IN ('cancel', 'extra', 'room_change', 'swap')),
  course_code TEXT REFERENCES public.courses(code),
  lab_group TEXT CHECK (lab_group IN ('A', 'B')) DEFAULT NULL,
  room TEXT,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  proposed_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Attendance Baseline (Portal snapshot as of date + period)
CREATE TABLE IF NOT EXISTS public.attendance_baseline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_code TEXT NOT NULL REFERENCES public.courses(code) ON DELETE CASCADE,
  attended INT NOT NULL CHECK (attended >= 0),
  conducted INT NOT NULL CHECK (conducted >= 0),
  as_of_date DATE NOT NULL,
  as_of_period INT NOT NULL DEFAULT 7 CHECK (as_of_period BETWEEN 0 AND 8),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (attended <= conducted),
  UNIQUE (user_id, course_code)
);

-- 8. Attendance Records (Per-class state & lag reconciliation)
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  period_no INT NOT NULL CHECK (period_no BETWEEN 1 AND 8),
  course_code TEXT NOT NULL REFERENCES public.courses(code) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN (
    'confirmed_present',
    'confirmed_absent',
    'present',
    'absent',
    'od',
    'cancelled',
    'medical_leave',
    'other_leave',
    'unknown'
  )),
  source TEXT NOT NULL DEFAULT 'student' CHECK (source IN ('student', 'portal', 'override')),
  portal_status TEXT CHECK (portal_status IN ('present', 'absent', 'od', 'cancelled', NULL)),
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, date, period_no)
);

CREATE INDEX IF NOT EXISTS idx_attendance_records_user_date
  ON public.attendance_records (user_id, date);

-- 9. Classmates Mutual-Approval Connections
CREATE TABLE IF NOT EXISTS public.connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  addressee_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);

-- 10. RAG Documents and Chunks
CREATE TABLE IF NOT EXISTS public.documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name TEXT NOT NULL UNIQUE,
  version TEXT NOT NULL,
  semester TEXT NOT NULL DEFAULT 'Sem IV',
  total_pages INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chunks (
  id TEXT PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  page INT NOT NULL,
  version TEXT NOT NULL,
  semester TEXT NOT NULL DEFAULT 'Sem IV',
  section TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  fts TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  embedding VECTOR(768)
);

CREATE INDEX IF NOT EXISTS idx_chunks_fts ON public.chunks USING GIN (fts);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON public.chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 20);

-- 11. Audit Log (who changed what)
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_data JSONB,
  after_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =========================================================================
-- ROW LEVEL SECURITY (DENY BY DEFAULT ON EVERY TABLE)
-- =========================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_baseline ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- Profiles: strict owner-only access (classmate group sharing goes through safe RPC only)
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "profiles_delete_own" ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- Reference timetable/calendar/docs: read-only for authenticated users
CREATE POLICY "courses_read_auth" ON public.courses
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "periods_read_auth" ON public.periods
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "timetable_read_auth" ON public.timetable_slots
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "calendar_read_auth" ON public.calendar_days
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "documents_read_auth" ON public.documents
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "chunks_read_auth" ON public.chunks
  FOR SELECT USING (auth.role() = 'authenticated');

-- Class overrides: authenticated read approved or own; insert own; rep/admin update
CREATE POLICY "overrides_select" ON public.class_overrides
  FOR SELECT USING (auth.role() = 'authenticated' AND (status = 'approved' OR proposed_by = auth.uid()));
CREATE POLICY "overrides_insert_own" ON public.class_overrides
  FOR INSERT WITH CHECK (auth.uid() = proposed_by);
CREATE POLICY "overrides_update_rep" ON public.class_overrides
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_class_rep = TRUE)
  );

-- Attendance baseline: STRICT owner isolation (User B can NEVER read/write User A)
CREATE POLICY "baseline_select_own" ON public.attendance_baseline
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "baseline_insert_own" ON public.attendance_baseline
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "baseline_update_own" ON public.attendance_baseline
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "baseline_delete_own" ON public.attendance_baseline
  FOR DELETE USING (auth.uid() = user_id);

-- Attendance records: STRICT owner isolation (User B can NEVER read/write User A)
CREATE POLICY "records_select_own" ON public.attendance_records
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "records_insert_own" ON public.attendance_records
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "records_update_own" ON public.attendance_records
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "records_delete_own" ON public.attendance_records
  FOR DELETE USING (auth.uid() = user_id);

-- Connections: only requester or addressee can see; requester inserts; addressee updates status
CREATE POLICY "connections_select_party" ON public.connections
  FOR SELECT USING (auth.uid() = requester_id OR auth.uid() = addressee_id);
CREATE POLICY "connections_insert_requester" ON public.connections
  FOR INSERT WITH CHECK (auth.uid() = requester_id);
CREATE POLICY "connections_update_addressee" ON public.connections
  FOR UPDATE USING (auth.uid() = addressee_id);
CREATE POLICY "connections_delete_party" ON public.connections
  FOR DELETE USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

-- Audit log: actor sees own actions; class override audit entries readable by authenticated users
CREATE POLICY "audit_select_own_or_override" ON public.audit_log
  FOR SELECT USING (auth.uid() = actor_id OR entity_type = 'class_overrides');
CREATE POLICY "audit_insert_own" ON public.audit_log
  FOR INSERT WITH CHECK (auth.uid() = actor_id);

-- Safe RPC for classmate group sharing ONLY (masks name at DB layer; never exposes attendance, email, or roll_no)
CREATE OR REPLACE FUNCTION public.get_connected_classmates()
RETURNS TABLE (
  connection_id UUID,
  peer_id UUID,
  display_name TEXT,
  lab_group TEXT
)
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id AS connection_id,
    p.id AS peer_id,
    CASE
      WHEN p.name IS NULL OR btrim(p.name) = '' THEN 'Classmate'
      ELSE left(btrim(p.name), 1) || repeat('*', GREATEST(length(btrim(p.name)) - 1, 2))
    END AS display_name,
    p.lab_group
  FROM public.connections c
  JOIN public.profiles p
    ON p.id = CASE WHEN c.requester_id = auth.uid() THEN c.addressee_id ELSE c.requester_id END
  WHERE c.status = 'accepted'
    AND (c.requester_id = auth.uid() OR c.addressee_id = auth.uid())
    AND p.share_opt_in = TRUE
    AND EXISTS (
      SELECT 1 FROM public.profiles me WHERE me.id = auth.uid() AND me.share_opt_in = TRUE
    );
$$;

-- Hybrid search RPC (pgvector + full-text RRF)
CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_text TEXT,
  query_embedding VECTOR(768) DEFAULT NULL,
  match_count INT DEFAULT 6,
  min_score FLOAT DEFAULT 0.15
)
RETURNS TABLE (
  id TEXT,
  file_name TEXT,
  page INT,
  version TEXT,
  semester TEXT,
  section TEXT,
  content TEXT,
  score FLOAT
)
LANGUAGE SQL
STABLE
AS $$
  WITH fts_hits AS (
    SELECT
      c.id,
      ts_rank_cd(c.fts, plainto_tsquery('english', query_text)) AS fts_score
    FROM public.chunks c
    WHERE c.fts @@ plainto_tsquery('english', query_text)
    ORDER BY fts_score DESC
    LIMIT 20
  ),
  vec_hits AS (
    SELECT
      c.id,
      CASE
        WHEN query_embedding IS NOT NULL AND c.embedding IS NOT NULL
        THEN 1 - (c.embedding <=> query_embedding)
        ELSE 0
      END AS vec_score
    FROM public.chunks c
    WHERE query_embedding IS NOT NULL AND c.embedding IS NOT NULL
    ORDER BY c.embedding <=> query_embedding
    LIMIT 20
  ),
  combined AS (
    SELECT
      c.id,
      c.file_name,
      c.page,
      c.version,
      c.semester,
      c.section,
      c.content,
      (COALESCE(f.fts_score, 0) * 0.55 + COALESCE(v.vec_score, 0) * 0.45)::FLOAT AS score
    FROM public.chunks c
    LEFT JOIN fts_hits f ON f.id = c.id
    LEFT JOIN vec_hits v ON v.id = c.id
    WHERE f.id IS NOT NULL OR v.id IS NOT NULL
  )
  SELECT * FROM combined
  WHERE score >= min_score
  ORDER BY score DESC
  LIMIT match_count;
$$;
