import { CreateMLCEngine } from "https://esm.run/@mlc-ai/web-llm";

const SELECTED_MODEL = "Llama-3-8B-Instruct-q4f32_1-MLC";

window.chatHistory = [
  { role: 'system', content: 'You are a helpful HR and learning assistant for the AdaptLearn employee portal. You speak clearly and concisely. You help employees understand tech stacks and answer general platform questions.' }
];

window.toggleChat = function () {
  const pane = document.getElementById('aiPane');
  pane.classList.toggle('open');
  if (pane.classList.contains('open') && !window.aiEngine) {
    initEngine();
  }
};

async function initEngine() {
  const status = document.getElementById('aiStatus');
  const input = document.getElementById('aiInput');
  input.disabled = true;

  try {
    status.textContent = 'Loading Engine...';
    window.aiEngine = await CreateMLCEngine(
      SELECTED_MODEL,
      {
        initProgressCallback: (progress) => {
          // progress.progress is 0 to 1
          status.textContent = `Downloading... ${Math.round(progress.progress * 100)}%`;
        }
      }
    );
    status.textContent = 'Ready (Local)';
    input.disabled = false;
    input.focus();
    appendMessage('sys', `Model ${SELECTED_MODEL} loaded successfully.`);
  } catch (err) {
    status.textContent = 'Failed to load model.';
    console.error(err);
    appendMessage('sys', 'Error: Browser does not support WebGPU or model failed to download.');
  }
}

window.sendAiMsg = async function () {
  const input = document.getElementById('aiInput');
  const text = input.value.trim();
  if (!text || !window.aiEngine) return;

  // Append user message
  appendMessage('user', text);
  window.chatHistory.push({ role: 'user', content: text });
  input.value = '';
  input.disabled = true;

  // Append AI message container
  const id = 'msg-' + Date.now();
  appendMessage('ai', '...', id);
  const msgEl = document.getElementById(id);

  try {
    const chunks = await window.aiEngine.chat.completions.create({
      messages: window.chatHistory,
      stream: true,
      temperature: 0.7
    });

    let reply = '';
    for await (const chunk of chunks) {
      reply += chunk.choices[0]?.delta.content || '';
      msgEl.textContent = reply;
      const body = document.getElementById('aiBody');
      body.scrollTop = body.scrollHeight;
    }
    window.chatHistory.push({ role: 'assistant', content: reply });
  } catch (e) {
    msgEl.textContent = "Error generating response.";
    console.error(e);
  }

  input.disabled = false;
  input.focus();
};

function appendMessage(role, text, id = '') {
  const body = document.getElementById('aiBody');
  const div = document.createElement('div');
  div.className = `ai-msg ${role}`;
  if (id) div.id = id;
  div.textContent = text;
  body.appendChild(div);
  body.scrollTop = body.scrollHeight;
}

document.getElementById('aiInput').addEventListener('keypress', e => {
  if (e.key === 'Enter') window.sendAiMsg();
});
