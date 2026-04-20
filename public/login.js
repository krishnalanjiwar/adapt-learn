(function () {
  const form = document.getElementById('loginForm');
  const idF = document.getElementById('identifier');
  const pwF = document.getElementById('password');
  const errBox = document.getElementById('loginErr');
  const errText = document.getElementById('errText');
  const btn = document.getElementById('loginBtn');

  fetch('/api/auth/me').then(r => r.json()).then(d => {
    if (d.role === 'hr') location.href = '/hr.html';
    else if (d.role === 'employee') location.href = '/employee.html';
  }).catch(() => {});

  function showErr(msg) {
    errText.textContent = msg;
    errBox.classList.add('show');
    errBox.style.animation = 'none';
    void errBox.offsetHeight;
    errBox.style.animation = '';
  }
  function hideErr() { errBox.classList.remove('show'); }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    hideErr();
    const identifier = idF.value.trim();
    const password = pwF.value;
    if (!identifier || !password) { showErr('All fields are required.'); return; }

    btn.classList.add('loading');
    btn.disabled = true;

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password })
      });
      const data = await res.json();
      if (!res.ok) { showErr(data.error || 'Authentication failed.'); btn.classList.remove('loading'); btn.disabled = false; return; }

      btn.innerHTML = '<span class="btn-label">Authenticated ✓</span>';
      setTimeout(() => {
        location.href = data.role === 'hr' ? '/hr.html' : '/employee.html';
      }, 500);
    } catch {
      showErr('Connection error. Is the server running?');
      btn.classList.remove('loading');
      btn.disabled = false;
    }
  });

  window.fillCreds = (id, pw) => { idF.value = id; pwF.value = pw; idF.focus(); hideErr(); };
})();
