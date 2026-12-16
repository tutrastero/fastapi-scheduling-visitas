'use strict';
/*
 * monitor.js — Panel /monitor (port de _build_flow_path, _render_flow_path y _render_monitor).
 * El HTML sale de las mismas plantillas que main.py (lib/templates.js). Los campos que vienen del
 * webhook (sin autenticar) se escapan: el original solo escapaba cliente, resultado y mensajes.
 */
const state = require('./state');
const T = require('./templates');
const { pyStr } = require('./pyfmt');

const lt = (s) => pyStr(s).replace(/</g, '&lt;').replace(/>/g, '&gt;');
const first40 = (s) => Array.from(s).slice(0, 40).join('');
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);

// Parsea los logs de una cita y devuelve los pasos del flujo que tomó: [{label, icon, color, dim}]
function buildFlowPath(msgsText, action) {
  const m = msgsText;
  const ml = m.toLowerCase();
  const steps = [];
  const step = (icon, label, color = '#3498db', dim = false) => steps.push({ icon, label, color, dim });

  if (action === 'creada') {
    step('⚡', 'Webhook', '#3498db');
    step('🔌', 'getAppointment', '#666');
    if (ml.includes('cita cancelada')) {
      step('⛔', 'canceled=true → skip', '#555', true);
      return steps;
    }
    step('✓', 'canceled=false', '#2ecc71');
    step('📐', 'SetVariables', '#9b59b6');

    if (m.includes('Contacto por email:')) {
      step('📧', 'Email encontrado', '#2ecc71');
      if (m.includes('Deal encontrado:')) step('💼', 'Deal encontrado', '#2ecc71');
      else step('💼', 'Sin deal', '#e67e22');
    } else {
      step('📧', 'Sin contacto email', '#e74c3c');
      if (m.includes('Contacto por teléfono:')) {
        step('📱', 'Tel. encontrado', '#2ecc71');
        if (m.includes('Deal encontrado (phone):')) step('💼', 'Deal encontrado', '#2ecc71');
        else step('💼', 'Sin deal', '#e67e22');
      } else if (m.includes('Contacto creado:')) {
        step('👤', 'Contacto creado', '#9b59b6');
      }
    }
    if (m.includes('Visita creada:')) step('✅', 'crm.item.add', '#2ecc71');
    if (m.includes('Notas actualizadas')) step('📝', 'Notas', '#3498db');
  } else if (action === 'modificada') {
    step('⚡', 'Webhook', '#3498db');
    step('🔌', 'getAppointment', '#666');
    if (m.includes('cancelada — ignorando')) {
      step('⛔', 'canceled=true → skip', '#555', true);
      return steps;
    }
    step('✓', 'canceled=false', '#2ecc71');
    step('📐', 'fecha_iso −1h', '#9b59b6');
    step('⏳', 'Sleep 60s', '#e67e22');
    step('🔍', 'crm.item.list', '#666');
    if (ml.includes('no encontrada')) {
      step('⚠️', 'Visita no encontrada', '#e74c3c', true);
      return steps;
    }
    if (m.includes('Fecha sin cambios')) {
      step('⏸', 'Fecha sin cambio → skip', '#555', true);
      return steps;
    }
    if (m.includes('PRUEBA_MAKE')) {
      step('🧪', 'PRUEBA_MAKE → skip', '#555', true);
      return steps;
    }
    step('🔀', 'Fecha cambió', '#2ecc71');
    step('✅', 'crm.item.update', '#f39c12');
  } else if (action === 'cancelada') {
    step('⚡', 'Webhook', '#3498db');
    step('🔌', 'getAppointment', '#666');
    if (m.includes('no está cancelada')) {
      step('⛔', 'canceled=false → skip', '#555', true);
      return steps;
    }
    step('✓', 'canceled=true', '#e74c3c');
    step('🔍', 'crm.item.list', '#666');
    if (ml.includes('no encontrada')) {
      step('⚠️', 'Visita no encontrada', '#e74c3c', true);
      return steps;
    }
    if (m.includes('ya estaba en FAIL')) {
      step('⏸', 'Ya en FAIL → skip', '#555', true);
      return steps;
    }
    step('❌', '→ FAIL', '#e74c3c');
  }
  return steps;
}

function renderFlowPath(steps) {
  if (!steps.length) return '';
  let pills = '';
  steps.forEach((s, i) => {
    const opacity = s.dim ? '0.35' : '1';
    const border = s.dim ? '#222' : s.color;
    const color = s.dim ? '#444' : s.color;
    pills += '<span style="display:inline-flex;align-items:center;gap:4px;'
      + `background:#0d0d1e;border:1px solid ${border};color:${color};`
      + `padding:2px 9px;border-radius:12px;font-size:.7em;opacity:${opacity};white-space:nowrap">`
      + `${s.icon} ${s.label}</span>`;
    if (i < steps.length - 1) pills += '<span style="color:#222;font-size:.75em;padding:0 1px">→</span>';
  });
  return '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;'
    + 'padding:7px 14px;background:#07070f;border-bottom:1px solid #111128">'
    + '<span style="color:#333;font-size:.68em;margin-right:4px">FLUJO</span>'
    + `${pills}</div>`;
}

