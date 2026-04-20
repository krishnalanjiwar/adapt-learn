/* ══════════════════════════════════════════════════
   ADAPTLEARN — Employee Portal (Monochrome)
   ══════════════════════════════════════════════════ */
let prof=null,rolesD=[],apps=[],paths=[],notifs=[],me=null;

(async()=>{
  try{
    me=await api('/api/auth/me');
    if(!me||me.role!=='employee'){location.href='/login.html';return;}
    document.getElementById('uName').textContent=me.name||me.id;
    document.getElementById('uAvatar').textContent=(me.name||'E')[0].toUpperCase();
    await load();
    setInterval(pollBadge,25000);
  }catch{location.href='/login.html';}
})();

async function api(u,o={}){
  const r=await fetch(u,{headers:{'Content-Type':'application/json',...o.headers},...o});
  const d=await r.json();
  if(!r.ok){
    if(r.status===401||r.status===403) location.replace('/login.html');
    throw new Error(d.error||'Failed');
  }
  return d;
}
async function load(){
  try{
    [prof,rolesD,apps,paths,notifs]=await Promise.all([api('/api/emp/profile'),api('/api/emp/roles'),api('/api/emp/applications'),api('/api/emp/learning'),api('/api/emp/notifications')]);
    renderProf();renderRoles();renderApps();renderLearn();renderNotifs();pollBadge();
  }catch(e){toast(e.message,1);}
}

function go(t){
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(n=>n.classList.remove('active'));
  document.getElementById('p-'+t)?.classList.add('active');
  document.querySelector(`[data-tab="${t}"]`)?.classList.add('active');
  const T={profile:'Profile',scanner:'CV Scanner',roles:'Browse Roles',apps:'Applications',learning:'Learning',notifs:'Notifications',settings:'Settings'};
  document.getElementById('pageTitle').textContent=T[t]||t;
  document.getElementById('sidebar').classList.remove('open');
}

/* ── Profile ── */
function renderProf(){
  if(!prof)return;
  const ini=prof.name.split(' ').map(n=>n[0]).join('').toUpperCase().substring(0,2);
  document.getElementById('profSection').innerHTML=`
    <div class="profile-hero anim">
      <div class="p-avatar">${ini}</div>
      <div class="p-info">
        <h2>${esc(prof.name)}</h2>
        <div class="p-meta"><span class="mono">${prof.id}</span> · ${esc(prof.department||'No department')}${prof.lastScan?' · Scanned '+ago(prof.lastScan):''}</div>
      </div>
    </div>`;

  const r=prof.lastScanResult;
  if(!r){document.getElementById('profStack').innerHTML=`<div class="empty"><div class="empty-mark">↑</div><h3>No tech stack</h3><p>Upload your CV in the Scanner tab.</p><button class="btn btn-fill mt-16" onclick="go('scanner')">Go to Scanner →</button></div>`;return;}
  const cats=[['Languages',r.languages],['Frameworks',r.frameworks_libraries],['Databases',r.databases],['Cloud / DevOps',r.cloud_devops],['Tools',r.tools_ides],['Other',r.other_technologies]].filter(([,a])=>a?.length);
  const total=Object.values(r).reduce((s,a)=>s+(a?.length||0),0);
  document.getElementById('profStack').innerHTML=`
    <div class="scan-stats anim">${[['Skills',total],['Categories',cats.length],['Matches',rolesD.filter(x=>x.matched).length]].map(([l,v])=>`<div class="scan-stat-box"><div class="sv">${v}</div><div class="sl">${l}</div></div>`).join('')}</div>
    ${cats.map(([c,s])=>`<div class="scan-cat"><h5>${c} (${s.length})</h5><div class="flex wrap gap-8">${s.map(t=>`<span class="tag tag-matched">${esc(t)}</span>`).join('')}</div></div>`).join('')}`;
}

/* ── Scanner ── */
const dz=document.getElementById('dropZone');
['dragover','dragenter'].forEach(e=>dz?.addEventListener(e,ev=>{ev.preventDefault();dz.classList.add('over');}));
['dragleave','drop'].forEach(e=>dz?.addEventListener(e,ev=>{ev.preventDefault();dz.classList.remove('over');}));
dz?.addEventListener('drop',ev=>{if(ev.dataTransfer.files.length)doScan(ev.dataTransfer.files[0]);});
function pickFile(inp){if(inp.files.length)doScan(inp.files[0]);}

