'use strict';
/*
 * airtable.js — Registro de visitas en Airtable. Upsert con acuity_id como clave única.
 * Nunca lanza excepción: los errores se loggean y el flujo continúa.
 */
const config = require('./config');
const log = require('./log');
const { request, TimeoutException } = require('./http');
const { pyStr } = require('./pyfmt');

async function upsertVisita({ acuityId, cliente, email, bitrix182Id, accion = '' }) {
  if (!config.AIRTABLE_TOKEN) {
    log.warn('Airtable: AIRTABLE_TOKEN no configurado — se omite grabación');
    return null;
  }
  const headers = { Authorization: `Bearer ${config.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' };
  const baseUrl = `${config.AIRTABLE_BASE}/${config.AIRTABLE_BASE_ID}/${config.AIRTABLE_TABLE_ID}`;
  const logKey = `acuity_id='${acuityId}'`;

  const campos = {};
  for (const [k, v] of Object.entries({
    acuity_id: acuityId, cliente, email, bitrix_182_id: bitrix182Id, accion,
  })) if (v !== null && v !== undefined && v !== '') campos[k] = v;

  try {
    // Las comillas del id se escapan: viene del webhook y va dentro de una fórmula de Airtable.
    const formula = `{acuity_id}='${String(acuityId).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
    const r = await request('GET', baseUrl, { headers, params: { filterByFormula: formula }, timeoutMs: 10000 });
    if (r.status !== 200) {
      log.error(`Airtable: error buscando ${logKey} — ${r.status} ${(await r.text()).slice(0, 200)}`);
      return null;
    }
    const registros = (await r.json()).records || [];

    if (registros.length) {
      const recordId = registros[0].id;
      const r2 = await request('PATCH', `${baseUrl}/${recordId}`, { headers, json: { fields: campos }, timeoutMs: 10000 });
      if (r2.status === 200) {
        log.info(`Airtable: actualizado ${logKey} (record ${recordId})`);
        return recordId;
      }
      log.error(`Airtable: error actualizando ${logKey} — ${r2.status} ${(await r2.text()).slice(0, 200)}`);
      return null;
    }
    const r2 = await request('POST', baseUrl, { headers, json: { records: [{ fields: campos }] }, timeoutMs: 10000 });
    if (r2.status === 200 || r2.status === 201) {
      const recs = (await r2.json()).records || [{}];
      const recordId = recs[0].id ?? null;
      log.info(`Airtable: creado ${logKey} (record ${pyStr(recordId)})`);
      return recordId;
    }
    log.error(`Airtable: error creando ${logKey} — ${r2.status} ${(await r2.text()).slice(0, 200)}`);
    return null;
  } catch (e) {
    if (e instanceof TimeoutException) {
      log.error(`Airtable: timeout en upsert ${logKey}`);
      return null;
    }
    log.error(`Airtable: excepción en upsert ${logKey} — ${e.name}: ${e.message}`);
    return null;
  }
}

module.exports = { upsertVisita };
