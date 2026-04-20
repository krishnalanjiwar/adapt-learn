/* ══════════════════════════════════════════════════
   ADAPTLEARN — HR Dashboard (Monochrome)
   ══════════════════════════════════════════════════ */
let emps=[],roles=[],notifs=[],learn=null,nFilter='all';

(async()=>{
  const me=await api('/api/auth/me');
  if(!me||me.role!=='hr'){location.href='/login.html';return;}
  buildNFilters();
  await load();
  setInterval(pollBadge,25000);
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
    [emps,roles,notifs,learn]=await Promise.all([api('/api/hr/employees'),api('/api/hr/roles'),api('/api/hr/notifications?archived=false'),api('/api/hr/learning')]);
    renderDash();renderEmps();renderRoles();renderNotifs();renderLearn();pollBadge();
  }catch(e){toast(e.message,1);}
}

function go(t){
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(n=>n.classList.remove('active'));
  document.getElementById('p-'+t)?.classList.add('active');
  document.querySelector(`[data-tab="${t}"]`)?.classList.add('active');
  const T={dashboard:'Dashboard',employees:'Employees',roles:'Roles',notifications:'Notifications',learning:'Learning Hub'};
  document.getElementById('pageTitle').textContent=T[t]||t;
  document.getElementById('sidebar').classList.remove('open');
}

