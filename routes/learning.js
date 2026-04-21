const express = require('express');
const Groq = require('groq-sdk');
const supabase = require('../config/supabase');
const { requireEmployee } = require('../middleware/auth');
const { requireHR } = require('../middleware/auth');
const { genId, matchInfo, getEmpSkills, addHRNotif, addEmpNotif } = require('../utils/helpers');
const router = express.Router();

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = 'llama-3.3-70b-versatile';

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

/* ══════════════════════════════════
   EMPLOYEE — LEARNING ACADEMY
══════════════════════════════════ */
router.post('/generate', requireEmployee, async (req, res) => {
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

router.get('/', requireEmployee, async (req, res) => {
  const { data: paths } = await supabase.from('learning_paths').select('*')
    .eq('emp_id', req.session.user.id).neq('status', 'abandoned');
  const result = [];
  for (const lp of (paths || [])) {
    const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
    result.push(formatLP(lp, modules));
  }
  res.json(result);
});

router.get('/:id', requireEmployee, async (req, res) => {
  const { data: lp } = await supabase.from('learning_paths').select('*')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });
  const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
  res.json(formatLP(lp, modules));
});

router.put('/:id/section/:secId/toggle', requireEmployee, async (req, res) => {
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

router.put('/:id/section/:secId/notes', requireEmployee, async (req, res) => {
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

router.post('/:id/quiz/:modId', requireEmployee, async (req, res) => {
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

router.delete('/:id', requireEmployee, async (req, res) => {
  const { data: lp } = await supabase.from('learning_paths').select('id')
    .eq('id', req.params.id).eq('emp_id', req.session.user.id).single();
  if (!lp) return res.status(404).json({ error: 'Not found.' });
  await supabase.from('learning_paths').update({ status: 'abandoned' }).eq('id', lp.id);
  res.json({ success: true });
});

/* ══════════════════════════════════
   HR — LEARNING HUB
══════════════════════════════════ */
router.get('/hr', requireHR, async (req, res) => {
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

router.get('/hr/:empId', requireHR, async (req, res) => {
  const { data: paths } = await supabase.from('learning_paths').select('*')
    .eq('emp_id', req.params.empId.toUpperCase()).neq('status', 'abandoned');
  const result = [];
  for (const lp of (paths || [])) {
    const { data: modules } = await supabase.from('learning_modules').select('*').eq('path_id', lp.id);
    result.push(formatLP(lp, modules));
  }
  res.json(result);
});

router.post('/hr/:pathId/resource', requireHR, async (req, res) => {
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

module.exports = router;
