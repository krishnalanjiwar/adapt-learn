require('dotenv').config();
const express    = require('express');
const session    = require('express-session');
const FileStore  = require('session-file-store')(session);
const multer     = require('multer');
const mammoth    = require('mammoth');
const pdfParse   = require('pdf-parse');
const cors       = require('cors');
const fs         = require('fs');
const path       = require('path');
const crypto     = require('crypto');
const bcrypt     = require('bcrypt');
const rateLimit  = require('express-rate-limit');
const Groq       = require('groq-sdk');
const { createClient } = require('@supabase/supabase-js');

const app  = express();
const PORT = process.env.PORT || 3000;
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = 'llama-3.3-70b-versatile';
const BCRYPT_ROUNDS = 10;

/* ══════════════════════════════════
   SUPABASE CLIENT
══════════════════════════════════ */
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

/* ══════════════════════════════════
   MIDDLEWARE
══════════════════════════════════ */
const sessDir = path.join(__dirname, 'sessions');
if (!fs.existsSync(sessDir)) fs.mkdirSync(sessDir);

app.use(session({
  store: new FileStore({ path: sessDir, retries: 1, ttl: 28800 }),
  secret: process.env.SESSION_SECRET || 'stackscan_2024_internal',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.get('/', (req, res) => res.redirect('/login.html'));
app.use(express.static('public'));

/* ══════════════════════════════════
   AUTH GUARDS
══════════════════════════════════ */
const requireAuth     = (req, res, next) => req.session.user ? next() : res.status(401).json({ error: 'Not authenticated.' });
const requireHR       = (req, res, next) => req.session.user?.role === 'hr'       ? next() : res.status(403).json({ error: 'HR access required.' });
const requireEmployee = (req, res, next) => req.session.user?.role === 'employee' ? next() : res.status(403).json({ error: 'Employee access required.' });

/* ══════════════════════════════════
   SKILL MATCHING
══════════════════════════════════ */
function norm(s) { return s.toLowerCase().replace(/[.\-_\s]/g, ''); }
function skillMatch(emp, req) {
  const e = norm(emp), r = norm(req);
  if (e === r) return true;
  const [sh, lo] = e.length <= r.length ? [e, r] : [r, e];
  return sh.length >= 3 && lo.includes(sh);
}
function matchInfo(empSkills, required) {
  const matched = required.filter(t => empSkills.some(e => skillMatch(e, t)));
  const missing = required.filter(t => !empSkills.some(e => skillMatch(e, t)));
  return { matched, missing };
}
function allMatch(empSkills, required) {
  return required.length > 0 && required.every(t => empSkills.some(e => skillMatch(e, t)));
}

/* ══════════════════════════════════
   HELPERS
══════════════════════════════════ */
async function genEmpId() {
  const { data } = await supabase.from('employees').select('id');
  const nums = (data || []).map(e => parseInt(e.id.replace('EMP',''),10)).filter(n=>!isNaN(n));
  return `EMP${String(nums.length ? Math.max(...nums)+1 : 1).padStart(3,'0')}`;
}
function genRawPass() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const base = Array.from(crypto.randomBytes(9)).map(b=>chars[b%chars.length]).join('');
  return base + '!7A';
}
function genId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

async function addHRNotif(type, empId, empName, roleId, roleTitle, message) {
  await supabase.from('hr_notifications').insert({
    id: genId('n'), type, emp_id: empId, emp_name: empName,
    role_id: roleId || null, role_title: roleTitle || null,
    message, read: false, archived: false,
    status: 'pending', interview_date: null, interview_note: '', shortlisted: false,
    created_at: new Date().toISOString()
  });
}

async function addEmpNotif(empId, type, roleTitle, message, interviewDate = null) {
  // Check if employee exists
  const { data: emp } = await supabase.from('employees').select('id').eq('id', empId).single();
  if (!emp) return;

  // Count existing notifications
  const { count } = await supabase
    .from('emp_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('emp_id', empId);

  // Insert new notification
  await supabase.from('emp_notifications').insert({
    id: genId('en'), emp_id: empId, type, role_title: roleTitle || '',
    message, interview_date: interviewDate, read: false,
    created_at: new Date().toISOString()
  });

  // Trim to 50 notifications (delete oldest)
  if ((count || 0) >= 50) {
    const { data: oldest } = await supabase
      .from('emp_notifications')
      .select('id')
      .eq('emp_id', empId)
      .order('created_at', { ascending: true })
      .limit((count || 0) - 49);
    if (oldest?.length) {
      await supabase.from('emp_notifications')
        .delete()
        .in('id', oldest.map(n => n.id));
    }
  }
}

async function getEmpSkills(empId) {
  const { data: scan } = await supabase
    .from('scan_results')
    .select('*')
    .eq('emp_id', empId)
    .eq('is_current', true)
    .single();
  if (!scan) return { scan: null, skills: [] };
  const skills = [
    ...(scan.languages || []),
    ...(scan.frameworks_libraries || []),
    ...(scan.databases || []),
    ...(scan.cloud_devops || []),
    ...(scan.tools_ides || []),
    ...(scan.other_technologies || [])
  ].filter(Boolean);
  return { scan, skills };
}

/* ══════════════════════════════════
   AUTH
══════════════════════════════════ */
app.post('/api/auth/login', async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password) return res.status(400).json({ error: 'Missing credentials.' });

  if (identifier === 'hrs@gmail.com' && password === 'hrs@hrs2') {
    req.session.user = { role: 'hr', id: 'hr', name: 'HR Manager' };
    return res.json({ success: true, role: 'hr' });
  }

  const { data: emp } = await supabase
    .from('employees')
    .select('*')
    .eq('id', identifier.toUpperCase())
    .single();

  if (emp) {
    const ok = emp.password_hash
      ? await bcrypt.compare(password, emp.password_hash)
      : false;
    if (ok) {
      req.session.user = { role: 'employee', id: emp.id, name: emp.name };
      return res.json({ success: true, role: 'employee', name: emp.name, id: emp.id });
    }
  }
  res.status(401).json({ error: 'Invalid ID or password.' });
});
app.post('/api/auth/logout', (req, res) => req.session.destroy(() => res.json({ success: true })));
app.get('/api/auth/me', (req, res) => req.session.user ? res.json(req.session.user) : res.status(401).json({ error: 'Not logged in.' }));

/* ══════════════════════════════════
   HR — EMPLOYEES
══════════════════════════════════ */
app.get('/api/hr/employees', requireHR, async (req, res) => {
  const { data: employees } = await supabase.from('employees').select('*');
  const result = [];
  for (const e of (employees || [])) {
    const { data: apps } = await supabase.from('applications').select('*').eq('emp_id', e.id);
    const { data: rr } = await supabase.from('role_requests').select('role_title').eq('emp_id', e.id);
    const { scan } = await getEmpSkills(e.id);
    result.push({
      id: e.id, name: e.name, department: e.department || '',
      createdAt: e.created_at, lastScan: scan?.scanned_at || null,
      interviewRequests: (apps || []).map(a => ({
        roleId: a.role_id, roleTitle: a.role_title, status: a.status,
        appliedAt: a.applied_at, interviewDate: a.interview_date, note: a.note
      })),
      requestedRoles: (rr || []).map(r => r.role_title)
    });
  }
  res.json(result);
});

app.post('/api/hr/employees', requireHR, async (req, res) => {
  const { name, department } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Name required.' });
  const id = await genEmpId();
  const raw = genRawPass();
  const { error } = await supabase.from('employees').insert({
    id, password_hash: await bcrypt.hash(raw, BCRYPT_ROUNDS),
    name: name.trim(), department: (department || '').trim(),
    no_match_notified: false, created_at: new Date().toISOString()
  });
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true, id, password: raw, name: name.trim() });
});

