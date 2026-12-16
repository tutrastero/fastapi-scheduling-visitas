'use strict';
/*
 * shared.js — Funciones compartidas entre handlers (port de handlers/shared.py).
 * Replica las operaciones de util:SetVariables / util:SetVariable2 del blueprint.
 */
const config = require('./config');
const log = require('./log');
const state = require('./state');
const { pyStr, strip } = require('./pyfmt');

// ─── Fechas ────────────────────────────────────────────────────────────────
// datetime.fromisoformat() de Python 3.10 (el que corre en producción): solo acepta lo que genera
// isoformat(): AAAA-MM-DD[*HH[:MM[:SS[.fff|.ffffff]]][+HH:MM[:SS[.ffffff]]]], sin "Z" ni "+HH" a secas.
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[^\n](\d{2})(?::(\d{2})(?::(\d{2})(?:\.(\d{3}|\d{6}))?)?)?(?:([+-])(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{6})?)?)?)?$/;

const daysIn = (y, m) => [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

function parseIso(str) {
  // re.sub(r"([+-])(\d{2})(\d{2})$", r"\1\2:\3", dt_str): "+0100" -> "+01:00"
  const normalized = String(str).replace(/([+-])(\d{2})(\d{2})$/, '$1$2:$3');
  const m = ISO_RE.exec(normalized);
  if (!m) throw new Error('Invalid isoformat string');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = m[4] === undefined ? 0 : Number(m[4]);
  const mi = m[5] === undefined ? 0 : Number(m[5]);
  const s = m[6] === undefined ? 0 : Number(m[6]);
  const frac = m[7] === undefined ? '' : (m[7].length === 3 ? `${m[7]}000` : m[7]);
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo) || h > 23 || mi > 59 || s > 59) throw new Error('out of range');
  let offsetSec = null;
  if (m[8] !== undefined) {
    const oh = Number(m[9]); const om = Number(m[10]); const os = m[11] === undefined ? 0 : Number(m[11]);
    if (oh > 23 || om > 59 || os > 59) throw new Error('bad offset');
    offsetSec = (m[8] === '-' ? -1 : 1) * (oh * 3600 + om * 60 + os);
  }
  return { y, mo, d, h, mi, s, frac, offsetSec };
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

// Desfase de Europe/Madrid (en segundos) en un instante UTC dado.
function madridOffsetSec(utcMs) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 1000);
}

function utcMsOf({ y, mo, d, h, mi, s, offsetSec }) {
  const d0 = new Date(0);
  d0.setUTCFullYear(y, mo - 1, d);
  d0.setUTCHours(h, mi, s, 0);
  const local = d0.getTime();
  if (offsetSec !== null) return local - offsetSec * 1000;
  // Sin zona: Python usa la hora local del servidor, que es Madrid.
  let guess = local - madridOffsetSec(local) * 1000;
  guess = local - madridOffsetSec(guess) * 1000;
  return guess;
}

/*
 * Bitrix24 siempre devuelve/interpreta las fechas en el huso fijo de la cuenta (+03:00, sin DST).
 * Se conservan los dígitos de fecha/hora tal cual y solo se sustituye la etiqueta de offset.
 */
function computeFechaIso(dtStr) {
  if (!dtStr) return '';
  try {
    const p = parseIso(dtStr);
    const us = p.frac && Number(p.frac) !== 0 ? `.${p.frac}` : '';
    return `${pad(p.y, 4)}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${us}${config.BITRIX_ACCOUNT_UTC_OFFSET}`;
  } catch (_) {
    return dtStr;
  }
}

// formatDate(fecha; " DD.MM.YYYY HH:mm "; "UTC") — compara visita_ant con visita_nueva en el blueprint 02.
function formatForComparison(dtStr) {
  if (!dtStr) return '';
  try {
    const u = new Date(utcMsOf(parseIso(dtStr)));
    return ` ${pad(u.getUTCDate())}.${pad(u.getUTCMonth() + 1)}.${pad(u.getUTCFullYear(), 4)} ${pad(u.getUTCHours())}:${pad(u.getUTCMinutes())} `;
  } catch (_) {
    return dtStr;
  }
}

// ─── Switch tables (SetVariables) ──────────────────────────────────────────
const lookup = (table, tipo, def) => {
  const k = strip(tipo).toLowerCase();
  return Object.prototype.hasOwnProperty.call(table, k) ? table[k] : def;
};
const getGestor = (tipo) => lookup(config.CENTRO_GESTOR, tipo, config.DEFAULT_GESTOR_ID);
const getCentroRevisar = (tipo) => lookup(config.CENTRO_REVISAR, tipo, config.DEFAULT_CENTRO_REVISAR);
const getTipoVisita = (tipo) => lookup(config.TIPO_VISITA_IDS, tipo, config.DEFAULT_TIPO_VISITA);
const getCentroFormulario = (tipo) => lookup(config.CENTRO_FORMULARIO, tipo, config.DEFAULT_CENTRO_FORMULARIO);

// Limpieza de notes: sin saltos de línea, sin comillas y sin espacios múltiples.
function cleanNotes(notes) {
  if (!notes) return '';
  return String(notes).replace(/\n/g, ' ').replace(/\r/g, ' ').replace(/"/g, '').replace(/'/g, '')
    .replace(/\s{2,}/g, ' ').trim();
}

// ─── Resumen para el monitor ───────────────────────────────────────────────
function recordSummary(apptId, client, email, action, result, bitrixId) {
  state.addSummary({
    time: log.dmyHms(),
    appointment_id: pyStr(apptId),
    client,
    email,
    action,
    result,
    bitrix_id: bitrixId,
  });
  state.save();
}

module.exports = {
  computeFechaIso, formatForComparison, getGestor, getCentroRevisar, getTipoVisita,
  getCentroFormulario, cleanNotes, recordSummary,
};
