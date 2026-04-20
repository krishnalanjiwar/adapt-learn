-- ═══════════════════════════════════════════════════════
-- STACKSCAN v3.0 — Supabase PostgreSQL Schema
-- Run this ONCE in the Supabase SQL Editor
-- ═══════════════════════════════════════════════════════

-- 1. EMPLOYEES
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  password_hash TEXT,
  name TEXT NOT NULL,
  department TEXT DEFAULT '',
  no_match_notified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. ROLES
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  department TEXT DEFAULT 'General',
  description TEXT DEFAULT '',
  tech_stack TEXT[] DEFAULT '{}',
  status TEXT DEFAULT 'active',
  headcount INTEGER DEFAULT 1,
  deadline TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. SCAN RESULTS (current + history via is_current flag)
CREATE TABLE IF NOT EXISTS scan_results (
  id SERIAL PRIMARY KEY,
  emp_id TEXT REFERENCES employees(id) ON DELETE CASCADE,
  languages TEXT[] DEFAULT '{}',
  frameworks_libraries TEXT[] DEFAULT '{}',
  databases TEXT[] DEFAULT '{}',
  cloud_devops TEXT[] DEFAULT '{}',
  tools_ides TEXT[] DEFAULT '{}',
  other_technologies TEXT[] DEFAULT '{}',
  file_name TEXT DEFAULT '',
  scanned_at TIMESTAMPTZ DEFAULT NOW(),
  is_current BOOLEAN DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_scan_results_emp ON scan_results(emp_id);
CREATE INDEX IF NOT EXISTS idx_scan_results_current ON scan_results(emp_id, is_current);

-- 4. HR NOTIFICATIONS
CREATE TABLE IF NOT EXISTS hr_notifications (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  emp_id TEXT REFERENCES employees(id) ON DELETE CASCADE,
  emp_name TEXT DEFAULT '',
  role_id TEXT,
  role_title TEXT,
  message TEXT DEFAULT '',
  read BOOLEAN DEFAULT false,
  archived BOOLEAN DEFAULT false,
  status TEXT DEFAULT 'pending',
  interview_date TIMESTAMPTZ,
  interview_note TEXT DEFAULT '',
  shortlisted BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_notif_emp ON hr_notifications(emp_id);

-- 5. EMPLOYEE NOTIFICATIONS
CREATE TABLE IF NOT EXISTS emp_notifications (
  id TEXT PRIMARY KEY,
  emp_id TEXT REFERENCES employees(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  role_title TEXT DEFAULT '',
  message TEXT DEFAULT '',
  interview_date TIMESTAMPTZ,
  read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emp_notif_emp ON emp_notifications(emp_id);

-- 6. APPLICATIONS (interview requests)
CREATE TABLE IF NOT EXISTS applications (
  id SERIAL PRIMARY KEY,
  emp_id TEXT REFERENCES employees(id) ON DELETE CASCADE,
  role_id TEXT REFERENCES roles(id) ON DELETE CASCADE,
  role_title TEXT DEFAULT '',
  status TEXT DEFAULT 'pending',
  interview_date TIMESTAMPTZ,
  note TEXT DEFAULT '',
  applied_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_applications_emp ON applications(emp_id);
CREATE INDEX IF NOT EXISTS idx_applications_role ON applications(role_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_unique ON applications(emp_id, role_id);

-- 7. ROLE REQUESTS
CREATE TABLE IF NOT EXISTS role_requests (
  id SERIAL PRIMARY KEY,
  emp_id TEXT REFERENCES employees(id) ON DELETE CASCADE,
  role_title TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. LEARNING PATHS
CREATE TABLE IF NOT EXISTS learning_paths (
  id TEXT PRIMARY KEY,
  emp_id TEXT REFERENCES employees(id) ON DELETE CASCADE,
  emp_name TEXT DEFAULT '',
  role_id TEXT,
  role_title TEXT DEFAULT '',
  missing_skills TEXT[] DEFAULT '{}',
  status TEXT DEFAULT 'in_progress',
  overall_progress INTEGER DEFAULT 0,
  streak_current INTEGER DEFAULT 0,
  streak_longest INTEGER DEFAULT 0,
  streak_last_active TEXT,
  total_estimated_hours INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lp_emp ON learning_paths(emp_id);

-- 9. LEARNING MODULES (sections + quiz stored as JSONB)
CREATE TABLE IF NOT EXISTS learning_modules (
  id TEXT PRIMARY KEY,
  path_id TEXT REFERENCES learning_paths(id) ON DELETE CASCADE,
  skill TEXT DEFAULT '',
  title TEXT DEFAULT '',
  description TEXT DEFAULT '',
  estimated_hours INTEGER DEFAULT 20,
  difficulty TEXT DEFAULT 'intermediate',
  prerequisites TEXT[] DEFAULT '{}',
  progress INTEGER DEFAULT 0,
  sections JSONB DEFAULT '[]'::jsonb,
  quiz JSONB DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_lm_path ON learning_modules(path_id);

-- ═══════════════════════════════════════════════════════
-- ROW LEVEL SECURITY
-- ═══════════════════════════════════════════════════════

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE hr_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE emp_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_paths ENABLE ROW LEVEL SECURITY;
ALTER TABLE learning_modules ENABLE ROW LEVEL SECURITY;

-- Block all anon access by default (service_role bypasses RLS)
CREATE POLICY "No anon access" ON employees FOR ALL USING (false);
CREATE POLICY "Roles viewable" ON roles FOR SELECT USING (true);
CREATE POLICY "No anon write roles" ON roles FOR INSERT WITH CHECK (false);
CREATE POLICY "No anon update roles" ON roles FOR UPDATE USING (false);
CREATE POLICY "No anon delete roles" ON roles FOR DELETE USING (false);
CREATE POLICY "No anon access" ON scan_results FOR ALL USING (false);
CREATE POLICY "No anon access" ON hr_notifications FOR ALL USING (false);
CREATE POLICY "No anon access" ON emp_notifications FOR ALL USING (false);
CREATE POLICY "No anon access" ON applications FOR ALL USING (false);
CREATE POLICY "No anon access" ON role_requests FOR ALL USING (false);
CREATE POLICY "No anon access" ON learning_paths FOR ALL USING (false);
CREATE POLICY "No anon access" ON learning_modules FOR ALL USING (false);

-- Done!
SELECT 'All tables created successfully!' AS result;
