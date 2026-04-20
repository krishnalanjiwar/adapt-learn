/**
 * DB-SYNC — Transparent Supabase (PostgreSQL) ↔ db.json Synchronization Layer
 * 
 * This module keeps your local db.json file in perfect sync with Supabase.
 * The Express server (server.js) continues to read/write db.json as usual —
 * this layer invisibly persists everything to Supabase in the background.
 * 
 * Flow:
 *   1. Connect to Supabase
 *   2. On startup: Load Supabase data → write to db.json (Supabase is source of truth)
 *   3. Watch db.json for changes → push updates to Supabase (debounced)
 *   4. If Supabase table is empty on first run, seed it from the existing db.json
 */

const { createClient } = require('@supabase/supabase-js');
const fs   = require('fs');
const path = require('path');

const DB_PATH     = path.join(__dirname, 'data', 'db.json');
const DEBOUNCE_MS = 800;  // Wait 800ms after last write before syncing to Supabase
const TABLE_NAME  = 'app_state';
const ROW_KEY     = 'main';

let supabase        = null;
let isSyncingToFile = false;   // Guard: true when WE are writing to db.json (ignore our own writes)
let debounceTimer   = null;

/* ══════════════════════════════════
   CORE SYNC LOGIC
══════════════════════════════════ */

/**
 * Load data FROM Supabase → write INTO db.json
 */
async function supabaseToFile() {
  const { data: row, error } = await supabase
    .from(TABLE_NAME)
    .select('employees, roles, notifications, learning_paths')
    .eq('id', ROW_KEY)
    .single();

  if (error || !row) return false;

  const data = {
    employees:     row.employees      || [],
    roles:         row.roles          || [],
    notifications: row.notifications  || [],
    learningPaths: row.learning_paths || []
  };

  isSyncingToFile = true;
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
  isSyncingToFile = false;

  return true;
}

/**
 * Load data FROM db.json → upsert INTO Supabase
 */
async function fileToSupabase() {
  if (!fs.existsSync(DB_PATH)) return;

  let data;
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    data = JSON.parse(raw);
  } catch (err) {
    console.error('[db-sync] Failed to parse db.json, skipping sync:', err.message);
    return;
  }

  const { error } = await supabase
    .from(TABLE_NAME)
    .upsert({
      id:             ROW_KEY,
      employees:      data.employees     || [],
      roles:          data.roles         || [],
      notifications:  data.notifications || [],
      learning_paths: data.learningPaths || [],
      updated_at:     new Date().toISOString()
    }, { onConflict: 'id' });

  if (error) {
    console.error('[db-sync] Supabase upsert error:', error.message);
  }
}

/**
 * Watch db.json for changes and sync to Supabase (debounced)
 */
function watchFile() {
  if (!fs.existsSync(DB_PATH)) return;

  fs.watch(DB_PATH, { persistent: false }, (eventType) => {
    if (eventType !== 'change') return;
    if (isSyncingToFile) return;  // Ignore writes that WE triggered

    // Debounce: wait for writes to settle before syncing
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      try {
        await fileToSupabase();
        console.log('[db-sync] ✓ db.json → Supabase synced');
      } catch (err) {
        console.error('[db-sync] Sync error:', err.message);
      }
    }, DEBOUNCE_MS);
  });

  console.log('[db-sync] Watching db.json for changes...');
}

/* ══════════════════════════════════
   INITIALIZATION
══════════════════════════════════ */
async function init() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    console.error('[db-sync] ✗ SUPABASE_URL or SUPABASE_ANON_KEY not set in .env — Supabase sync disabled.');
    console.error('[db-sync]   The server will still work using local db.json only.');
    return false;
  }

  try {
    supabase = createClient(url, key);

    // Verify connection by checking table access
    const { data: existing, error } = await supabase
      .from(TABLE_NAME)
      .select('id')
      .eq('id', ROW_KEY)
      .single();

    if (error && error.code === 'PGRST116') {
      // Row not found — first run, seed from db.json
      console.log('[db-sync] ✓ Connected to Supabase');
      console.log('[db-sync] First run detected — seeding Supabase from db.json...');
      await fileToSupabase();
      console.log('[db-sync] ✓ Seeded Supabase from db.json');
    } else if (error) {
      // Real error (table doesn't exist, auth issue, etc.)
      throw new Error(error.message);
    } else if (existing) {
      // Supabase has data → load it into db.json (Supabase is source of truth)
      console.log('[db-sync] ✓ Connected to Supabase');
      await supabaseToFile();
      console.log('[db-sync] ✓ Loaded data from Supabase → db.json');
    }

    // Start watching for changes
    watchFile();
    return true;

  } catch (err) {
    console.error('[db-sync] ✗ Supabase connection failed:', err.message);
    console.error('[db-sync]   The server will still work using local db.json only.');
    return false;
  }
}

module.exports = { init };
