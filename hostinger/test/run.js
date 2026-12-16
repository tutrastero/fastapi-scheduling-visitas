'use strict';
/*
 * run.js — Prueba de paridad: arranca el bot Python ORIGINAL (main.py) y el port Node a la vez contra
 * un servidor simulado de Acuity/Bitrix24/Airtable/Telegram, les manda los mismos eventos y compara
 * lo que contesta cada uno, las peticiones salientes de cada uno, el estado del monitor y el HTML.
 *
 *   node test/run.js            (necesita Python con fastapi, httpx, bcrypt, python-multipart y uvicorn)
 *
 * Solo toca puertos locales y una carpeta temporal; los procesos que lanza son los que detiene.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const bcrypt = require('bcryptjs');

const mock = require('./mock');
const S = require('./scenarios');

const HOST_DIR = path.join(__dirname, '..');
const REPO = path.join(HOST_DIR, '..');
const PORT_MOCK = 8191;
const PORT_NODE = 8192;
const PORT_PY = 8193;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Toda petición del arnés lleva límite de tiempo: un servidor colgado debe dar error, no esperar eternamente.
const fetchT = (u, o = {}) => fetch(u, { ...o, signal: AbortSignal.timeout(30000) });

const diffs = [];
let checks = 0;
function expectEqual(label, a, b) {
  checks += 1;
  const sa = JSON.stringify(sortKeys(a));
  const sb = JSON.stringify(sortKeys(b));
  if (sa !== sb) diffs.push({ label, node: a, python: b });
}
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

// ── normalización ──────────────────────────────────────────────────────────────
const normText = (s) => String(s)
  .replace(/(\/rest\/\d+\/)[^\s/'`]+/g, '$1***')
  .replace(/\/(n|p)\/(acuity|bitrix|airtable|telegram)/g, '/T/$2')
  .replace(/\b\d{2}\/\d{2} \d{2}:\d{2}:\d{2}\b/g, 'TS');
const firstLine = (s) => String(s).split('\n')[0];

function normReq(r) {
  const out = { ...r, path: normText(r.path) };
  if (r.svc === 'telegram' && r.body && typeof r.body === 'object') out.body = { ...r.body, text: normText(r.body.text) };
  return out;
}

function normHtml(h) {
  return normText(h)
    // tracebacks de Python vs pila de Node: solo la primera línea del mensaje de error
    .replace(/(\[\w+\] Error: [^\n<]*)\n[\s\S]*?(<\/td>)/g, '$1$2');
}

function normState(st) {
  const strip = (o) => { const c = { ...o }; delete c.time; return c; };
  return {
    summaries: (st.summaries || []).map(strip),
    history: (st.history || []).map((h) => ({ ...strip(h), message: normText(firstLine(h.message)) })),
  };
}

// ── procesos ───────────────────────────────────────────────────────────────────
const children = [];
function start(cmd, args, env, label) {
  const c = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  c.label = label;
  c.output = '';
  c.stdout.on('data', (d) => { c.output += d; });
  c.stderr.on('data', (d) => { c.output += d; });
  children.push(c);
  return c;
}
async function stop(c) {
  // exitCode es null si el proceso murió por una señal: hay que mirar también signalCode
  if (!c || c.exitCode !== null || c.signalCode !== null) return;
  c.kill('SIGKILL');
  await new Promise((r) => c.once('exit', r));
}
async function waitReady(port, c) {
  for (let i = 0; i < 100; i += 1) {
    if (c.exitCode !== null || c.signalCode !== null) throw new Error(`${c.label} terminó: ${c.output.slice(-800)}`);
    try { const r = await fetchT(`http://127.0.0.1:${port}/`); if (r.status === 200) return; } catch (_) { /* aún no */ }
    await sleep(200);
  }
  throw new Error(`${c.label} no arrancó: ${c.output.slice(-800)}`);
}

