import React, { useState, useEffect, useRef } from 'react';
import { CreateMLCEngine } from "https://esm.run/@mlc-ai/web-llm";

export default function LocalChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState('Disconnected');
  const [engine, setEngine] = useState(null);
  const [messages, setMessages] = useState([
    { role: 'sys', content: 'Powered by WebLLM — Runs entirely in your browser GPU.' }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  
  const SELECTED_MODEL = "Llama-3-8B-Instruct-q4f32_1-MLC";
  const chatHistory = useRef([
    { role: 'system', content: 'You are a helpful HR and learning assistant for AdaptLearn. Keep answers short.' }
  ]);

  const toggleChat = async () => {
    setIsOpen(prev => !prev);
    if (!isOpen && !engine) {
      document.getElementById('aiInput').disabled = true;
      try {
        setStatus('Loading...');
        const newEngine = await CreateMLCEngine(
          SELECTED_MODEL,
          {
            initProgressCallback: (progress) => {
              setStatus(`Downloading: ${Math.round(progress.progress * 100)}%`);
            }
          }
        );
        setEngine(newEngine);
        setStatus('Ready (Local)');
        document.getElementById('aiInput').disabled = false;
      } catch (e) {
        setStatus('Failed');
        setMessages(m => [...m, { role: 'sys', content: 'Error loading model or WebGPU missing.' }]);
      }
    }
  }

  const sendMessage = async () => {
    if (!inputValue.trim() || !engine || isProcessing) return;
    
    const text = inputValue.trim();
    setInputValue('');
    setMessages(prev => [...prev, { role: 'user', content: text }, { role: 'ai', content: '...', id: 'temp' }]);
    chatHistory.current.push({ role: 'user', content: text });
    setIsProcessing(true);

    try {
      const chunks = await engine.chat.completions.create({
        messages: chatHistory.current,
        stream: true,
        temperature: 0.7
      });

      let reply = '';
      for await (const chunk of chunks) {
        reply += chunk.choices[0]?.delta.content || '';
        setMessages(prev => {
          const newM = [...prev];
          newM[newM.length - 1] = { role: 'ai', content: reply, id: 'temp' };
          return newM;
        });
      }
      chatHistory.current.push({ role: 'assistant', content: reply });
      setMessages(prev => {
         const newM = [...prev];
         newM[newM.length - 1] = { role: 'ai', content: reply };
         return newM;
      });
    } catch (e) {
      setMessages(prev => {
         const newM = [...prev];
         newM.pop();
         newM.push({ role: 'sys', content: 'Error answering message.' });
         return newM;
      });
    }
    setIsProcessing(false);
  }

  return (
    <>
      <button className="ai-chat-btn" onClick={toggleChat}>
        <svg viewBox="0 0 24 24" style={{width:'24px', height:'24px', fill:'none', stroke:'currentColor', strokeWidth:2}}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
      </button>
      
      <div className={`ai-chat-pane ${isOpen ? 'open' : ''}`} style={{position:'fixed', bottom:'90px', right:'24px', width:'380px', height:'500px', background:'var(--bg-surface)', border:'1px solid var(--border)', borderRadius:'var(--radius-lg)', boxShadow:'0 8px 32px rgba(0,0,0,0.8)', display:'flex', flexDirection:'column', zIndex:999, transition:'all var(--duration-base) var(--ease-out)', opacity: isOpen ? 1 : 0, pointerEvents: isOpen ? 'auto' : 'none', overflow:'hidden'}}>
        <div className="ai-chat-head" style={{padding:'16px', background:'var(--bg-card)', borderBottom:'1px solid var(--border)', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
          <h4 style={{margin:0}}>Local AI</h4>
          <span className="ai-status" style={{fontSize:'0.65rem', color:'var(--text-3)', fontFamily:'var(--font-mono)'}}>{status}</span>
        </div>
        <div className="ai-chat-body" style={{flex:1, padding:'16px', overflowY:'auto', display:'flex', flexDirection:'column', gap:'12px'}}>
          {messages.map((m, idx) => (
            <div key={idx} className={`ai-msg ${m.role}`} style={{maxWidth:'85%', padding:'10px 14px', borderRadius:'var(--radius-md)', fontSize:'0.85rem', lineHeight:1.5, 
              alignSelf: m.role === 'user' ? 'flex-end' : (m.role === 'sys' ? 'center' : 'flex-start'),
              background: m.role === 'user' ? 'var(--g800)' : 'transparent',
              border: m.role !== 'sys' ? '1px solid ' + (m.role === 'user' ? 'var(--border)' : 'rgba(255,255,255,0.05)') : 'none',
              color: m.role === 'sys' ? 'var(--text-4)' : 'var(--text-1)',
              fontSize: m.role === 'sys' ? '0.7rem' : '0.85rem'
            }}>
              {m.content}
            </div>
          ))}
        </div>
        <div className="ai-chat-foot" style={{padding:'12px 16px', borderTop:'1px solid var(--border)', background:'var(--bg-card)', display:'flex', gap:'8px'}}>
          <input type="text" id="aiInput" style={{flex:1, background:'transparent', border:'none', color:'var(--text-1)', outline:'none'}} placeholder="Ask anything..." value={inputValue} onChange={e => setInputValue(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage()} />
          <button style={{background:'transparent', border:'none', color:'var(--g400)', cursor:'pointer'}} onClick={sendMessage}>
            <svg viewBox="0 0 24 24" style={{width:'18px',height:'18px',fill:'none',stroke:'currentColor',strokeWidth:2}}><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
          </button>
        </div>
      </div>
      
      <style>{`
        .ai-chat-btn { position: fixed; bottom: 24px; right: 24px; width: 56px; height: 56px; border-radius: 50%; background: var(--g800); border: 1px solid var(--border); color: var(--white); font-size: 1.5rem; display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 1000; box-shadow: 0 4px 12px rgba(0,0,0,0.5); transition: all var(--duration-fast); }
        .ai-chat-btn:hover { background: var(--g700); border-color: var(--border-hover); transform: scale(1.05); }
      `}</style>
    </>
  );
}
