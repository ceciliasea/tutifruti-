// Tutti Frutti — cliente
import { celebrate, miniCelebrate, burst } from './fiesta.js';
const $app = document.getElementById('app');
const $toast = document.getElementById('toast');

const CHECK_LABELS = {
  diccionario: 'Diccionario',
  nombres: 'Nombres',
  lugares: 'Lugares',
  libre: 'Votación',
};
const STATUS_LABELS = {
  ok: '✓ verificada',
  dudosa: '? dudosa',
  libre: 'a votar',
  mal: 'otra letra',
  vacia: 'vacía',
};
const ALL_LETTERS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');
const TIMERS = [0, 60, 90, 120, 180, 240];
const AVATAR_COLORS = ['#7a1f3d', '#a33a5c', '#c2577a', '#d77a98', '#8e2c4f', '#b8476b', '#5e1730', '#e08aa8'];

const ui = {
  screen: 'home',
  name: localStorage.getItem('tf_name') || '',
  code: '',
  ws: null,
  pid: null,
  state: null,
  offset: 0, // reloj servidor - reloj local
  answers: [],
  answersKey: '',
  sendTimer: null,
  reconnectTries: 0,
  connected: false,
  leaving: false,
  draft: null, // config en edición (anfitrión)
  spinAnim: null,
  lastLetterShown: null,
};

const now = () => Date.now() + ui.offset;
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const normLetter = (s) =>
  String(s || '').trim().toLowerCase().normalize('NFD').replace(/ñ/g, 'ñ').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ0-9]/g, '');

function toast(msg) {
  $toast.textContent = msg;
  $toast.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $toast.classList.remove('show'), 3200);
}

function avatar(name) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `<span class="avatar" style="background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}">${esc(name.trim()[0]?.toUpperCase() || '?')}</span>`;
}

// ---------------------------------------------------------------------------
// Conexión
// ---------------------------------------------------------------------------

async function createRoom() {
  if (!saveName()) return;
  try {
    const r = await fetch('/api/rooms', { method: 'POST' });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Error');
    connect(j.code);
  } catch (e) {
    toast('No se pudo crear la sala. Probá de nuevo.');
  }
}

async function joinRoom(code) {
  if (!saveName()) return;
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return toast('El código tiene 4 letras.');
  const r = await fetch(`/api/rooms/${code}`).catch(() => null);
  if (!r || !r.ok) return toast('No existe una sala con ese código.');
  connect(code);
}

function saveName() {
  const input = document.getElementById('name');
  if (input) ui.name = input.value.trim().slice(0, 20);
  if (!ui.name) {
    toast('Escribí tu nombre primero.');
    input?.focus();
    return false;
  }
  localStorage.setItem('tf_name', ui.name);
  return true;
}