app.put('/api/hr/employees/:id', requireHR, async (req, res) => {
  const updates = {};
  if (req.body.name) updates.name = req.body.name.trim();
  if (req.body.department !== undefined) updates.department = req.body.department.trim();
  const { error } = await supabase.from('employees').update(updates).eq('id', req.params.id.toUpperCase());
  if (error) return res.status(404).json({ error: 'Not found.' });
  res.json({ success: true });
});

app.delete('/api/hr/employees/:id', requireHR, async (req, res) => {
  const uid = req.params.id.toUpperCase();
  await supabase.from('employees').delete().eq('id', uid);
  // Cascading deletes handle related data automatically
  res.json({ success: true });
});

app.post('/api/hr/employees/:id/reset-password', requireHR, async (req, res) => {
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.params.id.toUpperCase()).single();
  if (!emp) return res.status(404).json({ error: 'Not found.' });
  const raw = genRawPass();
  await supabase.from('employees')
    .update({ password_hash: await bcrypt.hash(raw, BCRYPT_ROUNDS) })
    .eq('id', emp.id);
  await addEmpNotif(emp.id, 'password_reset', '', 'Your password has been reset by HR. Please log in with your new credentials.');
  res.json({ success: true, id: emp.id, password: raw, name: emp.name });
});

app.get('/api/hr/employees/:id/techstack', requireHR, async (req, res) => {
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.params.id.toUpperCase()).single();
  if (!emp) return res.status(404).json({ error: 'Not found.' });

  const { data: currentScan } = await supabase
    .from('scan_results').select('*')
    .eq('emp_id', emp.id).eq('is_current', true).single();

  const { data: history } = await supabase
    .from('scan_results').select('*')
    .eq('emp_id', emp.id).eq('is_current', false)
    .order('scanned_at', { ascending: false }).limit(3);

  const lastScanResult = currentScan ? {
    languages: currentScan.languages || [],
    frameworks_libraries: currentScan.frameworks_libraries || [],
    databases: currentScan.databases || [],
    cloud_devops: currentScan.cloud_devops || [],
    tools_ides: currentScan.tools_ides || [],
    other_technologies: currentScan.other_technologies || []
  } : null;

  const scanHistory = (history || []).map(h => ({
    result: {
      languages: h.languages || [], frameworks_libraries: h.frameworks_libraries || [],
      databases: h.databases || [], cloud_devops: h.cloud_devops || [],
      tools_ides: h.tools_ides || [], other_technologies: h.other_technologies || []
    },
    fileName: h.file_name, date: h.scanned_at
  }));

  res.json({ id: emp.id, name: emp.name, lastScan: currentScan?.scanned_at || null, lastScanResult, scanHistory });
});

/* ══════════════════════════════════
   HR — ROLES
══════════════════════════════════ */
app.get('/api/hr/roles', requireHR, async (req, res) => {
  const { data } = await supabase.from('roles').select('*').order('created_at', { ascending: false });
  res.json((data || []).map(r => ({
    id: r.id, title: r.title, department: r.department, description: r.description,
    techStack: r.tech_stack || [], status: r.status, headcount: r.headcount,
    deadline: r.deadline, createdAt: r.created_at
  })));
});

app.post('/api/hr/roles', requireHR, async (req, res) => {
  const { title, department, description, techStack, deadline, headcount } = req.body;
  if (!title || !techStack?.length) return res.status(400).json({ error: 'Title and tech stack required.' });
  const role = {
    id: genId('role'), title: title.trim(), department: (department || 'General').trim(),
    description: (description || '').trim(), tech_stack: techStack.map(t => t.trim()).filter(Boolean),
    status: 'active', headcount: parseInt(headcount) || 1, deadline: deadline || null,
    created_at: new Date().toISOString()
  };
  const { error } = await supabase.from('roles').insert(role);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true, role: { ...role, techStack: role.tech_stack, createdAt: role.created_at } });
});

app.put('/api/hr/roles/:id', requireHR, async (req, res) => {
  const { title, department, description, techStack, status, deadline, headcount } = req.body;
  const updates = {};
  if (title) updates.title = title.trim();
  if (department !== undefined) updates.department = department.trim();
  if (description !== undefined) updates.description = description.trim();
  if (techStack) updates.tech_stack = techStack.map(t => t.trim()).filter(Boolean);
  if (status) updates.status = status;
  if (deadline !== undefined) updates.deadline = deadline;
  if (headcount) updates.headcount = parseInt(headcount) || 1;

  const { error } = await supabase.from('roles').update(updates).eq('id', req.params.id);
  if (error) return res.status(404).json({ error: 'Not found.' });

  const { data: updated } = await supabase.from('roles').select('*').eq('id', req.params.id).single();
  res.json({ success: true, role: {
    id: updated.id, title: updated.title, department: updated.department,
    description: updated.description, techStack: updated.tech_stack,
    status: updated.status, headcount: updated.headcount,
    deadline: updated.deadline, createdAt: updated.created_at
  }});
});