// Palabras clave que marcan una línea de log como "decisión clave"
const KEY_PATTERNS = [
  ['Contacto por email:', '#2ecc71'],
  ['Contacto no encontrado', '#e74c3c'],
  ['Contacto por teléfono:', '#2ecc71'],
  ['Contacto creado:', '#9b59b6'],
  ['Deal encontrado:', '#2ecc71'],
  ['Sin deal', '#e67e22'],
  ['Visita creada:', '#2ecc71'],
  ['Visita actualizada:', '#f39c12'],
  ['Visita marcada FAIL:', '#e74c3c'],
  ['Notas actualizadas', '#3498db'],
  ['Ignorado:', '#555'],
  ['Ignorando', '#555'],
  ['ya estaba en FAIL', '#555'],
  ['no encontrada', '#e74c3c'],
  ['Fecha sin cambios', '#555'],
  ['PRUEBA_MAKE', '#555'],
];

function keyColor(msg) {
  const ml = msg.toLowerCase();
  for (const [pattern, color] of KEY_PATTERNS) if (ml.includes(pattern.toLowerCase())) return color;
  return null;
}

const ACTION_COLOR = { creada: '#2ecc71', modificada: '#f39c12', cancelada: '#e74c3c' };
const ACTION_ICON = { creada: '✅', modificada: '🔄', cancelada: '❌' };
const LEVEL_COLOR = { ERROR: '#e74c3c', WARNING: '#f39c12', INFO: '#3498db' };

function renderMonitor() {
  // Más reciente primero, como reversed(list(state.history)) en Python
  const allHistory = [...state.history].reverse();

  let bloques = '';
  state.summaries.forEach((s, i) => {
    const ac = ACTION_COLOR[s.action] || '#aaa';
    const icon = ACTION_ICON[s.action] || '·';
    const client = first40(String(s.client).replace(/</g, '&lt;'));
    const apptId = s.appointment_id;

    const related = allHistory.filter((e) => e.appt_id === apptId);
    const msgsTxt = related.map((e) => e.message).join(' | ');

    const flowBar = renderFlowPath(buildFlowPath(msgsTxt, s.action));

    let logRows = '';
    for (const entry of related) {
      const lc = LEVEL_COLOR[entry.level] || '#aaa';
      const msg = entry.message.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const kc = keyColor(entry.message);
      let rowBg = '#0d0d1f';
      let leftBar = '';
      let keyStyle = '';
      if (kc) {
        rowBg = '#0a0a18';
        leftBar = `border-left:3px solid ${kc};`;
        keyStyle = `color:${kc};font-weight:600;`;
      }
      logRows += `<tr style="background:${rowBg};${leftBar}">`
        + `<td style="color:#888;white-space:nowrap;padding:3px 10px;font-size:.75em">${lt(entry.time)}</td>`
        + `<td style="color:${lc};padding:3px 6px;font-size:.75em;font-weight:600">${lt(entry.level)}</td>`
        + `<td style="padding:3px 10px;font-size:.78em;${keyStyle}color:#ccc;word-break:break-word">${msg}</td>`
        + '</tr>';
    }
    if (!logRows) logRows = '<tr><td colspan="3" style="color:#444;padding:8px 14px;font-size:.78em">Sin logs capturados para esta cita</td></tr>';

    bloques += `
        <tr class="sm-head" onclick="toggle(${i})" title="Clic para ver log">
          <td class="ts">${lt(s.time)}</td>
          <td class="sm-arrow" id="arr-${i}">▶</td>
          <td class="sm-from-h">${client}<br><span class="sm-mail">${lt(s.email)}</span></td>
          <td class="sm-appt">#${lt(apptId)}</td>
          <td style="color:${ac};white-space:nowrap">${icon} ${lt(capitalize(s.action))}</td>
          <td class="ms">${String(s.result).replace(/</g, '&lt;')}</td>
        </tr>
        <tr class="sm-detail" id="det-${i}" style="display:none">
          <td colspan="6" style="padding:0;background:#0d0d1f">
            ${flowBar}
            <table style="width:100%;border-collapse:collapse;background:transparent;border:none;border-radius:0;margin:0">
              <tr style="background:#111127">
                <td style="padding:5px 14px;font-size:.75em;color:#555">Bitrix24:</td>
                <td style="padding:5px 4px;font-size:.78em;color:#9b59b6"><strong>${lt(s.bitrix_id || '—')}</strong></td>
                <td style="padding:5px 14px;font-size:.75em;color:#555">Acuity:</td>
                <td style="padding:5px 4px;font-size:.78em;color:#3498db"><strong>#${lt(apptId)}</strong></td>
                <td style="padding:5px 14px;font-size:.75em;color:#555">Email:</td>
                <td style="padding:5px 4px;font-size:.78em;color:#aaa">${lt(s.email)}</td>
                <td style="padding:5px 14px;font-size:.75em;color:#333;text-align:right">${related.length} logs</td>
              </tr>
              ${logRows}
            </table>
          </td>
        </tr>`;
  });

  if (!bloques) bloques = '<tr><td colspan="6" style="text-align:center;color:#555;padding:30px">Sin citas procesadas aún…</td></tr>';
  return T.monitorPage(bloques);
}

module.exports = { renderMonitor, buildFlowPath };
