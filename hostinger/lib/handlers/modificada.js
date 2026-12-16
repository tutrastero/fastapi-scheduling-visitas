'use strict';
/*
 * handlers/modificada.js — Blueprint 02: Visita Modificada (port de visita_modificada.py).
 *
 *   Trigger: action contains "changed" AND NOT contains "canceled"
 *    └─ getAppointment → FILTRO canceled == "false" → SetVariable2 fecha_iso
 *         └─ FunctionSleep (60 s) → crm.item.list (visita por ufCrm31_1745787119410)
 *              └─ FILTRO total > 0 → visita_ant != visita_nueva AND title NOT contains "PRUEBA_MAKE"
 *                   └─ crm.item.update (stageId, title, fechas)
 *
 * Con Passenger el proceso sigue vivo durante la espera: hay una petición reciente y el temporizador
 * de inactividad es de minutos. Si el proceso se reiniciase en esos 60 s se perdería este evento
 * (igual que pasaba con el reinicio del servicio en el Linux).
 */
const config = require('../config');
const log = require('../log');
const { pyStr, get } = require('../pyfmt');
const S = require('../shared');
const acuity = require('../acuity');
const bitrix = require('../bitrix');
const airtable = require('../airtable');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(payload) {
  const appointmentId = get(payload, 'id', null);
  const delay = config.MODIFICADA_DELAY_SECONDS;
  log.info(`[visita_modificada] appointment_id=${pyStr(appointmentId)} — esperando ${delay}s`);

  await sleep(delay * 1000);

  const appt = await acuity.getAppointment(appointmentId);

  if (pyStr(get(appt, 'canceled', 'false')).toLowerCase() === 'true') {
    log.info(`[visita_modificada] Cita ${pyStr(appointmentId)} cancelada — ignorando`);
    S.recordSummary(appointmentId, '', '', 'modificada', 'Ignorado: cita cancelada', '');
    return { skipped: true, reason: 'canceled == true' };
  }

  const first = get(appt, 'firstName');
  const last = get(appt, 'lastName');
  const email = get(appt, 'email');
  const tipo = get(appt, 'type');
  const fechaIso = S.computeFechaIso(get(appt, 'datetime'));
  const title = `Actualizada: Visita: ${pyStr(first)} ${pyStr(last)} - ${pyStr(tipo)} - ${pyStr(get(appt, 'date'))} ${pyStr(get(appt, 'time'))}`;
  log.info(`[visita_modificada] ${pyStr(first)} ${pyStr(last)} | ${pyStr(tipo)} | ${fechaIso}`);

  const visita = await bitrix.findVisitaByAcuityId(appointmentId);

  if (!visita) {
    const msg = `Visita no encontrada para appointment_id=${pyStr(appointmentId)}`;
    log.warn(`[visita_modificada] ${msg}`);
    S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'modificada', msg, '');
    return { warning: msg };
  }

  const itemId = get(visita, 'id', null);

  const visitaAnt = S.formatForComparison(get(visita, config.BX_FIELD_FECHA_HORA));
  const visitaNueva = S.formatForComparison(fechaIso);

  if (visitaAnt === visitaNueva) {
    const msg = `Fecha sin cambios (${String(visitaAnt).trim()}) — sin actualizar`;
    log.info(`[visita_modificada] ${msg}`);
    S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'modificada', msg, pyStr(itemId));
    return { skipped: true, reason: 'same_date', visita_id: itemId };
  }

  if (pyStr(get(visita, 'title', '') || '').includes('PRUEBA_MAKE')) {
    const msg = 'Visita marcada PRUEBA_MAKE — ignorando';
    log.info(`[visita_modificada] ${msg}`);
    S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'modificada', msg, pyStr(itemId));
    return { skipped: true, reason: 'PRUEBA_MAKE', visita_id: itemId };
  }

  await bitrix.updateCrmItem(config.BITRIX_ENTITY_VISITAS, itemId, {
    stageId: config.BITRIX_STAGE_NEW,
    title,
    [config.BX_FIELD_FECHA_HORA]: fechaIso,
    [config.BX_FIELD_FECHA_HORA_ALT]: fechaIso,
  });
  log.info(`[visita_modificada] Visita actualizada: ID=${pyStr(itemId)} | ${String(visitaAnt).trim()} → ${String(visitaNueva).trim()}`);

  await airtable.upsertVisita({
    acuityId: pyStr(appointmentId),
    cliente: `${pyStr(first)} ${pyStr(last)}`,
    email,
    bitrix182Id: pyStr(itemId || ''),
    accion: 'modificada',
  });

  S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'modificada',
    `Actualizada ID: ${pyStr(itemId)} | ${String(visitaAnt).trim()} → ${String(visitaNueva).trim()}`, pyStr(itemId));
  return {
    visita_id: itemId, updated: true, fecha_anterior: String(visitaAnt).trim(), fecha_nueva: String(visitaNueva).trim(),
  };
}

module.exports = { run };
