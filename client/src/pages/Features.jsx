import React from 'react';
import Navbar from '../components/Navbar';

export default function Features() {
  return (
    <>
      <div className="glow-left"></div>
      <div className="glow-right"></div>

      <Navbar />

      <main className="page-content" style={{ marginTop: '180px', textAlign: 'center', maxWidth: '1000px', padding: '0 24px', zIndex: 1, flex: 1, marginLeft: 'auto', marginRight: 'auto' }}>
        <h1 className="page-title" style={{ fontSize: '4rem', fontWeight: 500, letterSpacing: '-0.03em', marginBottom: '24px' }}>
          Superpower your HR.
        </h1>
        <p className="page-desc" style={{ fontSize: '1.1rem', color: 'var(--text-3)', maxWidth: '600px', margin: '0 auto' }}>
          The industry's most advanced toolkit for scaling modern technical teams.
        </p>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginTop: '64px', textAlign: 'left' }}>
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', padding: '40px', borderRadius: '20px' }}>
            <h3 style={{ fontSize: '1.8rem', marginBottom: '16px', fontWeight: 500 }}>Dynamic Learning Paths</h3>
            <p style={{ color: 'var(--text-3)', lineHeight: 1.6, fontSize: '1.05rem', maxWidth: '800px' }}>Don't just reject candidates for missing skills. AdaptLearn automatically generates highly-tailored learning modules from YouTube, Coursera, and articles to help them bridge the gap and become job-ready.</p>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', padding: '40px', borderRadius: '20px' }}>
            <h3 style={{ fontSize: '1.8rem', marginBottom: '16px', fontWeight: 500 }}>Frictionless Intakes</h3>
            <p style={{ color: 'var(--text-3)', lineHeight: 1.6, fontSize: '1.05rem', maxWidth: '800px' }}>Employees can request interviews for matching roles with a single click. HR seamlessly manages approvals, rejections, and scheduling via the intelligent notification hub.</p>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', padding: '40px', borderRadius: '20px' }}>
            <h3 style={{ fontSize: '1.8rem', marginBottom: '16px', fontWeight: 500 }}>Real-time Ecosystem Analytics</h3>
            <p style={{ color: 'var(--text-3)', lineHeight: 1.6, fontSize: '1.05rem', maxWidth: '800px' }}>Gain macroscopic insights into your entire talent pool. See which skills are trending, monitor learning academy completion rates, and identify your most active learners.</p>
          </div>
        </div>
      </main>

      <style>{`
        /* Using same global landing structure */
        body { background-color: var(--bg); color: var(--white); display: flex; flex-direction: column; align-items: center; min-height: 100vh; overflow-x: hidden; margin: 0; }
        .glow-left, .glow-right { position: absolute; width: 40vw; height: 100vh; top: 0; z-index: -1; filter: blur(100px); opacity: 0.15; }
        .glow-left { left: 0; background: radial-gradient(circle, rgba(160, 200, 255, 0.4) 0%, transparent 60%); }
        .glow-right { right: 0; background: radial-gradient(circle, rgba(255, 180, 200, 0.3) 0%, transparent 60%); }
        .landing-nav { position: fixed; top: 24px; left: 50%; transform: translateX(-50%); width: 90%; max-width: 1000px; display: flex; align-items: center; justify-content: space-between; padding: 12px 24px; background: rgba(20, 20, 20, 0.6); backdrop-filter: blur(12px); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 999px; z-index: 100; }
        .nav-left { display: flex; align-items: center; gap: 12px; text-decoration: none; color: inherit; }
        .nav-logo-mark { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; }
        .nav-logo-text { font-size: 1.1rem; font-weight: 800; letter-spacing: 0.1em; }
        .nav-logo-text-outline { font-weight: 300; opacity: 0.7; }
        .nav-links { display: flex; gap: 32px; }
        .nav-links a { font-size: 0.7rem; font-weight: 600; letter-spacing: 0.15em; text-transform: uppercase; color: var(--text-2); text-decoration: none; }
        .nav-links a:hover { color: var(--text-1); }
        .nav-right .btn-pill { background: #fff; color: #000; padding: 10px 24px; border-radius: 999px; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; transition: all 0.2s; text-decoration: none; }
        .nav-right .btn-pill:hover { opacity: 0.85; transform: translateY(-1px); }
        @media (max-width: 800px) { .nav-links { display: none; } .page-title { font-size: 3rem !important; } }
      `}</style>
    </>
  );
}
