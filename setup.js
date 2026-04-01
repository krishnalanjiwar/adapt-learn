/**
 * STACKSCAN — Server Setup Module
 * Automatically installs Ollama + pulls the AI model on your server.
 * Runs once. After this, the web platform is fully operational.
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, exec, execFile } = require('child_process');

const OLLAMA_MODEL = 'llama3.2';

// Where Ollama installs itself on Windows
const OLLAMA_EXE = path.join(
  process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
  'Programs', 'Ollama', 'ollama.exe'
);

// State object — frontend polls/streams this
const state = {
  phase: 'booting',      // booting | downloading_ollama | installing_ollama | starting_ollama | pulling_model | ready | error
  message: 'Starting up...',
  downloadPct: null,     // 0–100 during downloads
  error: null
};

function setState(phase, message, downloadPct = null) {
  state.phase = phase;
  state.message = message;
  state.downloadPct = downloadPct;
  console.log(`[setup] ${message}${downloadPct !== null ? ` (${downloadPct}%)` : ''}`);
}

/* ─── Check if ollama command exists ─── */
function ollamaPath() {
  // Try installed path first
  if (fs.existsSync(OLLAMA_EXE)) return OLLAMA_EXE;
  // Try PATH
  return 'ollama';
}

function isOllamaInstalled() {
  return new Promise(resolve => {
    if (fs.existsSync(OLLAMA_EXE)) return resolve(true);
    exec('ollama --version', err => resolve(!err));
  });
}

/* ─── Check if Ollama HTTP service is running ─── */
async function isOllamaRunning() {
  return new Promise(resolve => {
    const req = http.get('http://localhost:11434/api/tags', res => {
      resolve(res.statusCode === 200);
      res.resume();
    });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}

/* ─── Download file with redirect + progress support ─── */
function downloadFile(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);

    function doRequest(currentUrl, redirects) {
      if (redirects > 10) return reject(new Error('Too many redirects'));

      const mod = currentUrl.startsWith('https') ? https : http;

      mod.get(currentUrl, (res) => {
        // Follow any redirect (301, 302, 303, 307, 308)
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          const next = res.headers.location;
          if (!next) return reject(new Error('Redirect with no location'));
          res.resume(); // drain response
          doRequest(next, redirects + 1);
          return;
        }

        if (res.statusCode !== 200) {
          reject(new Error(`Download failed: HTTP ${res.statusCode} at ${currentUrl}`));
          return;
        }

        const total = parseInt(res.headers['content-length'] || '0', 10);
        let downloaded = 0;

        res.on('data', chunk => {
          downloaded += chunk.length;
          if (total > 0 && onProgress) {
            onProgress(Math.round((downloaded / total) * 100));
          }
        });

        res.pipe(file);
        file.on('finish', () => { file.close(); resolve(); });
        res.on('error', reject);

      }).on('error', reject);
    }

    doRequest(url, 0);
  });
}


/* ─── Download & Install Ollama on Windows ─── */
async function installOllama() {
  setState('downloading_ollama', 'Downloading Ollama installer...', 0);

  const installerPath = path.join(os.tmpdir(), 'OllamaSetup.exe');

  await downloadFile(
    'https://ollama.com/download/OllamaSetup.exe',
    installerPath,
    (pct) => setState('downloading_ollama', `Downloading Ollama... ${pct}%`, pct)
  );

  setState('installing_ollama', 'Installing Ollama on server...', null);

  // Silent install — /S flag suppresses all UI
  await new Promise((resolve, reject) => {
    execFile(installerPath, ['/S'], { timeout: 120000 }, (err) => {
      if (err) reject(new Error(`Install failed: ${err.message}`));
      else resolve();
    });
  });

  // Clean up installer
  try { fs.unlinkSync(installerPath); } catch {}

  // Give Windows a moment to finish writing files
  await delay(2000);
}

/* ─── Start Ollama serve ─── */
async function startOllama() {
  setState('starting_ollama', 'Starting Ollama service...');

  const exe = ollamaPath();
  const proc = spawn(exe, ['serve'], {
    detached: true,
    stdio: 'ignore',
    shell: false
  });
  proc.unref();

  // Wait up to 20s for Ollama API to be reachable
  for (let i = 0; i < 40; i++) {
    await delay(500);
    if (await isOllamaRunning()) return true;
  }
  return false;
}

/* ─── Check if model is already pulled ─── */
async function modelExists() {
  return new Promise(resolve => {
    const req = http.get('http://localhost:11434/api/tags', res => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        try {
          const data = JSON.parse(body);
          const models = (data.models || []).map(m => m.name);
          resolve(models.some(m => m.startsWith(OLLAMA_MODEL)));
        } catch { resolve(false); }
      });
    });
    req.on('error', () => resolve(false));
  });
}

/* ─── Pull model with progress ─── */
async function pullModel() {
  setState('pulling_model', `Downloading AI model (${OLLAMA_MODEL})...`, 0);

  const exe = ollamaPath();

  return new Promise((resolve, reject) => {
    const proc = spawn(exe, ['pull', OLLAMA_MODEL], { shell: false });

    const parseProgress = (text) => {
      // e.g. "pulling manifest ▕████████████████▏ 100%"
      const pct = text.match(/(\d+)%/);
      if (pct) {
        const p = parseInt(pct[1]);
        setState('pulling_model', `Downloading AI model... ${p}%`, p);
      }
    };

    proc.stdout.on('data', d => parseProgress(d.toString()));
    proc.stderr.on('data', d => parseProgress(d.toString()));

    proc.on('close', code => {
      if (code === 0) resolve();
      else reject(new Error(`Model pull failed (exit ${code})`));
    });
    proc.on('error', reject);
  });
}

/* ─── Utility ─── */
function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/* ─── MAIN SETUP FLOW ─── */
async function runSetup() {
  setState('booting', 'Checking server environment...');

  try {
    // 1. Install Ollama if not present
    const installed = await isOllamaInstalled();
    if (!installed) {
      console.log('[setup] Ollama not found — auto-installing...');
      await installOllama();
      console.log('[setup] Ollama installed successfully');
    } else {
      console.log('[setup] Ollama already installed ✓');
    }

    // 2. Start Ollama service if not running
    const running = await isOllamaRunning();
    if (!running) {
      const started = await startOllama();
      if (!started) throw new Error('Could not start Ollama service');
      console.log('[setup] Ollama service started ✓');
    } else {
      console.log('[setup] Ollama service already running ✓');
    }

    // 3. Pull model if not present
    const hasModel = await modelExists();
    if (!hasModel) {
      console.log(`[setup] Pulling model: ${OLLAMA_MODEL}...`);
      await pullModel();
      console.log(`[setup] Model ${OLLAMA_MODEL} ready ✓`);
    } else {
      console.log(`[setup] Model ${OLLAMA_MODEL} already present ✓`);
    }

    // 4. All done
    setState('ready', `AI engine ready (${OLLAMA_MODEL})`, 100);
    console.log('\n✅ STACKSCAN AI backend is fully operational\n');

  } catch (err) {
    state.phase = 'error';
    state.message = err.message;
    state.error = err.message;
    console.error('[setup] ERROR:', err.message);
  }
}

module.exports = { state, runSetup, OLLAMA_MODEL, isOllamaRunning, ollamaPath };
