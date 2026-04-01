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

const app  = express();
const PORT = process.env.PORT || 3000;
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = 'llama-3.3-70b-versatile';
const BCRYPT_ROUNDS = 10;

/* ══════════════════════════════════
   DATABASE
══════════════════════════════════ */
const DB_PATH = path.join(__dirname, 'data', 'db.json');
function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const init = { employees: [], roles: [], notifications: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(init, null, 2));
    return init;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}
function saveDB(db) { fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }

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
function norm(s) { return s.toLowerCase().replace(/[\.\-_\s]/g, ''); }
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
function genEmpId(db) {
  const nums = db.employees.map(e => parseInt(e.id.replace('EMP',''),10)).filter(n=>!isNaN(n));
  return `EMP${String(nums.length ? Math.max(...nums)+1 : 1).padStart(3,'0')}`;
}
function genRawPass() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const base = Array.from(crypto.randomBytes(9)).map(b=>chars[b%chars.length]).join('');
  return base + '!7A'; // ensure complexity
}
function addHRNotif(db, type, empId, empName, roleId, roleTitle, message) {
  db.notifications.unshift({
    id: `n_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    type, empId, empName,
    roleId: roleId||null, roleTitle: roleTitle||null,
    message, read: false, archived: false,
    status: 'pending', interviewDate: null, interviewNote: '', shortlisted: false,
    createdAt: new Date().toISOString()
  });
}
function addEmpNotif(db, empId, type, roleTitle, message, interviewDate=null) {
  const emp = db.employees.find(e=>e.id===empId);
  if (!emp) return;
  emp.empNotifications = emp.empNotifications||[];
  emp.empNotifications.unshift({
    id: `en_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    type, roleTitle, message, interviewDate, read: false,
    createdAt: new Date().toISOString()
  });
  emp.empNotifications = emp.empNotifications.slice(0,50);
}

/* ══════════════════════════════════
   AUTH
══════════════════════════════════ */
app.post('/api/auth/login', async (req,res) => {
  const { identifier, password } = req.body;
  if (!identifier||!password) return res.status(400).json({ error:'Missing credentials.' });

  if (identifier==='hrs@gmail.com' && password==='hrs@hrs2') {
    req.session.user = { role:'hr', id:'hr', name:'HR Manager' };
    return res.json({ success:true, role:'hr' });
  }

  const db = loadDB();
  const emp = db.employees.find(e=>e.id===identifier.toUpperCase());
  if (emp) {
    const ok = emp.passwordHash
      ? await bcrypt.compare(password, emp.passwordHash)
      : emp.password === password;
    if (ok) {
      if (!emp.passwordHash) { emp.passwordHash=await bcrypt.hash(password,BCRYPT_ROUNDS); delete emp.password; saveDB(db); }
      req.session.user = { role:'employee', id:emp.id, name:emp.name };
      return res.json({ success:true, role:'employee', name:emp.name, id:emp.id });
    }
  }
  res.status(401).json({ error:'Invalid ID or password.' });
});
app.post('/api/auth/logout', (req,res) => req.session.destroy(()=>res.json({success:true})));
app.get('/api/auth/me', (req,res) => req.session.user ? res.json(req.session.user) : res.status(401).json({error:'Not logged in.'}));

