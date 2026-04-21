require('dotenv').config();
const express    = require('express');
const session    = require('express-session');
const FileStore  = require('session-file-store')(session);
const cors       = require('cors');
const fs         = require('fs');
const path       = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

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

app.use(express.static(path.join(__dirname, 'client/dist')));

// Fallback all unspecified routes to React router
app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(__dirname, 'client/dist/index.html'));
});

/* ══════════════════════════════════
   ROUTES
══════════════════════════════════ */
app.use('/api/auth',             require('./routes/auth'));
app.use('/api/hr/employees',     require('./routes/hrEmployees'));
app.use('/api/hr/roles',         require('./routes/hrRoles'));
app.use('/api/hr/notifications', require('./routes/hrNotifications'));
app.use('/api/emp',              require('./routes/employee'));
app.use('/api/emp/learning',     require('./routes/learning'));
app.use('/api/hr/learning',      require('./routes/learning'));
app.use('/api',                  require('./routes/upload'));

app.get('/api/status', (req, res) => res.json({ status: 'ready', version: '3.0' }));
app.listen(PORT, () => {
  console.log(`\n🚀 STACKSCAN v3.0 (Supabase) → http://localhost:${PORT}`);
  console.log('   HR: hrs@gmail.com / hrs@hrs2\n');
});