app.delete('/api/hr/roles/:id', requireHR, async (req, res) => {
  await supabase.from('roles').delete().eq('id', req.params.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   HR — NOTIFICATIONS
══════════════════════════════════ */
app.get('/api/hr/notifications', requireHR, async (req, res) => {
  let query = supabase.from('hr_notifications').select('*').order('created_at', { ascending: false });
  const { type, archived } = req.query;
  if (type && type !== 'all') query = query.eq('type', type);
  if (archived === 'false') query = query.eq('archived', false);
  if (archived === 'true')  query = query.eq('archived', true);
  const { data } = await query;
  res.json((data || []).map(n => ({
    id: n.id, type: n.type, empId: n.emp_id, empName: n.emp_name,
    roleId: n.role_id, roleTitle: n.role_title, message: n.message,
    read: n.read, archived: n.archived, status: n.status,
    interviewDate: n.interview_date, interviewNote: n.interview_note,
    shortlisted: n.shortlisted, createdAt: n.created_at
  })));
});

app.get('/api/hr/notifications/count', requireHR, async (req, res) => {
  const { count } = await supabase
    .from('hr_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('read', false).eq('archived', false);
  res.json({ count: count || 0 });
});

app.put('/api/hr/notifications/read-all', requireHR, async (req, res) => {
  await supabase.from('hr_notifications').update({ read: true }).eq('read', false);
  res.json({ success: true });
});

app.put('/api/hr/notifications/:id/read', requireHR, async (req, res) => {
  await supabase.from('hr_notifications').update({ read: true }).eq('id', req.params.id);
  res.json({ success: true });
});

app.put('/api/hr/notifications/:id/accept', requireHR, async (req, res) => {
  const { data: n } = await supabase.from('hr_notifications').select('*').eq('id', req.params.id).single();
  if (!n) return res.status(404).json({ error: 'Not found.' });
  await supabase.from('hr_notifications').update({ status: 'accepted', read: true }).eq('id', n.id);
  // Update application status
  if (n.role_id) {
    await supabase.from('applications').update({ status: 'accepted' })
      .eq('emp_id', n.emp_id).eq('role_id', n.role_id);
  }
  await addEmpNotif(n.emp_id, 'interview_accepted', n.role_title,
    `Your interview request for "${n.role_title}" has been accepted! HR will contact you shortly.`);
  res.json({ success: true });
});

app.put('/api/hr/notifications/:id/reject', requireHR, async (req, res) => {
  const { data: n } = await supabase.from('hr_notifications').select('*').eq('id', req.params.id).single();
  if (!n) return res.status(404).json({ error: 'Not found.' });
  const { reason } = req.body;
  await supabase.from('hr_notifications').update({ status: 'rejected', read: true }).eq('id', n.id);
  if (n.role_id) {
    await supabase.from('applications').update({ status: 'rejected' })
      .eq('emp_id', n.emp_id).eq('role_id', n.role_id);
  }
  await addEmpNotif(n.emp_id, 'interview_rejected', n.role_title,
    `Your application for "${n.role_title}" was not selected.${reason ? ' Feedback: ' + reason : ''}`);
  res.json({ success: true });
});

app.put('/api/hr/notifications/:id/schedule', requireHR, async (req, res) => {
  const { data: n } = await supabase.from('hr_notifications').select('*').eq('id', req.params.id).single();
  if (!n) return res.status(404).json({ error: 'Not found.' });
  const { date, note } = req.body;
  await supabase.from('hr_notifications')
    .update({ status: 'scheduled', read: true, interview_date: date || null, interview_note: note || '' })
    .eq('id', n.id);
  if (n.role_id) {
    await supabase.from('applications')
      .update({ status: 'scheduled', interview_date: date, note: note || '' })
      .eq('emp_id', n.emp_id).eq('role_id', n.role_id);
  }
  const dStr = date ? new Date(date).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
  await addEmpNotif(n.emp_id, 'interview_scheduled', n.role_title,
    `Interview scheduled for "${n.role_title}"!${dStr ? ' Date: '+dStr : ''}${note ? ' · '+note : ''}`, date);
  res.json({ success: true });
});

app.put('/api/hr/notifications/:id/shortlist', requireHR, async (req, res) => {
  const { data: n } = await supabase.from('hr_notifications').select('*').eq('id', req.params.id).single();
  if (!n) return res.status(404).json({ error: 'Not found.' });
  const newShortlisted = !n.shortlisted;
  await supabase.from('hr_notifications')
    .update({ shortlisted: newShortlisted, status: newShortlisted ? 'shortlisted' : 'pending' })
    .eq('id', n.id);
  if (newShortlisted && n.role_id) {
    await supabase.from('applications').update({ status: 'shortlisted' })
      .eq('emp_id', n.emp_id).eq('role_id', n.role_id);
    await addEmpNotif(n.emp_id, 'shortlisted', n.role_title,
      `You've been shortlisted for "${n.role_title}"! Stay tuned for next steps.`);
  }
  res.json({ success: true, shortlisted: newShortlisted });
});

app.put('/api/hr/notifications/:id/archive', requireHR, async (req, res) => {
  const { data: n } = await supabase.from('hr_notifications').select('*').eq('id', req.params.id).single();
  if (n) {
    await supabase.from('hr_notifications')
      .update({ archived: !n.archived, read: true }).eq('id', n.id);
  }
  res.json({ success: true });
});

app.delete('/api/hr/notifications/:id', requireHR, async (req, res) => {
  await supabase.from('hr_notifications').delete().eq('id', req.params.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   EMPLOYEE — PROFILE & ROLES
══════════════════════════════════ */
app.get('/api/emp/profile', requireEmployee, async (req, res) => {
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.session.user.id).single();
  if (!emp) return res.status(404).json({ error: 'Not found.' });

  const { scan, skills } = await getEmpSkills(emp.id);
  const { data: history } = await supabase.from('scan_results').select('*')
    .eq('emp_id', emp.id).eq('is_current', false).order('scanned_at', { ascending: false }).limit(3);
  const { data: apps } = await supabase.from('applications').select('*').eq('emp_id', emp.id);
  const { data: rr } = await supabase.from('role_requests').select('role_title').eq('emp_id', emp.id);

  const lastScanResult = scan ? {
    languages: scan.languages || [], frameworks_libraries: scan.frameworks_libraries || [],
    databases: scan.databases || [], cloud_devops: scan.cloud_devops || [],
    tools_ides: scan.tools_ides || [], other_technologies: scan.other_technologies || []
  } : null;

  res.json({
    id: emp.id, name: emp.name, department: emp.department || '',
    lastScan: scan?.scanned_at || null, lastScanResult,
    scanHistory: (history || []).map(h => ({
      result: { languages: h.languages||[], frameworks_libraries: h.frameworks_libraries||[],
        databases: h.databases||[], cloud_devops: h.cloud_devops||[],
        tools_ides: h.tools_ides||[], other_technologies: h.other_technologies||[] },
      fileName: h.file_name, date: h.scanned_at
    })),
    interviewRequests: (apps || []).map(a => ({
      roleId: a.role_id, roleTitle: a.role_title, status: a.status,
      appliedAt: a.applied_at, interviewDate: a.interview_date, note: a.note
    })),
    requestedRoles: (rr || []).map(r => r.role_title)
  });
});

app.get('/api/emp/applications', requireEmployee, async (req, res) => {
  const { data } = await supabase.from('applications').select('*').eq('emp_id', req.session.user.id);
  res.json((data || []).map(a => ({
    roleId: a.role_id, roleTitle: a.role_title, status: a.status,
    appliedAt: a.applied_at, interviewDate: a.interview_date, note: a.note
  })));
});

app.get('/api/emp/roles', requireEmployee, async (req, res) => {
  const { skills: empSkills } = await getEmpSkills(req.session.user.id);
  const { data: roles } = await supabase.from('roles').select('*').in('status', ['active', 'filled']);
  const { data: apps } = await supabase.from('applications').select('*').eq('emp_id', req.session.user.id);

  const result = (roles || []).map(role => {
    const { matched: matchedSkills, missing: missingSkills } = matchInfo(empSkills, role.tech_stack || []);
    const fullyMatched = empSkills.length > 0 && missingSkills.length === 0 && (role.tech_stack || []).length > 0;
    const matchPct = (role.tech_stack || []).length ? Math.round(matchedSkills.length / (role.tech_stack || []).length * 100) : 0;
    const existing = (apps || []).find(a => a.role_id === role.id);
    return {
      id: role.id, title: role.title, department: role.department,
      description: role.description, techStack: role.tech_stack || [],
      status: role.status, headcount: role.headcount,
      deadline: role.deadline, createdAt: role.created_at,
      matched: fullyMatched, matchPct, matchedSkills, missingSkills,
      alreadyRequested: !!existing, requestStatus: existing?.status || null
    };
  });
  res.json(result);
});

/* ══════════════════════════════════
   EMPLOYEE — ACTIONS
══════════════════════════════════ */
app.post('/api/emp/request-interview', requireEmployee, async (req, res) => {
  const { roleId } = req.body;
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.session.user.id).single();
  const { data: role } = await supabase.from('roles').select('*').eq('id', roleId).single();
  if (!emp || !role) return res.status(404).json({ error: 'Not found.' });

  // Check if already applied
  const { data: existing } = await supabase.from('applications')
    .select('id').eq('emp_id', emp.id).eq('role_id', roleId);
  if (existing?.length) return res.status(400).json({ error: 'Already requested.' });

  const { skills: empSkills } = await getEmpSkills(emp.id);
  if (!allMatch(empSkills, role.tech_stack || [])) {
    return res.status(403).json({ error: 'Tech stack does not meet requirements.' });
  }

  await supabase.from('applications').insert({
    emp_id: emp.id, role_id: role.id, role_title: role.title,
    status: 'pending', applied_at: new Date().toISOString()
  });
  await addHRNotif('interview_request', emp.id, emp.name, role.id, role.title,
    `${emp.name} (${emp.id}) requested an interview for "${role.title}" — all skills matched.`);
  res.json({ success: true });
});

app.post('/api/emp/request-role', requireEmployee, async (req, res) => {
  const { roleTitle, description } = req.body;
  if (!roleTitle?.trim()) return res.status(400).json({ error: 'Role title required.' });
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.session.user.id).single();
  if (!emp) return res.status(404).json({ error: 'Not found.' });

  // Check if already requested
  const { data: existing } = await supabase.from('role_requests')
    .select('id').eq('emp_id', emp.id).eq('role_title', roleTitle.trim());
  if (existing?.length) return res.status(400).json({ error: 'Already requested.' });

  await supabase.from('role_requests').insert({
    emp_id: emp.id, role_title: roleTitle.trim(), description: description || ''
  });
  await addHRNotif('role_request', emp.id, emp.name, null, roleTitle.trim(),
    `${emp.name} (${emp.id}) requested a new role: "${roleTitle.trim()}". Note: ${description || 'N/A'}`);
  res.json({ success: true });
});

/* ══════════════════════════════════
   EMPLOYEE — NOTIFICATIONS
══════════════════════════════════ */
app.get('/api/emp/notifications', requireEmployee, async (req, res) => {
  const { data } = await supabase.from('emp_notifications').select('*')
    .eq('emp_id', req.session.user.id)
    .order('created_at', { ascending: false });
  res.json((data || []).map(n => ({
    id: n.id, type: n.type, roleTitle: n.role_title, message: n.message,
    interviewDate: n.interview_date, read: n.read, createdAt: n.created_at
  })));
});

app.get('/api/emp/notifications/count', requireEmployee, async (req, res) => {
  const { count } = await supabase.from('emp_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('emp_id', req.session.user.id).eq('read', false);
  res.json({ count: count || 0 });
});

app.put('/api/emp/notifications/read-all', requireEmployee, async (req, res) => {
  await supabase.from('emp_notifications')
    .update({ read: true })
    .eq('emp_id', req.session.user.id).eq('read', false);
  res.json({ success: true });
});

app.put('/api/emp/notifications/:id/read', requireEmployee, async (req, res) => {
  await supabase.from('emp_notifications')
    .update({ read: true })
    .eq('id', req.params.id).eq('emp_id', req.session.user.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   EMPLOYEE — CHANGE PASSWORD
══════════════════════════════════ */
app.put('/api/emp/change-password', requireEmployee, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Both passwords required.' });
  if (newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.session.user.id).single();
  if (!emp) return res.status(404).json({ error: 'Not found.' });
  const ok = emp.password_hash ? await bcrypt.compare(currentPassword, emp.password_hash) : false;
  if (!ok) return res.status(401).json({ error: 'Current password is incorrect.' });
  await supabase.from('employees')
    .update({ password_hash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) })
    .eq('id', emp.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   LEARNING ACADEMY — HELPERS
══════════════════════════════════ */
async function updatePathProgress(pathId) {
  const { data: modules } = await supabase.from('learning_modules').select('sections').eq('path_id', pathId);
  const allSections = (modules || []).flatMap(m => m.sections || []);
  const overallProgress = allSections.length ? Math.round(allSections.filter(s => s.completed).length / allSections.length * 100) : 0;

  // Update individual module progress
  for (const mod of (modules || [])) {
    const secs = mod.sections || [];
    const done = secs.filter(s => s.completed).length;
    const modProgress = secs.length ? Math.round(done / secs.length * 100) : 0;
    // We need the module id — get it from the DB
  }

  const { data: lp } = await supabase.from('learning_paths').select('status').eq('id', pathId).single();
  const newStatus = overallProgress === 100 && lp?.status !== 'completed' ? 'completed' : lp?.status;

  await supabase.from('learning_paths')
    .update({ overall_progress: overallProgress, status: newStatus, updated_at: new Date().toISOString() })
    .eq('id', pathId);

  return { overallProgress, status: newStatus };
}

async function updateStreak(pathId) {
  const { data: lp } = await supabase.from('learning_paths').select('*').eq('id', pathId).single();
  if (!lp) return;
  const today = new Date().toISOString().slice(0, 10);
  let current = lp.streak_current || 0;
  let longest = lp.streak_longest || 0;
  const lastActive = lp.streak_last_active;

  if (lastActive === today) return { current, longest, lastActiveDate: today };

  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  current = lastActive === yesterday ? current + 1 : 1;
  if (current > longest) longest = current;

  await supabase.from('learning_paths')
    .update({ streak_current: current, streak_longest: longest, streak_last_active: today })
    .eq('id', pathId);

  return { current, longest, lastActiveDate: today };
}

const LEARNING_PROMPT = `You are an expert technical educator. Create a comprehensive learning module for each skill.
For each skill provide:
1. ROADMAP: 6-10 step learning path from beginner to job-ready
2. YOUTUBE (4-5): Real videos from channels like Traversy Media, Fireship, The Net Ninja, freeCodeCamp, Web Dev Simplified, 3Blue1Brown, TechWorld with Nana, Kevin Powell, ArjanCodes, NeetCode, etc. Include title, channel, duration, and a YouTube search query.
3. COURSES (2-3): Real courses/docs (official docs, freeCodeCamp, Coursera, Udemy titles, MDN, etc.)
4. ARTICLES (1-2): Technical blog posts, engineering blogs (Netflix, Uber, etc.), or papers
5. PROJECT (1): Hands-on project to apply the skill
6. ESTIMATED_HOURS: Hours to achieve working proficiency
7. QUIZ (5): Multiple-choice questions testing understanding

Return ONLY valid JSON:
{"modules":[{"skill":"Name","title":"Module Title","description":"Overview","estimatedHours":30,"difficulty":"beginner|intermediate|advanced","prerequisites":[],"sections":[{"type":"roadmap","title":"Learning Roadmap","content":"Step 1: ...\\nStep 2: ..."},{"type":"youtube","title":"Video Title","channel":"Channel","duration":"2h","searchQuery":"search terms"},{"type":"course","title":"Course","platform":"Platform","url":"https://...","duration":"10h"},{"type":"article","title":"Article","authors":"Author","url":"https://...","description":"Brief desc"},{"type":"project","title":"Build X","description":"Project details"}],"quiz":[{"question":"Q?","options":["A","B","C","D"],"correct":0,"explanation":"Why"}]}]}`;

/* ══════════════════════════════════
   EMPLOYEE — LEARNING ACADEMY
══════════════════════════════════ */
app.post('/api/emp/learning/generate', requireEmployee, async (req, res) => {
  const { roleId } = req.body;
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.session.user.id).single();
  const { data: role } = await supabase.from('roles').select('*').eq('id', roleId).single();
  if (!emp || !role) return res.status(404).json({ error: 'Not found.' });

  // Check existing
  const { data: existingLP } = await supabase.from('learning_paths')
    .select('id').eq('emp_id', emp.id).eq('role_id', roleId).eq('status', 'in_progress');
  if (existingLP?.length) return res.status(400).json({ error: 'Learning path already exists for this role.' });

  const { skills: empSkills } = await getEmpSkills(emp.id);
  const { missing } = matchInfo(empSkills, role.tech_stack || []);
  if (!missing.length) return res.status(400).json({ error: 'No skill gaps — you can apply directly!' });

  try {
    const completion = await groq.chat.completions.create({
      model: MODEL, temperature: 0.3, max_tokens: 4096,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: LEARNING_PROMPT },
        { role: 'user', content: `Create learning paths for these skills: ${missing.join(', ')}\nContext: Required for "${role.title}" position in ${role.department || 'Technology'} department.` }
      ]
    });
    let parsed; try { parsed = JSON.parse(completion.choices[0]?.message?.content || '{}'); } catch { throw new Error('AI returned invalid format.'); }

    const pathId = genId('lp');
    const modules = (parsed.modules || []).map((mod, mi) => ({
      id: `mod_${pathId}_${mi}`,
      path_id: pathId,
      skill: mod.skill || missing[mi] || 'Unknown',
      title: mod.title || `Learn ${mod.skill || missing[mi]}`,
      description: mod.description || '',
      estimated_hours: mod.estimatedHours || 20,
      difficulty: mod.difficulty || 'intermediate',
      prerequisites: mod.prerequisites || [],
      progress: 0,
      sections: (mod.sections || []).map((sec, si) => ({
        id: `sec_${pathId}_${mi}_${si}`, type: sec.type || 'course', title: sec.title || '',
        content: sec.content || '', url: sec.url || '', channel: sec.channel || '',
        platform: sec.platform || '', duration: sec.duration || '', authors: sec.authors || '',
        description: sec.description || '', searchQuery: sec.searchQuery || '',
        completed: false, completedAt: null, notes: '', addedByHR: false
      })),
      quiz: (mod.quiz || []).map((q, qi) => ({
        id: `q_${pathId}_${mi}_${qi}`, question: q.question || '', options: q.options || [],
        correct: typeof q.correct === 'number' ? q.correct : 0, explanation: q.explanation || '',
        answered: false, userAnswer: null
      }))
    }));

    const totalHours = modules.reduce((s, m) => s + (m.estimated_hours || 0), 0);

    // Insert learning path
    await supabase.from('learning_paths').insert({
      id: pathId, emp_id: emp.id, emp_name: emp.name,
      role_id: role.id, role_title: role.title,
      missing_skills: missing, status: 'in_progress', overall_progress: 0,
      streak_current: 0, streak_longest: 0, streak_last_active: null,
      total_estimated_hours: totalHours,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    });

    // Insert modules
    for (const mod of modules) {
      await supabase.from('learning_modules').insert(mod);
    }

    await addHRNotif('learning_started', emp.id, emp.name, role.id, role.title,
      `${emp.name} (${emp.id}) started learning for "${role.title}" — ${missing.length} skill(s): ${missing.join(', ')}`);
    await addEmpNotif(emp.id, 'learning_path', role.title,
      `Your learning path for "${role.title}" is ready! ${modules.length} module(s), ~${totalHours}h estimated.`);

    // Build response in original format
    const lp = {
      id: pathId, empId: emp.id, empName: emp.name, roleId: role.id, roleTitle: role.title,
      missingSkills: missing, status: 'in_progress', overallProgress: 0,
      streak: { current: 0, longest: 0, lastActiveDate: null },
      totalEstimatedHours: totalHours,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      modules: modules.map(m => ({
        id: m.id, skill: m.skill, title: m.title, description: m.description,
        estimatedHours: m.estimated_hours, difficulty: m.difficulty,
        prerequisites: m.prerequisites, progress: m.progress,
        sections: m.sections, quiz: m.quiz
      }))
    };
    res.json({ success: true, path: lp });
  } catch (err) {
    let msg = err.message; if (msg.includes('429')) msg = 'Too many requests. Wait and retry.';
    res.status(500).json({ error: 'AI error: ' + msg });
  }
});

// Helper to format learning path for API response
function formatLP(lp, modules) {
  return {
    id: lp.id, empId: lp.emp_id, empName: lp.emp_name,
    roleId: lp.role_id, roleTitle: lp.role_title,
    missingSkills: lp.missing_skills || [], status: lp.status,
    overallProgress: lp.overall_progress,
    streak: { current: lp.streak_current, longest: lp.streak_longest, lastActiveDate: lp.streak_last_active },
    totalEstimatedHours: lp.total_estimated_hours,
    createdAt: lp.created_at, updatedAt: lp.updated_at,
    modules: (modules || []).map(m => ({
      id: m.id, skill: m.skill, title: m.title, description: m.description,
      estimatedHours: m.estimated_hours, difficulty: m.difficulty,
      prerequisites: m.prerequisites || [], progress: m.progress,
      sections: m.sections || [], quiz: m.quiz || []
    }))
  };
}

app.get('/api/emp/learning', requireEmployee, async (req, res) => {
  const { data: paths } = await supabase.from('learning_paths').select('*')
    .eq('emp_id', req.session.user.id).neq('status', 'abandoned');
  const result = [];
  for (const lp of (paths || [])) {
    const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
    result.push(formatLP(lp, modules));
  }
  res.json(result);
});

app.get('/api/emp/learning/:id', requireEmployee, async (req, res) => {
  const { data: lp } = await supabase.from('learning_paths').select('*')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });
  const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
  res.json(formatLP(lp, modules));
});

app.put('/api/emp/learning/:id/section/:secId/toggle', requireEmployee, async (req, res) => {
  const { data: lp } = await supabase.from('learning_paths').select('*')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });

  const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
  for (const mod of (modules || [])) {
    const sections = mod.sections || [];
    const secIdx = sections.findIndex(s => s.id === req.params.secId);
    if (secIdx !== -1) {
      sections[secIdx].completed = !sections[secIdx].completed;
      sections[secIdx].completedAt = sections[secIdx].completed ? new Date().toISOString() : null;

      // Recalculate module progress
      const done = sections.filter(s => s.completed).length;
      const modProgress = sections.length ? Math.round(done / sections.length * 100) : 0;

      await supabase.from('learning_modules')
        .update({ sections, progress: modProgress }).eq('id', mod.id);

      const streak = await updateStreak(lp.id);
      const { overallProgress, status: pathStatus } = await updatePathProgress(lp.id);

      if (pathStatus === 'completed' && lp.status !== 'completed') {
        await addEmpNotif(lp.emp_id, 'learning_complete', lp.role_title,
          `Congratulations! You completed the learning path for "${lp.role_title}"! You can now re-apply.`);
        await addHRNotif('learning_complete', lp.emp_id, lp.emp_name, lp.role_id, lp.role_title,
          `${lp.emp_name} (${lp.emp_id}) completed learning for "${lp.role_title}".`);
      }

      return res.json({
        success: true, completed: sections[secIdx].completed,
        moduleProgress: modProgress, overallProgress,
        streak: streak || { current: lp.streak_current, longest: lp.streak_longest, lastActiveDate: lp.streak_last_active },
        pathStatus: pathStatus || lp.status
      });
    }
  }
  res.status(404).json({ error: 'Section not found.' });
});

app.put('/api/emp/learning/:id/section/:secId/notes', requireEmployee, async (req, res) => {
  const { data: lp } = await supabase.from('learning_paths').select('id')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });

  const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
  for (const mod of (modules || [])) {
    const sections = mod.sections || [];
    const sec = sections.find(s => s.id === req.params.secId);
    if (sec) {
      sec.notes = (req.body.notes || '').slice(0, 2000);
      await supabase.from('learning_modules').update({ sections }).eq('id', mod.id);
      await supabase.from('learning_paths').update({ updated_at: new Date().toISOString() }).eq('id', lp.id);
      return res.json({ success: true });
    }
  }
  res.status(404).json({ error: 'Section not found.' });
});

