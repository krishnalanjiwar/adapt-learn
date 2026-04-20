/**
 * MIGRATE-DATA — Migrates existing db.json data into Supabase tables.
 * 
 * Usage: node migrate-data.js
 * 
 * Run this AFTER creating tables (via create-tables.sql in SQL Editor).
 * This reads the old db.json and inserts all data into the new normalized tables.
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const fs   = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'db.json');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function migrate() {
  console.log('\n═══════════════════════════════════════');
  console.log('  STACKSCAN — Data Migration');
  console.log('═══════════════════════════════════════\n');

  if (!fs.existsSync(DB_PATH)) {
    console.log('No db.json found. Nothing to migrate.');
    return;
  }

  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  let errors = 0;

  // 1. Migrate employees
  console.log(`Migrating ${db.employees?.length || 0} employees...`);
  for (const emp of (db.employees || [])) {
    const { error } = await supabase.from('employees').upsert({
      id: emp.id,
      password_hash: emp.passwordHash || emp.password || null,
      name: emp.name,
      department: emp.department || '',
      no_match_notified: emp.noMatchNotified || false,
      created_at: emp.createdAt || new Date().toISOString()
    }, { onConflict: 'id' });
    if (error) { console.error(`  ✗ Employee ${emp.id}:`, error.message); errors++; }
    else console.log(`  ✓ ${emp.id} — ${emp.name}`);

    // Migrate current scan result
    if (emp.lastScanResult) {
      // Mark all previous as not current
      await supabase.from('scan_results')
        .update({ is_current: false })
        .eq('emp_id', emp.id);

      const { error: scanErr } = await supabase.from('scan_results').insert({
        emp_id: emp.id,
        languages: emp.lastScanResult.languages || [],
        frameworks_libraries: emp.lastScanResult.frameworks_libraries || [],
        databases: emp.lastScanResult.databases || [],
        cloud_devops: emp.lastScanResult.cloud_devops || [],
        tools_ides: emp.lastScanResult.tools_ides || [],
        other_technologies: emp.lastScanResult.other_technologies || [],
        file_name: '',
        scanned_at: emp.lastScan || new Date().toISOString(),
        is_current: true
      });
      if (scanErr) { console.error(`  ✗ Scan for ${emp.id}:`, scanErr.message); errors++; }
      else console.log(`    ↳ Current scan result migrated`);
    }

    // Migrate scan history
    for (const hist of (emp.scanHistory || [])) {
      const { error: histErr } = await supabase.from('scan_results').insert({
        emp_id: emp.id,
        languages: hist.result?.languages || [],
        frameworks_libraries: hist.result?.frameworks_libraries || [],
        databases: hist.result?.databases || [],
        cloud_devops: hist.result?.cloud_devops || [],
        tools_ides: hist.result?.tools_ides || [],
        other_technologies: hist.result?.other_technologies || [],
        file_name: hist.fileName || '',
        scanned_at: hist.date || new Date().toISOString(),
        is_current: false
      });
      if (histErr) { console.error(`  ✗ Scan history for ${emp.id}:`, histErr.message); errors++; }
      else console.log(`    ↳ Scan history entry migrated`);
    }

    // Migrate interview requests → applications
    for (const req of (emp.interviewRequests || [])) {
      const { error: appErr } = await supabase.from('applications').upsert({
        emp_id: emp.id,
        role_id: req.roleId,
        role_title: req.roleTitle || '',
        status: req.status || 'pending',
        interview_date: req.interviewDate || null,
        note: req.note || '',
        applied_at: req.appliedAt || new Date().toISOString()
      }, { onConflict: 'emp_id,role_id', ignoreDuplicates: true });
      if (appErr) { console.error(`  ✗ Application ${emp.id}→${req.roleId}:`, appErr.message); errors++; }
    }

    // Migrate role requests
    for (const rt of (emp.requestedRoles || [])) {
      const { error: rrErr } = await supabase.from('role_requests').insert({
        emp_id: emp.id,
        role_title: rt,
        description: ''
      });
      if (rrErr) { console.error(`  ✗ Role request ${emp.id}→${rt}:`, rrErr.message); errors++; }
    }

    // Migrate employee notifications
    for (const n of (emp.empNotifications || [])) {
      const { error: enErr } = await supabase.from('emp_notifications').upsert({
        id: n.id,
        emp_id: emp.id,
        type: n.type,
        role_title: n.roleTitle || '',
        message: n.message || '',
        interview_date: n.interviewDate || null,
        read: n.read || false,
        created_at: n.createdAt || new Date().toISOString()
      }, { onConflict: 'id' });
      if (enErr) { console.error(`  ✗ EmpNotif ${n.id}:`, enErr.message); errors++; }
    }
  }

  // 2. Migrate roles
  console.log(`\nMigrating ${db.roles?.length || 0} roles...`);
  for (const role of (db.roles || [])) {
    const { error } = await supabase.from('roles').upsert({
      id: role.id,
      title: role.title,
      department: role.department || 'General',
      description: role.description || '',
      tech_stack: role.techStack || [],
      status: role.status || 'active',
      headcount: role.headcount || 1,
      deadline: role.deadline || null,
      created_at: role.createdAt || new Date().toISOString()
    }, { onConflict: 'id' });
    if (error) { console.error(`  ✗ Role ${role.id}:`, error.message); errors++; }
    else console.log(`  ✓ ${role.id} — ${role.title}`);
  }

  // 3. Migrate HR notifications
  console.log(`\nMigrating ${db.notifications?.length || 0} HR notifications...`);
  for (const n of (db.notifications || [])) {
    const { error } = await supabase.from('hr_notifications').upsert({
      id: n.id,
      type: n.type,
      emp_id: n.empId,
      emp_name: n.empName || '',
      role_id: n.roleId || null,
      role_title: n.roleTitle || null,
      message: n.message || '',
      read: n.read || false,
      archived: n.archived || false,
      status: n.status || 'pending',
      interview_date: n.interviewDate || null,
      interview_note: n.interviewNote || '',
      shortlisted: n.shortlisted || false,
      created_at: n.createdAt || new Date().toISOString()
    }, { onConflict: 'id' });
    if (error) { console.error(`  ✗ HRNotif ${n.id}:`, error.message); errors++; }
    else console.log(`  ✓ ${n.id} — ${n.type}`);
  }

  // 4. Migrate learning paths + modules
  console.log(`\nMigrating ${db.learningPaths?.length || 0} learning paths...`);
  for (const lp of (db.learningPaths || [])) {
    const { error } = await supabase.from('learning_paths').upsert({
      id: lp.id,
      emp_id: lp.empId,
      emp_name: lp.empName || '',
      role_id: lp.roleId || null,
      role_title: lp.roleTitle || '',
      missing_skills: lp.missingSkills || [],
      status: lp.status || 'in_progress',
      overall_progress: lp.overallProgress || 0,
      streak_current: lp.streak?.current || 0,
      streak_longest: lp.streak?.longest || 0,
      streak_last_active: lp.streak?.lastActiveDate || null,
      total_estimated_hours: lp.totalEstimatedHours || 0,
      created_at: lp.createdAt || new Date().toISOString(),
      updated_at: lp.updatedAt || new Date().toISOString()
    }, { onConflict: 'id' });
    if (error) { console.error(`  ✗ LearningPath ${lp.id}:`, error.message); errors++; }
    else console.log(`  ✓ ${lp.id} — ${lp.roleTitle}`);

    // Migrate modules
    for (const mod of (lp.modules || [])) {
      const { error: modErr } = await supabase.from('learning_modules').upsert({
        id: mod.id,
        path_id: lp.id,
        skill: mod.skill || '',
        title: mod.title || '',
        description: mod.description || '',
        estimated_hours: mod.estimatedHours || 20,
        difficulty: mod.difficulty || 'intermediate',
        prerequisites: mod.prerequisites || [],
        progress: mod.progress || 0,
        sections: mod.sections || [],
        quiz: mod.quiz || []
      }, { onConflict: 'id' });
      if (modErr) { console.error(`    ✗ Module ${mod.id}:`, modErr.message); errors++; }
      else console.log(`    ↳ Module: ${mod.skill}`);
    }
  }

  console.log(`\n═══════════════════════════════════════`);
  if (errors === 0) {
    console.log('  ✓ Migration complete! No errors.');
  } else {
    console.log(`  ⚠ Migration complete with ${errors} error(s).`);
  }
  console.log('═══════════════════════════════════════\n');
}

migrate().catch(console.error);