/* ══════════════════════════════════
   HR — EMPLOYEES
══════════════════════════════════ */
app.get('/api/hr/employees', requireHR, (req,res) => {
  const db = loadDB();
  res.json(db.employees.map(e=>({ id:e.id, name:e.name, department:e.department||'', createdAt:e.createdAt, lastScan:e.lastScan, interviewRequests:e.interviewRequests||[], requestedRoles:e.requestedRoles||[] })));
});
app.post('/api/hr/employees', requireHR, async (req,res) => {
  const { name, department } = req.body;
  if (!name?.trim()) return res.status(400).json({ error:'Name required.' });
  const db = loadDB();
  const id = genEmpId(db);
  const raw = genRawPass();
  db.employees.push({ id, passwordHash:await bcrypt.hash(raw,BCRYPT_ROUNDS), name:name.trim(), department:(department||'').trim(), createdAt:new Date().toISOString(), lastScan:null, lastScanResult:null, scanHistory:[], noMatchNotified:false, interviewRequests:[], requestedRoles:[], empNotifications:[] });
  saveDB(db);
  res.json({ success:true, id, password:raw, name:name.trim() });
});
app.put('/api/hr/employees/:id', requireHR, (req,res) => {
  const db = loadDB();
  const emp = db.employees.find(e=>e.id===req.params.id.toUpperCase());
  if (!emp) return res.status(404).json({ error:'Not found.' });
  if (req.body.name) emp.name = req.body.name.trim();
  if (req.body.department!==undefined) emp.department = req.body.department.trim();
  saveDB(db); res.json({ success:true });
});
app.delete('/api/hr/employees/:id', requireHR, (req,res) => {
  const db = loadDB();
  const uid = req.params.id.toUpperCase();
  db.employees = db.employees.filter(e=>e.id!==uid);
  db.notifications = db.notifications.filter(n=>n.empId!==uid);
  saveDB(db); res.json({ success:true });
});
app.post('/api/hr/employees/:id/reset-password', requireHR, async (req,res) => {
  const db = loadDB();
  const emp = db.employees.find(e=>e.id===req.params.id.toUpperCase());
  if (!emp) return res.status(404).json({ error:'Not found.' });
  const raw = genRawPass();
  emp.passwordHash = await bcrypt.hash(raw,BCRYPT_ROUNDS); delete emp.password;
  saveDB(db);
  addEmpNotif(db, emp.id, 'password_reset', '', 'Your password has been reset by HR. Please log in with your new credentials.');
  saveDB(db);
  res.json({ success:true, id:emp.id, password:raw, name:emp.name });
});
app.get('/api/hr/employees/:id/techstack', requireHR, (req,res) => {
  const db = loadDB();
  const emp = db.employees.find(e=>e.id===req.params.id.toUpperCase());
  if (!emp) return res.status(404).json({ error:'Not found.' });
  res.json({ id:emp.id, name:emp.name, lastScan:emp.lastScan, lastScanResult:emp.lastScanResult||null, scanHistory:emp.scanHistory||[] });
});

