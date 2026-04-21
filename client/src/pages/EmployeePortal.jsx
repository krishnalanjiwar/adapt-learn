import React, { useState, useEffect, useRef } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Topbar from '../components/Topbar';
import LocalChat from '../components/LocalChat';
import { useAuth } from '../context/AuthContext';

export default function EmployeePortal() {
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const getPageTitle = () => {
    switch (location.pathname) {
      case '/employee/profile': return 'My Profile';
      case '/employee/scanner': return 'CV Scanner';
      case '/employee/roles': return 'Browse Roles';
      case '/employee/apps': return 'My Applications';
      case '/employee/learning': return 'My Learning';
      case '/employee/notifications': return 'Notifications';
      case '/employee/settings': return 'Settings';
      default: return 'Workspace';
    }
  };

  return (
    <div className="layout">
      <Sidebar role="employee" isOpen={isSidebarOpen} toggleSidebar={setSidebarOpen} />
      
      <main className="main">
        <Topbar title={getPageTitle()} toggleSidebar={setSidebarOpen} />
        <div className="content">
          <Routes>
            <Route path="/" element={<Navigate to="profile" replace />} />
            <Route path="profile" element={<ProfileView />} />
            <Route path="scanner" element={<ScannerView />} />
            <Route path="roles" element={<RolesView />} />
            <Route path="apps" element={<AppsView />} />
            <Route path="learning" element={<LearningView />} />
            <Route path="notifications" element={<NotificationsView />} />
            <Route path="settings" element={<SettingsView />} />
          </Routes>
        </div>
      </main>

      <LocalChat />
    </div>
  );
}

// ------ VIEWS ------

