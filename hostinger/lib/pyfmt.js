'use strict';
/*
 * pyfmt.js — Imitan cómo Python formatea valores, para que los mensajes de log, los títulos de las
 * visitas y las descripciones que se mandan a Bitrix24 salgan idénticos a los del bot original.
 */

// f"{valor}" / str(valor)
function pyStr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

// json.dumps(valor, ensure_ascii=False): separadores ", " y ": " (JSON.stringify no lleva espacios)
function pyJson(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return `[${v.map(pyJson).join(', ')}]`;
  if (typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pyJson(x)}`).join(', ')}}`;
  return JSON.stringify(v);
}

// dict.get(clave, defecto): devuelve el valor aunque sea null (a diferencia de ??)
const get = (o, k, d = '') => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : d);

// d["clave"]: lanza KeyError como Python si falta
function need(o, k) {
  if (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)) return o[k];
  const e = new Error(`'${k}'`);
  e.name = 'KeyError';
  throw e;
}

// str.strip() / str.lower() sobre cualquier cosa que venga de un JSON
const strip = (s) => pyStr(s).trim();

module.exports = { pyStr, pyJson, get, need, strip };
