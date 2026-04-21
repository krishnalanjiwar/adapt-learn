const express = require('express');
const bcrypt = require('bcrypt');
const supabase = require('../config/supabase');
const { requireEmployee } = require('../middleware/auth');
const { getEmpSkills, matchInfo, allMatch, addHRNotif, addEmpNotif, BCRYPT_ROUNDS } = require('../utils/helpers');
const router = express.Router();

/* ══════════════════════════════════
   EMPLOYEE — PROFILE & ROLES
══════════════════════════════════ */
router.get('/profile', requireEmployee, async (req, res) => {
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

router.get('/applications', requireEmployee, async (req, res) => {
  const { data } = await supabase.from('applications').select('*').eq('emp_id', req.session.user.id);
  res.json((data || []).map(a => ({
    roleId: a.role_id, roleTitle: a.role_title, status: a.status,
    appliedAt: a.applied_at, interviewDate: a.interview_date, note: a.note
  })));
});

router.get('/roles', requireEmployee, async (req, res) => {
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
router.post('/request-interview', requireEmployee, async (req, res) => {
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

router.post('/request-role', requireEmployee, async (req, res) => {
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
router.get('/notifications', requireEmployee, async (req, res) => {
  const { data } = await supabase.from('emp_notifications').select('*')
    .eq('emp_id', req.session.user.id)
    .order('created_at', { ascending: false });
  res.json((data || []).map(n => ({
    id: n.id, type: n.type, roleTitle: n.role_title, message: n.message,
    interviewDate: n.interview_date, read: n.read, createdAt: n.created_at
  })));
});

router.get('/notifications/count', requireEmployee, async (req, res) => {
  const { count } = await supabase.from('emp_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('emp_id', req.session.user.id).eq('read', false);
  res.json({ count: count || 0 });
});

router.put('/notifications/read-all', requireEmployee, async (req, res) => {
  await supabase.from('emp_notifications')
    .update({ read: true })
    .eq('emp_id', req.session.user.id).eq('read', false);
  res.json({ success: true });
});

router.put('/notifications/:id/read', requireEmployee, async (req, res) => {
  await supabase.from('emp_notifications')
    .update({ read: true })
    .eq('id', req.params.id).eq('emp_id', req.session.user.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   EMPLOYEE — CHANGE PASSWORD
══════════════════════════════════ */
router.put('/change-password', requireEmployee, async (req, res) => {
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

module.exports = router;
