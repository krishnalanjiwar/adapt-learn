const crypto = require('crypto');
const bcrypt = require('bcrypt');
const supabase = require('../config/supabase');

const BCRYPT_ROUNDS = 10;

/* ══════════════════════════════════
   SKILL MATCHING
══════════════════════════════════ */
function norm(s) { return s.toLowerCase().replace(/[.\-_\s]/g, ''); }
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
async function genEmpId() {
  const { data } = await supabase.from('employees').select('id');
  const nums = (data || []).map(e => parseInt(e.id.replace('EMP',''),10)).filter(n=>!isNaN(n));
  return `EMP${String(nums.length ? Math.max(...nums)+1 : 1).padStart(3,'0')}`;
}
function genRawPass() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const base = Array.from(crypto.randomBytes(9)).map(b=>chars[b%chars.length]).join('');
  return base + '!7A';
}
function genId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

async function addHRNotif(type, empId, empName, roleId, roleTitle, message) {
  await supabase.from('hr_notifications').insert({
    id: genId('n'), type, emp_id: empId, emp_name: empName,
    role_id: roleId || null, role_title: roleTitle || null,
    message, read: false, archived: false,
    status: 'pending', interview_date: null, interview_note: '', shortlisted: false,
    created_at: new Date().toISOString()
  });
}

async function addEmpNotif(empId, type, roleTitle, message, interviewDate = null) {
  // Check if employee exists
  const { data: emp } = await supabase.from('employees').select('id').eq('id', empId).single();
  if (!emp) return;

  // Count existing notifications
  const { count } = await supabase
    .from('emp_notifications')
    .select('*', { count: 'exact', head: true })
    .eq('emp_id', empId);

  // Insert new notification
  await supabase.from('emp_notifications').insert({
    id: genId('en'), emp_id: empId, type, role_title: roleTitle || '',
    message, interview_date: interviewDate, read: false,
    created_at: new Date().toISOString()
  });

  // Trim to 50 notifications (delete oldest)
  if ((count || 0) >= 50) {
    const { data: oldest } = await supabase
      .from('emp_notifications')
      .select('id')
      .eq('emp_id', empId)
      .order('created_at', { ascending: true })
      .limit((count || 0) - 49);
    if (oldest?.length) {
      await supabase.from('emp_notifications')
        .delete()
        .in('id', oldest.map(n => n.id));
    }
  }
}

async function getEmpSkills(empId) {
  const { data: scan } = await supabase
    .from('scan_results')
    .select('*')
    .eq('emp_id', empId)
    .eq('is_current', true)
    .single();
  if (!scan) return { scan: null, skills: [] };
  const skills = [
    ...(scan.languages || []),
    ...(scan.frameworks_libraries || []),
    ...(scan.databases || []),
    ...(scan.cloud_devops || []),
    ...(scan.tools_ides || []),
    ...(scan.other_technologies || [])
  ].filter(Boolean);
  return { scan, skills };
}

module.exports = {
  BCRYPT_ROUNDS, norm, skillMatch, matchInfo, allMatch,
  genEmpId, genRawPass, genId,
  addHRNotif, addEmpNotif, getEmpSkills
};
