import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Sidebar({ role, isOpen, toggleSidebar }) {
  const { user, logout } = useAuth();
  
  // Define navigation configuration based on role
  const hrNav = [
    { label: 'Overview', type: 'group' },
    { to: '/hr/dashboard', icon: <svg className="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>, text: 'Dashboard' },
    { label: 'Manage', type: 'group' },
    { to: '/hr/employees', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>, text: 'Employees' },
    { to: '/hr/roles', icon: <svg className="icon" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>, text: 'Roles' },
    { to: '/hr/notifications', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>, text: 'Notifications', hasCount: true },
    { label: 'Intelligence', type: 'group' },
    { to: '/hr/learning', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>, text: 'Learning Hub' },
  ];

  const empNav = [
    { label: 'Workspace', type: 'group' },
    { to: '/employee/profile', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>, text: 'Profile' },
    { to: '/employee/scanner', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>, text: 'CV Scanner' },
    { label: 'Opportunities', type: 'group' },
    { to: '/employee/roles', icon: <svg className="icon" viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>, text: 'Browse Roles' },
    { to: '/employee/apps', icon: <svg className="icon" viewBox="0 0 24 24"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>, text: 'Applications' },
    { label: 'Growth', type: 'group' },
    { to: '/employee/learning', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>, text: 'Learning' },
    { to: '/employee/notifications', icon: <svg className="icon" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>, text: 'Notifications', hasCount: true },
    { label: 'Account', type: 'group' },
    { to: '/employee/settings', icon: <svg className="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>, text: 'Settings' }
  ];

  const navItems = role === 'employee' ? empNav : hrNav;
  const initial = user?.name ? user.name[0].toUpperCase() : (user?.id ? user.id[0].toUpperCase() : '?');
  const roleTitle = role === 'hr' ? 'HR Manager' : (user?.name || 'Employee');

  return (
    <aside className={`sidebar ${isOpen ? 'open' : ''}`} id="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark">
          <svg viewBox="0 0 24 24" style={{ width: '16px', height: '16px', stroke: 'currentColor', fill: 'none', strokeWidth: 2 }}>
            <path d="M12 3L2 21h20L12 3z" strokeLinejoin="round" />
            <path d="M12 9l-5 9h10l-5-9z" strokeLinejoin="round" />
          </svg>
        </div>
        <div className="brand-name">AdaptLearn</div>
      </div>
      
      <nav className="sidebar-nav">
        {navItems.map((item, idx) => (
          item.type === 'group' ? (
            <div key={idx} className="nav-group-label">{item.label}</div>
          ) : (
            <NavLink 
              key={item.to} 
              to={item.to} 
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => toggleSidebar(false)}
            >
              {item.icon}
              {item.text}
              {item.hasCount && <span className="nav-count hidden" id="nBadge">0</span>}
            </NavLink>
          )
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="user-block" onClick={logout}>
          <div className="user-avatar">{initial}</div>
          <div className="user-meta">
            <div className="user-name">{roleTitle}</div>
            <div className="user-sub">Sign out →</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
