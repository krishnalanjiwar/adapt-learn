const requireAuth     = (req, res, next) => req.session.user ? next() : res.status(401).json({ error: 'Not authenticated.' });
const requireHR       = (req, res, next) => req.session.user?.role === 'hr'       ? next() : res.status(403).json({ error: 'HR access required.' });
const requireEmployee = (req, res, next) => req.session.user?.role === 'employee' ? next() : res.status(403).json({ error: 'Employee access required.' });

module.exports = { requireAuth, requireHR, requireEmployee };
