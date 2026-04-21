import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Auth.css';

export default function Auth() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!identifier || !password) {
      setError('All fields are required.');
      return;
    }

    setLoading(true);
    try {
      const data = await login(identifier, password);
      setTimeout(() => {
        navigate(data.role === 'hr' ? '/hr' : '/employee');
      }, 500);
    } catch (err) {
      setError(err.message || 'Connection error. Is the server running?');
    } finally {
      setLoading(false);
    }
  };

  const fillCreds = (id, pw) => {
    setIdentifier(id);
    setPassword(pw);
    setError(null);
  };

  return (
    <div className="auth-layout">
      <div className="l-brand">
        <div className="dot-grid"></div>
        <div className="brand-inner">
          <Link to="/" className="brand-logo" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="mark">
              <svg viewBox="0 0 24 24" style={{ width: '24px', height: '24px', stroke: 'currentColor', fill: 'none', strokeWidth: 2 }}>
                <path d="M12 3L2 21h20L12 3z" strokeLinejoin="round" />
                <path d="M12 9l-5 9h10l-5-9z" strokeLinejoin="round" />
              </svg>
            </div>
            <div className="wordmark">AdaptLearn</div>
          </Link>
          <h1 className="brand-headline">
            Talent<br />Intelligence<br /><span className="line2">Platform.</span>
          </h1>
          <p className="brand-desc">
            Scan CVs, match skills to roles, and generate AI-powered learning paths — built for modern engineering teams.
          </p>
          <div className="features">
            <div className="feat">
              <div className="feat-mark">01</div>
              <div className="feat-text"><strong>CV Analysis</strong>AI extracts your complete tech stack instantly</div>
            </div>
            <div className="feat">
              <div className="feat-mark">02</div>
              <div className="feat-text"><strong>Role Matching</strong>Auto-match employees to roles by skill fit</div>
            </div>
            <div className="feat">
              <div className="feat-mark">03</div>
              <div className="feat-text"><strong>Learning Paths</strong>AI-generated modules to close skill gaps</div>
            </div>
          </div>
        </div>
      </div>

      <div className="l-form">
        <div className="form-wrap">
          <div className="form-heading">
            <h2>Sign in</h2>
            <p>Enter your credentials to continue</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit} autoComplete="off">
            <div className={`login-err ${error ? 'show' : ''}`}>
              <span style={{ marginRight: '8px' }}>×</span>
              <span>{error}</span>
            </div>

            <div className="form-field">
              <label>Identifier</label>
              <input
                type="text"
                placeholder="Email or Employee ID"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="form-field">
              <label>Password</label>
              <input
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button type="submit" className={`btn btn-fill btn-lg submit-btn w-full ${loading ? 'loading' : ''}`} disabled={loading}>
              <span className="btn-label">{loading ? 'Authenticated ✓' : 'Continue →'}</span>
              <div className="spin spinner"></div>
            </button>
          </form>

          <div className="quick-access">
            <div className="qa-label">Quick access</div>
            <div className="qa-cards">
              <button type="button" className="qa-card" onClick={() => fillCreds('hrs@gmail.com', 'hrs@hrs2')}>
                <div className="qa-role">HR Manager</div>
                <div className="qa-cred">hrs@gmail.com</div>
              </button>
              <button type="button" className="qa-card" onClick={() => fillCreds('EMP001', '')}>
                <div className="qa-role">Employee</div>
                <div className="qa-cred">EMP001</div>
              </button>
            </div>
          </div>
        </div>
        <div className="version-tag">ADAPTLEARN V3.0</div>
      </div>
    </div>
  );
}