/* ══════════════════════════════════
   HR — ROLES
══════════════════════════════════ */
app.get('/api/hr/roles', requireHR, (req,res) => { const db=loadDB(); res.json(db.roles); });
app.post('/api/hr/roles', requireHR, (req,res) => {
  const { title, department, description, techStack, deadline, headcount } = req.body;
  if (!title||!techStack?.length) return res.status(400).json({ error:'Title and tech stack required.' });
  const db = loadDB();
  const role = { id:`role_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, title:title.trim(), department:(department||'General').trim(), description:(description||'').trim(), techStack:techStack.map(t=>t.trim()).filter(Boolean), status:'active', headcount:parseInt(headcount)||1, deadline:deadline||null, createdAt:new Date().toISOString() };
  db.roles.push(role); saveDB(db); res.json({ success:true, role });
});
app.put('/api/hr/roles/:id', requireHR, (req,res) => {
  const db = loadDB();
  const idx = db.roles.findIndex(r=>r.id===req.params.id);
  if (idx===-1) return res.status(404).json({ error:'Not found.' });
  const { title, department, description, techStack, status, deadline, headcount } = req.body;
  db.roles[idx] = { ...db.roles[idx], ...(title&&{title:title.trim()}), ...(department!==undefined&&{department:department.trim()}), ...(description!==undefined&&{description:description.trim()}), ...(techStack&&{techStack:techStack.map(t=>t.trim()).filter(Boolean)}), ...(status&&{status}), ...(deadline!==undefined&&{deadline}), ...(headcount&&{headcount:parseInt(headcount)||1}) };
  saveDB(db); res.json({ success:true, role:db.roles[idx] });
});
app.delete('/api/hr/roles/:id', requireHR, (req,res) => {
  const db = loadDB(); db.roles=db.roles.filter(r=>r.id!==req.params.id); saveDB(db); res.json({success:true});
});

/* ══════════════════════════════════
   HR — NOTIFICATIONS
══════════════════════════════════ */
app.get('/api/hr/notifications', requireHR, (req,res) => {
  const db = loadDB();
  let ns = db.notifications;
  const { type, archived } = req.query;
  if (type&&type!=='all') ns = ns.filter(n=>n.type===type);
  if (archived==='false') ns = ns.filter(n=>!n.archived);
  if (archived==='true')  ns = ns.filter(n=>n.archived);
  res.json(ns);
});
app.get('/api/hr/notifications/count', requireHR, (req,res) => {
  const db=loadDB(); res.json({ count: db.notifications.filter(n=>!n.read&&!n.archived).length });
});
app.put('/api/hr/notifications/read-all', requireHR, (req,res) => {
  const db=loadDB(); db.notifications.forEach(n=>n.read=true); saveDB(db); res.json({success:true});
});
app.put('/api/hr/notifications/:id/read', requireHR, (req,res) => {
  const db=loadDB(); const n=db.notifications.find(n=>n.id===req.params.id);
  if(n){n.read=true;saveDB(db);} res.json({success:true});
});
app.put('/api/hr/notifications/:id/accept', requireHR, (req,res) => {
  const db=loadDB(); const n=db.notifications.find(n=>n.id===req.params.id);
  if(!n) return res.status(404).json({error:'Not found.'});
  n.status='accepted'; n.read=true;
  const emp=db.employees.find(e=>e.id===n.empId);
  if(emp){ const r=(emp.interviewRequests||[]).find(r=>r.roleId===n.roleId); if(r) r.status='accepted';
    addEmpNotif(db,n.empId,'interview_accepted',n.roleTitle,`Your interview request for "${n.roleTitle}" has been accepted! HR will contact you shortly.`); }
  saveDB(db); res.json({success:true});
});
app.put('/api/hr/notifications/:id/reject', requireHR, (req,res) => {
  const db=loadDB(); const n=db.notifications.find(n=>n.id===req.params.id);
  if(!n) return res.status(404).json({error:'Not found.'});
  const { reason } = req.body;
  n.status='rejected'; n.read=true;
  const emp=db.employees.find(e=>e.id===n.empId);
  if(emp){ const r=(emp.interviewRequests||[]).find(r=>r.roleId===n.roleId); if(r) r.status='rejected';
    addEmpNotif(db,n.empId,'interview_rejected',n.roleTitle,`Your application for "${n.roleTitle}" was not selected.${reason?' Feedback: '+reason:''}`); }
  saveDB(db); res.json({success:true});
});
app.put('/api/hr/notifications/:id/schedule', requireHR, (req,res) => {
  const db=loadDB(); const n=db.notifications.find(n=>n.id===req.params.id);
  if(!n) return res.status(404).json({error:'Not found.'});
  const { date, note } = req.body;
  n.status='scheduled'; n.read=true; n.interviewDate=date||null; n.interviewNote=note||'';
  const emp=db.employees.find(e=>e.id===n.empId);
  if(emp){ const r=(emp.interviewRequests||[]).find(r=>r.roleId===n.roleId);
    if(r){r.status='scheduled';r.interviewDate=date;r.note=note||'';}
    const dStr = date ? new Date(date).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
    addEmpNotif(db,n.empId,'interview_scheduled',n.roleTitle,`Interview scheduled for "${n.roleTitle}"!${dStr?' Date: '+dStr:''}${note?' · '+note:''}`,date); }
  saveDB(db); res.json({success:true});
});
app.put('/api/hr/notifications/:id/shortlist', requireHR, (req,res) => {
  const db=loadDB(); const n=db.notifications.find(n=>n.id===req.params.id);
  if(!n) return res.status(404).json({error:'Not found.'});
  n.shortlisted=!n.shortlisted; n.status=n.shortlisted?'shortlisted':'pending';
  const emp=db.employees.find(e=>e.id===n.empId);
  if(emp&&n.shortlisted){ const r=(emp.interviewRequests||[]).find(r=>r.roleId===n.roleId); if(r) r.status='shortlisted';
    addEmpNotif(db,n.empId,'shortlisted',n.roleTitle,`You've been shortlisted for "${n.roleTitle}"! Stay tuned for next steps.`); }
  saveDB(db); res.json({success:true,shortlisted:n.shortlisted});
});
app.put('/api/hr/notifications/:id/archive', requireHR, (req,res) => {
  const db=loadDB(); const n=db.notifications.find(n=>n.id===req.params.id);
  if(n){n.archived=!n.archived;n.read=true;saveDB(db);} res.json({success:true});
});
app.delete('/api/hr/notifications/:id', requireHR, (req,res) => {
  const db=loadDB(); db.notifications=db.notifications.filter(n=>n.id!==req.params.id); saveDB(db); res.json({success:true});
});

/* ══════════════════════════════════
   EMPLOYEE — PROFILE & ROLES
══════════════════════════════════ */
app.get('/api/emp/profile', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  if(!emp) return res.status(404).json({error:'Not found.'});
  res.json({ id:emp.id, name:emp.name, department:emp.department||'', lastScan:emp.lastScan, lastScanResult:emp.lastScanResult, scanHistory:emp.scanHistory||[], interviewRequests:emp.interviewRequests||[], requestedRoles:emp.requestedRoles||[] });
});
app.get('/api/emp/applications', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  res.json(emp?.interviewRequests||[]);
});
app.get('/api/emp/roles', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  const empSkills = emp?.lastScanResult ? Object.values(emp.lastScanResult).flat().filter(Boolean) : [];
  const roles = db.roles.filter(r=>r.status==='active'||r.status==='filled').map(role=>{
    const { matched:matchedSkills, missing:missingSkills } = matchInfo(empSkills, role.techStack);
    const fullyMatched = empSkills.length>0 && missingSkills.length===0 && role.techStack.length>0;
    const matchPct = role.techStack.length ? Math.round(matchedSkills.length/role.techStack.length*100) : 0;
    const existing = (emp?.interviewRequests||[]).find(r=>r.roleId===role.id);
    return { ...role, matched:fullyMatched, matchPct, matchedSkills, missingSkills, alreadyRequested:!!existing, requestStatus:existing?.status||null };
  });
  res.json(roles);
});