app.post('/api/emp/learning/:id/quiz/:modId', requireEmployee, async (req, res) => {
  const { answers } = req.body;
  const { data: lp } = await supabase.from('learning_paths').select('id')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });

  const { data: mod } = await supabase.from('learning_modules').select('*')
    .eq('id', req.params.modId).eq('path_id', lp.id).single();
  if (!mod || !mod.quiz?.length) return res.status(404).json({ error: 'Quiz not found.' });

  let correct = 0;
  const quiz = mod.quiz;
  quiz.forEach((q, i) => { q.answered = true; q.userAnswer = answers?.[i] ?? -1; if (q.userAnswer === q.correct) correct++; });

  await supabase.from('learning_modules').update({ quiz }).eq('id', mod.id);
  await updateStreak(lp.id);
  await supabase.from('learning_paths').update({ updated_at: new Date().toISOString() }).eq('id', lp.id);

  res.json({ success: true, score: Math.round(correct / quiz.length * 100), correct, total: quiz.length });
});

app.delete('/api/emp/learning/:id', requireEmployee, async (req, res) => {
  const { data: lp } = await supabase.from('learning_paths').select('id')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });
  await supabase.from('learning_paths').update({ status: 'abandoned' }).eq('id', lp.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   HR — LEARNING HUB
══════════════════════════════════ */
app.get('/api/hr/learning', requireHR, async (req, res) => {
  const { data: paths } = await supabase.from('learning_paths').select('*').neq('status', 'abandoned');
  const result = [];
  for (const p of (paths || [])) {
    const { data: modules } = await supabase.from('learning_modules').select('sections').eq('path_id', p.id);
    const allSections = (modules || []).flatMap(m => m.sections || []);
    result.push({
      id: p.id, empId: p.emp_id, empName: p.emp_name,
      roleId: p.role_id, roleTitle: p.role_title,
      missingSkills: p.missing_skills || [], status: p.status,
      overallProgress: p.overall_progress,
      streak: { current: p.streak_current, longest: p.streak_longest, lastActiveDate: p.streak_last_active },
      totalEstimatedHours: p.total_estimated_hours,
      modulesCount: (modules || []).length,
      completedSections: allSections.filter(s => s.completed).length,
      totalSections: allSections.length,
      createdAt: p.created_at, updatedAt: p.updated_at
    });
  }

  const activeLearners = [...new Set(result.filter(p => p.status === 'in_progress').map(p => p.empId))].length;
  const completed = result.filter(p => p.status === 'completed').length;
  const avgProgress = result.length ? Math.round(result.reduce((s, p) => s + p.overallProgress, 0) / result.length) : 0;
  const sc = {};
  (paths || []).forEach(p => (p.missing_skills || []).forEach(s => { sc[s] = (sc[s] || 0) + 1; }));
  const topSkills = Object.entries(sc).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([skill, count]) => ({ skill, count }));

  res.json({
    summary: { totalPaths: result.length, activeLearners, completed, avgProgress, topSkills },
    paths: result
  });
});

