import { NOMBRES } from './data/nombres.js';
import { LUGARES } from './data/lugares.js';

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** minúsculas, sin tildes (conserva ñ), sin signos, espacios simples */
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/ñ/g, 'ñ')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zñ0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'con', 'y', 'en', 'al', 'a', 'sin', 'un', 'una']);
export const NAMES = new Set(NOMBRES.map(norm));
export const PLACES = new Set(LUGARES.map(norm));

export function inDict(dict, w) {
  let lo = 0;
  let hi = dict.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = dict[mid];
    if (v === w) return true;
    if (v < w) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

/**
 * Estado automático de una respuesta:
 *  vacia   → sin respuesta (0 pts, no se vota)
 *  mal     → no empieza con la letra (0 pts, no se vota)
 *  ok      → verificada (vale salvo que la mayoría la rechace)
 *  dudosa  → no está en el diccionario/lista (no vale salvo que la mayoría la apruebe)
 *  libre   → categoría sin verificación (vale salvo que la mayoría la rechace)
 */
export function checkAnswer(answer, letter, check, dict) {
  const n = norm(answer);
  if (!n) return 'vacia';
  if (n[0] !== norm(letter)) return 'mal';
  if (check === 'libre') return 'libre';
  const tokens = n.split(' ');
  if (check === 'nombres') return NAMES.has(n) || NAMES.has(tokens[0]) ? 'ok' : 'dudosa';
  if (check === 'lugares') return PLACES.has(n) || PLACES.has(tokens.filter((t) => !STOP.has(t)).join(' ')) ? 'ok' : 'dudosa';
  // diccionario: todas las palabras significativas deben existir
  let sig = tokens.filter((t) => t.length >= 3 && !STOP.has(t));
  if (!sig.length) sig = tokens;
  return dict && sig.every((t) => inDict(dict, t)) ? 'ok' : 'dudosa';
}