async function doScan(file){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['pdf','docx','doc'].includes(ext)){toast('Only PDF/DOCX.',1);return;}
  if(file.size>15*1024*1024){toast('Max 15MB.',1);return;}
  const termEl=document.getElementById('scanTerm'),term=document.getElementById('termOut'),resEl=document.getElementById('scanRes');
  termEl.classList.remove('hidden');resEl.classList.add('hidden');term.innerHTML='';

  function log(m,c=''){const l=document.createElement('div');l.className='t-line '+c;l.innerHTML=`<span class="t-pre">▸</span> ${esc(m)}`;term.appendChild(l);term.scrollTop=term.scrollHeight;}

  log('File: '+file.name+' ('+Math.round(file.size/1024)+'KB)');
  log('Uploading...');
  const fd=new FormData();fd.append('resume',file);
  try{
    const ur=await fetch('/api/upload',{method:'POST',body:fd});
    const ud=await ur.json();
    if(!ur.ok){log(ud.error||'Upload failed.','t-err');return;}
    log('Upload complete — '+ud.pages+' page(s), ~'+ud.wordCount+' words','t-ok');
    log('Initializing analysis engine...');await delay(500);
    log('Parsing document...');await delay(300);
    log('Running AI skill extraction...');await delay(300);

    const ar=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:ud.token})});
    const ad=await ar.json();
    if(!ar.ok){log(ad.error||'Analysis failed.','t-err');return;}

    log('Complete — '+ad.totalCount+' technologies identified.','t-ok');
    const d=ad.data;
    const cats=[['Languages',d.languages],['Frameworks',d.frameworks_libraries],['Databases',d.databases],['Cloud / DevOps',d.cloud_devops],['Tools',d.tools_ides],['Other',d.other_technologies]].filter(([,a])=>a?.length);
    resEl.classList.remove('hidden');
    resEl.innerHTML=`
      <div class="anim">
        <div class="between mb-16"><h3>Results</h3><span class="badge badge-active">${ad.totalCount} found</span></div>
        <div class="scan-stats">${[['Technologies',ad.totalCount],['Categories',cats.length],['Pages',ad.pages]].map(([l,v])=>`<div class="scan-stat-box"><div class="sv">${v}</div><div class="sl">${l}</div></div>`).join('')}</div>
        ${cats.map(([c,s])=>`<div class="scan-cat"><h5>${c} (${s.length})</h5><div class="flex wrap gap-8">${s.map(t=>`<span class="tag tag-matched">${esc(t)}</span>`).join('')}</div></div>`).join('')}
        <button class="btn btn-fill mt-16" onclick="go('roles')">Browse Roles →</button>
      </div>`;
    await load();
  }catch(e){log('Error: '+e.message,'t-err');}
}

/* ── Roles ── */
function renderRoles(){
  const q=(document.getElementById('roleQ')?.value||'').toLowerCase();
  const f=rolesD.filter(r=>r.title.toLowerCase().includes(q)||(r.department||'').toLowerCase().includes(q)||r.techStack.some(t=>t.toLowerCase().includes(q))).sort((a,b)=>b.matchPct-a.matchPct);
  document.getElementById('roleGrid').innerHTML=f.length?f.map(r=>{
    const pct=r.matchPct;const offset=126-(126*pct/100);
    const can=r.matched&&!r.alreadyRequested&&r.status==='active';
    return `
    <div class="role-browse ${r.matched?'matched':''} anim">
      <div class="flex gap-16 items-center mb-16">
        <div class="match-circle"><svg viewBox="0 0 44 44"><circle class="bg-ring" cx="22" cy="22" r="20"/><circle class="fg-ring" cx="22" cy="22" r="20" style="stroke-dashoffset:${offset}"/></svg>${pct}%</div>
        <div style="flex:1;min-width:0"><h4 style="margin-bottom:2px">${esc(r.title)}</h4><div class="xs muted">${esc(r.department||'General')} · ${r.headcount} seat${r.headcount>1?'s':''}</div></div>
      </div>
      ${r.description?`<p class="sm dim mb-16">${esc(r.description).substring(0,100)}</p>`:''}
      <div class="label mb-8">Required</div>
      <div class="flex wrap gap-8 mb-16">${r.techStack.map(t=>{const m=r.matchedSkills?.includes(t);return`<span class="tag${m?' tag-matched':''}">${m?'✓ ':'— '}${esc(t)}</span>`;}).join('')}</div>
      <div class="flex gap-8">${can?`<button class="btn btn-fill btn-sm" onclick="reqInterview('${r.id}')">Request Interview</button>`:''}${r.alreadyRequested?`<span class="badge${r.requestStatus==='accepted'?' badge-active':''}">${r.requestStatus||'applied'}</span>`:''}${!r.matched&&r.missingSkills?.length&&r.status==='active'?`<button class="btn btn-sm" onclick="startLearn('${r.id}')">Learn Missing →</button>`:''}</div>
    </div>`;
  }).join(''):`<div class="empty" style="grid-column:1/-1"><div class="empty-mark">—</div><h3>No roles</h3><p>Check back for new opportunities.</p></div>`;
}

