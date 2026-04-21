const express = require('express');
const supabase = require('../config/supabase');
const { requireHR } = require('../middleware/auth');
const { genId } = require('../utils/helpers');
const router = express.Router();

/* ══════════════════════════════════
   HR — ROLES
══════════════════════════════════ */
router.get('/', requireHR, async (req, res) => {
  const { data } = await supabase.from('roles').select('*').order('created_at', { ascending: false });
  res.json((data || []).map(r => ({
    id: r.id, title: r.title, department: r.department, description: r.description,
    techStack: r.tech_stack || [], status: r.status, headcount: r.headcount,
    deadline: r.deadline, createdAt: r.created_at
  })));
});

router.post('/', requireHR, async (req, res) => {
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

router.put('/:id', requireHR, async (req, res) => {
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

router.delete('/:id', requireHR, async (req, res) => {
  await supabase.from('roles').delete().eq('id', req.params.id);
  res.json({ success: true });
});

module.exports = router;
