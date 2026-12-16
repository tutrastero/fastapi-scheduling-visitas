'use strict';
/*
 * mock.js — Servidor que imita Acuity, Bitrix24, Airtable y Telegram. Cada implementación (n = Node,
 * p = Python) usa su propio prefijo, y todas las peticiones quedan registradas por prefijo.
 *   /{n|p}/acuity/api/v1/appointments/:id          /{n|p}/bitrix/rest/1/tok/<método>
 *   /{n|p}/airtable/v0/<base>/<tabla>[/<registro>]  /{n|p}/telegram/bot<token>/sendMessage
 *   /_log/{n|p}   devuelve y vacía el registro      /_reset   vacía ambos
 */
const http = require('node:http');
const S = require('./scenarios');

function bitrix(method, body) {
  const ok = (result) => ({ status: 200, json: { result } });
  switch (method) {
    case 'crm.contact.list': {
      const f = body.filter || {};
      if (f.EMAIL === 'bad400@x.com') return { status: 400, json: { error: 'bad' } };
      if (f.EMAIL !== undefined) return ok(S.contactsByEmail[f.EMAIL] || []);
      if (f.PHONE !== undefined) return ok(S.contactsByPhone[f.PHONE] || []);
      return ok([]);
    }
    case 'crm.deal.list': return ok(S.dealsByContact[(body.filter || {}).CONTACT_ID] || []);
    case 'crm.contact.add': return ok(55);
    case 'crm.item.add': {
      const f = body.fields || {};
      if (String(f.title || '').includes('FALLA')) return { status: 400, json: { error: 'FALLA' } };
      return ok({ item: { id: 7000 + Number(f.ufCrm31_1745787119410 || 0) } });
    }
    case 'crm.item.list': {
      const id = (body.filter || {})['=ufCrm31_1745787119410'];
      const v = S.visitasByAcuityId[id];
      return ok({ items: v ? [v] : [] });
    }
    case 'crm.item.update':
      if (String(body.id) === '905') return { status: 403, json: { error: 'forbidden' } };
      return ok({ item: { id: body.id } });
    default: return { status: 404, json: { error: 'método desconocido' } };
  }
}

function airtable(method, parts, query, body) {
  if (method === 'GET') {
    const m = /acuity_id\}='([^']*)'/.exec(query.filterByFormula || '');
    const id = m ? m[1] : '';
    if (id === '3003') return { status: 500, json: { error: 'boom' } };
    return { status: 200, json: { records: Number(id) % 2 === 0 ? [{ id: `rec${id}` }] : [] } };
  }
  if (method === 'PATCH') {
    const f = (body && body.fields) || {};
    if (f.acuity_id === '3004') return { status: 422, json: { error: 'invalid' } };
    return { status: 200, json: { id: parts[parts.length - 1] } };
  }
  if (method === 'POST') {
    const f = (((body || {}).records || [{}])[0] || {}).fields || {};
    if (f.acuity_id === '3005') return { status: 422, json: { error: 'invalid' } };
    return { status: 200, json: { records: [{ id: `recNew${f.acuity_id}` }] } };
  }
  return { status: 405, json: {} };
}

function create() {
  const logs = { n: [], p: [] };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const u = new URL(req.url, 'http://mock');
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

      let m = /^\/_log\/(n|p)$/.exec(u.pathname);
      if (m) { const out = logs[m[1]]; logs[m[1]] = []; return send(200, out); }
      if (u.pathname === '/_reset') { logs.n = []; logs.p = []; return send(200, {}); }

      m = /^\/(n|p)\/(acuity|bitrix|airtable|telegram)(\/.*)$/.exec(u.pathname);
      if (!m) return send(404, { error: 'ruta desconocida' });
      const [, tenant, svc, rest] = m;
      let body = null;
      if (raw) { try { body = JSON.parse(raw); } catch (_) { body = raw; } }
      const query = Object.fromEntries(u.searchParams);
      logs[tenant].push({
        svc, method: req.method, path: decodeURIComponent(rest), query, body, auth: req.headers.authorization || '',
      });

      let r;
      if (svc === 'acuity') {
        const id = decodeURIComponent(rest.split('/').pop());
        const a = S.appointments[id];
        r = a ? { status: 200, json: a } : { status: 404, json: { status_code: 404, message: 'not found' } };
      } else if (svc === 'bitrix') {
        r = bitrix(rest.split('/').pop(), body || {});
      } else if (svc === 'airtable') {
        r = airtable(req.method, rest.split('/').filter(Boolean), query, body);
      } else {
        r = { status: 200, json: { ok: true } };
      }
      return send(r.status, r.json);
    });
  });
  return { server, logs };
}

module.exports = { create };
