import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Topbar from '../components/Topbar';
import Modal from '../components/Modal';

// Note: In real app, these views would likely be broken into their own files.
// Consolidating them here mirrors the hr.html structure initially.

export default function HRDashboard() {
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const getPageTitle = () => {
    switch (location.pathname) {
      case '/hr/dashboard': return 'Dashboard';
      case '/hr/employees': return 'Employees';
      case '/hr/roles': return 'Roles';
      case '/hr/notifications': return 'Notifications';
      case '/hr/learning': return 'Learning Hub';
      default: return 'HR Dashboard';
    }
  };

  return (
    <div className="layout">
      <Sidebar role="hr" isOpen={isSidebarOpen} toggleSidebar={setSidebarOpen} />
      
      <main className="main">
        <Topbar title={getPageTitle()} toggleSidebar={setSidebarOpen} />
        <div className="content">
          <Routes>
            <Route path="/" element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<DashboardView />} />
            <Route path="employees" element={<EmployeesView />} />
            <Route path="roles" element={<RolesView />} />
            <Route path="notifications" element={<NotificationsView />} />
            <Route path="learning" element={<LearningView />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

// ------ VIEWS ------

function DashboardView() {
  const [data, setData] = useState({ employees: [], roles: [], notifs: [], learn: null });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashData = async () => {
      try {
        const [eRes, rRes, nRes, lRes] = await Promise.all([
          fetch('/api/hr/employees'), fetch('/api/hr/roles'), fetch('/api/hr/notifications?archived=false'), fetch('/api/hr/learning')
        ]);
        setData({
          employees: await eRes.json() || [], roles: await rRes.json() || [], notifs: await nRes.json() || [], learn: await lRes.json() || null
        });
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchDashData();
  }, []);

  if (loading) return <div>Loading dashboard...</div>;

  const activeRoles = data.roles.filter(r => r.status === 'active');
  const unreadCount = data.notifs.filter(n => !n.read).length;
  const scanned = data.employees.filter(e => e.lastScan).length;
  const recentNotifs = data.notifs.slice(0, 6);

  return (
    <div className="panel active">
      <div className="g4 mb-24">
        <div className="stat anim"><div className="stat-label">Employees</div><div className="stat-value">{data.employees.length}</div><div className="stat-sub">{scanned} scanned</div></div>
        <div className="stat anim anim-1"><div className="stat-label">Open Roles</div><div className="stat-value">{activeRoles.length}</div><div className="stat-sub">{data.roles.length} total</div></div>
        <div className="stat anim anim-2"><div className="stat-label">Unread</div><div className="stat-value">{unreadCount}</div><div className="stat-sub">notifications</div></div>
        <div className="stat anim anim-3"><div className="stat-label">Learners</div><div className="stat-value">{data.learn?.summary?.activeLearners || 0}</div><div className="stat-sub">{data.learn?.summary?.totalPaths || 0} paths</div></div>
      </div>
      <div className="g2">
        <div className="card card-pad">
          <div className="label mb-16">Recent Activity</div>
          <div className="col gap-8">
            {recentNotifs.length ? recentNotifs.map(n => (
              <div key={n.id} style={{ display: 'flex', gap: '10px', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: n.read ? 'var(--g800)' : 'var(--white)', marginTop: '7px', flexShrink: 0 }}></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="sm dim truncate">{n.message}</div>
                  <div className="xs muted mono">{new Date(n.createdAt).toLocaleDateString()}</div>
                </div>
              </div>
            )) : <div className="empty"><p>No activity yet</p></div>}
          </div>
        </div>
        <div className="card card-pad">
          <div className="label mb-16">Open Roles</div>
          <div className="col gap-8">
            {activeRoles.length ? activeRoles.slice(0, 5).map(r => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <div><div className="bold sm">{r.title}</div><div className="xs muted">{r.department || 'General'} · {r.techStack?.length || 0} skills</div></div>
                <span className="badge">{r.headcount} seat{r.headcount > 1 ? 's' : ''}</span>
              </div>
            )) : <div className="empty"><p>No open roles</p></div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmployeesView() {
  const [emps, setEmps] = useState([]);
  const [q, setQ] = useState('');
  const [modalMeta, setModalMeta] = useState({ isOpen: false, type: '', selectedId: null });

  const fetchEmps = async () => {
    try {
      const res = await fetch('/api/hr/employees');
      setEmps((await res.json()) || []);
    } catch (e) { console.error(e); }
  }

  useEffect(() => { fetchEmps(); }, []);

  const addEmployee = async (e) => {
    e.preventDefault();
    const name = e.target.fName.value.trim();
    const dept = e.target.fDept.value.trim();
    await fetch('/api/hr/employees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, department: dept }) });
    setModalMeta({ isOpen: false });
    fetchEmps();
  }

  const deleteEmp = async (id) => {
    if(!window.confirm('Delete this employee?')) return;
    await fetch(`/api/hr/employees/${id}`, { method: 'DELETE' });
    fetchEmps();
  }

  const filtered = emps.filter(e => e.name.toLowerCase().includes(q.toLowerCase()) || e.id.toLowerCase().includes(q.toLowerCase()) || (e.department || '').toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="panel active">
      <div className="between mb-24">
        <div className="search">
          <span className="search-icon"><svg className="icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>
          <input type="text" placeholder="Search employees..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn btn-fill btn-sm" onClick={() => setModalMeta({ isOpen: true, type: 'add' })}>+ Add Employee</button>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>ID</th><th>Name</th><th>Department</th><th>Last Scan</th><th>Status</th><th style={{textAlign:'right'}}>Actions</th></tr></thead>
          <tbody>
            {filtered.length ? filtered.map(e => (
              <tr key={e.id}>
                <td><span className="mono bold" style={{color:'var(--text-1)'}}>{e.id}</span></td>
                <td><span className="bold" style={{color:'var(--text-1)'}}>{e.name}</span></td>
                <td>{e.department || '—'}</td>
                <td className="mono xs">{e.lastScan ? new Date(e.lastScan).toLocaleDateString() : <span className="muted">—</span>}</td>
                <td>{e.lastScan ? <span className="badge badge-active">Scanned</span> : <span className="badge">Pending</span>}</td>
                <td style={{textAlign:'right'}}>
                  <div className="flex gap-8" style={{justifyContent:'flex-end'}}>
                    <button className="btn btn-sm btn-danger" onClick={() => deleteEmp(e.id)}>×</button>
                  </div>
                </td>
              </tr>
            )) : <tr><td colSpan="6"><div className="empty"><h3>No employees</h3></div></td></tr>}
          </tbody>
        </table>
      </div>

      <Modal 
        isOpen={modalMeta.isOpen && modalMeta.type === 'add'} 
        title="Add Employee" 
        onClose={() => setModalMeta({ isOpen: false })}
        content={
          <form id="addEmpForm" className="col gap-16" onSubmit={addEmployee}>
            <div className="field"><label>Name</label><input type="text" name="fName" required placeholder="Full name"/></div>
            <div className="field"><label>Department</label><input type="text" name="fDept" placeholder="e.g. Engineering"/></div>
          </form>
        }
        footer={<><button className="btn" onClick={() => setModalMeta({ isOpen: false })}>Cancel</button><button className="btn btn-fill" type="submit" form="addEmpForm">Add</button></>}
      />
    </div>
  );
}

function RolesView() {
  const [roles, setRoles] = useState([]);
  const [q, setQ] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    fetch('/api/hr/roles').then(r => r.json()).then(d => setRoles(d || []));
  }, []);

  const handleDelete = async (id) => {
    if(!window.confirm('Delete role?')) return;
    await fetch(`/api/hr/roles/${id}`, { method: 'DELETE' });
    setRoles(roles.filter(r => r.id !== id));
  }

  const handleCreate = async (e) => {
    e.preventDefault();
    const title = e.target.title.value;
    const techStack = e.target.tech.value.split(',').map(x => x.trim()).filter(Boolean);
    await fetch('/api/hr/roles', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
      title, techStack, department: e.target.dept.value, headcount: e.target.head.value
    })});
    setIsAdding(false);
    const rRes = await fetch('/api/hr/roles');
    setRoles(await rRes.json());
  };

  const filtered = roles.filter(r => r.title.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="panel active">
      <div className="between mb-24">
        <div className="search">
          <span className="search-icon"><svg className="icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>
          <input type="text" placeholder="Search roles..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn btn-fill btn-sm" onClick={() => setIsAdding(true)}>+ Create Role</button>
      </div>

      <div className="g3">
        {filtered.length ? filtered.map(r => (
          <div className="role-card anim" style={{background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '20px', position: 'relative'}} key={r.id}>
            <div className="between mb-8"><h4>{r.title}</h4><span className={`badge ${r.status==='active'?'badge-active':''}`}>{r.status}</span></div>
            <div className="xs muted mb-16">{r.department || 'General'}</div>
            {r.description && <p className="sm dim mb-16">{r.description.substring(0, 120)}</p>}
            <div className="flex wrap gap-8 mb-16">{r.techStack?.map((t, idx) => <span key={idx} className="tag">{t}</span>)}</div>
            <div className="role-meta-row" style={{display:'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: '14px'}}>
              <span className="xs muted">{r.headcount} seat(s)</span>
            </div>
            <div className="role-actions-row flex gap-8 mt-16"><button className="btn btn-sm btn-danger" onClick={() => handleDelete(r.id)}>Delete</button></div>
          </div>
        )) : <div className="empty" style={{gridColumn: '1/-1'}}><h3>No roles</h3></div>}
      </div>

      <Modal 
        isOpen={isAdding} title="Create Role" onClose={() => setIsAdding(false)}
        content={
          <form id="addRoleForm" className="col gap-16" onSubmit={handleCreate}>
            <div className="field"><label>Title</label><input type="text" name="title" required placeholder="e.g. Senior Developer"/></div>
            <div className="field"><label>Department</label><input type="text" name="dept" placeholder="e.g. Engineering"/></div>
            <div className="field"><label>Tech Stack (comma-separated)</label><input type="text" name="tech" required placeholder="React, Node.js"/></div>
            <div className="field"><label>Headcount</label><input type="number" name="head" defaultValue="1"/></div>
          </form>
        }
        footer={<><button className="btn" onClick={() => setIsAdding(false)}>Cancel</button><button className="btn btn-fill" type="submit" form="addRoleForm">Create</button></>}
      />
    </div>
  );
}

function NotificationsView() {
  const [notifs, setNotifs] = useState([]);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    fetch('/api/hr/notifications?archived=false').then(r => r.json()).then(d => setNotifs(d || []));
  }, []);

  const handleAction = async (id, action) => {
    await fetch(`/api/hr/notifications/${id}/${action}`, { method: 'PUT' });
    const r = await fetch('/api/hr/notifications?archived=false');
    setNotifs(await r.json());
  }

  const markAllRead = async () => {
    await fetch('/api/hr/notifications/read-all', { method: 'PUT' });
    const r = await fetch('/api/hr/notifications?archived=false');
    setNotifs(await r.json());
  }

  const filtered = filter === 'all' ? notifs : notifs.filter(n => n.type === filter);

  return (
    <div className="panel active">
      <div className="between mb-24">
        <div className="flex gap-8">
          {['all', 'interview_request', 'no_match'].map(type => (
            <button key={type} className={`btn btn-sm ${filter === type ? 'btn-fill' : ''}`} onClick={() => setFilter(type)}>{type.replace('_', ' ').toUpperCase()}</button>
          ))}
        </div>
        <button className="btn btn-sm" onClick={markAllRead}>Mark all read</button>
      </div>

      <div className="card" style={{padding: 0, overflow: 'hidden'}}>
        {filtered.length ? filtered.map(n => (
          <div key={n.id} className={`notif ${n.read ? '' : 'unread'}`} style={{display:'flex', gap:'14px', padding:'14px 20px', borderBottom:'1px solid rgba(255,255,255,0.03)'}}>
            <div className="notif-body" style={{flex:1}}>
              <div className="notif-msg sm">{n.message}</div>
              <div className="notif-time xs muted">{new Date(n.createdAt).toLocaleString()}</div>
              {n.type === 'interview_request' && n.status === 'pending' && (
                <div className="notif-actions flex gap-8 mt-16">
                  <button className="btn btn-fill btn-sm" onClick={() => handleAction(n.id, 'accept')}>Accept</button>
                  <button className="btn btn-sm btn-danger" onClick={() => handleAction(n.id, 'reject')}>Reject</button>
                </div>
              )}
            </div>
          </div>
        )) : <div className="empty"><h3>All clear</h3></div>}
      </div>
    </div>
  );
}