app.get('/api/hr/learning/:empId', requireHR, async (req, res) => {
  const { data: paths } = await supabase.from('learning_paths').select('*')
    .eq('emp_id', req.params.empId.toUpperCase()).neq('status', 'abandoned');
  const result = [];
  for (const lp of (paths || [])) {
    const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
    result.push(formatLP(lp, modules));
  }
  res.json(result);
});

app.post('/api/hr/learning/:pathId/resource', requireHR, async (req, res) => {
  const { moduleId, resource } = req.body;
  if (!resource?.title || !resource?.type) return res.status(400).json({ error: 'Title and type required.' });

  const { data: lp } = await supabase.from('learning_paths').select('*').eq('id', req.params.pathId).single();
  if (!lp) return res.status(404).json({ error: 'Path not found.' });

  const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
  const mod = moduleId ? (modules || []).find(m => m.id === moduleId) : (modules || [])[0];
  if (!mod) return res.status(404).json({ error: 'Module not found.' });

  const sections = mod.sections || [];
  sections.push({
    id: genId('sec_hr'), type: resource.type,
    title: resource.title, content: resource.content || '', url: resource.url || '',
    channel: '', platform: resource.platform || 'Internal', duration: resource.duration || '',
    authors: 'HR Team', description: resource.description || '', searchQuery: '',
    completed: false, completedAt: null, notes: '', addedByHR: true
  });

  await supabase.from('learning_modules').update({ sections }).eq('id', mod.id);
  await updatePathProgress(lp.id);
  await addEmpNotif(lp.emp_id, 'resource_added', lp.role_title,
    `HR added a new resource to your "${mod.skill}" learning module: "${resource.title}"`);
  res.json({ success: true });
});

