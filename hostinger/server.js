'use strict';
/*
 * server.js — Scheduling Visitas Bot. Port a Node.js de main.py (FastAPI) para Hostinger (Passenger).
 *
 *   GET  /            estado               POST /acuity   webhook de Acuity (scheduled/rescheduled/canceled)
 *   GET  /api/stats   contadores           GET  /monitor  panel (auth compartida con Monitor Global)
 *   GET/POST /login, /logout, /sso
 *
 * Se omiten respecto al original: /deploy (git pull + SIGTERM: no aplica en Hostinger), el monitor de
 * IP del servidor (llevaba meses fallando con Permission denied y aquí no tiene sentido) y los avisos de
 * Telegram de "servicio iniciado/detenido" (Passenger arranca y para el proceso con frecuencia).
 */
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const config = require('./lib/config');
const log = require('./lib/log');
const state = require('./lib/state');
const telegram = require('./lib/telegram');
const acuity = require('./lib/acuity');
const T = require('./lib/templates');
const { renderMonitor } = require('./lib/monitor');
const { pyStr, pyJson } = require('./lib/pyfmt');

const handlers = {
  scheduled: require('./lib/handlers/creada').run,
  rescheduled: require('./lib/handlers/modificada').run,
  canceled: require('./lib/handlers/cancelada').run,
};
const ACTIONS = Object.keys(handlers);

// ─── Auth compartida con Monitor Global ───────────────────────────────────────
const SESSIONS = new Map();   // token -> usuario
const ATTEMPTS = new Map();   // ip -> [timestamps]
const AUTH_MAX = 5;
const AUTH_WIN = 600;
const SSO_NONCES = new Map();

let LOGO_URL = '';
try { LOGO_URL = `data:image/png;base64,${fs.readFileSync(`${config.ROOT}/assets/logo.png`).toString('base64')}`; } catch (_) { /* sin logo */ }

function authLoad() {
  try { return JSON.parse(fs.readFileSync(config.USERS_FILE, 'utf8')); } catch (_) { return {}; }
}

function getCookie(req, name) {
  const c = req.headers.cookie;
  if (!c) return null;
  for (const part of c.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch (_) { return null; }
    }
  }
  return null;
}
const authOk = (req) => { const s = getCookie(req, 'session'); return Boolean(s && SESSIONS.has(s)); };

function loginPage(err = '') {
  let errHtml = '';
  if (err === '2') errHtml = '<div class="error">🔒 Demasiados intentos. Espera 10 minutos.</div>';
  else if (err) errHtml = '<div class="error">⚠ Usuario o contraseña incorrectos</div>';
  const logoHtml = LOGO_URL ? `<img src="${LOGO_URL}" alt="Tu Trastero">` : '';
  return T.loginPage(errHtml, logoHtml);
}

// ─── Webhook de Acuity ────────────────────────────────────────────────────────
// Payload form-encoded (o JSON): action, id, calendarID, appointmentTypeID.
function parsePayload(req, raw) {
  const ct = String(req.headers['content-type'] || '');
  const text = raw.toString('utf8');
  if (ct.includes('application/json')) {
    try { const p = JSON.parse(text); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch (_) { return {}; }
  }
  if (ct.includes('application/x-www-form-urlencoded')) {
    const out = {};
    for (const [k, v] of new URLSearchParams(text)) out[k] = v; // la última clave repetida gana
    return out;
  }
  return {};
}

async function runHandler(handler, payload, action) {
  // appointment_id activo: todos los logs de dentro quedan etiquetados con la cita
  const id = pyStr(Object.prototype.hasOwnProperty.call(payload, 'id') ? payload.id : '');
  await log.withAppt(id, async () => {
    try {
      const result = await handler(payload);
      log.info(`[${action}] OK → ${pyJson(result).slice(0, 300)}`);
      state.stats[action] = (state.stats[action] || 0) + 1;
    } catch (exc) {
      log.error(`[${action}] Error: ${exc.message}\n${exc.stack || ''}`);
      state.stats.errors = (state.stats.errors || 0) + 1;
      await telegram.sendAlert(
        `⚠️ *Scheduling Visitas* — error en \`${action}\`\n`
        + `❌ \`${exc.name || 'Error'}: ${String(exc.message).slice(0, 200)}\``,
      );
    }
  });
}

// ─── App ──────────────────────────────────────────────────────────────────────
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const wrap = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

app.get('/', (req, res) => res.json({ status: 'ok', bot: 'scheduling-visitas', actions: ACTIONS }));

app.post('/acuity', express.raw({ type: () => true, limit: '1mb' }), (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

  // Verifica la firma HMAC si ACUITY_WEBHOOK_SECRET está configurado
  if (!acuity.verifySignature(raw, req.headers['x-acuity-signature'])) {
    log.warn('Webhook rechazado: firma inválida');
    return res.status(403).json({ detail: 'Firma inválida' });
  }

  const payload = parsePayload(req, raw);
  const action = Object.prototype.hasOwnProperty.call(payload, 'action') ? payload.action : '';
  const appointmentId = Object.prototype.hasOwnProperty.call(payload, 'id') ? payload.id : '';
  log.info(`Acuity webhook | action=${pyStr(action)} | appointment_id=${pyStr(appointmentId)}`);

  const handler = typeof action === 'string' && Object.prototype.hasOwnProperty.call(handlers, action) ? handlers[action] : null;
  if (!handler) {
    log.warn(`Acción desconocida: '${pyStr(action)}'`);
    return res.status(400).json({ error: `Acción desconocida: ${pyStr(action)}`, disponibles: ACTIONS });
  }

  // Responde 200 de inmediato a Acuity y procesa después (como BackgroundTasks)
  res.json({ status: 'ok', action });
  runHandler(handler, payload, action);
  return undefined;
});

// Estadísticas de visitas para el Monitor Global.
app.get('/api/stats', (req, res) => res.json({
  counters: { ...state.stats },
  total: (state.stats.scheduled || 0) + (state.stats.rescheduled || 0) + (state.stats.canceled || 0),
  history: state.history.length,
}));

app.get('/login', (req, res) => res.type('html').send(loginPage(String(req.query.error || ''))));

app.post('/login', express.urlencoded({ extended: false, limit: '100kb' }), wrap(async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') return res.status(422).json({ detail: 'username y password requeridos' });
  const ip = req.ip || 'unknown';
  const now = Date.now() / 1000;
  const attempts = (ATTEMPTS.get(ip) || []).filter((t) => now - t < AUTH_WIN);
  if (attempts.length >= AUTH_MAX) { ATTEMPTS.set(ip, attempts); return res.redirect(302, '/login?error=2'); }
  const users = authLoad();
  const h = Object.prototype.hasOwnProperty.call(users, username) ? users[username] : null;
  let ok = false;
  if (h) { try { ok = await bcrypt.compare(password, h); } catch (_) { ok = false; } }
  if (ok) {
    ATTEMPTS.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    SESSIONS.set(token, username);
    res.cookie('session', token, { httpOnly: true, sameSite: 'lax', maxAge: 86400 * 1000, secure: req.secure });
    return res.redirect(302, '/monitor');
  }
  attempts.push(now);
  ATTEMPTS.set(ip, attempts);
  return res.redirect(302, attempts.length < AUTH_MAX ? '/login?error=1' : '/login?error=2');
}));

