'use strict';
/*
 * handlers/creada.js — Blueprint 01: Visita Creada (port de visita_creada.py).
 *
 *   Trigger: action contains "scheduled"
 *    └─ getAppointment
 *         └─ FILTRO: canceled == "false"
 *              └─ SetVariables (fecha_iso, gestor, centro, tipo_visita, notas...)
 *                   └─ searchContacts by EMAIL
 *                        ├─ [existe] searchDeals by CONTACT_ID → crm.item.add (con o sin deal URL) → notas
 *                        └─ [no existe] searchContacts by PHONE → (createContact si tampoco) → crm.item.add → notas
 *
 * Los mensajes de log son idénticos a los de Python: el monitor los usa para dibujar el flujo.
 */
const config = require('../config');
const log = require('../log');
const { pyStr, get, need } = require('../pyfmt');
const S = require('../shared');
const acuity = require('../acuity');
const bitrix = require('../bitrix');
const airtable = require('../airtable');

async function run(payload) {
  const appointmentId = get(payload, 'id', null);
  log.info(`[visita_creada] appointment_id=${pyStr(appointmentId)}`);

  const appt = await acuity.getAppointment(appointmentId);

  // FILTRO: canceled == "false"
  if (pyStr(get(appt, 'canceled', 'false')).toLowerCase() === 'true') {
    log.info(`[visita_creada] Cita ${pyStr(appointmentId)} cancelada — ignorando`);
    S.recordSummary(appointmentId, '', '', 'creada', 'Ignorado: cita cancelada', '');
    return { skipped: true, reason: 'canceled == true' };
  }

  // SetVariables
  const first = get(appt, 'firstName');
  const last = get(appt, 'lastName');
  const email = get(appt, 'email');
  const phone = get(appt, 'phone');
  const tipo = get(appt, 'type');
  const fechaIso = S.computeFechaIso(get(appt, 'datetime'));
  const gestorId = S.getGestor(tipo);
  const centroRevisar = S.getCentroRevisar(tipo);
  const tipoVisitaId = S.getTipoVisita(tipo);
  const centroFormId = S.getCentroFormulario(tipo);
  const notes = S.cleanNotes(get(appt, 'notes'));

  log.info(`[visita_creada] ${pyStr(first)} ${pyStr(last)} | ${pyStr(tipo)} | ${fechaIso}`);

  // Datos de formularios Acuity
  const formNames = [];
  const formValues = [];
  for (const form of get(appt, 'forms', [])) {
    for (const fv of get(form, 'values', [])) {
      formNames.push(get(fv, 'name'));
      formValues.push(get(fv, 'value'));
    }
  }
  const formNamesStr = formNames.filter((n) => n).map(pyStr).join(', ');
  const formValuesStr = formValues.filter((v) => v).map(pyStr).join(', ');

  const descripcion = `Nombre: ${pyStr(first)} ${pyStr(last)} - `
    + `Telefonos: ${pyStr(phone)} - `
    + `E-mail: ${pyStr(email)} - `
    + `Tipo Visita: ${formNamesStr} - `
    + `Modulos a Enseñar: ${formValuesStr} - `
    + `Centro: ${pyStr(tipo)}`;
  const title = `Visita ${pyStr(first)} ${pyStr(last)} - ${pyStr(tipo)} - ${pyStr(get(appt, 'date'))} ${pyStr(get(appt, 'time'))}`;
  const confirmUrl = get(appt, 'confirmationPage');

  // searchContacts by EMAIL
  const contactsEmail = await bitrix.searchContactsByEmail(email);

  let dealId = null;
  let dealUrl = '';
  let assignedById = gestorId; // ufCrmCreatedBy: el del deal si existe; si no, el gestor
  let contactId;

  if (contactsEmail.length) {
    // [Cliente Existe E-mail]
    contactId = need(contactsEmail[0], 'ID');
    log.info(`[visita_creada] Contacto por email: ID=${pyStr(contactId)}`);

    const deals = await bitrix.searchDealsByContact(contactId);
    if (deals.length > 0) {
      dealId = need(deals[0], 'ID');
      dealUrl = `${config.BITRIX_DEAL_URL_BASE}${pyStr(dealId)}`;
      assignedById = get(deals[0], 'ASSIGNED_BY_ID', gestorId);
      log.info(`[visita_creada] Deal encontrado: ID=${pyStr(dealId)}`);
    } else {
      log.info('[visita_creada] Sin deal para este contacto');
    }
  } else {
    // [Cliente No Existe E-mail]
    log.info('[visita_creada] Contacto no encontrado por email — buscando por teléfono');

    const contactsPhone = await bitrix.searchContactsByPhone(phone);
    if (contactsPhone.length) {
      contactId = need(contactsPhone[0], 'ID');
      log.info(`[visita_creada] Contacto por teléfono: ID=${pyStr(contactId)}`);

      const dealsPhone = await bitrix.searchDealsByContact(contactId);
      if (dealsPhone.length > 0) {
        dealId = need(dealsPhone[0], 'ID');
        dealUrl = `${config.BITRIX_DEAL_URL_BASE}${pyStr(dealId)}`;
        assignedById = get(dealsPhone[0], 'ASSIGNED_BY_ID', gestorId);
        log.info(`[visita_creada] Deal encontrado (phone): ID=${pyStr(dealId)}`);
      } else {
        log.info('[visita_creada] Sin deal para contacto por teléfono');
      }
    } else {
      // [Cliente No Existe (Phone)] → createAContact
      const resp = await bitrix.createContact({
        NAME: first,
        LAST_NAME: last,
        EMAIL: [{ VALUE: email, VALUE_TYPE: 'WORK' }],
        PHONE: [{ VALUE: phone, VALUE_TYPE: 'WORK' }],
      });
      contactId = get(resp, 'result', null);
      log.info(`[visita_creada] Contacto creado: ID=${pyStr(contactId)}`);
    }
  }

  // crm.item.add
  const fields = {
    stageId: config.BITRIX_STAGE_NEW,
    title,
    contactId,
    sourceId: 'WEB',
    assignedById: gestorId,
    ufCrmCreatedBy: assignedById,
    [config.BX_FIELD_ACUITY_ID]: pyStr(appointmentId),
    [config.BX_FIELD_FECHA_HORA]: fechaIso,
    [config.BX_FIELD_FECHA_HORA_ALT]: fechaIso,
    [config.BX_FIELD_TIPO_VISITA]: tipoVisitaId,
    [config.BX_FIELD_TIPO_VISITA_ALT]: tipo,
    [config.BX_FIELD_TIPO_CENTRO]: tipo,
    [config.BX_FIELD_CENTRO]: centroRevisar,
    [config.BX_FIELD_CENTRO_ALT]: centroRevisar,
    [config.BX_FIELD_CENTRO_FORM]: centroFormId,
    [config.BX_FIELD_CATEGORIA]: config.BX_CATEGORIA_FIJA,
    [config.BX_FIELD_DESCRIPCION]: descripcion,
    [config.BX_FIELD_FORM_NOMBRES]: formNamesStr,
    [config.BX_FIELD_FORM_VALORES]: formValuesStr,
    ufCrm31_1682517684974: 'N',
    ufCrmIsReturnCustomer: 'N',
    ufCrmIsRepeatedApproach: 'N',
    ufCrmClosed: 'N',
    isManualOpportunity: 'N',
    ufCrm_1590739593: 'N',
    ufCrm_1590739569: 'N',
  };
  if (dealUrl) fields[config.BX_FIELD_DEAL_URL] = dealUrl;
  if (confirmUrl) {
    fields[config.BX_FIELD_CONFIRM_URL] = confirmUrl;
    fields[config.BX_FIELD_CONFIRM_URL_ALT] = confirmUrl;
  }

  const visitaResp = await bitrix.createCrmItem(config.BITRIX_ENTITY_VISITAS, fields);
  const itemId = ((get(visitaResp, 'result', {}) || {}).item || {}).id ?? null;
  log.info(`[visita_creada] Visita creada: ID=${pyStr(itemId)}`);

  // crm.item.update notes (si notes != "")
  if (notes && itemId) {
    await bitrix.updateCrmItem(config.BITRIX_ENTITY_VISITAS, itemId, { [config.BX_FIELD_NOTAS]: notes });
    log.info(`[visita_creada] Notas actualizadas en visita ID=${pyStr(itemId)}`);
  }

  await airtable.upsertVisita({
    acuityId: pyStr(appointmentId),
    cliente: `${pyStr(first)} ${pyStr(last)}`,
    email,
    bitrix182Id: pyStr(itemId || ''),
    accion: 'creada',
  });

  S.recordSummary(appointmentId, `${pyStr(first)} ${pyStr(last)}`, email, 'creada',
    `Visita ID: ${pyStr(itemId)}`, pyStr(itemId || ''));
  return { visita_id: itemId, contact_id: contactId, deal_id: dealId };
}

module.exports = { run };
