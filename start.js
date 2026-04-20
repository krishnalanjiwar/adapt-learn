/**
 * START — Entry point that initializes Supabase sync, then boots the Express server.
 * 
 * Usage:  node start.js
 * 
 * This file does NOT modify server.js in any way.
 * It simply:
 *   1. Loads environment variables
 *   2. Connects to Supabase and syncs db.json
 *   3. Then requires server.js which starts Express as usual
 */

require('dotenv').config();
const dbSync = require('./db-sync');

(async () => {
  console.log('\n═══════════════════════════════════════');
  console.log('  STACKSCAN v3.0 — Supabase Sync Layer');
  console.log('═══════════════════════════════════════\n');

  const connected = await dbSync.init();

  if (connected) {
    console.log('[start] Supabase sync active — all changes will be persisted to cloud.\n');
  } else {
    console.log('[start] Running in local-only mode (db.json).\n');
  }

  // Boot the original server — completely untouched
  require('./server');
})();
