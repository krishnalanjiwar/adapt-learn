/* ─── STACKSCAN — App Logic (JetBrains UI) ─── */

const CATS = {
  languages:            { label: 'Languages',             color: 'rgba(255,255,255,0.9)' },
  frameworks_libraries: { label: 'Frameworks & Libraries', color: 'rgba(255,255,255,0.75)' },
  databases:            { label: 'Databases',              color: 'rgba(255,255,255,0.65)' },
  cloud_devops:         { label: 'Cloud & DevOps',         color: 'rgba(255,255,255,0.75)' },
  tools_ides:           { label: 'Tools & IDEs',           color: 'rgba(255,255,255,0.65)' },
  other_technologies:   { label: 'Other Tech',             color: 'rgba(255,255,255,0.55)' }
};

const $ = id => document.getElementById(id);

const uploadSec  = $('uploadSection');
const procSec    = $('processingSection');
const resultsSec = $('resultsSection');
const errorSec   = $('errorSection');
const dropZone   = $('dropZone');
const fileInput  = $('fileInput');
const stackGrid  = $('stackGrid');
const totalCount = $('totalCount');
const resultFile = $('resultFileName');
const toast      = $('toast');
const procBar    = $('procBar');

let lastResults = null;

/* ── Drag & Drop ── */
dropZone.addEventListener('dragover',  e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', e => { if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('drag-over'); });
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  const f = e.dataTransfer.files[0];
  if (f) handleFile(f);
});
dropZone.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
});
dropZone.addEventListener('click', e => {
  if (!e.target.closest('.btn-run')) fileInput.click();
});
fileInput.addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) handleFile(f);
  fileInput.value = '';
});

/* ── File validation ── */
function handleFile(file) {
  const ext = '.' + file.name.split('.').pop().toLowerCase();
  if (!['.pdf', '.docx', '.doc'].includes(ext)) {
    showToast('only PDF and DOCX files are supported');
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    showToast('file too large — max 15MB');
    return;
  }
  processResume(file);
}

/* ── Terminal lines ── */
const LINES = [
  { lineId: 'termLine1', textId: 'tl1', tickId: 'tick1', cursorId: 'tc1' },
  { lineId: 'termLine2', textId: 'tl2', tickId: 'tick2', cursorId: 'tc2' },
  { lineId: 'termLine3', textId: 'tl3', tickId: 'tick3', cursorId: 'tc3' },
  { lineId: 'termLine4', textId: 'tl4', tickId: 'tick4', cursorId: 'tc4' }
];

function resetProc() {
  LINES.forEach(({ lineId, textId, tickId }) => {
    $(textId).textContent = '';
    $(tickId).classList.add('hidden');
    $(lineId).classList.remove('active', 'done');
    $(lineId).classList.add('dim');
  });
  procBar.style.width = '0%';
}

function typeText(el, text, speed = 13) {
  return new Promise(resolve => {
    el.textContent = '';
    let i = 0;
    const t = setInterval(() => {
      el.textContent += text[i++];
      if (i >= text.length) { clearInterval(t); resolve(); }
    }, speed);
  });
}

async function activateLine(idx, text) {
  const { lineId, textId } = LINES[idx];
  const line = $(lineId);
  line.classList.remove('dim');
  line.classList.add('active');
  await typeText($(textId), text);
}

function completeLine(idx) {
  const { lineId, tickId } = LINES[idx];
  $(lineId).classList.remove('active');
  $(lineId).classList.add('done');
  $(tickId).classList.remove('hidden');
}

function setProgress(pct) { procBar.style.width = pct + '%'; }

/* ── Two-step process ── */
async function processResume(file) {
  await show('processing');
  resetProc();
  $('processingFileName').textContent = `→ ${file.name}`;
  setBreadcrumb('Analyzing...');
  setTabLabel('analysis.running');

  activateLine(0, `stackscan.upload(${file.name})`);
  setProgress(10);

  const form = new FormData();
  form.append('resume', file);

  let uploadData;
  try {
    const res = await fetch('/api/upload', { method: 'POST', body: form });
    uploadData = await res.json();
    if (!res.ok) { showError('Upload Failed', uploadData.error || 'Could not read your file.'); return; }
  } catch { showError('Connection Error', 'Server unreachable. Is it running?'); return; }

  completeLine(0);
  setProgress(30);

  const pageLabel = uploadData.pages > 1 ? `${uploadData.pages} pages` : '1 page';
  await activateLine(1, `extracted ${pageLabel} · ${uploadData.wordCount.toLocaleString()} words`);
  completeLine(1);
  setProgress(50);

  await activateLine(2, 'llm.analyze() → tech_stack extraction...');
  setProgress(65);

  let analyzeData;
  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: uploadData.token })
    });
    analyzeData = await res.json();
    if (!res.ok) {
      if (analyzeData.notResume) showError('Not a Resume', analyzeData.error);
      else showError('Analysis Failed', analyzeData.error || 'Something went wrong. Please try again.');
      return;
    }
  } catch { showError('Connection Error', 'AI analysis failed. Please try again.'); return; }

  completeLine(2);
  setProgress(88);

  await activateLine(3, `complete → ${analyzeData.totalCount} technologies found ✓`);
  completeLine(3);
  setProgress(100);

  await new Promise(r => setTimeout(r, 500));

  renderResults(analyzeData);
  await show('results');
}