/* ══════════════════════════════════
   EMPLOYEE — ACTIONS
══════════════════════════════════ */
app.post('/api/emp/request-interview', requireEmployee, (req,res) => {
  const { roleId } = req.body;
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id); const role=db.roles.find(r=>r.id===roleId);
  if(!emp||!role) return res.status(404).json({error:'Not found.'});
  if((emp.interviewRequests||[]).some(r=>r.roleId===roleId)) return res.status(400).json({error:'Already requested.'});
  const empSkills=Object.values(emp.lastScanResult||{}).flat().filter(Boolean);
  if(!allMatch(empSkills,role.techStack)) return res.status(403).json({error:'Tech stack does not meet requirements.'});
  emp.interviewRequests=emp.interviewRequests||[];
  emp.interviewRequests.push({ roleId:role.id, roleTitle:role.title, status:'pending', appliedAt:new Date().toISOString(), interviewDate:null, note:'' });
  addHRNotif(db,'interview_request',emp.id,emp.name,role.id,role.title,`${emp.name} (${emp.id}) requested an interview for "${role.title}" — all skills matched.`);
  saveDB(db); res.json({success:true});
});
app.post('/api/emp/request-role', requireEmployee, (req,res) => {
  const { roleTitle, description } = req.body;
  if(!roleTitle?.trim()) return res.status(400).json({error:'Role title required.'});
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  if(!emp) return res.status(404).json({error:'Not found.'});
  emp.requestedRoles=emp.requestedRoles||[];
  if(emp.requestedRoles.includes(roleTitle.trim())) return res.status(400).json({error:'Already requested.'});
  emp.requestedRoles.push(roleTitle.trim());
  addHRNotif(db,'role_request',emp.id,emp.name,null,roleTitle.trim(),`${emp.name} (${emp.id}) requested a new role: "${roleTitle.trim()}". Note: ${description||'N/A'}`);
  saveDB(db); res.json({success:true});
});