function ProfileView() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    if(user?.id) fetch(`/api/employees/${user.id}/profile`).then(r => r.json()).then(d => setProfile(d));
  }, [user]);

  if (!profile) return <div className="empty"><h3>No profile data yet.</h3><p>Upload a CV in the Scanner tab to generate your profile.</p></div>;

  return (
    <div className="panel active">
      <div className="card mb-24" style={{padding: '32px'}}>
        <div className="flex items-center gap-16 mb-24">
          <div style={{width:'64px', height:'64px', borderRadius:'50%', background:'var(--g800)', border:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.5rem', fontWeight:'bold'}}>
            {user.name && user.name[0]}
          </div>
          <div><h2 style={{margin:0, marginBottom:'4px'}}>{user.name}</h2><div className="muted">{profile.department || 'Employee'}</div></div>
        </div>
        <div className="g3 mb-24">
          {profile.metrics && Object.entries(profile.metrics).map(([k, v]) => (
            <div key={k} style={{background:'var(--bg)', padding:'16px', borderRadius:'var(--radius-md)', border:'1px solid var(--border)'}}>
              <div className="xs muted mb-4 uppercase">{k}</div><div className="bold">{v}</div>
            </div>
          ))}
        </div>
        <div className="label mb-16">Technical Skills</div>
        <div className="flex wrap gap-8">
          {(profile.techStack?.languages || []).concat(profile.techStack?.frameworks || []).map((t, i) => (
             <span key={i} className="tag">{t}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function ScannerView() {
  const { user } = useAuth();
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('idle'); // idle, scanning, result
  const [result, setResult] = useState(null);

  const handleDrop = (e) => {
    e.preventDefault();
    if(e.dataTransfer.files?.length) setFile(e.dataTransfer.files[0]);
  }

  const handleScan = async () => {
    if(!file || !user) return;
    setStatus('scanning');
    
    const fd = new FormData();
    fd.append('resume', file);
    fd.append('employeeId', user.id);

    try {
      const res = await fetch('/api/employee/scan', { method: 'POST', body: fd });
      if(!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setResult(data);
      setStatus('result');
    } catch(err) {
      alert('Scanning failed: ' + err.message);
      setStatus('idle');
    }
  }

  return (
    <div className="panel active">
      {status === 'idle' && (
        <div className="card upload-area" 
          onDragOver={e => e.preventDefault()} onDrop={handleDrop}
          style={{padding:'64px 32px', textAlign:'center', border:'1px dashed var(--border)', background:'rgba(255,255,255,0.01)', cursor:'pointer'}}
          onClick={() => document.getElementById('fileIn')?.click()}
        >
          <input type="file" id="fileIn" hidden accept=".pdf,.docx,.txt" onChange={e => setFile(e.target.files[0])} />
          {file ? <div className="bold">{file.name}</div> : <>
             <svg className="icon mb-16" style={{width:'48px', height:'48px', color:'var(--text-3)'}} viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
             <h3 className="mb-8">Upload CV or Resume</h3>
             <p className="dim sm">Drag & drop your file here, or click to browse</p>
             <div className="mono xs muted mt-16">Supports PDF, DOCX, TXT</div>
          </>}
          {file && <button className="btn btn-fill mt-24" onClick={(e) => { e.stopPropagation(); handleScan(); }}>Begin AI Analysis</button>}
        </div>
      )}

      {status === 'scanning' && (
        <div className="card text-center" style={{padding:'64px'}}>
          <div className="spinner mb-24" style={{width:'32px', height:'32px', borderTopColor:'var(--g400)', margin:'0 auto'}}></div>
          <h3>AI is analyzing your experience...</h3>
          <p className="dim sm mt-8">Extracting semantic skills and structuring your profile.</p>
        </div>
      )}

      {status === 'result' && result && (
        <div className="card">
          <div className="between mb-24">
            <h3 className="flex items-center gap-8"><svg className="icon text-success" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg> Analysis Complete</h3>
            <button className="btn btn-sm" onClick={() => {setFile(null); setStatus('idle');}}>Scan Another</button>
          </div>
          <div className="g2">
             <div>
               <div className="label mb-8">Languages</div>
               <div className="flex wrap gap-8">{result.techStack?.languages?.map((s,i) => <span key={i} className="tag">{s}</span>)}</div>
             </div>
             <div>
               <div className="label mb-8">Role Match Score</div>
               <h1 style={{margin:0, fontSize:'3rem', color:'var(--text-1)'}}>85%</h1>
               <div className="sm muted">Based on current open roles</div>
             </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RolesView() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    if(user?.id) fetch(`/api/employees/${user.id}/matches`).then(r => r.json()).then(d => setData(d));
  }, [user]);

  const applyRole = async (roleId) => {
    try {
      await fetch(`/api/employees/${user.id}/apply`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ roleId }) });
      alert('Interest registered! HR will be notified.');
    } catch(e) { }
  }

  return (
    <div className="panel active">
      {!data?.matches?.length ? <div className="empty"><h3>No matched roles yet.</h3></div> : (
        <div className="g3">
          {data.matches.map(m => (
            <div key={m.role.id} className="card" style={{padding:'20px'}}>
               <div className="between mb-8"><h4 className="truncate">{m.role.title}</h4> <span className="badge badge-active">{m.score}% Match</span></div>
               <div className="sm dim mb-16">{m.role.department || 'General'}</div>
               <div className="label mb-8">Missing Skills:</div>
               <div className="flex wrap gap-4 mb-16">{m.missing.slice(0,3).map(ms => <span key={ms} className="tag" style={{borderColor:'var(--danger)', color:'var(--danger)'}}>{ms}</span>)}</div>
               <button className="btn btn-sm btn-fill w-full mt-auto" onClick={() => applyRole(m.role.id)}>Express Interest</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AppsView() { return <div className="panel active"><div className="empty"><h3>No applications active.</h3></div></div>; }

function LearningView() {
  const { user } = useAuth();
  const [paths, setPaths] = useState([]);

  useEffect(() => {
    if (user?.id) fetch(`/api/employees/${user.id}/learning`).then(r => r.json()).then(d => setPaths(d || []));
  }, [user]);

  return (
    <div className="panel active">
      {!paths?.length ? <div className="empty"><h3>No active learning paths limit.</h3></div> : 
        <div className="g2">
          {paths.map(p => (
            <div key={p.id} className="card" style={{padding:'24px'}}>
              <h3 className="mb-8">Path to {p.roleTitle}</h3>
              <div className="progress mb-16"><div className="progress-bar" style={{width: `${p.overallProgress}%`}}></div></div>
              <div className="col gap-12 mt-16 border-top pt-16">
                 {p.sections?.filter(s => !s.completed).slice(0, 2).map((s, idx) => (
                   <div key={idx} className="flex gap-12 items-start">
                     <span style={{width:'8px', height:'8px', borderRadius:'50%', background:'var(--g500)', marginTop:'6px'}}></span>
                     <div>
                       <div className="sm bold">{s.skill}</div>
                       {s.resources?.[0] && <a href={s.resources[0].url} target="_blank" rel="noreferrer" className="xs primary hover-underline">{s.resources[0].title}</a>}
                     </div>
                   </div>
                 ))}
                 <button className="btn btn-sm btn-fill mt-8">Continue Learning</button>
              </div>
            </div>
          ))}
        </div>
      }
    </div>
  );
}

function NotificationsView() {
  const { user } = useAuth();
  const [notifs, setNotifs] = useState([]);

  useEffect(() => {
    if (user?.id) fetch(`/api/employees/${user.id}/notifications`).then(r => r.json()).then(d => setNotifs(d || []));
  }, [user]);

  return (
    <div className="panel active">
       <div className="card" style={{padding:0}}>
        {notifs.length ? notifs.map(n => (
          <div key={n.id} style={{padding:'16px 20px', borderBottom:'1px solid var(--border)', display:'flex', gap:'12px'}}>
            <div style={{width:'8px', height:'8px', borderRadius:'50%', background: n.read ? 'transparent' : 'var(--white)', border: n.read ? '1px solid var(--border)' : 'none', marginTop:'4px', flexShrink:0}}></div>
            <div>
              <div className="sm">{n.message}</div>
              <div className="xs muted">{new Date(n.createdAt).toLocaleString()}</div>
            </div>
          </div>
        )) : <div className="empty" style={{padding:'40px'}}><h3>No messages</h3></div>}
       </div>
    </div>
  );
}

function SettingsView() {
  return <div className="panel active"><div className="empty" style={{textAlign:'left'}}><h3>Preferences</h3><p className="sm dim">Configure email digests and UI settings.</p></div></div>;
}
