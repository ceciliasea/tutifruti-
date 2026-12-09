// Genera public/data/palabras.txt: una palabra por línea, en minúsculas,
// sin tildes (conserva la ñ) y ordenada, para búsqueda binaria en el servidor.
// Fuente: paquete npm "an-array-of-spanish-words" (licencia MIT, ~636.000 palabras).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const words = require('an-array-of-spanish-words/index.json');

const norm = (s) =>
  s.toLowerCase().normalize('NFD').replace(/ñ/g, 'ñ').replace(/[̀-ͯ]/g, '');

const set = new Set();
for (const w of words) {
  const n = norm(w);
  if (/^[a-zñ]+$/.test(n)) set.add(n);
}
const sorted = [...set].sort();
mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/palabras.txt', import.meta.url), sorted.join('\n'));
console.log(`palabras.txt: ${sorted.length} palabras`);