/* ══════════════════════════════════
   EMPLOYEE — NOTIFICATIONS
══════════════════════════════════ */
app.get('/api/emp/notifications', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  res.json(emp?.empNotifications||[]);
});
app.get('/api/emp/notifications/count', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  res.json({ count:(emp?.empNotifications||[]).filter(n=>!n.read).length });
});
app.put('/api/emp/notifications/read-all', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  if(emp){(emp.empNotifications||[]).forEach(n=>n.read=true);saveDB(db);}
  res.json({success:true});
});
app.put('/api/emp/notifications/:id/read', requireEmployee, (req,res) => {
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  const n=(emp?.empNotifications||[]).find(n=>n.id===req.params.id);
  if(n){n.read=true;saveDB(db);} res.json({success:true});
});

/* ══════════════════════════════════
   EMPLOYEE — CHANGE PASSWORD
══════════════════════════════════ */
app.put('/api/emp/change-password', requireEmployee, async (req,res) => {
  const { currentPassword, newPassword } = req.body;
  if(!currentPassword||!newPassword) return res.status(400).json({error:'Both passwords required.'});
  if(newPassword.length<6) return res.status(400).json({error:'Password must be at least 6 characters.'});
  const db=loadDB(); const emp=db.employees.find(e=>e.id===req.session.user.id);
  if(!emp) return res.status(404).json({error:'Not found.'});
  const ok = emp.passwordHash ? await bcrypt.compare(currentPassword,emp.passwordHash) : emp.password===currentPassword;
  if(!ok) return res.status(401).json({error:'Current password is incorrect.'});
  emp.passwordHash=await bcrypt.hash(newPassword,BCRYPT_ROUNDS); delete emp.password;
  saveDB(db); res.json({success:true});
});

/* ══════════════════════════════════
   RATE LIMITING
══════════════════════════════════ */
const uploadLimit = rateLimit({ windowMs:15*60*1000, max:10, message:{error:'Too many uploads. Wait 15 minutes.'}, standardHeaders:true, legacyHeaders:false });

/* ══════════════════════════════════
   UPLOAD & ANALYZE
══════════════════════════════════ */
const storage = multer.diskStorage({
  destination: (req,file,cb) => { const d=path.join(__dirname,'uploads'); if(!fs.existsSync(d))fs.mkdirSync(d,{recursive:true}); cb(null,d); },
  filename: (req,file,cb) => cb(null,`cv_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({ storage, fileFilter:(req,file,cb)=>{ const ext=path.extname(file.originalname).toLowerCase(); ['.pdf','.docx','.doc'].includes(ext)?cb(null,true):cb(new Error('Only PDF/DOCX supported.')); }, limits:{fileSize:15*1024*1024} });

app.post('/api/upload', requireEmployee, uploadLimit, upload.single('resume'), async (req,res) => {
  if(!req.file) return res.status(400).json({error:'No file uploaded.'});
  const filePath=req.file.path; const ext=path.extname(req.file.originalname).toLowerCase();
  try {
    let text='', pages=1;
    if(ext==='.pdf'){
      const buf=fs.readFileSync(filePath); let data;
      try{data=await pdfParse(buf,{version:'v2.0.550'});}catch{try{data=await pdfParse(buf);}catch(e2){fs.unlinkSync(filePath);return res.status(400).json({error:'Cannot read this PDF. Try re-saving or export as DOCX.'});}}
      text=data.text; pages=data.numpages||1;
    } else { const r=await mammoth.extractRawText({path:filePath}); text=r.value; }
    if(!text||text.trim().length<80){fs.unlinkSync(filePath);return res.status(400).json({error:'File appears empty or image-only.'});}
    const token=`job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    global.pendingJobs=global.pendingJobs||{};
    global.pendingJobs[token]={ text, fileName:req.file.originalname, pages, wordCount:text.split(/\s+/).length, empId:req.session.user.id, createdAt:Date.now() };
    setTimeout(()=>{delete global.pendingJobs[token];},300000);
    fs.unlinkSync(filePath);
    res.json({success:true,token,fileName:req.file.originalname,pages,wordCount:text.split(/\s+/).length});
  } catch(err){ if(fs.existsSync(filePath))fs.unlinkSync(filePath); res.status(500).json({error:'Failed to read file: '+err.message}); }
});