/* ── Error ── */
function showError(title, message) {
  $('errTitle').textContent   = title;
  $('errMessage').textContent = message;
  setBreadcrumb('Error');
  setTabLabel('error.log');
  show('error');
}

/* ── Render results ── */
function renderResults(data) {
  lastResults = data;
  resultFile.textContent = `→ ${data.fileName}`;
  animateCount(totalCount, data.totalCount);
  setBreadcrumb(`${data.totalCount} technologies`);
  setTabLabel(data.fileName);

  stackGrid.innerHTML = '';
  let sectionDelay = 0;

  // Update sidebar counts
  for (const [key] of Object.entries(CATS)) {
    const items = (data.data[key] || []).filter(i => i && i.trim());
    const el = $(`sc-${key}`);
    if (el) el.textContent = items.length > 0 ? items.length : '—';
  }

  for (const [key, cfg] of Object.entries(CATS)) {
    const items = (data.data[key] || []).filter(i => i && i.trim());
    if (!items.length) continue;

    const section = document.createElement('div');
    section.className = 'cat-section';
    section.id = `cat-${key}`;
    section.style.setProperty('--cat-color', cfg.color);
    section.style.animationDelay = `${sectionDelay}ms`;
    sectionDelay += 55;

    let pillDelay = sectionDelay;
    const pillsHTML = items.map((item, idx) => {
      const d = pillDelay + idx * 28;
      return `<span class="pill" style="animation-delay:${d}ms;--cat-color:${cfg.color}">${esc(item)}</span>`;
    }).join('');

    section.innerHTML = `
      <div class="cat-header">
        <span class="cat-dot"></span>
        <span class="cat-name">${cfg.label}</span>
        <span class="cat-count">${items.length}</span>
      </div>
      <div class="pills-wrap">${pillsHTML}</div>`;

    stackGrid.appendChild(section);
  }

  // Sidebar category click → scroll to category
  document.querySelectorAll('.sb-cat').forEach(el => {
    el.addEventListener('click', () => {
      const catId = `cat-${el.dataset.cat}`;
      const target = document.getElementById(catId);
      if (target && resultsSec && !resultsSec.classList.contains('hidden')) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
}

/* ── Copy all ── */
$('copyBtn').addEventListener('click', async () => {
  if (!lastResults) { showToast('no results to copy — run a scan first'); return; }
  let txt = `STACKSCAN REPORT\n${'─'.repeat(44)}\n${lastResults.fileName}\n${lastResults.totalCount} technologies detected\n\n`;
  for (const [key, cfg] of Object.entries(CATS)) {
    const items = (lastResults.data[key] || []).filter(i => i && i.trim());
    if (!items.length) continue;
    txt += `${cfg.label.toUpperCase()}\n`;
    items.forEach(i => { txt += `  · ${i}\n`; });
    txt += '\n';
  }
  try {
    await navigator.clipboard.writeText(txt);
    const btn = $('copyBtn');
    const orig = btn.textContent;
    btn.textContent = '✓ Copied!';
    btn.style.color = 'var(--syn-green)';
    btn.style.borderColor = 'var(--syn-green)';
    setTimeout(() => {
      btn.textContent = orig;
      btn.style.color = '';
      btn.style.borderColor = '';
    }, 2400);
  } catch { showToast('could not copy — please copy manually'); }
});

/* ── Reset buttons ── */
$('resetBtn').addEventListener('click', () => {
  stackGrid.innerHTML = '';
  lastResults = null;
  // Reset sidebar counts
  for (const key of Object.keys(CATS)) {
    const el = $(`sc-${key}`);
    if (el) el.textContent = '—';
  }
  setBreadcrumb('New Scan');
  setTabLabel('welcome.scan');
  show('upload');
});
$('errResetBtn').addEventListener('click', () => {
  setBreadcrumb('New Scan');
  setTabLabel('welcome.scan');
  show('upload');
});

/* ── Section transitions ── */
const PAGES = {
  upload: uploadSec, processing: procSec, results: resultsSec, error: errorSec
};

async function show(name) {
  const next = PAGES[name];
  if (!next) return;

  const current = Object.values(PAGES).find(p => !p.classList.contains('hidden'));
  if (current && current !== next) {
    current.classList.add('page-exit');
    await new Promise(r => setTimeout(r, 220));
    current.classList.add('hidden');
    current.classList.remove('page-exit');
  }

  next.classList.remove('hidden');
  next.classList.add('page-enter');
  next.scrollTop = 0;
  setTimeout(() => next.classList.remove('page-enter'), 500);
}

/* ── Helpers ── */
function setBreadcrumb(label) {
  const el = $('bcActive');
  if (el) el.textContent = label;
}

function setTabLabel(label) {
  const el = $('activeTabLabel');
  if (el) {
    // Truncate long filenames
    el.textContent = label.length > 28 ? label.slice(0, 25) + '...' : label;
  }
}

function animateCount(el, target) {
  const dur = 900, start = performance.now();
  const ease = t => 1 - Math.pow(1 - t, 4);
  const step = now => {
    const p = Math.min((now - start) / dur, 1);
    el.textContent = Math.round(ease(p) * target);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

function esc(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
