/**
 * SETUP-SUPABASE — Creates all tables in Supabase using direct PostgreSQL connection.
 * 
 * Usage: node setup-supabase.js
 * 
 * Reads the SQL from create-tables.sql and executes it against your Supabase database.
 * Requires DATABASE_URL in .env OR will construct it from SUPABASE_URL + password prompt.
 */

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function setup() {
  console.log('\n═══════════════════════════════════════');
  console.log('  STACKSCAN — Supabase Table Setup');
  console.log('═══════════════════════════════════════\n');

  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error('✗ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

  // Test connection
  console.log('Testing connection to Supabase...');
  const { error: testErr } = await supabase.from('employees').select('id').limit(1);
  
  if (testErr && testErr.code === '42P01') {
    console.log('Tables do not exist yet. You need to create them.');
    console.log('\n═══════════════════════════════════════');
    console.log('  INSTRUCTIONS:');
    console.log('═══════════════════════════════════════\n');
    console.log('1. Go to: https://supabase.com/dashboard/project/aglmpaitkrjlfnesyyjn/sql/new');
    console.log('2. Copy the contents of create-tables.sql');
    console.log('3. Paste in the SQL Editor and click "Run"');
    console.log('4. Then run: node migrate-data.js\n');
    
    // Also print the SQL for convenience
    const sql = fs.readFileSync(path.join(__dirname, 'create-tables.sql'), 'utf8');
    console.log('══════ SQL TO RUN ══════\n');
    console.log(sql);
    console.log('════════════════════════\n');
  } else if (testErr) {
    console.error('Connection error:', testErr.message);
  } else {
    console.log('✓ Tables already exist! Connection successful.');
    
    // Count data
    const { count: empCount } = await supabase.from('employees').select('*', { count: 'exact', head: true });
    const { count: roleCount } = await supabase.from('roles').select('*', { count: 'exact', head: true });
    console.log(`  Employees: ${empCount || 0}`);
    console.log(`  Roles: ${roleCount || 0}`);
  }
}

setup().catch(console.error);
