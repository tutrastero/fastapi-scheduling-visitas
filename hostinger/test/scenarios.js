'use strict';
/*
 * scenarios.js — Datos de prueba: citas de Acuity, estado de Bitrix24 y eventos del webhook.
 * Todo es sintético (nada de clientes reales). El mock responde según estos datos y por contenido
 * de la petición, de modo que Python y Node reciben exactamente lo mismo.
 */

const base = (o) => ({
  id: 0,
  firstName: 'Ana',
  lastName: 'García',
  email: 'known@x.com',
  phone: '+34600000001',
  type: 'Centro Móstoles',
  datetime: '2026-12-20T10:00:00+0100',
  date: 'December 20, 2026',
  time: '10:00am',
  canceled: false,
  notes: '',
  forms: [],
  confirmationPage: 'https://acuity.test/c/1',
  ...o,
});

const appointments = {};
const add = (id, o) => { appointments[String(id)] = base({ id, ...o }); };

// ── scheduled ────────────────────────────────────────────────────────────────
add(1001, { notes: 'Dice "hola"\r\n  y   \'adiós\'\n', forms: [
  { values: [{ name: 'Tipo de visita', value: 'Primera' }, { name: 'Módulos', value: '5 m2' }] },
  { values: [{ name: 'Extra', value: '' }, { name: '', value: 'huérfano' }] },
] });
add(1002, { email: 'known2@x.com' });
add(1003, { email: 'nuevo3@x.com', phone: '+34600000001' });
add(1004, { email: 'nuevo4@x.com', phone: '+34600000002' });
add(1005, { email: 'nuevo5@x.com', phone: '+34611111111', notes: 'cliente nuevo' });
add(1006, { canceled: true });
add(1007, { type: '  CENTRO CHAMARTÍN  ' });
add(1008, { type: 'Porte', datetime: '2026-07-20T18:30:00+0200' });
add(1009, { type: 'Desconocido', datetime: '' });
add(1010, { datetime: 'garbage' });
add(1011, { datetime: '2026-12-20T10:00:00.123+01:00' });
add(1012, { datetime: '2026-12-20' });
add(1013, { datetime: '2026-12-20T10:00:00' });
add(1014, { type: 'Virtual Comercial', datetime: '2026-12-20T10:00:00.123456-05:00' });
{ const a = base({ id: 1015 }); delete a.confirmationPage; delete a.forms; delete a.notes; appointments['1015'] = a; }
add(1016, { email: 'bad400@x.com' });
add(1017, { type: 'FALLA', email: 'known@x.com' });
add(1018, { firstName: 'Ñandú', lastName: 'Ünal <i>', type: 'Centro Leganés S. J. Valderas', email: 'known2@x.com' });
add(1019, { canceled: 'true' });
add(1020, { firstName: null, email: 'known@x.com' });
add(3003, { email: 'known@x.com' });   // Airtable: GET 500
add(3004, { email: 'known@x.com' });   // Airtable: existe pero PATCH 422
add(3005, { email: 'known@x.com' });   // Airtable: no existe y POST 422 (id impar)
add(3007, { email: 'known@x.com' });   // Airtable: no existe y POST ok

// ── rescheduled ──────────────────────────────────────────────────────────────
add(2001, { datetime: '2026-12-21T11:00:00+0100' });                 // fecha distinta → update
add(2002, {});                                                       // misma fecha → skip
add(2003, { datetime: '2026-12-22T09:00:00+0100' });                 // PRUEBA_MAKE
add(2004, {});                                                       // no encontrada
add(2005, { canceled: true });
add(2006, { datetime: '2026-12-23T09:00:00+0100' });                 // visita sin fecha
add(2008, { datetime: '2026-12-23T09:00:00+0100', firstName: 'Zoë' });

// ── canceled ─────────────────────────────────────────────────────────────────
add(2101, { canceled: true });
add(2102, { canceled: true });
add(2103, { canceled: true });
add(2104, { canceled: false });
add(2105, { canceled: true });

