import React from 'react';
import { Link } from 'react-router-dom';

export default function Navbar() {
  return (
    <nav className="landing-nav">
      <Link to="/auth" className="nav-left" style={{ textDecoration: 'none', color: 'inherit' }}>
        <svg className="nav-logo-mark" viewBox="0 0 24 24">
          <path d="M12 3L2 21h20L12 3z" strokeLinejoin="round" />
          <path d="M12 9l-5 9h10l-5-9z" strokeLinejoin="round" />
        </svg>
        <div className="nav-logo-text">
          ADAPT<span className="nav-logo-text-outline">LEARN</span>
        </div>
      </Link>
      <div className="nav-links">
        <Link to="/platform">Platform</Link>
        <Link to="/features">Features</Link>
        <Link to="/developers">Developers</Link>
      </div>
      <div className="nav-right">
        <Link to="/auth" className="btn-pill">LOGIN/SIGNUP</Link>
      </div>
    </nav>
  );
}