app.get('/logout', (req, res) => {
  SESSIONS.delete(getCookie(req, 'session') || '');
  res.clearCookie('session');
  res.redirect(302, '/login');
});

// SSO desde Monitor Global: token firmado con HMAC-SHA256 (payload.firma, base64url), de un solo uso.
app.get('/sso', (req, res) => {
  const token = String(req.query.token || '');
  const nextUrl = String(req.query.next || '/monitor?iframe=1');
  if (!config.SSO_SHARED_SECRET || !token) return res.redirect(302, '/login');
  let payload;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) throw new Error('formato');
    const [b64p, b64s] = parts;
    const sig = Buffer.from(b64s, 'base64url');
    const expected = crypto.createHmac('sha256', config.SSO_SHARED_SECRET).update(b64p).digest();
    if (sig.length !== expected.length || !crypto.timingSafeEqual(sig, expected)) throw new Error('firma');
    payload = JSON.parse(Buffer.from(b64p, 'base64url').toString('utf8'));
    const now = Date.now() / 1000;
    if (now > (payload.exp || 0)) throw new Error('caducado');
    const nonce = payload.nonce || '';
    for (const [k, t] of SSO_NONCES) if (now - t > 300) SSO_NONCES.delete(k);
    if (SSO_NONCES.has(nonce)) throw new Error('repetido');
    SSO_NONCES.set(nonce, now);
  } catch (_) {
    return res.redirect(302, '/login?error=1');
  }
  const sess = crypto.randomBytes(32).toString('hex');
  SESSIONS.set(sess, payload.sub || 'user');
  const safeNext = nextUrl.startsWith('/') && !nextUrl.startsWith('//') ? nextUrl : '/monitor?iframe=1';
  res.cookie('session', sess, { httpOnly: true, sameSite: 'none', secure: true, maxAge: 86400 * 1000 });
  return res.redirect(302, safeNext);
});

app.get('/monitor', (req, res) => {
  if (!authOk(req)) return res.redirect(302, '/login');
  return res.type('html').send(renderMonitor());
});

// Rutas conocidas con otro método → 405 (como FastAPI); el resto → 404.
app.all(['/', '/acuity', '/api/stats', '/login', '/logout', '/sso', '/monitor'], (req, res) => res.status(405).json({ detail: 'Method Not Allowed' }));
app.use((req, res) => res.status(404).json({ detail: 'Not Found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ detail: 'Payload Too Large' });
  log.error(`${req.method} ${req.originalUrl}: ${err && err.stack ? err.stack : err}`);
  return res.status(500).json({ detail: 'Internal Server Error' });
});

process.on('unhandledRejection', (e) => log.error(`unhandledRejection: ${e && e.stack ? e.stack : e}`));

state.load();
app.listen(config.PORT, () => log.info('🗓️  Scheduling Visitas iniciado — esperando webhooks de Acuity'));
