const express = require('express');
const bcrypt = require('bcrypt');
const supabase = require('../config/supabase');
const router = express.Router();

/* ══════════════════════════════════
   AUTH
══════════════════════════════════ */
router.post('/login', async (req, res) => {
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
router.post('/logout', (req, res) => req.session.destroy(() => res.json({ success: true })));
router.get('/me', (req, res) => req.session.user ? res.json(req.session.user) : res.status(401).json({ error: 'Not logged in.' }));

module.exports = router;