async function reqInterview(id){try{await api('/api/emp/request-interview',{method:'POST',body:JSON.stringify({roleId:id})});toast('Request sent.');await load();}catch(e){toast(e.message,1);}}
function reqRoleModal(){
  modal('Request Role',`<p class="sm dim mb-16">Don't see a fit? Request a new role.</p><div class="col gap-16"><div class="field"><label>Title</label><input type="text" id="rrTitle" placeholder="e.g. Data Engineer"></div><div class="field"><label>Notes</label><textarea id="rrDesc" placeholder="Why you'd be a good fit..."></textarea></div></div>`,`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="submitRR()">Submit</button>`);
}
async function submitRR(){
  const t=document.getElementById('rrTitle').value.trim();if(!t){toast('Title required.',1);return;}
  try{await api('/api/emp/request-role',{method:'POST',body:JSON.stringify({roleTitle:t,description:document.getElementById('rrDesc').value})});closeModal();toast('Submitted.');}catch(e){toast(e.message,1);}
}

/* ── Applications ── */
function renderApps(){
  const el=document.getElementById('appList');
  if(!apps.length){el.innerHTML='<div class="empty"><div class="empty-mark">—</div><h3>No applications</h3><p>Browse roles and request interviews.</p></div>';return;}
  el.innerHTML=`<div class="card" style="padding:0;overflow:hidden">${apps.map(a=>`
    <div class="app-row"><div class="app-dot ${a.status}"></div><div style="flex:1;min-width:0"><div class="bold sm">${esc(a.roleTitle)}</div><div class="xs muted mono">${ago(a.appliedAt)}${a.interviewDate?' · '+new Date(a.interviewDate).toLocaleDateString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):''}</div></div><span class="badge${a.status==='accepted'?' badge-active':''}">${a.status}</span></div>
  `).join('')}</div>`;
}

/* ── Learning ── */
async function startLearn(roleId){
  try{toast('Generating path with AI...');const d=await api('/api/emp/learning/generate',{method:'POST',body:JSON.stringify({roleId})});toast('Path created.');await load();go('learning');}catch(e){toast(e.message,1);}
}

