import React from 'react';

export default function Topbar({ title, toggleSidebar, actions }) {
  return (
    <header className="topbar">
      <div className="flex items-center gap-12">
        <button className="mobile-btn" onClick={() => toggleSidebar(prev => !prev)}>≡</button>
        <h1 id="pageTitle">{title}</h1>
      </div>
      {actions && <div className="topbar-actions" id="topActions">{actions}</div>}
    </header>
  );
}
