'use strict';
/* bitrix.js — Cliente de la REST API de Bitrix24 con el webhook entrante de BITRIX_URL. */
const config = require('./config');
const { request } = require('./http');

async function apiCall(method, params) {
  const url = `${config.BITRIX_URL.replace(/\/+$/, '')}/${method}`;
  const res = await request('POST', url, { json: params || {}, timeoutMs: 30000 });
  res.raiseForStatus();
  return res.json();
}

const resultOr = (data, d) => (data && Object.prototype.hasOwnProperty.call(data, 'result') ? data.result : d);

// ─── Contactos ────────────────────────────────────────────────────────────
async function searchContactsByEmail(email) {
  return resultOr(await apiCall('crm.contact.list', {
    limit: 1,
    order: { DATE_CREATE: 'DESC' },
    filter: { EMAIL: email },
    select: ['ID', 'NAME', 'LAST_NAME', 'PHONE', 'EMAIL', 'ASSIGNED_BY_ID'],
  }), []);
}

async function searchContactsByPhone(phone) {
  return resultOr(await apiCall('crm.contact.list', {
    limit: 1,
    order: { DATE_CREATE: 'DESC' },
    filter: { PHONE: phone },
    select: ['ID', 'NAME', 'LAST_NAME', 'PHONE', 'EMAIL', 'ASSIGNED_BY_ID'],
  }), []);
}

const createContact = (fields) => apiCall('crm.contact.add', { fields });

// ─── Deals ────────────────────────────────────────────────────────────────
async function searchDealsByContact(contactId) {
  return resultOr(await apiCall('crm.deal.list', {
    limit: 1,
    order: { DATE_CREATE: 'DESC' },
    filter: { CONTACT_ID: String(contactId) },
    select: ['ID', 'TITLE', 'CONTACT_ID', 'ASSIGNED_BY_ID'],
  }), []);
}

// ─── SPA Items (Entidad Visitas — type 182) ───────────────────────────────
const createCrmItem = (entityTypeId, fields) => apiCall('crm.item.add', { entityTypeId, fields });
const updateCrmItem = (entityTypeId, id, fields) => apiCall('crm.item.update', { entityTypeId, id, fields });

async function findVisitaByAcuityId(acuityId) {
  const data = await apiCall('crm.item.list', {
    entityTypeId: config.BITRIX_ENTITY_VISITAS,
    filter: { [`=${config.BX_FIELD_ACUITY_ID}`]: String(acuityId) },
    select: ['id', 'title', 'stageId', 'assignedById', config.BX_FIELD_ACUITY_ID],
  });
  const result = resultOr(data, {});
  const items = (result && result.items) || [];
  return items.length ? items[0] : null;
}

module.exports = {
  searchContactsByEmail, searchContactsByPhone, createContact, searchDealsByContact,
  createCrmItem, updateCrmItem, findVisitaByAcuityId,
};