function connect(code) {
  ui.code = code;
  ui.leaving = false;
  ui.pid = localStorage.getItem('tf_pid_' + code) || '';
  history.replaceState(null, '', `?sala=${code}`);
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/rooms/${code}/ws?name=${encodeURIComponent(ui.name)}&pid=${encodeURIComponent(ui.pid)}`);
  ui.ws = ws;
  ws.onopen = () => {
    ui.connected = true;
    ui.reconnectTries = 0;
  };
  ws.onmessage = (ev) => onServer(JSON.parse(ev.data));
  ws.onclose = () => {
    if (ui.ws !== ws) return;
    ui.connected = false;
    if (ui.leaving) return;
    if (ui.state) render();
    const delay = Math.min(8000, 500 * 2 ** ui.reconnectTries++);
    setTimeout(() => {
      if (!ui.leaving && ui.ws === ws) connect(code);
    }, delay);
  };
}

function send(msg) {
  if (ui.ws && ui.ws.readyState === 1) ui.ws.send(JSON.stringify(msg));
}

function leave() {
  ui.leaving = true;
  localStorage.removeItem('tf_pid_' + ui.code);
  ui.ws?.close();
  ui.ws = null;
  ui.state = null;
  ui.draft = null;
  history.replaceState(null, '', location.pathname);
  ui.homeTab = null;
  ui.joinCode = '';
  ui.screen = 'home';
  render();
}

function onServer(msg) {
  if (msg.type === 'welcome') {
    ui.pid = msg.pid;
    localStorage.setItem('tf_pid_' + msg.code, msg.pid);
    return;
  }
  if (msg.type === 'error') {
    toast(msg.message);
    if (msg.fatal) leave();
    return;
  }
  if (msg.type !== 'state') return;
  const prev = ui.state;
  ui.offset = msg.now - Date.now();
  ui.state = msg;
  ui.screen = 'room';

  // respuestas locales por ronda
  const key = `${msg.round}:${msg.letter}`;
  if (ui.answersKey !== key) {
    ui.answersKey = key;
    ui.answers = msg.categories.map((_, i) => msg.myAnswers[i] || '');
  }
  // al cantar ¡Basta! mandamos lo último que tengamos
  if (msg.phase === 'stopping' && prev?.phase !== 'stopping') {
    clearTimeout(ui.sendTimer);
    send({ type: 'answers', answers: ui.answers });
  }
  if (msg.phase !== 'lobby' && msg.phase !== 'final') ui.draft = null;

  // Durante la ronda no redibujamos los campos (eso hacía "saltar" el texto):
  // solo actualizamos el progreso de los demás.
  if (
    prev && msg.phase === 'playing' && prev.phase === 'playing' && prev.round === msg.round &&
    document.getElementById('ans-0') && ui.connected
  ) {
    updateProgress();
    return;
  }
  render();
  if (prev && prev.phase !== msg.phase && msg.phase !== 'stopping') scrollTo({ top: 0, behavior: 'instant' });

  // 🎉 festejos
  const partyKey = `${msg.code}:${msg.round}:${msg.phase}`;
  if (ui.partyKey !== partyKey) {
    ui.partyKey = partyKey;
    if (msg.phase === 'final' && msg.players.some((p) => p.score > 0)) {
      const top = Math.max(...msg.players.map((p) => p.score));
      const winner = msg.players.find((p) => p.id === msg.me)?.score === top;
      setTimeout(() => celebrate({ winner }), 250);
    } else if (msg.phase === 'results' && msg.roundScores) {
      const sum = (id) => (msg.roundScores[id] || []).reduce((x, y) => x + y, 0);
      const best = Math.max(...Object.keys(msg.roundScores).map(sum));
      if (best > 0 && sum(msg.me) === best) setTimeout(miniCelebrate, 200);
    }
  }
}

function updateProgress() {
  const el = document.getElementById('progress');
  if (el) el.innerHTML = progressHTML();
}

function progressHTML() {
  const s = ui.state;
  return s.players
    .filter((p) => p.id !== s.me)
    .map((p) => `<span class="tag">${esc(p.name)}: ${p.filled}/${s.categories.length}</span>`)
    .join('');
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  // conserva foco/valor/cursor del input activo
  const a = document.activeElement;
  const keep = a && a.id && $app.contains(a) ? { id: a.id, value: a.value, s: a.selectionStart, e: a.selectionEnd } : null;

  stopSpinAnim();
  if (ui.screen === 'home' || !ui.state) $app.innerHTML = homeView();
  else $app.innerHTML = roomView();
  bind();

  if (keep) {
    const el = document.getElementById(keep.id);
    if (el && !el.disabled) {
      if (el.tagName === 'INPUT' && el.value !== keep.value) el.value = keep.value;
      el.focus();
      try {
        if (keep.s != null) el.setSelectionRange(keep.s, keep.e);
      } catch {}
    }
  }
  afterRender();
}

function homeView() {
  const sala = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
  // si el link trae código de sala, abre en "Unirse"; si no, en "Nueva partida"
  const tab = (ui.homeTab ||= sala ? 'join' : 'create');
  ui.joinCode ??= sala;
  const nameField = `
      <div>
        <label for="name">Tu nombre</label>
        <input type="text" id="name" maxlength="20" autocomplete="nickname" placeholder="¿Cómo te llamás?" value="${esc(ui.name)}" />
      </div>`;
  const panel =
    tab === 'create'
      ? `${nameField}
         <p class="legend" style="margin:0">Creás una sala y después compartís el código o el link con quienes quieras.</p>
         <button class="big" data-act="create">Crear partida</button>`
      : `${nameField}
         <div>
           <label for="code">Código de la sala</label>
           <input type="text" id="code" class="code-input" maxlength="4" placeholder="ABCD" autocomplete="off" autocapitalize="characters" value="${esc(ui.joinCode)}" />
         </div>
         <button class="big" data-act="join">Unirme a la partida</button>`;
  return `
    <h1 class="logo"><span class="t1">Tutti</span> <span class="t2">Frutti</span></h1>
    <p class="sub">El clásico de lápiz y papel, para jugar de a 2 o más desde el celu.</p>
    <div class="tabs" role="tablist">
      <button role="tab" id="tab-create" aria-selected="${tab === 'create'}" class="${tab === 'create' ? 'on' : ''}" data-act="tab" data-tab="create">✨ Nueva partida</button>
      <button role="tab" id="tab-join" aria-selected="${tab === 'join'}" class="${tab === 'join' ? 'on' : ''}" data-act="tab" data-tab="join">🔑 Unirse a partida</button>
    </div>
    <div class="card stack tab-panel" role="tabpanel">${panel}</div>
    <div class="card">
      <h3>¿Cómo se juega?</h3>
      <p class="muted" style="margin:0">Cada ronda, a quien le toca gira la ruleta y la para: sale una letra
      (si no le gusta, puede volver a girar hasta 2 veces). Todos completan las categorías con palabras que empiecen con esa letra
      y el primero que termina canta <b>¡Basta!</b> Las palabras se verifican con un diccionario y todos votan 👍 o 👎.
      <br/><b>10</b> puntos si nadie más la puso, <b>5</b> si está repetida y <b>20</b> si sos el único con respuesta en esa categoría.</p>
    </div>`;
}

function roomView() {
  const s = ui.state;
  const conn = ui.connected ? '' : `<div class="conn">Reconectando…</div>`;
  let body = '';
  switch (s.phase) {
    case 'lobby': body = lobbyView(); break;
    case 'spin':
    case 'letter': body = spinView(); break;
    case 'playing':
    case 'stopping': body = playView(); break;
    case 'review': body = reviewView(); break;
    case 'results': body = resultsView(); break;
    case 'final': body = finalView(); break;
  }
  return conn + body;
}

const me = () => ui.state.players.find((p) => p.id === ui.state.me);
const isHost = () => ui.state.hostId === ui.state.me;
const playerName = (id) => ui.state.players.find((p) => p.id === id)?.name || '—';
const hostName = () => playerName(ui.state.hostId);

function playersList(showScore = false) {
  const s = ui.state;
  return `<ul class="players">${s.players
    .map(
      (p) => `<li class="${p.connected ? '' : 'offline'}">${avatar(p.name)}<span class="name">${esc(p.name)}${p.id === s.me ? ' <span class="muted">(vos)</span>' : ''}</span>
      ${p.id === s.hostId ? '<span class="tag">organiza</span>' : ''}
      ${p.connected ? '' : '<span class="tag off">desconectado</span>'}
      ${showScore ? `<span class="tag">${p.score} pts</span>` : ''}</li>`
    )
    .join('')}</ul>`;
}

// ----- Sala de espera -----

function lobbyView() {
  const s = ui.state;
  const host = isHost();
  const cfg = host ? (ui.draft ||= structuredClone(s.config)) : s.config;
  const connectedCount = s.players.filter((p) => p.connected).length;
  const shareUrl = `${location.origin}/?sala=${s.code}`;

  const catsHost = cfg.categories
    .map(
      (c, i) => `<div class="cat-row">
        <input type="text" id="cat-${i}" data-cat="${i}" maxlength="40" value="${esc(c.name)}" aria-label="Categoría ${i + 1}" />
        <select data-check="${i}" aria-label="Verificación">${Object.entries(CHECK_LABELS)
          .map(([k, v]) => `<option value="${k}" ${c.check === k ? 'selected' : ''}>${v}</option>`)
          .join('')}</select>
        <button class="ghost" data-act="delcat" data-i="${i}" title="Quitar" aria-label="Quitar categoría">✕</button>
      </div>`
    )
    .join('');
  const catsRO = `<ol class="ro-cats">${cfg.categories.map((c) => `<li>${esc(c.name)} <span class="check-name">· ${CHECK_LABELS[c.check]}</span></li>`).join('')}</ol>`;

  const letters = ALL_LETTERS.map(
    (l) => `<button class="${cfg.excluded.includes(l) ? 'off' : ''}" data-act="letter" data-l="${l}" ${host ? '' : 'disabled'} aria-pressed="${!cfg.excluded.includes(l)}">${l}</button>`
  ).join('');

  return `
    <div class="row" style="justify-content:space-between;margin-bottom:8px">
      <h2 style="margin:0">Sala</h2>
      <button class="ghost" data-act="leave">Salir</button>
    </div>
    <div class="card">
      <label>Código para invitar</label>
      <div class="code">${esc(s.code)}</div>
      <div class="row">
        <button class="sec small grow" data-act="share" data-url="${esc(shareUrl)}">Compartir link</button>
      </div>
    </div>
    <div class="card">
      <h3>Jugadores (${s.players.length})</h3>
      ${playersList()}
    </div>
    <div class="card">
      <h3>Categorías</h3>
      ${host ? catsHost + `<div class="row" style="gap:8px;flex-wrap:wrap">
          <button class="sec small" data-act="addcat" ${cfg.categories.length >= 12 ? 'disabled' : ''}>+ Agregar categoría</button>
          <button class="ghost small" data-act="resetcats">Restaurar sugeridas</button></div>
          <p class="legend"><b>Diccionario</b>: se busca en un diccionario de español. <b>Listas</b>: nombres de pila o países y ciudades.
          <b>Votación</b>: no se verifica, los demás pueden rechazarla. Lo que no se encuentra queda <i>dudoso</i> y se vota.</p>`
        : catsRO}
    </div>
    <div class="card">
      <h3>Letras en juego</h3>
      <p class="legend" style="margin-top:0">${host ? 'Tocá una letra para sacarla o volver a ponerla.' : ''} Una letra no se repite en la misma partida.</p>
      <div class="letters">${letters}</div>
    </div>
    <div class="card settings-grid">
      <div>
        <label for="timer">Tiempo por ronda</label>
        <select id="timer" ${host ? '' : 'disabled'}>${TIMERS.map((t) => `<option value="${t}" ${cfg.timer === t ? 'selected' : ''}>${t ? `${t / 60 >= 1 && t % 60 === 0 ? t / 60 + ' min' : t + ' seg'}` : 'Sin límite (¡Basta!)'}</option>`).join('')}</select>
      </div>
      <div>
        <label for="rounds">Rondas</label>
        <select id="rounds" ${host ? '' : 'disabled'}>${[0, 3, 5, 7, 10, 15]
          .map((r) => `<option value="${r}" ${cfg.rounds === r ? 'selected' : ''}>${r || 'Hasta que quieran'}</option>`)
          .join('')}</select>
      </div>
    </div>
    ${
      host
        ? `<button class="big" data-act="start" ${connectedCount < 2 ? 'disabled' : ''}>${connectedCount < 2 ? 'Esperando jugadores…' : '¡Empezar!'}</button>`
        : `<p class="center muted">Esperando a que <b>${esc(hostName())}</b> empiece la partida…</p>`
    }`;
}

function pushConfig() {
  if (!ui.draft) return;
  send({ type: 'config', config: ui.draft });
}

// ----- Ruleta -----

function roundLabel() {
  const s = ui.state;
  return `Ronda ${s.round}${s.config.rounds ? ` de ${s.config.rounds}` : ''}`;
}

function spinView() {
  const s = ui.state;
  const mine = s.spinnerId === s.me;
  const spinnerOff = !s.players.find((p) => p.id === s.spinnerId)?.connected;
  const canSpin = mine || (isHost() && spinnerOff);
  const spinner = esc(playerName(s.spinnerId));
  const left = s.maxRespins - s.respins;
  const rejectedLine = s.rejected.length ? `<p class="center legend">Descartadas en esta ronda: ${s.rejected.join(' · ')}</p>` : '';

  // salió una letra: quien giró decide si juega con ella o vuelve a girar
  if (s.phase === 'letter') {
    const first = ui.lastLetterShown !== `${s.round}:${s.respins}:${s.letter}`;
    ui.lastLetterShown = `${s.round}:${s.respins}:${s.letter}`;
    return `
      <p class="center muted" style="margin:0 0 6px">${roundLabel()}</p>
      <div class="turn">${canSpin ? '¡Salió la letra!' : `A <b>${spinner}</b> le salió…`}</div>
      <div class="wheel-wrap"><div class="wheel"><span class="wheel-letter ${first ? 'landed' : ''}">${esc(s.letter)}</span></div></div>
      ${
        canSpin
          ? `<div class="stack">
              <button class="big" data-act="accept">✓ ¡Jugamos con la ${esc(s.letter)}!</button>
              <button class="sec" style="width:100%" data-act="respin" ${left > 0 ? '' : 'disabled'}>
                ↻ No me gusta, volver a girar ${left > 0 ? `(${left === 1 ? 'queda 1' : `quedan ${left}`})` : '(no quedan más)'}
              </button>
            </div>`
          : `<p class="center muted">Esperando que <b>${spinner}</b> decida si se queda con la ${esc(s.letter)}${
              left > 0 ? ` o vuelve a girar (le ${left === 1 ? 'queda 1 re-giro' : `quedan ${left} re-giros`})` : ''
            }…</p>`
      }
      ${rejectedLine}
      ${usedLettersLine()}`;
  }

  const who = mine ? 'Te toca a <b>vos</b> girar la ruleta' : `Le toca girar a <b>${spinner}</b>`;
  return `
    <p class="center muted" style="margin:0 0 6px">${roundLabel()}</p>
    <div class="turn">${s.respins ? `${mine ? 'Volvés' : 'Vuelve'} a girar <span class="muted">(re-giro ${s.respins} de ${s.maxRespins})</span>` : who}</div>
    <div class="wheel-wrap"><div class="wheel ${s.spinning ? 'spinning' : ''}"><span class="wheel-letter" id="wheel-letter">${s.spinning ? 'A' : '?'}</span></div></div>
    ${
      canSpin
        ? s.spinning
          ? `<button class="big" data-act="stopSpin">■ ¡Parar!</button>`
          : `<button class="big" data-act="spin">▶ Girar</button>`
        : `<p class="center muted">${s.spinning ? '¡Girando! Esperá a que la pare…' : 'Esperando que gire…'}</p>`
    }
    ${spinnerOff && isHost() && !mine ? '<p class="center legend">Como no está conectado, podés girar vos.</p>' : ''}
    ${rejectedLine}
    ${usedLettersLine()}`;
}

function usedLettersLine() {
  const used = ui.state.usedLetters.filter((l) => l !== ui.state.letter || ui.state.phase === 'spin');
  return used.length ? `<p class="center legend">Ya salieron: ${used.join(' · ')}</p>` : '';
}

function startSpinAnim() {
  const el = document.getElementById('wheel-letter');
  if (!el) return;
  let pool = ALL_LETTERS.filter((l) => !ui.state.config.excluded.includes(l) && !ui.state.usedLetters.includes(l) && !ui.state.rejected.includes(l));
  if (!pool.length) pool.push(...ALL_LETTERS);
  ui.spinAnim = setInterval(() => {
    el.textContent = pool[Math.floor(Math.random() * pool.length)];
  }, 70);
}
function stopSpinAnim() {
  clearInterval(ui.spinAnim);
  ui.spinAnim = null;
}

// ----- Juego -----

function playView() {
  const s = ui.state;
  const t = now();
  if (s.phase === 'playing' && t < s.startAt) {
    const first = ui.lastLetterShown !== s.letter;
    ui.lastLetterShown = s.letter;
    return `
      <p class="center muted" style="margin:0 0 6px">${roundLabel()}</p>
      <div class="turn">¡Salió la letra!</div>
      <div class="wheel-wrap"><div class="wheel"><span class="wheel-letter ${first ? 'landed' : ''}">${esc(s.letter)}</span></div></div>
      <p class="center" style="font-family:var(--titulo);font-size:1.6rem;color:var(--bordo)">Arrancamos en <span id="countdown">${Math.ceil((s.startAt - t) / 1000)}</span>…</p>`;
  }
  const stopping = s.phase === 'stopping';
  const L = normLetter(s.letter);
  const filledAll = ui.answers.every((a) => normLetter(a));
  const rows = s.categories
    .map((c, i) => {
      const v = ui.answers[i] || '';
      const bad = v.trim() && normLetter(v)[0] !== L;
      return `<div class="answer-row">
        <label for="ans-${i}"><span>${esc(c.name)}</span>${bad ? `<span class="status mal">no empieza con ${esc(s.letter)}</span>` : ''}</label>
        <input type="text" id="ans-${i}" data-ans="${i}" maxlength="60" autocomplete="off" autocorrect="off" spellcheck="false"
          class="${bad ? 'bad' : ''}" placeholder="${esc(s.letter)}…" value="${esc(v)}" ${stopping ? 'disabled' : ''} />
      </div>`;
    })
    .join('');
  const overlay = stopping
    ? `<div class="overlay"><div><div class="big-text">¡Basta!</div><div class="small-text">${
        s.stoppedBy ? (s.stoppedBy === s.me ? 'Cantaste ¡Basta!' : `Lo cantó ${esc(playerName(s.stoppedBy))}`) : 'Se terminó el tiempo'
      }</div></div></div>`
    : '';
  return `
    <div class="game-head">
      <div class="letter-badge">${esc(s.letter)}</div>
      <div><div style="font-weight:700">${roundLabel()}</div><div class="muted" style="font-size:.9rem">Todo con ${esc(s.letter)}</div></div>
      <div class="timer" id="timer">${s.deadline ? fmtTime(s.deadline - t) : ''}</div>
    </div>
    <div class="progress" id="progress">${progressHTML()}</div>
    <div class="card">${rows}</div>
    <div class="basta"><button class="big" data-act="basta" id="basta-btn" ${filledAll && !stopping ? '' : 'disabled'}>¡Basta!</button></div>
    ${overlay}`;
}

function fmtTime(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function onAnswerInput(i, value) {
  ui.answers[i] = value;
  // actualiza marca de letra y botón sin re-renderizar todo
  const L = normLetter(ui.state.letter);
  const input = document.getElementById('ans-' + i);
  const bad = value.trim() && normLetter(value)[0] !== L;
  input?.classList.toggle('bad', !!bad);
  const label = input?.previousElementSibling;
  if (label) {
    const st = label.querySelector('.status');
    if (bad && !st) label.insertAdjacentHTML('beforeend', `<span class="status mal">no empieza con ${esc(ui.state.letter)}</span>`);
    if (!bad && st) st.remove();
  }
  const btn = document.getElementById('basta-btn');
  if (btn) btn.disabled = !ui.answers.every((a) => normLetter(a));
  clearTimeout(ui.sendTimer);
  ui.sendTimer = setTimeout(() => send({ type: 'answers', answers: ui.answers }), 350);
}

// ----- Revisión -----

function votersFor(target) {
  const s = ui.state;
  return s.players.filter((p) => p.connected && p.id !== target && s.checks[p.id]);
}

function validNow(target, ci) {
  const s = ui.state;
  const st = s.checks[target]?.[ci];
  if (!st || st === 'vacia' || st === 'mal') return false;
  const v = s.votes[`${target}:${ci}`] || {};
  const others = Math.max(1, votersFor(target).length);
  let yes = 0, no = 0;
  for (const [voter, val] of Object.entries(v)) {
    if (voter === target) continue;
    if (val > 0) yes++;
    else if (val < 0) no++;
  }
  if (st === 'dudosa') return yes > no && yes * 2 >= others;
  return !(no > yes && no * 2 > others);
}

function reviewView() {
  const s = ui.state;
  const ids = s.players.map((p) => p.id).filter((id) => s.checks[id]);
  const cats = s.categories
    .map((c, ci) => {
      const rows = ids
        .map((id) => {
          const ans = s.answers[id]?.[ci] || '';
          const st = s.checks[id][ci];
          const votes = s.votes[`${id}:${ci}`] || {};
          const mine = votes[s.me] || 0;
          const yes = Object.values(votes).filter((v) => v > 0).length;
          const no = Object.values(votes).filter((v) => v < 0).length;
          const votable = st === 'ok' || st === 'dudosa' || st === 'libre';
          const valid = validNow(id, ci);
          const voteUI =
            votable && id !== s.me
              ? `<div class="votes">
                  <button class="${mine > 0 ? 'on yes' : ''}" data-act="vote" data-t="${id}" data-c="${ci}" data-v="${mine > 0 ? 0 : 1}" aria-label="Vale">👍${yes ? ' ' + yes : ''}</button>
                  <button class="${mine < 0 ? 'on no' : ''}" data-act="vote" data-t="${id}" data-c="${ci}" data-v="${mine < 0 ? 0 : -1}" aria-label="No vale">👎${no ? ' ' + no : ''}</button>
                </div>`
              : votable && (yes || no)
                ? `<span class="votes"><span class="count">👍${yes} 👎${no}</span></span>`
                : '';
          const needsMine = votable && id !== s.me && !mine;
          return `<div class="ans ${valid ? '' : 'invalid'} ${needsMine ? 'pending' : ''}">
            <span class="who">${esc(playerName(id))}</span>
            <span class="word">${ans.trim() ? esc(ans) : '<span class="empty">—</span>'}</span>
            <span class="status ${st}">${STATUS_LABELS[st]}</span>
            ${voteUI}
          </div>`;
        })
        .join('');
      return `<div class="card review-cat"><h3>${esc(c.name)}</h3>${rows}</div>`;
    })
    .join('');
  return `
    <div class="game-head">
      <div class="letter-badge">${esc(s.letter)}</div>
      <div><div style="font-weight:700">Revisión · ${roundLabel()}</div><div class="muted" style="font-size:.9rem">${
        s.stoppedBy ? `¡Basta! de ${esc(playerName(s.stoppedBy))}` : 'Se terminó el tiempo'
      }</div></div>
    </div>
    <p class="legend">Todos tienen que votar 👍 o 👎 cada respuesta de los demás. Las <b>dudosas</b> (no aparecen en el diccionario) solo valen si la mayoría las aprueba;
    el resto vale salvo que la mayoría la rechace. Las tachadas no suman. Cuando votaron todos, los puntajes se confirman solos.</p>
    ${cats}
    <div class="vote-bar" id="vote-bar">${voteBarHTML()}</div>`;
}

function voteBarHTML() {
  const s = ui.state;
  const pending = s.pendingVotes || {};
  const mineLeft = pending[s.me] || 0;
  const status = s.players
    .filter((p) => p.connected && p.id in pending)
    .map((p) => `<span class="tag ${pending[p.id] ? '' : 'done'}">${esc(p.id === s.me ? 'Vos' : p.name)}: ${pending[p.id] ? `faltan ${pending[p.id]}` : '✓ listo'}</span>`)
    .join('');
  let main;
  if (s.confirmAt) {
    main = `<div class="confirming">¡Votaron todos! Confirmando puntajes en <span id="confirm-cd">${Math.max(1, Math.ceil((s.confirmAt - now()) / 1000))}</span>…</div>`;
  } else if (mineLeft) {
    main = `<button class="big" data-act="voteAll">👍 Aprobar todas las que me faltan (${mineLeft})</button>`;
  } else {
    main = `<div class="confirming muted">Ya votaste todo. Esperando a los demás…</div>`;
  }
  return `${main}<div class="vote-status">${status}</div>`;
}

function rankingHTML() {
  const s = ui.state;
  const sorted = [...s.players].sort((a, b) => b.score - a.score);
  return `<ol class="ranking">${sorted
    .map((p, i) => {
      const plus = s.roundScores?.[p.id]?.reduce((a, b) => a + b, 0);
      return `<li class="${i === 0 && p.score > 0 ? 'first' : ''}"><span class="pos">${i + 1}</span>${avatar(p.name)}<span class="name">${esc(p.name)}</span>
        ${plus != null ? `<span class="plus">+${plus}</span>` : ''}<span class="score">${p.score}</span></li>`;
    })
    .join('')}</ol>`;
}

function roundTableHTML() {
  const s = ui.state;
  if (!s.roundScores) return '';
  const ids = s.players.map((p) => p.id).filter((id) => s.roundScores[id]);
  return `<div class="card"><h3>Ronda ${s.round} · letra ${esc(s.letter)}</h3><div class="table-wrap"><table class="scores">
    <thead><tr><th>Categoría</th>${ids.map((id) => `<th>${esc(playerName(id))}</th>`).join('')}</tr></thead>
    <tbody>${s.categories
      .map(
        (c, ci) => `<tr><td>${esc(c.name)}</td>${ids
          .map((id) => {
            const a = s.answers?.[id]?.[ci] || '';
            const pts = s.roundScores[id][ci];
            return `<td title="${esc(a)}">${a.trim() ? `<div style="font-size:.8rem;${pts ? '' : 'text-decoration:line-through;color:#b08a97'}">${esc(a)}</div>` : ''}<b>${pts}</b></td>`;
          })
          .join('')}</tr>`
      )
      .join('')}</tbody></table></div></div>`;
}

function resultsView() {
  return `
    <h2 class="center">Puntajes</h2>
    <div class="card">${rankingHTML()}</div>
    ${roundTableHTML()}
    ${
      isHost()
        ? `<div class="stack"><button class="big" data-act="next">Siguiente ronda</button>
           <button class="sec" style="width:100%" data-act="end">Terminar partida</button></div>`
        : `<p class="center muted">Esperando a que <b>${esc(hostName())}</b> arranque la siguiente ronda…</p>`
    }`;
}

function finalView() {
  const s = ui.state;
  const sorted = [...s.players].sort((a, b) => b.score - a.score);
  const top = sorted[0]?.score ?? 0;
  const winners = sorted.filter((p) => p.score === top && top > 0);
  const iWon = winners.some((p) => p.id === s.me);
  const animKey = `${s.code}:${s.round}`;
  const anim = ui.finalAnim !== animKey;
  ui.finalAnim = animKey;

  let title, subtitle;
  if (!winners.length) {
    title = 'Fin de la partida';
    subtitle = 'Nadie sumó puntos… ¡revancha!';
  } else if (winners.length > 1) {
    title = iWon ? '¡Empate y ganaste!' : '¡Empate!';
    subtitle = winners.map((w) => esc(w.name)).join(' y ') + ` con ${top} puntos`;
  } else if (iWon) {
    title = '¡GANASTE!';
    subtitle = `${top} puntos. ¡La corona es tuya! 👑`;
  } else {
    title = `¡Ganó ${esc(winners[0].name)}!`;
    subtitle = `con ${top} puntos`;
  }

  // podio: 2º - 1º - 3º
  const medals = ['🥇', '🥈', '🥉'];
  const podium = sorted.slice(0, 3);
  const order = podium.length === 3 ? [1, 0, 2] : podium.length === 2 ? [1, 0] : [0];
  const podiumHTML = winners.length
    ? `<div class="podium ${anim ? 'anim' : ''}">${order
        .map((i) => {
          const p = podium[i];
          const place = sorted.findIndex((x) => x.score === p.score); // empates comparten lugar
          return `<div class="step step-${i + 1}" style="--d:${[0.9, 0.5, 0.2][i]}s">
            <div class="who">${place === 0 ? '<span class="crown">👑</span>' : ''}${avatar(p.name)}<b>${esc(p.name)}</b><span>${p.score} pts</span></div>
            <div class="block"><span>${medals[place] || ''}</span></div>
          </div>`;
        })
        .join('')}</div>`
    : '';
  const rest = sorted.slice(3);

  return `
    <div class="final ${anim ? 'anim' : ''}">
      <div class="trophy-wrap"><div class="rays"></div><p class="trophy">🏆</p></div>
      <h1 class="win-title">${title}</h1>
      <p class="sub">${subtitle}</p>
      ${podiumHTML}
      ${
        rest.length
          ? `<div class="card"><ol class="ranking" start="4">${rest
              .map((p, i) => `<li><span class="pos">${i + 4}</span>${avatar(p.name)}<span class="name">${esc(p.name)}</span><span class="score">${p.score}</span></li>`)
              .join('')}</ol></div>`
          : ''
      }
      <p class="center"><button class="sec small" data-act="party">🎉 ¡Más confeti!</button></p>
      ${s.roundScores ? roundTableHTML() : ''}
      ${
        isHost()
          ? `<div class="stack"><button class="big" data-act="start">Jugar otra vez</button>
             <button class="sec" style="width:100%" data-act="lobby">Cambiar categorías o reglas</button></div>`
          : `<p class="center muted">Esperando a <b>${esc(hostName())}</b>…</p>`
      }
      <div class="center" style="margin-top:12px"><button class="ghost" data-act="leave">Salir de la sala</button></div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

const DEFAULT_CATEGORIES = [
  { name: 'Nombre', check: 'nombres' },
  { name: 'Animal', check: 'diccionario' },
  { name: 'País o ciudad', check: 'lugares' },
  { name: 'Color', check: 'diccionario' },
  { name: 'Comida', check: 'diccionario' },
  { name: 'Profesión u oficio', check: 'diccionario' },
  { name: 'Marca', check: 'libre' },
  { name: 'Serie, película o programa de TV', check: 'libre' },
];

function bind() {
  $app.querySelectorAll('[data-act]').forEach((el) => el.addEventListener('click', () => act(el.dataset.act, el)));
  $app.querySelectorAll('[data-ans]').forEach((el) => el.addEventListener('input', () => onAnswerInput(+el.dataset.ans, el.value)));
  $app.querySelectorAll('[data-cat]').forEach((el) => {
    el.addEventListener('input', () => (ui.draft.categories[+el.dataset.cat].name = el.value));
    el.addEventListener('change', pushConfig);
  });
  $app.querySelectorAll('[data-check]').forEach((el) =>
    el.addEventListener('change', () => {
      ui.draft.categories[+el.dataset.check].check = el.value;
      pushConfig();
    })
  );
  const timer = document.getElementById('timer');
  if (timer?.tagName === 'SELECT') timer.addEventListener('change', () => { ui.draft.timer = +timer.value; pushConfig(); });
  const rounds = document.getElementById('rounds');
  rounds?.addEventListener('change', () => { ui.draft.rounds = +rounds.value; pushConfig(); });

  const name = document.getElementById('name');
  const code = document.getElementById('code');
  name?.addEventListener('input', () => (ui.name = name.value.trim().slice(0, 20)));
  name?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (ui.homeTab === 'join') code?.value.length === 4 ? joinRoom(code.value) : code?.focus();
    else createRoom();
  });
  code?.addEventListener('keydown', (e) => e.key === 'Enter' && joinRoom(code.value));
  code?.addEventListener('input', () => (ui.joinCode = code.value = code.value.toUpperCase().replace(/[^A-Z]/g, '')));
}

