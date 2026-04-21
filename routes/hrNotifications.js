const express = require('express');
const supabase = require('../config/supabase');
const { requireHR } = require('../middleware/auth');
const { addEmpNotif } = require('../utils/helpers');
const router = express.Router();

/* ══════════════════════════════════
   HR — NOTIFICATIONS
══════════════════════════════════ */
router.get('/', requireHR, async (req, res) => {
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

router.get('/count', requireHR, async (req, res) => {
  const { count } = await supabase
    .from('hr_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('read', false).eq('archived', false);
  res.json({ count: count || 0 });
});

router.put('/read-all', requireHR, async (req, res) => {
  await supabase.from('hr_notifications').update({ read: true }).eq('read', false);
  res.json({ success: true });
});

router.put('/:id/read', requireHR, async (req, res) => {
  await supabase.from('hr_notifications').update({ read: true }).eq('id', req.params.id);
  res.json({ success: true });
});

router.put('/:id/accept', requireHR, async (req, res) => {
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

router.put('/:id/reject', requireHR, async (req, res) => {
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

router.put('/:id/schedule', requireHR, async (req, res) => {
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

router.put('/:id/shortlist', requireHR, async (req, res) => {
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

router.put('/:id/archive', requireHR, async (req, res) => {
  const { data: n } = await supabase.from('hr_notifications').select('*').eq('id', req.params.id).single();
  if (n) {
    await supabase.from('hr_notifications')
      .update({ archived: !n.archived, read: true }).eq('id', n.id);
  }
  res.json({ success: true });
});

router.delete('/:id', requireHR, async (req, res) => {
  await supabase.from('hr_notifications').delete().eq('id', req.params.id);
  res.json({ success: true });
});

module.exports = router;
