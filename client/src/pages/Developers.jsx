import React from 'react';
import Navbar from '../components/Navbar';

export default function Developers() {
  return (
    <>
      <div className="glow-left"></div>
      <div className="glow-right"></div>

      <Navbar />

      <main className="page-content" style={{ marginTop: '180px', textAlign: 'center', maxWidth: '800px', padding: '0 24px', zIndex: 1, flex: 1, marginLeft: 'auto', marginRight: 'auto' }}>
        <h1 className="page-title" style={{ fontSize: '4rem', fontWeight: 500, letterSpacing: '-0.03em', marginBottom: '24px' }}>
          Build with AdaptLearn
        </h1>
        <p className="page-desc" style={{ fontSize: '1.1rem', color: 'var(--text-3)', maxWidth: '600px', margin: '0 auto' }}>
          Integrate our Talent Intelligence API to embed matching and learning path generation directly into your application.
        </p>
        
        <div style={{ marginTop: '64px', textAlign: 'left', background: '#0d0d0d', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.5)' }}>
          <div style={{ background: 'rgba(255,255,255,0.05)', padding: '12px 24px', fontFamily: 'monospace', fontSize: '0.85rem', color: '#aaa', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            POST /api/v1/analyze
          </div>
          <div style={{ padding: '32px', overflowX: 'auto' }}>
<pre style={{ margin: 0, fontFamily: 'monospace', fontSize: '1rem', color: '#ddd', lineHeight: 1.6 }}>
<span style={{ color: '#c678dd' }}>const</span> response = <span style={{ color: '#c678dd' }}>await</span> fetch(<span style={{ color: '#98c379' }}>'https://api.adaptlearn.com/v1/analyze'</span>, {'{'}
  <span style={{ color: '#e06c75' }}>method</span>: <span style={{ color: '#98c379' }}>'POST'</span>,
  <span style={{ color: '#e06c75' }}>headers</span>: {'{'} <span style={{ color: '#98c379' }}>'Authorization'</span>: <span style={{ color: '#98c379' }}>'Bearer AL_API_KEY'</span> {'}'},
  <span style={{ color: '#e06c75' }}>body</span>: resumeFormData
{'}'});

<span style={{ color: '#c678dd' }}>const</span> {'{'} techStack, matchScore {'}'} = <span style={{ color: '#c678dd' }}>await</span> response.json();

console.log(techStack.languages); 
<span style={{ color: '#5c6370' }}>// ["Rust", "TypeScript", "Python", "Go"]</span>
</pre>
          </div>
        </div>
        
        <div style={{ marginTop: '48px', display: 'flex', gap: '16px', justifyContent: 'center' }}>
          <a href="#" style={{ background: '#fff', color: '#000', padding: '14px 32px', borderRadius: '999px', textDecoration: 'none', fontWeight: 700, fontSize: '0.9rem', transition: 'opacity 0.2s' }}>Read Documentation</a>
          <a href="#" style={{ background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', padding: '14px 32px', borderRadius: '999px', textDecoration: 'none', fontWeight: 700, fontSize: '0.9rem', transition: 'background 0.2s' }}>Generate API Key</a>
        </div>
      </main>

      <style>{`
        /* Sharing exact structure */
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