async function act(a, el) {
  switch (a) {
    case 'create': return createRoom();
    case 'tab':
      ui.homeTab = el.dataset.tab;
      render();
      document.getElementById(ui.homeTab === 'join' && ui.name ? 'code' : 'name')?.focus();
      return;
    case 'join': return joinRoom(document.getElementById('code').value);
    case 'leave': return leave();
    case 'share': {
      const url = el.dataset.url;
      if (navigator.share) {
        try { await navigator.share({ title: 'Tutti Frutti', text: `¡Vení a jugar al Tutti Frutti! Sala ${ui.state.code}`, url }); } catch {}
      } else {
        try { await navigator.clipboard.writeText(url); toast('¡Link copiado!'); } catch { toast(url); }
      }
      return;
    }
    case 'addcat':
      ui.draft.categories.push({ name: 'Nueva categoría', check: 'diccionario' });
      pushConfig();
      render();
      document.getElementById(`cat-${ui.draft.categories.length - 1}`)?.select();
      return;
    case 'delcat':
      if (ui.draft.categories.length <= 1) return toast('Tiene que quedar al menos una categoría.');
      ui.draft.categories.splice(+el.dataset.i, 1);
      pushConfig();
      return render();
    case 'resetcats':
      ui.draft.categories = structuredClone(DEFAULT_CATEGORIES);
      pushConfig();
      return render();
    case 'letter': {
      const l = el.dataset.l;
      const ex = new Set(ui.draft.excluded);
      ex.has(l) ? ex.delete(l) : ex.add(l);
      if (ex.size >= ALL_LETTERS.length) return toast('Dejá al menos una letra.');
      ui.draft.excluded = [...ex];
      pushConfig();
      return render();
    }
    case 'start':
      if (ui.draft) send({ type: 'config', config: ui.draft });
      return send({ type: 'start' });
    case 'spin': return send({ type: 'spin' });
    case 'stopSpin': return send({ type: 'stopSpin' });
    case 'accept': return send({ type: 'accept' });
    case 'respin': return send({ type: 'respin' });
    case 'basta':
      clearTimeout(ui.sendTimer);
      return send({ type: 'basta', answers: ui.answers });
    case 'vote': return send({ type: 'vote', target: el.dataset.t, ci: +el.dataset.c, value: +el.dataset.v });
    case 'voteAll': return send({ type: 'voteAll' });
    case 'next': return send({ type: 'next' });
    case 'end':
      if (confirm('¿Terminar la partida ahora?')) send({ type: 'end' });
      return;
    case 'lobby': return send({ type: 'lobby' });
    case 'party': {
      const r = el.getBoundingClientRect();
      return burst(r.left + r.width / 2, r.top + r.height / 2, 90);
    }
  }
}

