const express = require('express');
const multer = require('multer');
const mammoth = require('mammoth');
const pdfParse = require('pdf-parse');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const Groq = require('groq-sdk');
const supabase = require('../config/supabase');
const { requireEmployee } = require('../middleware/auth');
const { allMatch, addHRNotif } = require('../utils/helpers');
const router = express.Router();

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = 'llama-3.3-70b-versatile';

/* ══════════════════════════════════
   RATE LIMITING
══════════════════════════════════ */
const uploadLimit = rateLimit({ windowMs: 15*60*1000, max: 10, message: { error: 'Too many uploads. Wait 15 minutes.' }, standardHeaders: true, legacyHeaders: false });

/* ══════════════════════════════════
   UPLOAD & ANALYZE
══════════════════════════════════ */
const storage = multer.diskStorage({
  destination: (req, file, cb) => { const d = path.join(__dirname, '..', 'uploads'); if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); cb(null, d); },
  filename: (req, file, cb) => cb(null, `cv_${Date.now()}${path.extname(file.originalname)}`)
});
const upload = multer({ storage, fileFilter: (req, file, cb) => { const ext = path.extname(file.originalname).toLowerCase(); ['.pdf', '.docx', '.doc'].includes(ext) ? cb(null, true) : cb(new Error('Only PDF/DOCX supported.')); }, limits: { fileSize: 15*1024*1024 } });

router.post('/upload', requireEmployee, uploadLimit, upload.single('resume'), async (req, res) => {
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

router.post('/analyze', requireEmployee, async (req, res) => {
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

module.exports = router;