/* ══════════════════════════════════
   RATE LIMITING
══════════════════════════════════ */
const uploadLimit = rateLimit({ windowMs: 15*60*1000, max: 10, message: { error: 'Too many uploads. Wait 15 minutes.' }, standardHeaders: true, legacyHeaders: false });

/* ══════════════════════════════════
   UPLOAD & ANALYZE
══════════════════════════════════ */
const storage = multer.diskStorage({
  destination: (req, file, cb) => { const d = path.join(__dirname, 'uploads'); if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); cb(null, d); },
  filename: (req, file, cb) => cb(null, `cv_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({ storage, fileFilter: (req, file, cb) => { const ext = path.extname(file.originalname).toLowerCase(); ['.pdf', '.docx', '.doc'].includes(ext) ? cb(null, true) : cb(new Error('Only PDF/DOCX supported.')); }, limits: { fileSize: 15*1024*1024 } });

app.post('/api/upload', requireEmployee, uploadLimit, upload.single('resume'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
  const filePath = req.file.path; const ext = path.extname(req.file.originalname).toLowerCase();
  try {
    let text = '', pages = 1;
    if (ext === '.pdf') {
      const buf = fs.readFileSync(filePath); let data;
      try { data = await pdfParse(buf, { version: 'v2.0.550' }); } catch { try { data = await pdfParse(buf); } catch(e2) { fs.unlinkSync(filePath); return res.status(400).json({ error: 'Cannot read this PDF. Try re-saving or export as DOCX.' }); } }
      text = data.text; pages = data.numpages || 1;
    } else { const r = await mammoth.extractRawText({ path: filePath }); text = r.value; }
    if (!text || text.trim().length < 80) { fs.unlinkSync(filePath); return res.status(400).json({ error: 'File appears empty or image-only.' }); }
    const token = `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    global.pendingJobs = global.pendingJobs || {};
    global.pendingJobs[token] = { text, fileName: req.file.originalname, pages, wordCount: text.split(/\s+/).length, empId: req.session.user.id, createdAt: Date.now() };
    setTimeout(() => { delete global.pendingJobs[token]; }, 300000);
    fs.unlinkSync(filePath);
    res.json({ success: true, token, fileName: req.file.originalname, pages, wordCount: text.split(/\s+/).length });
  } catch(err) { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); res.status(500).json({ error: 'Failed to read file: ' + err.message }); }
});