// timers de la pantalla de juego
let tick = null;
function afterRender() {
  clearInterval(tick);
  const s = ui.state;
  if (!s || ui.screen !== 'room') return;
  if (s.phase === 'spin' && s.spinning) startSpinAnim();
  if (s.phase === 'review' && s.confirmAt) {
    tick = setInterval(() => {
      const el = document.getElementById('confirm-cd');
      if (el) el.textContent = Math.max(1, Math.ceil((s.confirmAt - now()) / 1000));
    }, 200);
  }
  if (s.phase === 'playing') {
    tick = setInterval(() => {
      const t = now();
      if (t < s.startAt) {
        const cd = document.getElementById('countdown');
        if (cd) cd.textContent = Math.ceil((s.startAt - t) / 1000);
        return;
      }
      if (document.getElementById('countdown')) {
        render(); // pasa de la cuenta regresiva a las respuestas
        document.getElementById('ans-0')?.focus();
        return;
      }
      const el = document.getElementById('timer');
      if (el && s.deadline) {
        el.textContent = fmtTime(s.deadline - t);
        el.classList.toggle('low', s.deadline - t < 10000);
      }
    }, 200);
  }
}

// mantiene viva la conexión en redes que cortan sockets inactivos
setInterval(() => send({ type: 'ping' }), 25000);

// inicio: si volvemos a una sala donde ya estábamos, reconecta solo
(() => {
  const sala = (new URLSearchParams(location.search).get('sala') || '').toUpperCase();
  if (sala && ui.name && localStorage.getItem('tf_pid_' + sala)) {
    fetch(`/api/rooms/${sala}`).then((r) => (r.ok ? connect(sala) : render())).catch(render);
  }
  render();
})();