app.post('/api/analyze', requireEmployee, async (req,res) => {
  const { token } = req.body;
  const job=global.pendingJobs?.[token];
  if(!job) return res.status(404).json({error:'Session expired. Upload again.'});
  delete global.pendingJobs[token];
  try {
    const completion=await groq.chat.completions.create({ model:MODEL, temperature:0.1, max_tokens:2048, response_format:{type:'json_object'}, messages:[
      { role:'system', content:`You are an expert technical CV/resume validator and analyzer.\nSTEP 1 — VALIDATE: Determine if this is a CV/resume. Signs it IS: work experience, skills, education, contact info.\nSTEP 2 — EXTRACT (only if CV): Extract every technology: programming languages, frameworks, databases, cloud platforms, DevOps tools, testing frameworks, build tools, IDEs, version control, APIs, monitoring tools.\nEXCLUDE: soft skills, methodologies, company names, job titles.\nReturn ONLY JSON:\n{"is_resume":true,"not_resume_reason":"","languages":[],"frameworks_libraries":[],"databases":[],"cloud_devops":[],"tools_ides":[],"other_technologies":[]}` },
      { role:'user', content:`Analyze this document:\n\n${job.text}` }
    ]});
    const raw=completion.choices[0]?.message?.content||'{}';
    let parsed; try{parsed=JSON.parse(raw);}catch{throw new Error('AI returned unexpected format.');}
    if(parsed.is_resume===false) return res.status(422).json({error:`Not a CV/resume. ${parsed.not_resume_reason||'Upload your professional resume.'}`,notResume:true});
    const techStack={ languages:(parsed.languages||[]).filter(Boolean), frameworks_libraries:(parsed.frameworks_libraries||[]).filter(Boolean), databases:(parsed.databases||[]).filter(Boolean), cloud_devops:(parsed.cloud_devops||[]).filter(Boolean), tools_ides:(parsed.tools_ides||[]).filter(Boolean), other_technologies:(parsed.other_technologies||[]).filter(Boolean) };
    const totalCount=Object.values(techStack).reduce((s,a)=>s+a.length,0);
    if(totalCount===0) return res.status(422).json({error:'No technical skills found. This tool is for tech professionals.',notResume:true});

    // Save to employee profile + scan history
    const db=loadDB(); const emp=db.employees.find(e=>e.id===(job.empId||req.session.user.id));
    if(emp){
      emp.scanHistory=emp.scanHistory||[];
      if(emp.lastScan&&emp.lastScanResult) emp.scanHistory.unshift({result:emp.lastScanResult,fileName:job.fileName,date:emp.lastScan});
      emp.scanHistory=emp.scanHistory.slice(0,3);
      emp.lastScan=new Date().toISOString(); emp.lastScanResult=techStack; emp.noMatchNotified=false;
      const empSkills=Object.values(techStack).flat().filter(Boolean);
      const activeRoles=db.roles.filter(r=>r.status==='active');
      if(!activeRoles.some(r=>allMatch(empSkills,r.techStack))&&activeRoles.length>0&&!emp.noMatchNotified){
        emp.noMatchNotified=true;
        addHRNotif(db,'no_match',emp.id,emp.name,null,null,`${emp.name} (${emp.id}) scanned their CV but doesn't match requirements for any current open role.`);
      }
      saveDB(db);
    }
    res.json({success:true,data:techStack,totalCount,fileName:job.fileName,pages:job.pages});
  } catch(err){
    let msg=err.message;
    if(msg.includes('401')||msg.includes('api_key')) msg='AI authentication failed.';
    if(msg.includes('429')) msg='Too many requests. Wait and try again.';
    res.status(500).json({error:msg});
  }
});

app.get('/api/status',(req,res)=>res.json({status:'ready',version:'3.0'}));
app.listen(PORT,()=>{
  console.log(`\n🚀 STACKSCAN v3.0 → http://localhost:${PORT}`);
  console.log('   HR: hrs@gmail.com / hrs@hrs2\n');
});
