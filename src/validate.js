// Normalización y verificación de respuestas.
// Las listas (diccionario, nombres, lugares) son arrays ORDENADOS de palabras
// ya normalizadas; se generan con `npm run build` (scripts/build-dict.mjs).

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

const STOP = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'lo', 'con', 'y', 'e', 'en', 'al', 'a', 'sin', 'un', 'una', 'san', 'santa']);
const ARTICLES = /^(el|la|los|las|the) /;

/** búsqueda binaria en un array ordenado */
export function inList(list, w) {
  if (!list) return false;
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = list[mid];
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
 *
 * lists = { diccionario, nombres, lugares } (arrays ordenados)
 */
export function checkAnswer(answer, letter, check, lists = {}) {
  const n = norm(answer);
  if (!n) return 'vacia';
  if (n[0] !== norm(letter)) return 'mal';
  if (check === 'libre') return 'libre';
  const tokens = n.split(' ');

  if (check === 'nombres') {
    const L = lists.nombres;
    // "Juan Pablo", "María José": alcanza con que cada nombre exista
    return inList(L, n) || tokens.every((t) => STOP.has(t) || inList(L, t)) ? 'ok' : 'dudosa';
  }

  if (check === 'lugares') {
    const L = lists.lugares;
    const sinArticulo = n.replace(ARTICLES, '');
    const sinCiudad = n.replace(/^(ciudad|provincia|estado|isla|islas|departamento) de /, '').replace(/ (city|ciudad)$/, '');
    return inList(L, n) || inList(L, sinArticulo) || inList(L, sinCiudad) ? 'ok' : 'dudosa';
  }

  // diccionario: todas las palabras significativas deben existir
  let sig = tokens.filter((t) => t.length >= 3 && !STOP.has(t));
  if (!sig.length) sig = tokens;
  return lists.diccionario && sig.every((t) => inList(lists.diccionario, t)) ? 'ok' : 'dudosa';
}