function renderLearn(){
  const el=document.getElementById('learnBox');
  if(!paths.length){el.innerHTML='<div class="empty"><div class="empty-mark">→</div><h3>No learning paths</h3><p>Browse roles, find skill gaps, and generate AI paths.</p><button class="btn btn-fill mt-16" onclick="go(\'roles\')">Browse Roles →</button></div>';return;}
  el.innerHTML=paths.map(p=>`
    <div class="card card-pad mb-24 anim">
      <div class="between mb-16"><div><h3 style="margin-bottom:2px">${esc(p.roleTitle)}</h3><div class="sm dim">${p.missingSkills.length} skill${p.missingSkills.length>1?'s':''} · ~${p.totalEstimatedHours}h</div></div><div class="flex gap-8 items-center"><span class="badge${p.status==='completed'?' badge-active':''}">${p.status.replace('_',' ')}</span>${p.streak?.current?`<span class="badge badge-active mono">${p.streak.current}d streak</span>`:''}</div></div>
      <div class="progress mb-8"><div class="progress-bar" style="width:${p.overallProgress}%"></div></div>
      <div class="xs muted mono mb-16">${p.overallProgress}% complete</div>
      <div class="flex wrap gap-8 mb-24">${p.missingSkills.map(s=>`<span class="tag">${esc(s)}</span>`).join('')}</div>
      <div class="col gap-12">${p.modules.map(mod=>`
        <div class="mod-card">
          <div class="mod-head" onclick="togMod(this)">
            <div><div class="bold sm">${esc(mod.title)}</div><div class="xs muted">${esc(mod.skill)} · ${mod.estimatedHours}h · ${mod.sections.filter(s=>s.completed).length}/${mod.sections.length}</div></div>
            <div class="flex items-center gap-12"><div class="progress" style="width:60px"><div class="progress-bar" style="width:${mod.progress}%"></div></div><span class="muted" style="transition:transform .2s">▾</span></div>
          </div>
          <div class="mod-body" id="mb-${mod.id}">
            ${mod.sections.map(sec=>{
              const types={roadmap:'MAP',youtube:'▶',course:'CRS',article:'ART',project:'PRJ'};
              const ytLink = sec.type==='youtube' && !sec.url && sec.searchQuery ? `https://www.youtube.com/results?search_query=${encodeURIComponent(sec.searchQuery)}` : (sec.type==='youtube' && !sec.url && sec.title ? `https://www.youtube.com/results?search_query=${encodeURIComponent(sec.title + (sec.channel ? ' ' + sec.channel : ''))}` : '');
              const linkUrl = sec.url || ytLink;
              return `<div class="sec-item"><div class="sec-check ${sec.completed?'done':''}" onclick="togSec('${p.id}','${sec.id}',this)">${sec.completed?'✓':''}</div><div style="flex:1;min-width:0"><div class="flex items-center gap-8 mb-4"><span class="sec-type" style="${sec.type==='youtube'?'background:rgba(255,0,0,0.15);color:#ff4444':''}">${types[sec.type]||sec.type}</span>${sec.addedByHR?'<span class="badge xs">HR</span>':''}</div><div class="sm${sec.completed?' muted':''}" style="${sec.completed?'text-decoration:line-through':''}">${esc(sec.title)}</div>${sec.channel?`<div class="xs muted">${esc(sec.channel)}${sec.duration?' · '+sec.duration:''}</div>`:''}${linkUrl?`<a href="${linkUrl}" target="_blank" rel="noopener" class="xs" style="display:inline-flex;align-items:center;gap:4px;margin-top:6px;padding:4px 10px;border-radius:6px;${sec.type==='youtube'?'background:rgba(255,0,0,0.1);color:#ff6666':''}text-decoration:none">${sec.type==='youtube'?'▶ Watch on YouTube →':'Open →'}</a>`:''}${sec.content&&sec.type==='roadmap'?`<div class="xs dim mt-8" style="white-space:pre-line;line-height:1.8">${esc(sec.content)}</div>`:''}${sec.description?`<div class="xs muted mt-4">${esc(sec.description)}</div>`:''}</div></div>`;
            }).join('')}
            ${mod.quiz?.length?`<div class="divider"></div><button class="btn btn-sm" onclick="openQuiz('${p.id}','${mod.id}')">Take Quiz (${mod.quiz.filter(q=>q.answered).length}/${mod.quiz.length})</button>`:''}
          </div>
        </div>
      `).join('')}</div>
      ${p.status!=='completed'?`<button class="btn btn-danger btn-sm mt-24" onclick="abandonPath('${p.id}')">Abandon</button>`:''}
    </div>
  `).join('');
}

function togMod(h){const b=h.nextElementSibling;b.classList.toggle('open');const a=h.querySelector('span:last-child');if(a)a.style.transform=b.classList.contains('open')?'rotate(180deg)':'';}
async function togSec(pid,sid,el){
  try{const d=await api(`/api/emp/learning/${pid}/section/${sid}/toggle`,{method:'PUT'});if(d.completed){el.classList.add('done');el.textContent='✓';}else{el.classList.remove('done');el.textContent='';}toast(d.completed?'Done.':'Unmarked.');if(d.pathStatus==='completed')toast('Path completed!');await load();}catch(e){toast(e.message,1);}
}

function openQuiz(pid,mid){
  const p=paths.find(x=>x.id===pid),mod=p?.modules.find(m=>m.id===mid);
  if(!mod?.quiz?.length)return;
  window._qa=mod.quiz.map(q=>q.answered?q.userAnswer:-1);
  modal('Quiz: '+esc(mod.skill),mod.quiz.map((q,i)=>`
    <div class="quiz-q"><div class="bold sm mb-8">${i+1}. ${esc(q.question)}</div>${q.options.map((o,oi)=>`<button class="quiz-opt${q.answered&&q.userAnswer===oi?' sel':''}" onclick="selQ(this,${i},${oi})">${esc(o)}</button>`).join('')}${q.answered?`<div class="xs mt-8" style="color:${q.userAnswer===q.correct?'var(--text-1)':'var(--text-3)'}">${q.userAnswer===q.correct?'✓ Correct':'× Incorrect — '+esc(q.options[q.correct])}${q.explanation?'<br><span class="muted">'+esc(q.explanation)+'</span>':''}</div>`:''}</div>
  `).join(''),`<button class="btn" onclick="closeModal()">Close</button><button class="btn btn-fill" onclick="submitQ('${pid}','${mid}')">Submit</button>`);
}
window.selQ=function(el,qi,oi){el.parentElement.querySelectorAll('.quiz-opt').forEach(o=>o.classList.remove('sel'));el.classList.add('sel');window._qa[qi]=oi;};
async function submitQ(pid,mid){try{const d=await api(`/api/emp/learning/${pid}/quiz/${mid}`,{method:'POST',body:JSON.stringify({answers:window._qa})});closeModal();toast(`${d.correct}/${d.total} (${d.score}%)`);await load();}catch(e){toast(e.message,1);}}
async function abandonPath(id){if(!confirm('Abandon this path?'))return;try{await api(`/api/emp/learning/${id}`,{method:'DELETE'});toast('Abandoned.');await load();}catch(e){toast(e.message,1);}}

