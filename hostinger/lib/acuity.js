'use strict';
/* acuity.js — Cliente de la API de Acuity Scheduling (HTTP Basic user_id:api_key) + firma del webhook. */
const crypto = require('node:crypto');
const config = require('./config');
const { request } = require('./http');
const { pyStr } = require('./pyfmt');

const authHeaders = () => ({
  Authorization: `Basic ${Buffer.from(`${config.ACUITY_USER_ID}:${config.ACUITY_API_KEY}`).toString('base64')}`,
});

async function getAppointment(appointmentId) {
  // encodeURIComponent: el id viene del webhook (sin autenticar); con httpx un "../" se normalizaba.
  const res = await request('GET', `${config.ACUITY_BASE}/appointments/${encodeURIComponent(pyStr(appointmentId))}`, {
    headers: authHeaders(), timeoutMs: 30000,
  });
  res.raiseForStatus();
  return res.json();
}

// Firma HMAC-SHA256 (base64) que Acuity manda en X-Acuity-Signature.
// Es válida también si ACUITY_WEBHOOK_SECRET no está configurado (como el original).
function verifySignature(bodyBuf, signatureHeader) {
  if (!config.ACUITY_WEBHOOK_SECRET) return true;
  const expected = crypto.createHmac('sha256', config.ACUITY_WEBHOOK_SECRET).update(bodyBuf).digest('base64');
  const got = String(signatureHeader || '');
  return expected.length === got.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(got));
}

module.exports = { getAppointment, verifySignature };