/* ── Dashboard ── */
function renderDash(){
  const active=roles.filter(r=>r.status==='active');
  const unread=notifs.filter(n=>!n.read).length;
  const scanned=emps.filter(e=>e.lastScan).length;
  document.getElementById('dStats').innerHTML=
    statHtml('Employees',emps.length,scanned+' scanned','anim')+
    statHtml('Open Roles',active.length,roles.length+' total','anim anim-1')+
    statHtml('Unread',unread,'notifications','anim anim-2')+
    statHtml('Learners',learn?.summary?.activeLearners||0,learn?.summary?.totalPaths+' paths','anim anim-3');

  const recent=notifs.slice(0,6);
  document.getElementById('dActivity').innerHTML=recent.length?recent.map(n=>`
    <div style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
      <div style="width:6px;height:6px;border-radius:50%;background:${n.read?'var(--g800)':'var(--white)'};margin-top:7px;flex-shrink:0;"></div>
      <div style="flex:1;min-width:0;"><div class="sm dim truncate">${esc(n.message)}</div><div class="xs muted mono">${ago(n.createdAt)}</div></div>
    </div>
  `).join(''):'<div class="empty"><p>No activity yet</p></div>';

  document.getElementById('dRoles').innerHTML=active.length?active.slice(0,5).map(r=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
      <div><div class="bold sm">${esc(r.title)}</div><div class="xs muted">${esc(r.department||'General')} · ${r.techStack.length} skills</div></div>
      <span class="badge">${r.headcount} seat${r.headcount>1?'s':''}</span>
    </div>
  `).join(''):'<div class="empty"><p>No open roles</p></div>';
}

function statHtml(label,val,sub,cls=''){
  return `<div class="stat ${cls}"><div class="stat-label">${label}</div><div class="stat-value">${val}</div><div class="stat-sub">${sub}</div></div>`;
}

/* ── Employees ── */
function renderEmps(){
  const q=(document.getElementById('empQ')?.value||'').toLowerCase();
  const f=emps.filter(e=>e.name.toLowerCase().includes(q)||e.id.toLowerCase().includes(q)||(e.department||'').toLowerCase().includes(q));
  document.getElementById('empTbody').innerHTML=f.length?f.map(e=>`
    <tr>
      <td><span class="mono bold" style="color:var(--text-1)">${e.id}</span></td>
      <td><span class="bold" style="color:var(--text-1)">${esc(e.name)}</span></td>
      <td>${esc(e.department||'—')}</td>
      <td class="mono xs">${e.lastScan?ago(e.lastScan):'<span class="muted">—</span>'}</td>
      <td>${e.lastScan?'<span class="badge badge-active">Scanned</span>':'<span class="badge">Pending</span>'}</td>
      <td style="text-align:right"><div class="flex gap-8" style="justify-content:flex-end;">
        <button class="btn btn-sm" onclick="viewStack('${e.id}')">Stack</button>
        <button class="btn btn-sm" onclick="editEmpModal('${e.id}')">Edit</button>
        <button class="btn btn-sm" onclick="resetPw('${e.id}')">Reset</button>
        <button class="btn btn-sm btn-danger" onclick="delEmp('${e.id}')">×</button>
      </div></td>
    </tr>
  `).join(''):`<tr><td colspan="6"><div class="empty"><div class="empty-mark">?</div><h3>No employees</h3><p>Add your first employee to begin.</p></div></td></tr>`;
}

function addEmpModal(){
  modal('Add Employee',`<div class="col gap-16"><div class="field"><label>Name</label><input type="text" id="fName" placeholder="Full name"></div><div class="field"><label>Department</label><input type="text" id="fDept" placeholder="e.g. Engineering"></div></div>`,`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="addEmp()">Add</button>`);
}
async function addEmp(){
  const name=document.getElementById('fName').value.trim(),dept=document.getElementById('fDept').value.trim();
  if(!name){toast('Name required.',1);return;}
  try{
    const d=await api('/api/hr/employees',{method:'POST',body:JSON.stringify({name,department:dept})});
    closeModal();toast('Created '+d.id);
    modal('Credentials',`<p class="sm dim mb-16">Share these credentials. Password cannot be recovered.</p><div class="creds"><div class="creds-row"><span class="creds-k">ID</span><span class="creds-v">${d.id}</span></div><div class="creds-row"><span class="creds-k">Password</span><span class="creds-v">${d.password}</span></div><div class="creds-row"><span class="creds-k">Name</span><span class="creds-v">${esc(d.name)}</span></div></div>`,`<button class="btn btn-fill" onclick="closeModal()">Done</button>`);
    await load();
  }catch(e){toast(e.message,1);}
}

function editEmpModal(id){
  const e=emps.find(x=>x.id===id);if(!e)return;
  modal('Edit Employee',`<div class="col gap-16"><div class="field"><label>ID</label><input value="${e.id}" disabled style="opacity:.4"></div><div class="field"><label>Name</label><input type="text" id="eName" value="${esc(e.name)}"></div><div class="field"><label>Department</label><input type="text" id="eDept" value="${esc(e.department||'')}"></div></div>`,`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="saveEmp('${id}')">Save</button>`);
}
async function saveEmp(id){
  try{await api(`/api/hr/employees/${id}`,{method:'PUT',body:JSON.stringify({name:document.getElementById('eName').value.trim(),department:document.getElementById('eDept').value.trim()})});closeModal();toast('Updated.');await load();}catch(e){toast(e.message,1);}
}
async function delEmp(id){if(!confirm('Delete '+id+'?'))return;try{await api(`/api/hr/employees/${id}`,{method:'DELETE'});toast('Deleted.');await load();}catch(e){toast(e.message,1);}}
async function resetPw(id){if(!confirm('Reset password for '+id+'?'))return;try{const d=await api(`/api/hr/employees/${id}/reset-password`,{method:'POST'});modal('New Credentials',`<div class="creds"><div class="creds-row"><span class="creds-k">ID</span><span class="creds-v">${d.id}</span></div><div class="creds-row"><span class="creds-k">Password</span><span class="creds-v">${d.password}</span></div></div>`,`<button class="btn btn-fill" onclick="closeModal()">Done</button>`);}catch(e){toast(e.message,1);}}

async function viewStack(id){
  try{
    const d=await api(`/api/hr/employees/${id}/techstack`);
    const r=d.lastScanResult;
    if(!r){modal('Tech Stack — '+esc(d.name),'<div class="empty"><div class="empty-mark">—</div><h3>No scan data</h3><p>This employee has not uploaded a CV.</p></div>','<button class="btn" onclick="closeModal()">Close</button>');return;}
    const cats=[['Languages',r.languages],['Frameworks',r.frameworks_libraries],['Databases',r.databases],['Cloud / DevOps',r.cloud_devops],['Tools',r.tools_ides],['Other',r.other_technologies]].filter(([,a])=>a?.length);
    modal('Tech Stack — '+esc(d.name),`<div class="xs muted mono mb-16">Scanned ${d.lastScan?new Date(d.lastScan).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—'}</div>`+cats.map(([c,s])=>`<div class="stack-cat"><h5>${c}</h5><div class="stack-tags">${s.map(t=>`<span class="tag tag-matched">${esc(t)}</span>`).join('')}</div></div>`).join(''),'<button class="btn" onclick="closeModal()">Close</button>');
  }catch(e){toast(e.message,1);}
}

/* ── Roles ── */
function renderRoles(){
  const q=(document.getElementById('roleQ')?.value||'').toLowerCase();
  const f=roles.filter(r=>r.title.toLowerCase().includes(q)||(r.department||'').toLowerCase().includes(q)||r.techStack.some(t=>t.toLowerCase().includes(q)));
  document.getElementById('roleGrid').innerHTML=f.length?f.map(r=>`
    <div class="role-card anim">
      <div class="between mb-8"><h4>${esc(r.title)}</h4><span class="badge${r.status==='active'?' badge-active':''}">${r.status}</span></div>
      <div class="xs muted mb-16">${esc(r.department||'General')}</div>
      ${r.description?`<p class="sm dim mb-16">${esc(r.description).substring(0,120)}</p>`:''}
      <div class="flex wrap gap-8 mb-16">${r.techStack.map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</div>
      <div class="role-meta-row"><span>${r.headcount} seat${r.headcount>1?'s':''}</span><span class="mono">${r.deadline?new Date(r.deadline).toLocaleDateString('en-GB',{day:'2-digit',month:'short'}):''}</span></div>
      <div class="role-actions-row"><button class="btn btn-sm" onclick="editRoleModal('${r.id}')">Edit</button><button class="btn btn-sm btn-danger" onclick="delRole('${r.id}')">Delete</button></div>
    </div>
  `).join(''):`<div class="empty" style="grid-column:1/-1"><div class="empty-mark">+</div><h3>No roles</h3><p>Create your first role to start matching.</p></div>`;
}

function roleFormHtml(r=null){
  return `<div class="col gap-16">
    <div class="field"><label>Title</label><input type="text" id="rTitle" placeholder="e.g. Senior Developer" value="${r?esc(r.title):''}"></div>
    <div class="field"><label>Department</label><input type="text" id="rDept" placeholder="e.g. Engineering" value="${r?esc(r.department||''):''}"></div>
    <div class="field"><label>Description</label><textarea id="rDesc" placeholder="Brief description...">${r?esc(r.description||''):''}</textarea></div>
    <div class="field"><label>Tech Stack (comma-separated)</label><input type="text" id="rTech" placeholder="React, Node.js, PostgreSQL" value="${r?r.techStack.join(', '):''}"></div>
    <div class="g2"><div class="field"><label>Headcount</label><input type="number" id="rHead" min="1" value="${r?r.headcount:1}"></div><div class="field"><label>Deadline</label><input type="datetime-local" id="rDl" value="${r?.deadline||''}"></div></div>
    ${r?`<div class="field"><label>Status</label><select id="rSt"><option value="active"${r.status==='active'?' selected':''}>Active</option><option value="filled"${r.status==='filled'?' selected':''}>Filled</option><option value="closed"${r.status==='closed'?' selected':''}>Closed</option></select></div>`:''}
  </div>`;
}

function addRoleModal(){modal('Create Role',roleFormHtml(),`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="createRole()">Create</button>`);}
async function createRole(){
  const title=document.getElementById('rTitle').value.trim(),tech=document.getElementById('rTech').value.split(',').map(t=>t.trim()).filter(Boolean);
  if(!title||!tech.length){toast('Title + tech stack required.',1);return;}
  try{await api('/api/hr/roles',{method:'POST',body:JSON.stringify({title,department:document.getElementById('rDept').value.trim(),description:document.getElementById('rDesc').value.trim(),techStack:tech,headcount:document.getElementById('rHead').value,deadline:document.getElementById('rDl').value||null})});closeModal();toast('Role created.');await load();}catch(e){toast(e.message,1);}
}
function editRoleModal(id){const r=roles.find(x=>x.id===id);if(!r)return;modal('Edit Role',roleFormHtml(r),`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="updateRole('${id}')">Save</button>`);}
async function updateRole(id){
  const title=document.getElementById('rTitle').value.trim(),tech=document.getElementById('rTech').value.split(',').map(t=>t.trim()).filter(Boolean);
  try{await api(`/api/hr/roles/${id}`,{method:'PUT',body:JSON.stringify({title,department:document.getElementById('rDept').value.trim(),description:document.getElementById('rDesc').value.trim(),techStack:tech,headcount:document.getElementById('rHead').value,deadline:document.getElementById('rDl').value||null,status:document.getElementById('rSt')?.value})});closeModal();toast('Updated.');await load();}catch(e){toast(e.message,1);}
}
async function delRole(id){if(!confirm('Delete this role?'))return;try{await api(`/api/hr/roles/${id}`,{method:'DELETE'});toast('Deleted.');await load();}catch(e){toast(e.message,1);}}

/* ── Notifications ── */
function buildNFilters(){
  const types=[['all','All'],['interview_request','Interviews'],['role_request','Role Requests'],['learning_started','Learning'],['no_match','No Match']];
  document.getElementById('nFilters').innerHTML=types.map(([v,l])=>`<button class="btn btn-sm${v==='all'?' btn-fill':''}" data-nf="${v}" onclick="setNF(this,'${v}')">${l}</button>`).join('');
}
function setNF(btn,v){document.querySelectorAll('[data-nf]').forEach(b=>{b.classList.remove('btn-fill');});btn.classList.add('btn-fill');nFilter=v;renderNotifs();}
async function readAll(){try{await api('/api/hr/notifications/read-all',{method:'PUT'});await load();toast('Done.');}catch(e){toast(e.message,1);}}

function renderNotifs(){
  let ns=notifs;if(nFilter!=='all')ns=ns.filter(n=>n.type===nFilter);
  const icons={interview_request:'IR',role_request:'RR',no_match:'NM',learning_started:'LS',learning_complete:'LC'};
  document.getElementById('nList').innerHTML=ns.length?ns.map(n=>{
    let acts='';
    if(n.type==='interview_request'&&n.status==='pending')acts=`<button class="btn btn-fill btn-sm" onclick="nAct('${n.id}','accept')">Accept</button><button class="btn btn-sm" onclick="schedModal('${n.id}')">Schedule</button><button class="btn btn-sm" onclick="nAct('${n.id}','shortlist')">Shortlist</button><button class="btn btn-sm btn-danger" onclick="rejectModal('${n.id}')">Reject</button>`;
    else if(n.status==='shortlisted')acts=`<button class="btn btn-fill btn-sm" onclick="schedModal('${n.id}')">Schedule</button><button class="btn btn-fill btn-sm" onclick="nAct('${n.id}','accept')">Accept</button><button class="btn btn-sm btn-danger" onclick="rejectModal('${n.id}')">Reject</button>`;
    else if(n.status==='scheduled')acts=`<button class="btn btn-fill btn-sm" onclick="nAct('${n.id}','accept')">Accept</button>${n.interviewDate?`<span class="badge badge-active">${new Date(n.interviewDate).toLocaleDateString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</span>`:''}`;
    const stBadge=n.status&&n.status!=='pending'?` <span class="badge${n.status==='accepted'?' badge-active':''}">${n.status}</span>`:'';
    return `
      <div class="notif ${n.read?'':'unread'}">
        <div class="notif-icon">${icons[n.type]||'N'}</div>
        <div class="notif-body">
          <div class="notif-msg">${esc(n.message)}</div>
          <div class="notif-time">${ago(n.createdAt)}${stBadge}</div>
          ${acts?`<div class="notif-actions">${acts}</div>`:''}
        </div>
        <div class="flex gap-8" style="flex-shrink:0">
          <button class="btn btn-icon btn-sm" title="Archive" onclick="nAct('${n.id}','archive')">⌂</button>
          <button class="btn btn-icon btn-sm" title="Delete" onclick="nDel('${n.id}')">×</button>
        </div>
      </div>`;
  }).join(''):`<div class="empty"><div class="empty-mark">✓</div><h3>All clear</h3><p>No notifications to show.</p></div>`;
}

async function nAct(id,act){try{await api(`/api/hr/notifications/${id}/${act}`,{method:'PUT'});toast(act==='accept'?'Accepted':act==='shortlist'?'Shortlisted':'Done.');await load();}catch(e){toast(e.message,1);}}
function rejectModal(id){modal('Reject',`<div class="field"><label>Reason (optional)</label><textarea id="rejReason" placeholder="Feedback..."></textarea></div>`,`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="doReject('${id}')">Reject</button>`);}
async function doReject(id){try{await api(`/api/hr/notifications/${id}/reject`,{method:'PUT',body:JSON.stringify({reason:document.getElementById('rejReason').value})});closeModal();toast('Rejected.');await load();}catch(e){toast(e.message,1);}}
function schedModal(id){modal('Schedule Interview',`<div class="sched-form"><div class="field"><label>Date & Time</label><input type="datetime-local" id="sDate"></div><div class="field"><label>Notes</label><textarea id="sNote" placeholder="Zoom link, room..."></textarea></div></div>`,`<button class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-fill" onclick="doSched('${id}')">Schedule</button>`);}
async function doSched(id){try{await api(`/api/hr/notifications/${id}/schedule`,{method:'PUT',body:JSON.stringify({date:document.getElementById('sDate').value,note:document.getElementById('sNote').value})});closeModal();toast('Scheduled.');await load();}catch(e){toast(e.message,1);}}
async function nDel(id){try{await api(`/api/hr/notifications/${id}`,{method:'DELETE'});toast('Deleted.');await load();}catch(e){toast(e.message,1);}}

async function pollBadge(){try{const d=await api('/api/hr/notifications/count');const b=document.getElementById('nBadge');if(d.count>0){b.textContent=d.count;b.classList.remove('hidden');}else b.classList.add('hidden');}catch{}}

/* ── Learning ── */
function renderLearn(){
  if(!learn)return;const s=learn.summary;
  document.getElementById('lStats').innerHTML=statHtml('Paths',s.totalPaths,'total','anim')+statHtml('Active',s.activeLearners,'learners','anim anim-1')+statHtml('Completed',s.completed,'paths','anim anim-2')+statHtml('Avg Progress',s.avgProgress+'%','overall','anim anim-3');
  const ps=learn.paths||[];
  document.getElementById('lGrid').innerHTML=ps.length?ps.map(p=>`
    <div class="lp-card anim">
      <div class="lp-head"><div><div class="bold">${esc(p.empName)} <span class="mono dim xs">${p.empId}</span></div><div class="sm dim">→ ${esc(p.roleTitle)}</div></div><span class="badge${p.status==='completed'?' badge-active':''}">${p.status.replace('_',' ')}</span></div>
      <div class="progress mb-8"><div class="progress-bar" style="width:${p.overallProgress}%"></div></div>
      <div class="flex wrap gap-8 mb-8">${p.missingSkills.map(s=>`<span class="tag">${esc(s)}</span>`).join('')}</div>
      <div class="lp-stats"><span><strong>${p.overallProgress}%</strong> done</span><span><strong>${p.completedSections}/${p.totalSections}</strong> sections</span><span><strong>${p.streak?.current||0}</strong>d streak</span><span>~<strong>${p.totalEstimatedHours}h</strong></span></div>
    </div>
  `).join(''):`<div class="empty" style="grid-column:1/-1"><div class="empty-mark">—</div><h3>No paths</h3><p>Employees create them when they find skill gaps.</p></div>`;
}

/* ── Shared ── */
function modal(title,body,foot=''){document.getElementById('mTitle').textContent=title;document.getElementById('mBody').innerHTML=body;document.getElementById('mFoot').innerHTML=foot;document.getElementById('mOverlay').classList.add('active');document.body.style.overflow='hidden';}
function closeModal(e){if(e&&e.target!==e.currentTarget)return;document.getElementById('mOverlay').classList.remove('active');document.body.style.overflow='';}
function toast(msg,err){const c=document.getElementById('toasts'),t=document.createElement('div');t.className=`toast ${err?'toast-err':'toast-ok'}`;t.textContent=(err?'× ':'✓ ')+msg;c.appendChild(t);requestAnimationFrame(()=>t.classList.add('show'));setTimeout(()=>{t.classList.remove('show');setTimeout(()=>t.remove(),400);},3200);}
function esc(s){const d=document.createElement('div');d.textContent=s||'';return d.innerHTML;}
function ago(d){const m=Math.floor((Date.now()-new Date(d))/60000);if(m<1)return'now';if(m<60)return m+'m';const h=Math.floor(m/60);if(h<24)return h+'h';const dy=Math.floor(h/24);return dy<30?dy+'d':new Date(d).toLocaleDateString('en-GB',{day:'2-digit',month:'short'});}
async function logout(){await fetch('/api/auth/logout',{method:'POST'});document.cookie='connect.sid=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';location.replace('/login.html');}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
window.addEventListener('pageshow', async e => { if (e.persisted) { try { const r = await fetch('/api/auth/me'); if (!r.ok || !(await r.json())) location.replace('/login.html'); } catch { location.replace('/login.html'); } } });
