'use strict';
/*
 * config.js — Variables de entorno y constantes globales (port de config.py).
 * Los switch() son copia literal de los SetVariables del blueprint (tablas de config.py).
 */
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch (_) { /* sin .env: variables del entorno */ }

const env = (k, d = '') => (process.env[k] !== undefined ? process.env[k] : d);

// Huso fijo de la cuenta de Bitrix24 (+03:00, sin DST): la API siempre interpreta las fechas así.
const BITRIX_ACCOUNT_UTC_OFFSET = '+03:00';

const CENTRO_GESTOR = {
  'centro sevilla': '76',
  'centro valladolid': '29885',
  'centro s. s. de los reyes': '33862',
  'centro alcobendas': '33862',
  'centro fuencarral': '33862',
  'centro chamartin': '33862',
  'centro chamartín': '33862',
  'centro san blas': '33862',
  'centro barajas': '33862',
  'centro móstoles': '22435',
  'centro mostoles': '22435',
  'centro leganés s. j. valderas': '22435',
  'centro leganes s. j. valderas': '22435',
  'centro leganés butarque': '22435',
  'centro leganes butarque': '22435',
  'centro alcorcón': '22435',
  'centro alcorcon': '22435',
  'centro hortaleza': '33862',
  'centro villaverde': '22435',
  porte: '22435',
};

const CENTRO_REVISAR = {
  'centro s. s. de los reyes': '24395',
  'centro sevilla': '24399',
  'centro fuencarral': '24387',
  'centro chamartin': '24385',
  'centro chamartín': '24385',
  'centro san blas': '24397',
  'centro barajas': '24383',
  'centro móstoles': '24393',
  'centro mostoles': '24393',
  'centro leganés s. j. valderas': '24391',
  'centro leganes s. j. valderas': '24391',
  'centro leganés butarque': '24389',
  'centro leganes butarque': '24389',
  'centro alcorcón': '24381',
  'centro alcorcon': '24381',
  'centro valladolid': '30116',
  'centro hortaleza': '31444',
  'centro villaverde': '31660',
};

const TIPO_VISITA_IDS = {
  comercial: '31480',
  'primera visita': '31482',
  'virtual comercial': '31484',
  'virtual primera visita': '31486',
  porte: '31488',
};

const CENTRO_FORMULARIO = {
  'centro s. s. de los reyes': '24591',
  'centro sevilla': '24595',
  'centro fuencarral': '24581',
  'centro chamartin': '24579',
  'centro chamartín': '24579',
  'centro san blas': '24593',
  'centro barajas': '24577',
  'centro móstoles': '24587',
  'centro mostoles': '24587',
  'centro leganés s. j. valderas': '24585',
  'centro leganes s. j. valderas': '24585',
  'centro leganés butarque': '24583',
  'centro leganes butarque': '24583',
  'centro alcorcón': '24575',
  'centro alcorcon': '24575',
  'centro valladolid': '24597',
  'centro hortaleza': '31442',
  'centro villaverde': '31662',
};

module.exports = {
  ROOT,
  DATA_DIR: env('DATA_DIR', path.join(ROOT, 'data')),
  PORT: env('PORT', '8006'),

  // Acuity Scheduling
  ACUITY_USER_ID: env('ACUITY_USER_ID'),
  ACUITY_API_KEY: env('ACUITY_API_KEY'),
  ACUITY_WEBHOOK_SECRET: env('ACUITY_WEBHOOK_SECRET'),
  ACUITY_BASE: env('ACUITY_BASE', 'https://acuityscheduling.com/api/v1'), // solo se cambia en las pruebas

  // Bitrix24 (webhook entrante)
  BITRIX_URL: env('BITRIX_URL'),
  BITRIX_ACCOUNT_UTC_OFFSET,
  BITRIX_ENTITY_VISITAS: 182,
  BITRIX_STAGE_NEW: 'DT182_55:NEW',
  BITRIX_STAGE_FAIL: 'DT182_55:FAIL',
  BITRIX_DEAL_URL_BASE: 'https://tutrasterotuotroespacio.bitrix24.eu/crm/deal/details/',

  // Campos personalizados de la entidad Visitas (SPA 182)
  BX_FIELD_ACUITY_ID: 'ufCrm31_1745787119410',
  BX_FIELD_FECHA_HORA: 'ufCrm_1590739351',
  BX_FIELD_FECHA_HORA_ALT: 'ufCrm31_1664208311266',
  BX_FIELD_TIPO_VISITA: 'ufCrm31_1718778466198',
  BX_FIELD_CENTRO: 'ufCrm_1608117297',
  BX_FIELD_CENTRO_ALT: 'ufCrm31_1664208712198',
  BX_FIELD_CENTRO_FORM: 'ufCrm_1593078333',
  BX_FIELD_TIPO_CENTRO: 'ufCrm31_1710250035957',
  BX_FIELD_DESCRIPCION: 'ufCrm31_1716073236196',
  BX_FIELD_FORM_NOMBRES: 'ufCrm31_1716073465744',
  BX_FIELD_FORM_VALORES: 'ufCrm31_1664208348434',
  BX_FIELD_CONFIRM_URL: 'ufCrm31_1716073529423',
  BX_FIELD_CONFIRM_URL_ALT: 'ufCrm31_1716221624341',
  BX_FIELD_CATEGORIA: 'ufCrm31_1716221104870',
  BX_FIELD_NOTAS: 'ufCrm_1590742406',
  BX_FIELD_TIPO_VISITA_ALT: 'ufCrm_60523B222FBE8',
  BX_FIELD_DEAL_URL: 'ufCrm31_1757428103201',
  BX_CATEGORIA_FIJA: '31446',

  CENTRO_GESTOR,
  DEFAULT_GESTOR_ID: '22435',
  CENTRO_REVISAR,
  DEFAULT_CENTRO_REVISAR: '24379',
  TIPO_VISITA_IDS,
  DEFAULT_TIPO_VISITA: '31480',
  CENTRO_FORMULARIO,
  DEFAULT_CENTRO_FORMULARIO: '24573',

  // Telegram — alertas de error
  TELEGRAM_BOT_TOKEN: env('TELEGRAM_BOT_TOKEN'),
  TELEGRAM_CHAT_ID: env('TELEGRAM_CHAT_ID'),
  TELEGRAM_BASE: env('TELEGRAM_BASE', 'https://api.telegram.org'), // solo se cambia en las pruebas

  // Airtable
  AIRTABLE_TOKEN: env('AIRTABLE_TOKEN'),
  AIRTABLE_BASE_ID: env('AIRTABLE_BASE_ID', 'app6JRyW2TWAV4exL'),
  AIRTABLE_TABLE_ID: env('AIRTABLE_TABLE_ID', 'tblypJtHDV9Jzmom2'),
  AIRTABLE_BASE: env('AIRTABLE_BASE', 'https://api.airtable.com/v0'), // solo se cambia en las pruebas

  // Auth compartida con Monitor Global (copiada junto a la app; ya no se lee de /opt/...)
  USERS_FILE: env('USERS_FILE', path.join(ROOT, 'data', 'users.json')),
  SSO_SHARED_SECRET: env('SSO_SHARED_SECRET'),

  // FunctionSleep del blueprint de "visita modificada" (reducido de 240 s a 60 s en el original)
  MODIFICADA_DELAY_SECONDS: Number(env('MODIFICADA_DELAY_SECONDS', '60')),
};
