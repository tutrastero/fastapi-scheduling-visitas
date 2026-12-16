'use strict';
/*
 * handlers/cancelada.js — Blueprint 03: Visita Cancelada (port de visita_cancelada.py).
 *
 *   getAppointment → FILTRO canceled == "true" → crm.item.list (visita por ufCrm31_1745787119410)
 *     └─ FILTRO stageId != "DT182_55:FAIL" AND total != 0 → crm.item.update (stageId → DT182_55:FAIL)
 */
const config = require('../config');
const log = require('../log');
const { pyStr, get } = require('../pyfmt');
const S = require('../shared');
const acuity = require('../acuity');
const bitrix = require('../bitrix');
const airtable = require('../airtable');

async function run(payload) {
  const appointmentId = get(payload, 'id', null);
  log.info(`[visita_cancelada] appointment_id=${pyStr(appointmentId)}`);

  const appt = await acuity.getAppointment(appointmentId);
  const first = get(appt, 'firstName');
  const last = get(appt, 'lastName');
  const email = get(appt, 'email');
  log.info(`[visita_cancelada] ${pyStr(first)} ${pyStr(last)} | ${pyStr(get(appt, 'type'))}`);

  // FILTRO: canceled == "true"
  if (pyStr(get(appt, 'canceled', 'false')).toLowerCase() !== 'true') {
    const msg = `Cita ${pyStr(appointmentId)} no está cancelada (canceled=${pyStr(get(appt, 'canceled', null))}) — ignorando`;
    log.info(`[visita_cancelada] ${msg}`);
    S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'cancelada', 'Ignorado: canceled != true', '');
    return { skipped: true, reason: 'not_canceled' };
  }

  const visita = await bitrix.findVisitaByAcuityId(appointmentId);

  if (!visita) {
    const msg = `Visita no encontrada para appointment_id=${pyStr(appointmentId)}`;
    log.warn(`[visita_cancelada] ${msg}`);
    S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'cancelada', msg, '');
    return { warning: msg };
  }

  const itemId = get(visita, 'id', null);
  const currentStage = get(visita, 'stageId', '');

  if (currentStage === config.BITRIX_STAGE_FAIL) {
    const msg = `Visita ID=${pyStr(itemId)} ya estaba en FAIL — sin cambios`;
    log.info(`[visita_cancelada] ${msg}`);
    S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'cancelada', msg, pyStr(itemId));
    return { skipped: true, reason: 'already_FAIL', visita_id: itemId };
  }

  await bitrix.updateCrmItem(config.BITRIX_ENTITY_VISITAS, itemId, { stageId: config.BITRIX_STAGE_FAIL });
  log.info(`[visita_cancelada] Visita marcada FAIL: ID=${pyStr(itemId)}`);

  await airtable.upsertVisita({
    acuityId: pyStr(appointmentId),
    cliente: `${pyStr(first)} ${pyStr(last)}`,
    email,
    bitrix182Id: pyStr(itemId || ''),
    accion: 'cancelada',
  });

  S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'cancelada',
    `Visita → FAIL | ID: ${pyStr(itemId)}`, pyStr(itemId));
  return { visita_id: itemId, stage: config.BITRIX_STAGE_FAIL };
}

module.exports = { run };
