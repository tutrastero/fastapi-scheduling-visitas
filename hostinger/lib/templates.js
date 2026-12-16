'use strict';
// Generado a partir de main.py (FastAPI) sin retranscribir: plantillas HTML idénticas.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loginPage(errHtml, logoHtml) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scheduling Visitas — Acceso</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#F1F5F9;--su:#fff;--t1:#0F172A;--t2:#475569;--t3:#64748B;--bo:#E2E8F0;--grn:#059669;--rs:8px}
@media(prefers-color-scheme:dark){:root{--bg:#0F172A;--su:#1E293B;--t1:#F1F5F9;--t2:#94A3B8;--t3:#64748B;--bo:#334155}}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh}
.box{background:var(--su);border-radius:12px;padding:44px 40px;width:380px;box-shadow:0 1px 3px rgba(0,0,0,.06),0 4px 20px rgba(0,0,0,.06);border:1px solid var(--bo)}
.logo-area{text-align:center;margin-bottom:32px}
.logo-area img{height:42px;max-width:100%;object-fit:contain;margin-bottom:12px;display:block;margin-left:auto;margin-right:auto}
h2{color:var(--t1);font-size:.95em;text-align:center;letter-spacing:1px;text-transform:uppercase;font-weight:700}
.sub{color:var(--t3);font-size:.75em;text-align:center;margin-top:4px}
.error{background:#FEF2F2;border:1px solid rgba(220,38,38,.25);color:#DC2626;padding:9px 14px;border-radius:var(--rs);font-size:.82em;margin:18px 0 0;text-align:center}
.field{margin-top:18px}
label{display:block;color:var(--t2);font-size:.75em;letter-spacing:.5px;text-transform:uppercase;margin-bottom:5px;font-weight:600}
input{width:100%;background:var(--su);border:1px solid var(--bo);color:var(--t1);padding:10px 14px;border-radius:var(--rs);font-family:inherit;font-size:.95em;outline:none;transition:border-color .15s,box-shadow .15s}
input:focus{border-color:var(--grn);box-shadow:0 0 0 3px rgba(5,150,105,.12)}
.btn{width:100%;background:var(--t1);border:none;color:#fff;padding:12px;border-radius:var(--rs);font-family:inherit;font-size:.9em;font-weight:600;cursor:pointer;letter-spacing:.05em;text-transform:uppercase;margin-top:24px;transition:opacity .15s}
.btn:hover{opacity:.85}
</style>
</head>
<body>
<div class="box">
  <div class="logo-area">
    ${logoHtml}
    <h2>Scheduling Visitas</h2>
    <div class="sub">FastAPI · tutrastero.com</div>
  </div>
  ${errHtml}
  <form method="post" action="/login">
    <div class="field"><label>Usuario</label>
      <input type="email" name="username" placeholder="usuario@dominio.com" autofocus required></div>
    <div class="field"><label>Contraseña</label>
      <input type="password" name="password" placeholder="········" required></div>
    <button type="submit" class="btn">Acceder</button>
  </form>
</div>
</body></html>`;
}

function monitorPage(bloques) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Monitor — Scheduling Visitas</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    :root{
      --bg:#F1F5F9;--su:#fff;--bo:#E2E8F0;--boh:#CBD5E1;
      --t1:#0F172A;--t2:#475569;--t3:#94A3B8;
      --grn:#059669;--grn-bg:#ECFDF5;--grn-brd:rgba(5,150,105,.18);
      --red:#DC2626;--red-bg:#FEF2F2;--red-brd:rgba(220,38,38,.18);
      --amb:#D97706;--amb-bg:#FFFBEB;--amb-brd:rgba(217,119,6,.18);
      --rs:6px;
    }
    @media(prefers-color-scheme:dark){:root{
      --bg:#0F172A;--su:#1E293B;--bo:#334155;--boh:#475569;
      --t1:#F1F5F9;--t2:#94A3B8;--t3:#475569;
      --grn-bg:#022c22;--red-bg:#1e0606;--amb-bg:#1c1107;
      --grn-brd:rgba(5,150,105,.3);--red-brd:rgba(220,38,38,.3);--amb-brd:rgba(217,119,6,.3);
    }}
    :root[data-theme=dark]{--bg:#0F172A;--su:#1E293B;--bo:#334155;--boh:#475569;--t1:#F1F5F9;--t2:#94A3B8;--t3:#475569;--grn-bg:#022c22;--red-bg:#1e0606;--amb-bg:#1c1107;--grn-brd:rgba(5,150,105,.3);--red-brd:rgba(220,38,38,.3);--amb-brd:rgba(217,119,6,.3)}
    :root[data-theme=light]{--bg:#F1F5F9;--su:#fff;--bo:#E2E8F0;--boh:#CBD5E1;--t1:#0F172A;--t2:#475569;--t3:#94A3B8;--grn-bg:#ECFDF5;--red-bg:#FEF2F2;--amb-bg:#FFFBEB;--grn-brd:rgba(5,150,105,.18);--red-brd:rgba(220,38,38,.18);--amb-brd:rgba(217,119,6,.18)}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;font-size:14px;line-height:1.5;color:var(--t1);background:var(--bg);font-variant-numeric:tabular-nums}
    /* Nav */
    .nav{position:sticky;top:0;z-index:50;background:var(--su);border-bottom:1px solid var(--bo);display:flex;align-items:center;gap:10px;padding:0 18px;height:48px}
    .nav-title{font-size:14px;font-weight:700;color:var(--t1);display:flex;align-items:center;gap:8px;white-space:nowrap}
    .live{display:inline-flex;align-items:center;gap:4px;background:var(--grn-bg);color:var(--grn);border:1px solid var(--grn-brd);border-radius:20px;padding:2px 9px;font-size:11px;font-weight:700;letter-spacing:.04em}
    .live::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor;flex-shrink:0}
    .nav-actions{margin-left:auto;display:flex;gap:6px;align-items:center;flex-shrink:0}
    .nb{padding:5px 11px;border-radius:var(--rs);font-size:12px;font-weight:500;color:var(--t2);border:1px solid var(--bo);background:var(--su);cursor:pointer;font-family:inherit;transition:background .15s}
    .nb:hover{background:var(--bg)}
    .nb:disabled{opacity:.35;cursor:default}
    .nb-danger{color:var(--red);border-color:var(--red-brd)}
    .nb-danger:hover{background:var(--red-bg)}
    /* Content */
    .content{padding:16px 18px}
    .sub{font-size:12px;color:var(--t3);margin:0 0 12px}
    /* Table */
    table{width:100%;border-collapse:collapse;background:var(--su);border:1px solid var(--bo);border-radius:8px;overflow:hidden;margin-bottom:24px}
    th{background:var(--bg);color:var(--t2);padding:8px 12px;text-align:left;font-size:.78em;letter-spacing:.5px;font-weight:600;text-transform:uppercase}
    td{padding:6px 12px;font-size:.88em;border-top:1px solid var(--bo);color:var(--t2);vertical-align:top}
    /* Expandable rows - level 1 (calls/emails) */
    .sm-head{cursor:pointer;transition:background .1s}
    .sm-head:hover td{background:var(--bg)}
    .sm-arrow,.fn-arrow{width:20px;padding:6px 4px;color:var(--t3);font-size:.85em}
    .sm-detail{background:var(--su)}
    .sm-tel{padding:6px 12px;color:var(--t1);min-width:140px}
    .sm-label{color:var(--t3);font-size:.85em;white-space:nowrap}
    .sm-val{font-size:.88em;color:var(--t2)}
    .ts{white-space:nowrap;width:130px;padding:6px 12px;color:var(--t1);font-weight:600}
    /* Expandable rows - level 2 (functions) */
    .fn-head{cursor:pointer;background:var(--bg);transition:background .1s;border-top:1px solid var(--bo)}
    .fn-head:hover td{background:var(--boh)}
    .fn-ts{white-space:nowrap;width:115px;padding:5px 12px;color:var(--t3);font-size:.85em}
    .fn-detail td{background:var(--bg);font-size:.85em}
    .wh-cell{padding:5px 10px}
    /* Badges / chips */
    .badge{background:var(--grn-bg);color:var(--grn);border:1px solid var(--grn-brd);padding:1px 8px;border-radius:10px;font-size:.72em;font-weight:700}
    /* Scrollbar */
    ::-webkit-scrollbar{width:6px;height:6px}
    ::-webkit-scrollbar-track{background:var(--bg)}
    ::-webkit-scrollbar-thumb{background:var(--bo);border-radius:3px}
    /* Scheduling Visitas specific */
    .sm-from-h{padding:5px 10px;min-width:140px}
    .sm-appt{padding:5px 10px;font-size:.78em;color:#3498db;white-space:nowrap}
    .sm-mail{color:var(--t3);font-size:.75em}
  </style>
<script>(function(){var t=localStorage.getItem('monTheme')||'light';document.documentElement.setAttribute('data-theme',t);})();</script>
<style>.in-iframe .nav{display:none!important}</style>
<script>if(window.self!==window.top)document.documentElement.classList.add('in-iframe');</script>
</head>
<body>
<div class="nav">
  <span class="nav-title">🗓️ Scheduling Visitas <span class="live">live</span></span>
  <div class="nav-actions">
    <button class="nb" id="btn-theme" onclick="toggleTheme()" title="Cambiar tema">☀️</button>
    <button class="nb" id="tab-sum" onclick="collapseAll()">⊟ Summary</button>
    <button class="nb nb-danger" id="btn-pausar" onclick="pauseRefresh()">⏸ Pausar</button>
    <button class="nb" id="btn-retomar" onclick="resumeRefresh()" disabled>▶ Retomar</button>
  </div>
</div>
<div class="content">
  <p class="sub">Acuity → <code>appointment.scheduled</code> <code>appointment.rescheduled</code> <code>appointment.canceled</code> &nbsp;·&nbsp; refresco 5 s</p>

  <table>
    <thead><tr><th>Fecha y hora</th><th></th><th>Cliente</th><th>Acuity ID</th><th>Acción</th><th>Resultado</th></tr></thead>
    <tbody>${bloques}</tbody>
  </table>
</div>
  <script>
    function collapseAll() {
      document.querySelectorAll('.sm-detail').forEach(d => d.style.display = 'none');
      document.querySelectorAll('.sm-arrow').forEach(a => a.textContent = '▶');
    }
    function toggle(i) {
      const det = document.getElementById('det-' + i);
      const arr = document.getElementById('arr-' + i);
      if (det.style.display === 'none') {
        det.style.display = 'table-row';
        arr.textContent = '▼';
      } else {
        det.style.display = 'none';
        arr.textContent = '▶';
      }
    }
    const INTERVAL = 5;
    let reloader;
    function startTimers() {
      reloader = setInterval(softReload, INTERVAL * 1000);
    }
    function pauseRefresh() {
      clearInterval(reloader);
      document.getElementById('btn-pausar').disabled = true;
      document.getElementById('btn-retomar').disabled = false;
    }
    function resumeRefresh() {
      document.getElementById('btn-pausar').disabled = false;
      document.getElementById('btn-retomar').disabled = true;
      startTimers();
    }
    async function softReload() {
      try {
        const openIds = {};
        document.querySelectorAll('[id]').forEach(function(el) {
          if (el.style.display && el.style.display !== 'none') openIds[el.id] = el.style.display;
        });
        const res = await fetch(window.location.href, {cache:'no-store'});
        if (!res.ok) return;
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const newBodyHTML = Array.from(doc.body.children).filter(function(el) { return el.tagName !== 'SCRIPT'; }).map(function(el) { return el.outerHTML; }).join('');
        document.body.innerHTML = newBodyHTML;
        (function(){var t=localStorage.getItem('monTheme')||'light';document.documentElement.setAttribute('data-theme',t);var b=document.getElementById('btn-theme');if(b)b.textContent=t==='dark'?'🌙':'☀️';})();
        Object.keys(openIds).forEach(function(id) { var el = document.getElementById(id); if (el) el.style.display = openIds[id]; });
      } catch(e) { console.error('Soft reload error:', e); }
    }
    startTimers();
    function setTheme(val){localStorage.setItem('monTheme',val);document.documentElement.setAttribute('data-theme',val);var b=document.getElementById('btn-theme');if(b)b.textContent=val==='dark'?'🌙':'☀️';}
    function toggleTheme(){var t=document.documentElement.getAttribute('data-theme')||'light';setTheme(t==='dark'?'light':'dark');}
    (function(){var t=localStorage.getItem('monTheme')||'light';var b=document.getElementById('btn-theme');if(b)b.textContent=t==='dark'?'🌙':'☀️';})();
  </script>
</body>
</html>`;
}

module.exports = { loginPage, monitorPage, esc };