// ── cliente ────────────────────────────────────────────────────────────────────
async function post(port, p, req, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  let body;
  if (req.ct === 'form') { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(req.body).toString(); }
  else if (req.ct === 'json') { headers['Content-Type'] = 'application/json'; body = JSON.stringify(req.body); }
  else if (req.ct === 'raw-form') { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = req.raw; }
  else if (req.ct === 'raw-json') { headers['Content-Type'] = 'application/json'; body = req.raw; }
  else if (req.ct === 'raw') { headers['Content-Type'] = req.type; body = req.raw; }
  const r = await fetchT(`http://127.0.0.1:${port}${p}`, { method: 'POST', headers, body, redirect: 'manual' });
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch (_) { /* no es JSON */ }
  return { status: r.status, body: j !== null ? j : text };
}
async function get(port, p, headers = {}) {
  const r = await fetchT(`http://127.0.0.1:${port}${p}`, { redirect: 'manual', headers });
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch (_) { /* html */ }
  return { status: r.status, body: j !== null ? j : text, location: r.headers.get('location'), cookie: r.headers.get('set-cookie') };
}
const counted = (st) => st.counters.scheduled + st.counters.rescheduled + st.counters.canceled + st.counters.errors;
async function waitDone(port, before) {
  for (let i = 0; i < 100; i += 1) {
    const st = (await get(port, '/api/stats')).body;
    if (counted(st) > before) return;
    await sleep(100);
  }
  throw new Error(`el puerto ${port} no terminó de procesar el evento`);
}
async function mockLog(t) { return (await (await fetchT(`http://127.0.0.1:${PORT_MOCK}/_log/${t}`)).json()).map(normReq); }
async function mockReset() { await fetchT(`http://127.0.0.1:${PORT_MOCK}/_reset`); }

async function runEvent(e, label = '') {
  const results = {};
  for (const [name, port, tenant] of [['node', PORT_NODE, 'n'], ['py', PORT_PY, 'p']]) {
    const before = counted((await get(port, '/api/stats')).body);
    const r = await post(port, '/acuity', e.req, e.headers || {});
    // Tras el contador aún puede salir el aviso de Telegram de un error: se espera un poco antes de recoger.
    if (e.wait && r.status === 200) { await waitDone(port, before); await sleep(500); } else await sleep(150);
    results[name] = { resp: r, calls: await mockLog(tenant) };
  }
  expectEqual(`${label}${e.name} · respuesta HTTP`, results.node.resp, results.py.resp);
  expectEqual(`${label}${e.name} · llamadas salientes`, results.node.calls, results.py.calls);
}