/* ── Notifications ── */
function renderNotifs(){
  const icons={interview_accepted:'✓',interview_rejected:'×',interview_scheduled:'◷',shortlisted:'★',learning_path:'↗',learning_complete:'◆',resource_added:'+',password_reset:'⟳'};
  const el=document.getElementById('nList');
  el.innerHTML=notifs.length?notifs.map(n=>`
    <div class="notif ${n.read?'':'unread'}">
      <div class="notif-icon">${icons[n.type]||'·'}</div>
      <div class="notif-body"><div class="notif-msg">${esc(n.message)}</div><div class="notif-time">${ago(n.createdAt)}${n.interviewDate?' · '+new Date(n.interviewDate).toLocaleDateString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):''}</div></div>
    </div>
  `).join(''):`<div class="empty"><div class="empty-mark">✓</div><h3>All clear</h3><p>No notifications.</p></div>`;
}
async function readAll(){try{await api('/api/emp/notifications/read-all',{method:'PUT'});await load();toast('Done.');}catch(e){toast(e.message,1);}}
async function pollBadge(){try{const d=await api('/api/emp/notifications/count');const b=document.getElementById('nBadge');if(d.count>0){b.textContent=d.count;b.classList.remove('hidden');}else b.classList.add('hidden');}catch{}}

/* ── Settings ── */
document.getElementById('pwForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const c=document.getElementById('pwC').value,n=document.getElementById('pwN').value,k=document.getElementById('pwK').value;
  if(!c||!n){toast('Fill all fields.',1);return;}
  if(n.length<6){toast('Min 6 characters.',1);return;}
  if(n!==k){toast('Passwords don\'t match.',1);return;}
  try{await api('/api/emp/change-password',{method:'PUT',body:JSON.stringify({currentPassword:c,newPassword:n})});toast('Updated.');document.getElementById('pwForm').reset();}catch(e){toast(e.message,1);}
});

/* ── Shared ── */
function modal(t,b,f=''){document.getElementById('mTitle').textContent=t;document.getElementById('mBody').innerHTML=b;document.getElementById('mFoot').innerHTML=f;document.getElementById('mOverlay').classList.add('active');document.body.style.overflow='hidden';}
function closeModal(e){if(e&&e.target!==e.currentTarget)return;document.getElementById('mOverlay').classList.remove('active');document.body.style.overflow='';}
function toast(m,err){const c=document.getElementById('toasts'),t=document.createElement('div');t.className=`toast ${err?'toast-err':'toast-ok'}`;t.textContent=(err?'× ':'✓ ')+m;c.appendChild(t);requestAnimationFrame(()=>t.classList.add('show'));setTimeout(()=>{t.classList.remove('show');setTimeout(()=>t.remove(),400);},3200);}
function esc(s){const d=document.createElement('div');d.textContent=s||'';return d.innerHTML;}
function ago(d){const m=Math.floor((Date.now()-new Date(d))/60000);if(m<1)return'now';if(m<60)return m+'m';const h=Math.floor(m/60);if(h<24)return h+'h';const dy=Math.floor(h/24);return dy<30?dy+'d':new Date(d).toLocaleDateString('en-GB',{day:'2-digit',month:'short'});}
function delay(ms){return new Promise(r=>setTimeout(r,ms));}
async function logout(){await fetch('/api/auth/logout',{method:'POST'});document.cookie='connect.sid=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';location.replace('/login.html');}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
window.addEventListener('pageshow', async e => { if (e.persisted) { try { const r = await fetch('/api/auth/me'); if (!r.ok || !(await r.json())) location.replace('/login.html'); } catch { location.replace('/login.html'); } } });