// ── Bitrix: lo que existe ─────────────────────────────────────────────────────
const contactsByEmail = { 'known@x.com': [{ ID: '11' }], 'known2@x.com': [{ ID: '12' }] };
const contactsByPhone = { '+34600000001': [{ ID: '13' }], '+34600000002': [{ ID: '14' }] };
const dealsByContact = {
  11: [{ ID: '900', ASSIGNED_BY_ID: '777' }],
  12: [],
  13: [{ ID: '901' }],
  14: [],
};
const NEW = 'DT182_55:NEW';
const FAIL = 'DT182_55:FAIL';
const visitasByAcuityId = {
  2001: { id: 801, title: 'Visita Ana', stageId: NEW, ufCrm_1590739351: '2026-12-20T10:00:00+03:00' },
  2002: { id: 802, title: 'Visita Ana', stageId: NEW, ufCrm_1590739351: '2026-12-20T10:00:00+03:00' },
  2003: { id: 803, title: 'PRUEBA_MAKE Visita', stageId: NEW, ufCrm_1590739351: '2026-12-20T10:00:00+03:00' },
  2006: { id: 806, title: 'Sin fecha', stageId: NEW },
  2008: { id: 808, title: 'Visita Zoë', stageId: NEW, ufCrm_1590739351: '2026-12-20T10:00:00+0300' },
  2101: { id: 901, title: 'Cancelar', stageId: NEW },
  2102: { id: 902, title: 'Ya FAIL', stageId: FAIL },
  2105: { id: 905, title: 'Falla el update', stageId: NEW },
};

// ── Eventos del webhook ──────────────────────────────────────────────────────
const form = (o) => ({ ct: 'form', body: o });
const json = (o) => ({ ct: 'json', body: o });
const ev = (name, req, wait = true) => ({ name, req, wait });

const events = [];
for (const id of [1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014, 1015, 1016,
  1017, 1018, 1019, 1020, 3003, 3004, 3005, 3007]) {
  events.push(ev(`scheduled ${id}`, form({ action: 'scheduled', id: String(id), calendarID: '1', appointmentTypeID: '2' })));
}
events.push(ev('scheduled 9999 (Acuity 404)', form({ action: 'scheduled', id: '9999' })));
for (const id of [2001, 2002, 2003, 2004, 2005, 2006, 2008]) {
  events.push(ev(`rescheduled ${id}`, form({ action: 'rescheduled', id: String(id) })));
}
events.push(ev('rescheduled 9998 (Acuity 404)', form({ action: 'rescheduled', id: '9998' })));
for (const id of [2101, 2102, 2103, 2104, 2105]) {
  events.push(ev(`canceled ${id}`, form({ action: 'canceled', id: String(id) })));
}
// Variantes de la petición
events.push(ev('JSON body', json({ action: 'scheduled', id: '1002' })));
events.push(ev('claves repetidas (gana la última)', { ct: 'raw-form', raw: 'action=canceled&action=scheduled&id=1001&id=1002' }));
events.push(ev('acción desconocida', form({ action: 'foo', id: '1' }), false));
events.push(ev('sin acción', form({ id: '1' }), false));
events.push(ev('JSON inválido', { ct: 'raw-json', raw: '{no es json' }, false));
events.push(ev('sin cuerpo', { ct: 'none' }, false));
events.push(ev('id numérico en JSON', json({ action: 'scheduled', id: 1005 })));

// Escapado del monitor (diverge a propósito del original): solo se comprueba en una fase aparte
const xssEvent = ev('XSS en email/id', form({ action: 'scheduled', id: '1018' }));
const xssAppt = base({ id: 4001, firstName: 'Eve', email: 'a<script>x</script>@b.com' });

module.exports = {
  appointments, contactsByEmail, contactsByPhone, dealsByContact, visitasByAcuityId, events, xssEvent, xssAppt,
};