async function login(port) {
  const res = await fetchT(`http://127.0.0.1:${port}/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: 'ana@x.com', password: 'test-pass' }).toString(),
  });
  const cookie = (res.headers.get('set-cookie') || '').split(';')[0];
  return { status: res.status, location: res.headers.get('location'), cookie };
}

function sso(secret, { sub = 'ana', exp = Math.floor(Date.now() / 1000) + 300, nonce = crypto.randomUUID(), badSig = false } = {}) {
  const b64p = Buffer.from(JSON.stringify({ sub, exp, nonce })).toString('base64url');
  const sig = crypto.createHmac('sha256', badSig ? 'otro' : secret).update(b64p).digest('base64url');
  return `${b64p}.${sig}`;
}

async function compareMonitor(label, dirs) {
  const ln = await login(PORT_NODE);
  const lp = await login(PORT_PY);
  const hn = await get(PORT_NODE, '/monitor', { cookie: ln.cookie });
  const hp = await get(PORT_PY, '/monitor', { cookie: lp.cookie });
  expectEqual(`${label} · /monitor estado HTTP`, hn.status, hp.status);
  expectEqual(`${label} · /monitor HTML`, normHtml(hn.body), normHtml(hp.body));
  const sn = JSON.parse(fs.readFileSync(path.join(dirs.node, 'monitor_state.json'), 'utf8'));
  const sp = JSON.parse(fs.readFileSync(path.join(dirs.py, 'monitor_state.json'), 'utf8'));
  expectEqual(`${label} · monitor_state.json`, normState(sn), normState(sp));
  return { hn, hp };
}

// ── fechas: Python 3.10 (producción) vs Node ───────────────────────────────────
function datesTest() {
  const inputs = [
    '2026-12-20T10:00:00+0100', '2026-12-20T10:00:00+01:00', '2026-07-20T18:30:00+0200', '2026-07-20T18:30:00-0500',
    '2026-12-20T10:00:00.123+01:00', '2026-12-20T10:00:00.123456+01:00', '2026-12-20T10:00:00.000+0100',
    '2026-12-20T10:00:00', '2026-12-20T10:00', '2026-12-20T10', '2026-12-20', '2026-12-20 10:00:00+01:00',
    '2026-02-29T10:00:00+0100', '2026-13-01T10:00:00+0100', '2026-12-20T24:00:00+0100', '2026-12-20T10:60:00+0100',
    '', 'garbage', '2026-12-20T10:00:00+25:00', '2026-03-29T02:30:00+0100', '2026-10-25T12:00:00',
    '2026-12-20T23:30:00-0200', '2026-01-01T00:00:00+0100', '1999-12-31T23:59:59+0000',
  ];
  const py = spawnSync('python', ['-c', `
import sys, json
sys.path.insert(0, ${JSON.stringify(path.join(os.tmpdir(), 'sched-test-src'))})
from handlers import shared
ins = json.load(open(sys.argv[1], encoding='utf-8'))
print(json.dumps([[shared.compute_fecha_iso(s), shared.format_for_comparison(s)] for s in ins], ensure_ascii=False))
`, path.join(os.tmpdir(), 'sched-test-dates.json')], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' } });
  if (py.status !== 0) throw new Error(`python fechas: ${py.stderr}`);
  const S2 = require('../lib/shared');
  const nodeOut = inputs.map((s) => [S2.computeFechaIso(s), S2.formatForComparison(s)]);
  const pyOut = JSON.parse(py.stdout);
  inputs.forEach((s, i) => expectEqual(`fechas · ${JSON.stringify(s)}`, nodeOut[i], pyOut[i]));
  // Python 3.13 (el de este equipo) admite cosas que el 3.10 de producción rechaza: ahí el original
  // devuelve el texto tal cual y el port debe hacer lo mismo.
  for (const s of ['2026-12-20T10:00:00Z', '2026-12-20T10:00:00.1+01:00', '2026-12-20T10:00:00+01', '20261220T100000+0100']) {
    expectEqual(`fechas (3.10) · ${JSON.stringify(s)}`, [S2.computeFechaIso(s), S2.formatForComparison(s)], [s, s]);
  }
  return inputs;
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sched-test-'));
  const pySrcDir = path.join(os.tmpdir(), 'sched-test-src');
  fs.rmSync(pySrcDir, { recursive: true, force: true });
  fs.mkdirSync(pySrcDir, { recursive: true });
  for (const f of ['main.py', 'config.py', 'state.py']) fs.copyFileSync(path.join(REPO, f), path.join(pySrcDir, f));
  for (const d of ['handlers', 'services']) fs.cpSync(path.join(REPO, d), path.join(pySrcDir, d), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'users.json'), JSON.stringify({ 'ana@x.com': bcrypt.hashSync('test-pass', 4) }));
  const mk = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };

  const m = mock.create();
  await new Promise((r) => m.server.listen(PORT_MOCK, '127.0.0.1', r));

  try {
    // ── fechas ────────────────────────────────────────────────────────────────
    const dateInputs = JSON.stringify([
      '2026-12-20T10:00:00+0100', '2026-12-20T10:00:00+01:00', '2026-07-20T18:30:00+0200', '2026-07-20T18:30:00-0500',
      '2026-12-20T10:00:00.123+01:00', '2026-12-20T10:00:00.123456+01:00', '2026-12-20T10:00:00.000+0100',
      '2026-12-20T10:00:00', '2026-12-20T10:00', '2026-12-20T10', '2026-12-20', '2026-12-20 10:00:00+01:00',
      '2026-02-29T10:00:00+0100', '2026-13-01T10:00:00+0100', '2026-12-20T24:00:00+0100', '2026-12-20T10:60:00+0100',
      '', 'garbage', '2026-12-20T10:00:00+25:00', '2026-03-29T02:30:00+0100', '2026-10-25T12:00:00',
      '2026-12-20T23:30:00-0200', '2026-01-01T00:00:00+0100', '1999-12-31T23:59:59+0000',
    ]);
    fs.writeFileSync(path.join(os.tmpdir(), 'sched-test-dates.json'), dateInputs);
    datesTest();

    // ── fase 1: flujo completo ────────────────────────────────────────────────
    const dirs = { node: mk('node-data'), py: mk('py-data'), pySrc: pySrcDir };
    const env1 = { AIRTABLE_TOKEN: 'attok', TELEGRAM_BOT_TOKEN: 'tgtok', TELEGRAM_CHAT_ID: 'chat' };
    let pair = await startPairNode(tmp, env1, dirs);

    const root = [await get(PORT_NODE, '/'), await get(PORT_PY, '/')];
    expectEqual('GET /', root[0].body, root[1].body);
    for (const p of ['/nope', '/deploy-x']) {
      const a = await get(PORT_NODE, p); const b = await get(PORT_PY, p);
      expectEqual(`GET ${p}`, [a.status, a.body], [b.status, b.body]);
    }
    for (const [method, p] of [['POST', '/'], ['GET', '/acuity'], ['POST', '/api/stats'], ['POST', '/monitor']]) {
      const a = await fetchT(`http://127.0.0.1:${PORT_NODE}${p}`, { method }); const b = await fetchT(`http://127.0.0.1:${PORT_PY}${p}`, { method });
      expectEqual(`${method} ${p} (método no permitido)`, [a.status, await a.json()], [b.status, await b.json()]);
    }
    const la = await get(PORT_NODE, '/login'); const lb = await get(PORT_PY, '/login');
    expectEqual('GET /login HTML', la.body, lb.body);
    const lae = await get(PORT_NODE, '/login?error=1'); const lbe = await get(PORT_PY, '/login?error=1');
    expectEqual('GET /login?error=1 HTML', lae.body, lbe.body);
    const ma = await get(PORT_NODE, '/monitor'); const mb = await get(PORT_PY, '/monitor');
    expectEqual('GET /monitor sin sesión', [ma.status, ma.location], [mb.status, mb.location]);

    // login correcto / incorrecto
    const ln = await login(PORT_NODE); const lp = await login(PORT_PY);
    expectEqual('POST /login correcto', [ln.status, ln.location, ln.cookie.startsWith('session=')], [lp.status, lp.location, lp.cookie.startsWith('session=')]);

    // SSO
    for (const [name, mkTok] of [
      ['válido', () => sso('testsecret')],
      ['firma mala', () => sso('testsecret', { badSig: true })],
      ['caducado', () => sso('testsecret', { exp: Math.floor(Date.now() / 1000) - 10 })],
      ['sin token', () => ''],
      ['formato raro', () => 'abc'],
    ]) {
      const tok = mkTok();
      const a = await get(PORT_NODE, `/sso?token=${tok}`); const b = await get(PORT_PY, `/sso?token=${tok}`);
      expectEqual(`SSO ${name}`, [a.status, a.location, Boolean(a.cookie)], [b.status, b.location, Boolean(b.cookie)]);
    }
    const replay = sso('testsecret');
    await get(PORT_NODE, `/sso?token=${replay}`); await get(PORT_PY, `/sso?token=${replay}`);
    const ra = await get(PORT_NODE, `/sso?token=${replay}`); const rb = await get(PORT_PY, `/sso?token=${replay}`);
    expectEqual('SSO repetido (nonce)', [ra.status, ra.location], [rb.status, rb.location]);
    const na = await get(PORT_NODE, `/sso?token=${sso('testsecret')}&next=/monitor`); const nb = await get(PORT_PY, `/sso?token=${sso('testsecret')}&next=/monitor`);
    expectEqual('SSO con next=/monitor', [na.status, na.location], [nb.status, nb.location]);

    // eventos
    let i = 0;
    for (const e of S.events) {
      await runEvent(e);
      i += 1;
      process.stdout.write(`  [${i}/${S.events.length}] ${e.name}\n`);
      if (i === 5) await compareMonitor('tras 5 eventos', dirs);
    }
    const stA = (await get(PORT_NODE, '/api/stats')).body; const stB = (await get(PORT_PY, '/api/stats')).body;
    expectEqual('GET /api/stats', stA, stB);
    const final = await compareMonitor('tras todos los eventos', dirs);

    // ── compatibilidad del estado: el monitor_state.json de Python lo lee Node ─
    await stop(pair.node);
    fs.copyFileSync(path.join(dirs.py, 'monitor_state.json'), path.join(dirs.node, 'monitor_state.json'));
    pair.node = await startNodeOnly(tmp, env1, dirs);
    const lnN = await login(PORT_NODE);
    const hAfter = await get(PORT_NODE, '/monitor', { cookie: lnN.cookie });
    expectEqual('Node lee el monitor_state.json de Python (mismo HTML)', normHtml(hAfter.body), normHtml(final.hp.body));
    const stR = (await get(PORT_NODE, '/api/stats')).body;
    expectEqual('contadores tras reiniciar (vuelven a 0, historial se conserva)', stR, { counters: { scheduled: 0, rescheduled: 0, canceled: 0, errors: 0 }, total: 0, history: normState(JSON.parse(fs.readFileSync(path.join(dirs.py, 'monitor_state.json'), 'utf8'))).history.length });

    // El bloqueo por intentos fallidos va el último: deja la IP de pruebas bloqueada 10 minutos.
    const lockout = async (port) => {
      const out = [];
      for (let i = 0; i < 6; i += 1) {
        const r = await fetchT(`http://127.0.0.1:${port}/login`, {
          method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ username: 'ana@x.com', password: 'mal' }).toString(),
        });
        out.push(r.headers.get('location'));
      }
      return out;
    };
    expectEqual('POST /login fallido ×6 (bloqueo a los 5)', await lockout(PORT_NODE), await lockout(PORT_PY));
    console.log('  fase 1 completa');
    // ── fase 2: firma de Acuity, sin token de Airtable y sin Telegram ──────────
    await stop(pair.node); await stop(pair.py);
    const dirs2 = { node: mk('node-data2'), py: mk('py-data2'), pySrc: pySrcDir };
    pair = await startPairNode(tmp, { AIRTABLE_TOKEN: '', TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '', ACUITY_WEBHOOK_SECRET: 'whsec' }, dirs2);
    const bodyForm = new URLSearchParams({ action: 'scheduled', id: '1002' }).toString();
    const sign = (b, s = 'whsec') => crypto.createHmac('sha256', s).update(b).digest('base64');
    await runEvent({ name: 'firma válida', req: { ct: 'raw-form', raw: bodyForm }, headers: { 'X-Acuity-Signature': sign(bodyForm) }, wait: true }, 'firma · ');
    await runEvent({ name: 'firma inválida', req: { ct: 'raw-form', raw: bodyForm }, headers: { 'X-Acuity-Signature': sign(bodyForm, 'otra') }, wait: false }, 'firma · ');
    await runEvent({ name: 'sin firma', req: { ct: 'raw-form', raw: bodyForm }, wait: false }, 'firma · ');
    await runEvent({ name: 'firma de otro cuerpo', req: { ct: 'raw-form', raw: bodyForm }, headers: { 'X-Acuity-Signature': sign('otro') }, wait: false }, 'firma · ');
    await compareMonitor('fase firma', dirs2);

    console.log('  fase 2 completa');
    // ── fase 3: el escapado del monitor (diverge a propósito del original) ─────
    await stop(pair.node); await stop(pair.py);
    S.appointments['4001'] = S.xssAppt;
    const dirs3 = { node: mk('node-data3'), py: mk('py-data3'), pySrc: pySrcDir };
    pair = await startPairNode(tmp, env1, dirs3);
    const xe = { name: 'XSS', req: { ct: 'form', body: { action: 'scheduled', id: '4001' } }, wait: true };
    await runEvent(xe, 'xss · ');
    const xn = await login(PORT_NODE);
    const htmlN = (await get(PORT_NODE, '/monitor', { cookie: xn.cookie })).body;
    checks += 1;
    if (htmlN.includes('<script>x</script>') || !htmlN.includes('a&lt;script&gt;x&lt;/script&gt;@b.com')) diffs.push({ label: 'XSS: el monitor de Node no escapa el email', node: 'sin escapar' });
  } finally {
    for (const c of children) await stop(c);
    await new Promise((r) => m.server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log(`\nComprobaciones: ${checks} · diferencias: ${diffs.length}`);
  for (const d of diffs.slice(0, 12)) {
    console.log(`\n✗ ${d.label}`);
    console.log('  node  :', JSON.stringify(d.node).slice(0, 700));
    console.log('  python:', JSON.stringify(d.python).slice(0, 700));
  }
  process.exit(diffs.length ? 1 : 0);
}

// Node se lanza con cwd = hostinger/
function nodeProc(tmp, extraEnv, dirs) {
  const mk = (t) => `http://127.0.0.1:${PORT_MOCK}/${t}`;
  const env = {
    ...process.env, ACUITY_USER_ID: 'u', ACUITY_API_KEY: 'k', ACUITY_WEBHOOK_SECRET: '', DEPLOY_TOKEN: '', ...extraEnv,
    PORT: String(PORT_NODE), DATA_DIR: dirs.node, USERS_FILE: path.join(tmp, 'users.json'), SSO_SHARED_SECRET: 'testsecret',
    MODIFICADA_DELAY_SECONDS: '0.3', ACUITY_BASE: `${mk('n')}/acuity/api/v1`, AIRTABLE_BASE: `${mk('n')}/airtable/v0`,
    TELEGRAM_BASE: `${mk('n')}/telegram`, BITRIX_URL: `${mk('n')}/bitrix/rest/1/tok`,
  };
  const c = spawn(process.execPath, ['server.js'], { cwd: HOST_DIR, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  c.label = 'node'; c.output = '';
  c.stdout.on('data', (d) => { c.output += d; }); c.stderr.on('data', (d) => { c.output += d; });
  children.push(c);
  return c;
}
async function startNodeOnly(tmp, extraEnv, dirs) {
  const node = nodeProc(tmp, extraEnv, dirs);
  await waitReady(PORT_NODE, node);
  await mockReset();
  return node;
}
async function startPairNode(tmp, extraEnv, dirs) {
  const node = nodeProc(tmp, extraEnv, dirs);
  const mkp = (t) => `http://127.0.0.1:${PORT_MOCK}/${t}`;
  const py = start('python', [path.join(__dirname, 'py_harness.py')], {
    ACUITY_USER_ID: 'u', ACUITY_API_KEY: 'k', ACUITY_WEBHOOK_SECRET: '', DEPLOY_TOKEN: '', ...extraEnv,
    PORT: String(PORT_PY), PY_SRC: dirs.pySrc, PY_STATE: path.join(dirs.py, 'monitor_state.json'),
    USERS_FILE: path.join(tmp, 'users.json'), SSO_SECRET: 'testsecret', MOCK_BASE: mkp('p'), DELAY: '0.3',
    BITRIX_URL: `${mkp('p')}/bitrix/rest/1/tok`, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8',
  }, 'python');
  await Promise.all([waitReady(PORT_NODE, node), waitReady(PORT_PY, py)]);
  await sleep(300);
  await mockReset();
  return { node, py };
}

main().catch(async (e) => {
  console.error('ERROR en la prueba:', e.message);
  for (const c of children) { console.error(`--- salida de ${c.label}:\n${String(c.output).slice(-1200)}`); await stop(c); }
  process.exit(2);
});
