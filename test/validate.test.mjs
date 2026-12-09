// node test/validate.test.mjs  (requiere `npm run build` antes)
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { checkAnswer, norm } from '../src/validate.js';

const load = (f) => readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8').split('\n');
const lists = { diccionario: load('palabras.txt'), nombres: load('nombres.txt'), lugares: load('lugares.txt') };
const cases = [
  ['Perro', 'P', 'diccionario', 'ok'],
  ['Ñandú', 'Ñ', 'diccionario', 'ok'],
  ['Yacaré', 'Y', 'diccionario', 'ok'],
  ['Dulce de leche', 'D', 'diccionario', 'ok'],
  ['Choclo', 'C', 'diccionario', 'ok'],
  ['Fucsia', 'F', 'diccionario', 'ok'],
  ['Plomero', 'P', 'diccionario', 'ok'],
  ['Pingüino', 'P', 'diccionario', 'ok'],
  ['Perrito', 'P', 'diccionario', 'ok'],
  ['Pxqwz', 'P', 'diccionario', 'dudosa'],
  ['Gato', 'P', 'diccionario', 'mal'],
  ['  ', 'P', 'diccionario', 'vacia'],
  ['Ángela', 'A', 'nombres', 'ok'],
  ['Juan Pablo', 'J', 'nombres', 'ok'],
  ['Zzyzx', 'Z', 'nombres', 'dudosa'],
  ['Bogotá', 'B', 'lugares', 'ok'],
  ['buenos aires', 'B', 'lugares', 'ok'],
  ['Ushuaia', 'U', 'lugares', 'ok'],
  ['Nike', 'N', 'libre', 'libre'],
  ['Ontario', 'O', 'lugares', 'ok'],
  ['Texas', 'T', 'lugares', 'ok'],
  ['Berazategui', 'B', 'lugares', 'ok'],
  ['Bariloche', 'B', 'lugares', 'ok'],
  ['Nueva York', 'N', 'lugares', 'ok'],
  ['New York', 'N', 'lugares', 'ok'],
  ['Tokio', 'T', 'lugares', 'ok'],
  ['Ciudad de Mendoza', 'C', 'lugares', 'ok'],
  ['Kentucky', 'K', 'lugares', 'ok'],
  ['Qwertyland', 'Q', 'lugares', 'dudosa'],
  ['Thiago', 'T', 'nombres', 'ok'],
  ['María José', 'M', 'nombres', 'ok'],
  ['Valentino', 'V', 'nombres', 'ok'],
  ['Óscar', 'O', 'nombres', 'ok'],
];
let fail = 0;
for (const [w, l, c, exp] of cases) {
  const got = checkAnswer(w, l, c, lists);
  if (got !== exp) { fail++; console.log(`✗ ${w} (${l}, ${c}): ${got}, se esperaba ${exp}`); }
}
assert.equal(norm('  Ñandú-Guazú! '), 'ñandu guazu');
console.log(fail ? `${fail} fallas` : `ok: ${cases.length} casos`);
process.exit(fail ? 1 : 0);