app.post('/api/analyze', requireEmployee, async (req, res) => {
  const { token } = req.body;
  const job = global.pendingJobs?.[token];
  if (!job) return res.status(404).json({ error: 'Session expired. Upload again.' });
  delete global.pendingJobs[token];
  try {
    const completion = await groq.chat.completions.create({ model: MODEL, temperature: 0.1, max_tokens: 2048, response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: `You are an expert technical CV/resume validator and analyzer.\nSTEP 1 — VALIDATE: Determine if this is a CV/resume. Signs it IS: work experience, skills, education, contact info.\nSTEP 2 — EXTRACT (only if CV): Extract every technology: programming languages, frameworks, databases, cloud platforms, DevOps tools, testing frameworks, build tools, IDEs, version control, APIs, monitoring tools.\nEXCLUDE: soft skills, methodologies, company names, job titles.\nReturn ONLY JSON:\n{"is_resume":true,"not_resume_reason":"","languages":[],"frameworks_libraries":[],"databases":[],"cloud_devops":[],"tools_ides":[],"other_technologies":[]}` },
      { role: 'user', content: `Analyze this document:\n\n${job.text}` }
    ]});
    const raw = completion.choices[0]?.message?.content || '{}';
    let parsed; try { parsed = JSON.parse(raw); } catch { throw new Error('AI returned unexpected format.'); }
    if (parsed.is_resume === false) return res.status(422).json({ error: `Not a CV/resume. ${parsed.not_resume_reason || 'Upload your professional resume.'}`, notResume: true });

    const techStack = {
      languages: (parsed.languages || []).filter(Boolean),
      frameworks_libraries: (parsed.frameworks_libraries || []).filter(Boolean),
      databases: (parsed.databases || []).filter(Boolean),
      cloud_devops: (parsed.cloud_devops || []).filter(Boolean),
      tools_ides: (parsed.tools_ides || []).filter(Boolean),
      other_technologies: (parsed.other_technologies || []).filter(Boolean)
    };
    const totalCount = Object.values(techStack).reduce((s, a) => s + a.length, 0);
    if (totalCount === 0) return res.status(422).json({ error: 'No technical skills found. This tool is for tech professionals.', notResume: true });

    const empId = job.empId || req.session.user.id;

    // Mark old scan as not current
    await supabase.from('scan_results').update({ is_current: false }).eq('emp_id', empId).eq('is_current', true);

    // Insert new current scan
    await supabase.from('scan_results').insert({
      emp_id: empId,
      languages: techStack.languages,
      frameworks_libraries: techStack.frameworks_libraries,
      databases: techStack.databases,
      cloud_devops: techStack.cloud_devops,
      tools_ides: techStack.tools_ides,
      other_technologies: techStack.other_technologies,
      file_name: job.fileName,
      scanned_at: new Date().toISOString(),
      is_current: true
    });

    // Trim history to 3 (keep current + 3 history max)
    const { data: allScans } = await supabase.from('scan_results').select('id')
      .eq('emp_id', empId).eq('is_current', false)
      .order('scanned_at', { ascending: false });
    if (allScans && allScans.length > 3) {
      const toDelete = allScans.slice(3).map(s => s.id);
      await supabase.from('scan_results').delete().in('id', toDelete);
    }

    // Check for role matches
    await supabase.from('employees').update({ no_match_notified: false }).eq('id', empId);
    const empSkills = Object.values(techStack).flat().filter(Boolean);
    const { data: activeRoles } = await supabase.from('roles').select('*').eq('status', 'active');
    const { data: empData } = await supabase.from('employees').select('no_match_notified, name').eq('id', empId).single();

    if (!(activeRoles || []).some(r => allMatch(empSkills, r.tech_stack || [])) && (activeRoles || []).length > 0 && !empData?.no_match_notified) {
      await supabase.from('employees').update({ no_match_notified: true }).eq('id', empId);
      await addHRNotif('no_match', empId, empData?.name || '', null, null,
        `${empData?.name || empId} (${empId}) scanned their CV but doesn't match requirements for any current open role.`);
    }

    res.json({ success: true, data: techStack, totalCount, fileName: job.fileName, pages: job.pages });
  } catch(err) {
    let msg = err.message;
    if (msg.includes('401') || msg.includes('api_key')) msg = 'AI authentication failed.';
    if (msg.includes('429')) msg = 'Too many requests. Wait and try again.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/status', (req, res) => res.json({ status: 'ready', version: '3.0' }));
app.listen(PORT, () => {
  console.log(`\n🚀 STACKSCAN v3.0 (Supabase) → http://localhost:${PORT}`);
  console.log('   HR: hrs@gmail.com / hrs@hrs2\n');
});
