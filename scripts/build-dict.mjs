// Genera las listas que usa el servidor para verificar respuestas, en public/data/:
//   palabras.txt  diccionario de español   (an-array-of-spanish-words, MIT)
//   lugares.txt   países, regiones y ciudades (all-the-cities, country-region-data,
//                 i18n-iso-countries — MIT — + src/data/lugares.js)
//   nombres.txt   nombres de pila (human-names, MIT + src/data/nombres.js)
// Cada archivo: una entrada por línea, normalizada (minúsculas, sin tildes, conserva ñ)
// y ordenada, para búsqueda binaria.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { norm } from '../src/validate.js';
import { LUGARES } from '../src/data/lugares.js';
import { NOMBRES } from '../src/data/nombres.js';

const require = createRequire(import.meta.url);
const outDir = new URL('../public/data/', import.meta.url);
mkdirSync(outDir, { recursive: true });

function write(file, items) {
  const set = new Set();
  for (const it of items) {
    const n = norm(it);
    if (n && n.length >= 2) set.add(n);
  }
  const sorted = [...set].sort();
  writeFileSync(new URL(file, outDir), sorted.join('\n'));
  console.log(`${file}: ${sorted.length} entradas`);
}

// --- diccionario ---
const words = require('an-array-of-spanish-words/index.json');
write('palabras.txt', words.filter((w) => /^[a-zñ]+$/.test(norm(w))));

// --- lugares ---
const places = [...LUGARES];
for (const c of require('all-the-cities')) {
  places.push(c.name);
  // "New York City" → también "New York"
  if (/ City$/.test(c.name)) places.push(c.name.replace(/ City$/, ''));
}
const { allCountries } = require('country-region-data');
for (const [country, , regions] of allCountries) {
  places.push(country);
  for (const [region] of regions) places.push(region);
}
const countries = require('i18n-iso-countries');
for (const lang of ['es', 'en', 'pt', 'it', 'fr']) {
  countries.registerLocale(require(`i18n-iso-countries/langs/${lang}.json`));
  for (const names of Object.values(countries.getNames(lang, { select: 'all' }))) places.push(...names);
}
write('lugares.txt', places);

// --- nombres ---
const names = [...NOMBRES];
const hnDir = new URL('../node_modules/human-names/data/', import.meta.url);
for (const f of readdirSync(hnDir)) if (f.endsWith('.json')) names.push(...require(new URL(f, hnDir).pathname));
write('nombres.txt', names);
