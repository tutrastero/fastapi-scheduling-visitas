'use strict';
/*
 * log.js — Logger "scheduling-visitas". Escribe en consola y en data/bot.log y, como el
 * _MonitorHandler del original, guarda cada línea en state.history etiquetada con la cita
 * que se está procesando (AsyncLocalStorage hace de ContextVar).
 */
const fs = require('node:fs');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');
const config = require('./config');
const state = require('./state');

const als = new AsyncLocalStorage();

// Hora de Madrid (el servidor de Hostinger va en UTC).
function dmyHms(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} ${p.hour}:${p.minute}:${p.second}`;
}

let logFile = null;
function writeFile(line) {
  console.log(line);
  try {
    if (!logFile) {
      fs.mkdirSync(config.DATA_DIR, { recursive: true });
      logFile = path.join(config.DATA_DIR, 'bot.log');
    }
    // Rotación sencilla: por encima de 5 MB se conserva solo la mitad final.
    try {
      if (fs.statSync(logFile).size > 5 * 1024 * 1024) {
        const buf = fs.readFileSync(logFile);
        fs.writeFileSync(logFile, buf.subarray(buf.length >> 1));
      }
    } catch (_) { /* aún no existe */ }
    fs.appendFileSync(logFile, `${line}\n`);
  } catch (_) { /* el log nunca debe romper el bot */ }
}

function emit(level, message) {
  const d = new Date();
  writeFile(`${d.toISOString()} ${level} ${message}`);
  state.addHistory({ time: dmyHms(d), level, message, appt_id: als.getStore() || '' });
  state.save();
}

module.exports = {
  info: (m) => emit('INFO', m),
  warn: (m) => emit('WARNING', m),
  error: (m) => emit('ERROR', m),
  // Ejecuta fn con el appointment_id activo: todos los logs de dentro quedan etiquetados con él.
  withAppt: (id, fn) => als.run(id, fn),
  dmyHms,
};
