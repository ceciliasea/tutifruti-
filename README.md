# Tutti Frutti 🍓

Tutti Frutti multijugador (2 a 12 jugadores, cada uno desde su celular) sobre **Cloudflare Workers + Durable Objects**.

## Cómo se juega

1. Alguien crea una sala y comparte el código de 4 letras (o el link).
2. Quien organiza puede cambiar las **categorías**, qué **letras** entran, el **tiempo** por ronda y la cantidad de **rondas**.
3. En cada ronda le toca a un jugador distinto **girar la ruleta** (▶ Girar) y **pararla** (■ ¡Parar!): sale la letra.
   Si la letra no le gusta, puede **volver a girar hasta 2 veces** por ronda (las descartadas no vuelven a salir en esa ronda).
   Una letra no se repite en la misma partida. El sorteo es uniforme entre las letras habilitadas (generador criptográfico).
4. Todos completan las categorías. El primero que completa todo canta **¡Basta!** (o se termina el tiempo, si hay temporizador).
5. **Revisión**: el servidor verifica cada palabra y **todos tienen que votar 👍/👎 cada respuesta de los demás** (hay un botón para aprobar de una vez todo lo que falta). Cuando votaron todos, los puntajes se confirman solos a los 3 segundos.
6. Puntaje: **10** si nadie más la puso, **5** si está repetida, **20** si sos el único con respuesta válida en esa categoría, **0** si está vacía o no vale.

### Categorías por defecto

Nombre · Animal · País o ciudad · Color · Comida · Profesión u oficio · Marca · Serie, película o programa de TV

### Verificación de palabras

Cada categoría tiene un modo de verificación (configurable):

| Modo | Cómo verifica |
|---|---|
| **Diccionario** | ~636.000 palabras en español ([an-array-of-spanish-words](https://www.npmjs.com/package/an-array-of-spanish-words), MIT). Ignora tildes y mayúsculas. En respuestas de varias palabras ("dulce de leche") verifica cada palabra importante. |
| **Nombres** | ~5.300 nombres de pila (`src/data/nombres.js` + [human-names](https://www.npmjs.com/package/human-names), MIT). |
| **Lugares** | ~121.000 países, provincias/estados y ciudades (`src/data/lugares.js` + [all-the-cities](https://www.npmjs.com/package/all-the-cities), [country-region-data](https://www.npmjs.com/package/country-region-data) e [i18n-iso-countries](https://www.npmjs.com/package/i18n-iso-countries), MIT). |
| **Votación** | No se verifica (Marca, Series…): vale salvo que la mayoría la rechace. |

Si una palabra no se encuentra queda **dudosa**: solo vale si la mayoría de los demás la aprueba. Las verificadas valen salvo que la mayoría las rechace. Si no empieza con la letra, no suma.

## Desarrollo

```sh
npm install
npm run dev      # genera el diccionario y levanta http://localhost:8787
npm test         # pruebas de la verificación de palabras
npm run deploy   # publica en Cloudflare (necesita CLOUDFLARE_API_TOKEN o `wrangler login`)
```

## Estructura

- `src/worker.js` — Worker (API) y Durable Object `Room` (una sala = un objeto; estado del juego, WebSockets, temporizadores con alarms).
- `src/validate.js` — normalización y verificación de respuestas.
- `src/data/` — listas de nombres y lugares.
- `public/` — cliente (HTML/CSS/JS sin frameworks). `public/data/palabras.txt` se genera con `npm run build`.
- `scripts/build-dict.mjs` — arma el diccionario ordenado para búsqueda binaria.