function LearningView() {
  const [data, setData] = useState({ paths: [], summary: {} });

  useEffect(() => {
    fetch('/api/hr/learning').then(r => r.json()).then(d => setData(d || {paths:[], summary:{}}));
  }, []);

  const s = data.summary;

  return (
    <div className="panel active">
      <div className="g4 mb-24">
        <div className="stat anim"><div className="stat-label">Paths</div><div className="stat-value">{s.totalPaths || 0}</div></div>
        <div className="stat anim"><div className="stat-label">Active</div><div className="stat-value">{s.activeLearners || 0}</div></div>
      </div>
      <div className="label mb-16">Learning Paths</div>
      <div className="g2">
        {data.paths?.map(p => (
          <div key={p.id} className="lp-card anim" style={{background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '20px'}}>
            <div className="bold">{p.empName} <span className="mono dim xs">{p.empId}</span></div>
            <div className="sm dim mb-16">→ {p.roleTitle}</div>
            <div className="progress mb-8"><div className="progress-bar" style={{width: `${p.overallProgress}%`}}></div></div>
            <div className="lp-stats" style={{display:'flex', gap:'20px', fontSize:'.72rem', color:'var(--text-3)'}}>
              <span><strong>{p.overallProgress}%</strong> done</span>
              <span><strong>{p.completedSections}/{p.totalSections}</strong> sections</span>
              <span>~<strong>{p.totalEstimatedHours}h</strong></span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
