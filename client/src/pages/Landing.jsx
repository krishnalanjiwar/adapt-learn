import React from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import './Landing.css';

export default function Landing() {
  return (
    <div className="landing-page">
      <div className="glow-left"></div>
      <div className="glow-right"></div>

      <Navbar />

      <header className="hero">
        <div className="hero-emblem">
          <svg viewBox="0 0 24 24">
            <path d="M12 3L2 21h20L12 3z" strokeLinejoin="round" />
            <path d="M12 9l-5 9h10l-5-9z" strokeLinejoin="round" />
          </svg>
        </div>
        <h1 className="hero-title">The <i>Best</i> AI Talent Engine.<br />In Your Pocket.</h1>
        <p className="hero-subtitle">
          Built by leaders, for leaders. Hyper-affordable, Hyper-personalized, Hyper-effective. Join 10,000+ recruiters already on their way to success.
        </p>
        <Link to="/auth" className="hero-cta">Start Scanning →</Link>
      </header>

      <div className="section-label">S E C T I O N &nbsp; 0 1</div>
    </div>
  );
}
