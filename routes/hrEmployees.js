const express = require('express');
const bcrypt = require('bcrypt');
const supabase = require('../config/supabase');
const { requireHR } = require('../middleware/auth');
const { genEmpId, genRawPass, getEmpSkills, addEmpNotif, BCRYPT_ROUNDS } = require('../utils/helpers');
const router = express.Router();

/* ══════════════════════════════════
   HR — EMPLOYEES
══════════════════════════════════ */
router.get('/', requireHR, async (req, res) => {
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

router.post('/', requireHR, async (req, res) => {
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

router.put('/:id', requireHR, async (req, res) => {
  const updates = {};
  if (req.body.name) updates.name = req.body.name.trim();
  if (req.body.department !== undefined) updates.department = req.body.department.trim();
  const { error } = await supabase.from('employees').update(updates).eq('id', req.params.id.toUpperCase());
  if (error) return res.status(404).json({ error: 'Not found.' });
  res.json({ success: true });
});

router.delete('/:id', requireHR, async (req, res) => {
  const uid = req.params.id.toUpperCase();
  await supabase.from('employees').delete().eq('id', uid);
  // Cascading deletes handle related data automatically
  res.json({ success: true });
});

router.post('/:id/reset-password', requireHR, async (req, res) => {
  const { data: emp } = await supabase.from('employees').select('*').eq('id', req.params.id.toUpperCase()).single();
  if (!emp) return res.status(404).json({ error: 'Not found.' });
  const raw = genRawPass();
  await supabase.from('employees')
    .update({ password_hash: await bcrypt.hash(raw, BCRYPT_ROUNDS) })
    .eq('id', emp.id);
  await addEmpNotif(emp.id, 'password_reset', '', 'Your password has been reset by HR. Please log in with your new credentials.');
  res.json({ success: true, id: emp.id, password: raw, name: emp.name });
});

router.get('/:id/techstack', requireHR, async (req, res) => {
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

module.exports = router;
