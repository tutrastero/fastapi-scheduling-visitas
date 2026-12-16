'use strict';
/*
 * state.js — Estado compartido en memoria con persistencia en disco (port de state.py).
 * monitor_state.json guarda {summaries, history} con el mismo formato que la versión FastAPI.
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

const MAX_SUMMARIES = 50;
const MAX_HISTORY = 100;

const summaries = []; // la más reciente primero (como deque.appendleft)
const history = [];   // la más antigua primero (como deque.append)
const stats = { scheduled: 0, rescheduled: 0, canceled: 0, errors: 0 };

const stateFile = () => path.join(config.DATA_DIR, 'monitor_state.json');

function save() {
  try {
    fs.mkdirSync(config.DATA_DIR, { recursive: true });
    const p = stateFile();
    const tmp = `${p}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ summaries, history }));
    fs.renameSync(tmp, p);
  } catch (_) { /* el monitor nunca debe romper el flujo */ }
}

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    summaries.length = 0;
    history.length = 0;
    summaries.push(...(data.summaries || []).slice(0, MAX_SUMMARIES));
    history.push(...(data.history || []).slice(-MAX_HISTORY));
  } catch (_) { /* primer arranque */ }
}

function addSummary(s) {
  summaries.unshift(s);
  if (summaries.length > MAX_SUMMARIES) summaries.length = MAX_SUMMARIES;
}

function addHistory(h) {
  history.push(h);
  if (history.length > MAX_HISTORY) history.shift();
}

module.exports = { summaries, history, stats, save, load, addSummary, addHistory };
