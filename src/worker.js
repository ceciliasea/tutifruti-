import { DurableObject } from 'cloudflare:workers';
import { norm, checkAnswer } from './validate.js';

const ALL_LETTERS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');
const VOTABLE = new Set(['ok', 'dudosa', 'libre']);
const CHECKS = ['diccionario', 'nombres', 'lugares', 'libre'];
const TIMERS = [0, 60, 90, 120, 180, 240];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_PLAYERS = 12;
const STOP_GRACE_MS = 1500; // para recibir las últimas respuestas tras "¡Basta!"
const COUNTDOWN_MS = 3000;
const CONFIRM_GRACE_MS = 3000; // cuando todos votaron, se confirma solo después de esto
const MAX_RESPINS = 2; // veces que se puede volver a girar por ronda // cuenta regresiva después de que sale la letra

export const DEFAULT_CONFIG = {
  categories: [
    { name: 'Nombre', check: 'nombres' },
    { name: 'Animal', check: 'diccionario' },
    { name: 'País o ciudad', check: 'lugares' },
    { name: 'Color', check: 'diccionario' },
    { name: 'Comida', check: 'diccionario' },
    { name: 'Profesión u oficio', check: 'diccionario' },
    { name: 'Marca', check: 'libre' },
    { name: 'Serie, película o programa de TV', check: 'libre' },
  ],
  excluded: ['K', 'Ñ', 'Q', 'W', 'X', 'Y', 'Z'],
  timer: 0,
  rounds: 5,
};

// Listas de verificación: se cargan una vez por isolate desde los assets estáticos.
const LIST_FILES = { diccionario: 'palabras.txt', nombres: 'nombres.txt', lugares: 'lugares.txt' };
const LISTS = {};
const listLoading = {};
async function loadList(env, kind) {
  if (LISTS[kind]) return LISTS[kind];
  listLoading[kind] ||= (async () => {
    const res = await env.ASSETS.fetch(`https://assets.local/data/${LIST_FILES[kind]}`);
    if (!res.ok) throw new Error(`No se pudo cargar ${LIST_FILES[kind]}`);
    LISTS[kind] = (await res.text()).split('\n');
    return LISTS[kind];
  })().catch((e) => {
    delete listLoading[kind];
    throw e;
  });
  return listLoading[kind];
}
const randomId = () => crypto.randomUUID();
/** entero al azar en [0, n), con el generador criptográfico (sin sesgo de módulo) */
function randInt(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

// ---------------------------------------------------------------------------
// Worker: API + archivos estáticos
// ---------------------------------------------------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      // Busca un código libre
      for (let i = 0; i < 10; i++) {
        let code = '';
        for (let j = 0; j < 4; j++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const r = await stub.fetch(`https://room/init?code=${code}`, { method: 'POST' });
        if (r.ok) return Response.json({ code });
      }
      return Response.json({ error: 'No se pudo crear la sala' }, { status: 500 });
    }

    const e = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})$/);
    if (e && request.method === 'GET') {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(e[1].toUpperCase()));
      return stub.fetch('https://room/exists');
    }

    const m = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})\/ws$/);
    if (m) {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se esperaba WebSocket', { status: 426 });
      const code = m[1].toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    if (url.pathname.startsWith('/api/')) return new Response('No encontrado', { status: 404 });
    return env.ASSETS.fetch(request);
  },
};

// ---------------------------------------------------------------------------
// Durable Object: una sala de juego
// ---------------------------------------------------------------------------

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sockets = new Map(); // ws -> playerId
    this.s = null;
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('state')) || null;
      if (this.s) for (const p of Object.values(this.s.players)) p.connected = false;
    });
  }

  save() {
    return this.ctx.storage.put('state', this.s);
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/init') {
      if (this.s) return new Response('ocupada', { status: 409 });
      this.s = {
        code: url.searchParams.get('code'),
        createdAt: Date.now(),
        hostId: null,
        players: {},
        order: [],
        config: structuredClone(DEFAULT_CONFIG),
        phase: 'lobby',
        round: 0,
        spinnerId: null,
        spinning: false,
        letter: null,
        usedLetters: [],
        startAt: 0,
        deadline: 0,
        stopAt: 0,
        stoppedBy: null,
        answers: {},
        checks: {},
        votes: {},
        roundScores: null,
        roundCategories: null,
      };
      await this.save();
      return new Response('ok');
    }

    if (url.pathname === '/exists') {
      return this.s ? Response.json({ ok: true, phase: this.s.phase }) : new Response('No existe', { status: 404 });
    }

    // WebSocket
    if (!this.s) return new Response('La sala no existe', { status: 404 });
    const name = (url.searchParams.get('name') || '').trim().slice(0, 20);
    let pid = url.searchParams.get('pid') || '';
    if (!name) return new Response('Falta el nombre', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    let player = this.s.players[pid];
    if (!player) {
      const count = Object.keys(this.s.players).length;
      if (count >= MAX_PLAYERS) {
        server.send(JSON.stringify({ type: 'error', fatal: true, message: 'La sala está llena.' }));
        server.close(4000, 'llena');
        return new Response(null, { status: 101, webSocket: client });
      }
      pid = randomId();
      player = { id: pid, name, score: 0, connected: true };
      this.s.players[pid] = player;
      this.s.order.push(pid);
    }
    player.name = name;
    player.connected = true;
    if (!this.s.hostId || !this.s.players[this.s.hostId]?.connected) this.s.hostId = pid;

    this.sockets.set(server, pid);
    server.addEventListener('message', (ev) => this.onMessage(server, ev.data).catch((e) => this.sendError(server, e.message)));
    const onClose = () => this.onClose(server);
    server.addEventListener('close', onClose);
    server.addEventListener('error', onClose);

    server.send(JSON.stringify({ type: 'welcome', pid, code: this.s.code }));
    if (this.s.phase === 'review') await this.updateAutoConfirm();
    await this.save();
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  onClose(ws) {
    const pid = this.sockets.get(ws);
    if (!pid) return;
    this.sockets.delete(ws);
    const stillConnected = [...this.sockets.values()].includes(pid);
    const p = this.s.players[pid];
    if (p && !stillConnected) {
      p.connected = false;
      if (this.s.hostId === pid) {
        const next = this.s.order.find((id) => this.s.players[id]?.connected);
        if (next) this.s.hostId = next;
      }
      (this.s.phase === 'review' ? this.updateAutoConfirm() : Promise.resolve()).then(() => {
        this.save();
        this.broadcast();
      });
    }
  }

  sendError(ws, message) {
    try {
      ws.send(JSON.stringify({ type: 'error', message }));
    } catch {}
  }

  // ----- vistas -----

  view(forPid) {
    const s = this.s;
    const showAll = ['review', 'results', 'final'].includes(s.phase);
    const players = s.order
      .map((id) => s.players[id])
      .filter(Boolean)
      .map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        connected: p.connected,
        filled: (s.answers[p.id] || []).filter((a) => norm(a)).length,
      }));
    return {
      type: 'state',
      now: Date.now(),
      me: forPid,
      code: s.code,
      hostId: s.hostId,
      players,
      config: s.config,
      phase: s.phase,
      round: s.round,
      spinnerId: s.spinnerId,
      spinning: s.spinning,
      respins: s.respins || 0,
      maxRespins: MAX_RESPINS,
      rejected: s.rejected || [],
      letter: s.letter,
      usedLetters: s.usedLetters,
      startAt: s.startAt,
      deadline: s.deadline,
      stopAt: s.stopAt,
      stoppedBy: s.stoppedBy,
      categories: s.roundCategories || s.config.categories,
      myAnswers: s.answers[forPid] || [],
      answers: showAll ? s.answers : null,
      checks: showAll ? s.checks : null,
      votes: showAll ? s.votes : null,
      roundScores: s.roundScores,
      validity: s.validity || null,
      confirmAt: s.confirmAt || 0,
      pendingVotes: s.phase === 'review' ? this.pendingVotes() : null,
    };
  }

  broadcast() {
    for (const [ws, pid] of this.sockets) {
      try {
        ws.send(JSON.stringify(this.view(pid)));
      } catch {}
    }
  }

  // ----- helpers de juego -----

  connectedIds() {
    return this.s.order.filter((id) => this.s.players[id]?.connected);
  }

  availableLetters() {
    const ex = new Set(this.s.config.excluded);
    return ALL_LETTERS.filter((l) => !ex.has(l) && !this.s.usedLetters.includes(l));
  }

  beginSpinPhase() {
    const s = this.s;
    s.round += 1;
    // turno rotativo según orden de llegada
    const ids = s.order.filter((id) => s.players[id]);
    s.spinnerId = ids[(s.round - 1) % ids.length];
    s.phase = 'spin';
    s.spinning = false;
    s.letter = null;
    s.respins = 0;
    s.rejected = [];
    s.answers = {};
    s.checks = {};
    s.votes = {};
    s.roundScores = null;
    s.validity = null;
    s.stoppedBy = null;
    s.roundCategories = structuredClone(s.config.categories);
  }

  async setAlarmAt(t) {
    if (t) await this.ctx.storage.setAlarm(t);
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const s = this.s;
    if (!s) return;
    const now = Date.now();
    if (s.phase === 'playing' && s.deadline && now >= s.deadline - 50) {
      await this.doStop(null);
    } else if (s.phase === 'stopping' && now >= s.stopAt - 50) {
      await this.goReview();
    } else if (s.phase === 'review' && s.confirmAt) {
      if (now >= s.confirmAt - 50) {
        this.confirmScores();
        await this.save();
        this.broadcast();
      } else await this.setAlarmAt(s.confirmAt);
    } else if (s.phase === 'playing' && s.deadline) {
      await this.setAlarmAt(s.deadline);
    } else if (s.phase === 'stopping') {
      await this.setAlarmAt(s.stopAt);
    }
  }

  async doStop(byPid) {
    const s = this.s;
    s.phase = 'stopping';
    s.stoppedBy = byPid;
    s.stopAt = Date.now() + STOP_GRACE_MS;
    await this.setAlarmAt(s.stopAt);
    await this.save();
    this.broadcast();
  }

  async goReview() {
    const s = this.s;
    if (s.phase !== 'stopping') return;
    const lists = {};
    const kinds = new Set(s.roundCategories.map((c) => c.check).filter((k) => LIST_FILES[k]));
    await Promise.all(
      [...kinds].map((k) =>
        loadList(this.env, k)
          .then((l) => (lists[k] = l))
          .catch((e) => console.error(e))
      )
    );
    s.checks = {};
    for (const id of Object.keys(s.players)) {
      const ans = s.answers[id] || [];
      s.checks[id] = s.roundCategories.map((c, i) => checkAnswer(ans[i], s.letter, c.check, lists));
    }
    s.votes = {};
    s.phase = 'review';
    s.confirmAt = 0;
    await this.updateAutoConfirm();
    await this.save();
    this.broadcast();
  }

  /** ¿la respuesta vale, contando votos? */
  isValid(pid, ci) {
    const s = this.s;
    const st = s.checks[pid]?.[ci];
    if (st === 'vacia' || st === 'mal' || !st) return false;
    const v = s.votes[`${pid}:${ci}`] || {};
    const voters = this.connectedIds().filter((id) => id !== pid && s.checks[id]);
    const others = Math.max(1, voters.length);
    let yes = 0;
    let no = 0;
    for (const [voter, val] of Object.entries(v)) {
      if (voter === pid) continue;
      if (val > 0) yes++;
      else if (val < 0) no++;
    }
    if (st === 'dudosa') return yes > no && yes * 2 >= others;
    return !(no > yes && no * 2 > others);
  }

  /** cuántos votos le faltan a cada jugador conectado */
  pendingVotes() {
    const s = this.s;
    const pending = {};
    for (const voter of this.connectedIds()) {
      let n = 0;
      for (const [target, sts] of Object.entries(s.checks)) {
        if (target === voter) continue;
        sts.forEach((st, ci) => {
          if (VOTABLE.has(st) && !s.votes[`${target}:${ci}`]?.[voter]) n++;
        });
      }
      pending[voter] = n;
    }
    return pending;
  }

  /** si todos votaron todo, programa la confirmación automática; si no, la cancela */
  async updateAutoConfirm() {
    const s = this.s;
    if (s.phase !== 'review') return;
    const done = Object.values(this.pendingVotes()).every((n) => n === 0);
    if (done) {
      s.confirmAt = Date.now() + CONFIRM_GRACE_MS;
      await this.setAlarmAt(s.confirmAt);
    } else if (s.confirmAt) {
      s.confirmAt = 0;
      await this.setAlarmAt(0);
    }
  }

  confirmScores() {
    const s = this.s;
    if (s.phase !== 'review') return;
    const scores = this.computeScores();
    for (const [id, arr] of Object.entries(scores)) {
      if (s.players[id]) s.players[id].score += arr.reduce((a, b) => a + b, 0);
    }
    s.roundScores = scores;
    s.validity = {};
    for (const id of Object.keys(scores)) s.validity[id] = s.roundCategories.map((_, ci) => this.isValid(id, ci));
    s.confirmAt = 0;
    const lastRound = s.config.rounds > 0 && s.round >= s.config.rounds;
    s.phase = lastRound || !this.availableLetters().length ? 'final' : 'results';
  }

  computeScores() {
    const s = this.s;
    const ids = Object.keys(s.checks);
    const scores = {};
    for (const id of ids) scores[id] = s.roundCategories.map(() => 0);
    s.roundCategories.forEach((_, ci) => {
      const valid = ids.filter((id) => this.isValid(id, ci));
      const counts = {};
      for (const id of valid) {
        const k = norm(s.answers[id][ci]);
        counts[k] = (counts[k] || 0) + 1;
      }
      for (const id of valid) {
        const k = norm(s.answers[id][ci]);
        scores[id][ci] = valid.length === 1 ? 20 : counts[k] === 1 ? 10 : 5;
      }
    });
    return scores;
  }

  // ----- mensajes -----

  async onMessage(ws, raw) {
    const pid = this.sockets.get(ws);
    if (!pid) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const s = this.s;
    const isHost = s.hostId === pid;
    const host = () => {
      if (!isHost) throw new Error('Solo quien organiza la sala puede hacer eso.');
    };

    switch (msg.type) {
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', now: Date.now() }));
        return;

      case 'config': {
        host();
        if (s.phase !== 'lobby' && s.phase !== 'results' && s.phase !== 'final') throw new Error('No se puede cambiar la configuración en medio de una ronda.');
        const c = msg.config || {};
        const cats = Array.isArray(c.categories) ? c.categories : s.config.categories;
        const categories = cats
          .slice(0, 12)
          .map((x) => ({
            name: String(x?.name || '').trim().slice(0, 40),
            check: CHECKS.includes(x?.check) ? x.check : 'libre',
          }))
          .filter((x) => x.name);
        if (!categories.length) throw new Error('Tiene que haber al menos una categoría.');
        const excluded = Array.isArray(c.excluded) ? c.excluded.filter((l) => ALL_LETTERS.includes(l)) : s.config.excluded;
        if (ALL_LETTERS.length - excluded.length < 1) throw new Error('Dejá al menos una letra disponible.');
        const timer = TIMERS.includes(Number(c.timer)) ? Number(c.timer) : s.config.timer;
        let rounds = Math.round(Number(c.rounds));
        if (!Number.isFinite(rounds) || rounds < 0) rounds = s.config.rounds;
        rounds = Math.min(rounds, 27);
        s.config = { categories, excluded: [...new Set(excluded)], timer, rounds };
        break;
      }

      case 'start': {
        host();
        if (s.phase !== 'lobby' && s.phase !== 'final') throw new Error('La partida ya empezó.');
        if (this.connectedIds().length < 2) throw new Error('Se necesitan al menos 2 jugadores conectados.');
        for (const p of Object.values(s.players)) p.score = 0;
        s.round = 0;
        s.usedLetters = [];
        // quita jugadores desconectados de partidas anteriores
        for (const id of [...s.order]) {
          if (!s.players[id].connected) {
            delete s.players[id];
            s.order = s.order.filter((x) => x !== id);
          }
        }
        this.beginSpinPhase();
        break;
      }

      case 'spin': {
        if (s.phase !== 'spin' || s.spinning) return;
        const canSpin = pid === s.spinnerId || (isHost && !s.players[s.spinnerId]?.connected);
        if (!canSpin) throw new Error('No es tu turno de girar.');
        s.spinning = true;
        break;
      }

      case 'stopSpin': {
        if (s.phase !== 'spin' || !s.spinning) return;
        const canSpin = pid === s.spinnerId || (isHost && !s.players[s.spinnerId]?.connected);
        if (!canSpin) return;
        const all = this.availableLetters();
        if (!all.length) {
          s.phase = 'final';
          break;
        }
        // las letras descartadas en esta ronda no vuelven a salir en el re-giro
        const pool = all.filter((l) => !(s.rejected || []).includes(l));
        const from = pool.length ? pool : all;
        s.letter = from[randInt(from.length)];
        s.spinning = false;
        s.phase = 'letter'; // quien giró decide: jugar con esta letra o volver a girar
        break;
      }

      case 'respin': {
        if (s.phase !== 'letter') return;
        const canSpin = pid === s.spinnerId || (isHost && !s.players[s.spinnerId]?.connected);
        if (!canSpin) return;
        if ((s.respins || 0) >= MAX_RESPINS) throw new Error('Ya no quedan re-giros en esta ronda.');
        const left = this.availableLetters().filter((l) => l !== s.letter && !(s.rejected || []).includes(l));
        if (!left.length) throw new Error('No quedan otras letras para girar.');
        s.rejected = [...(s.rejected || []), s.letter];
        s.respins = (s.respins || 0) + 1;
        s.letter = null;
        s.phase = 'spin';
        s.spinning = true; // arranca girando, solo falta pararla
        break;
      }

      case 'accept': {
        if (s.phase !== 'letter') return;
        const canSpin = pid === s.spinnerId || (isHost && !s.players[s.spinnerId]?.connected);
        if (!canSpin) return;
        s.usedLetters.push(s.letter);
        s.phase = 'playing';
        s.startAt = Date.now() + COUNTDOWN_MS;
        s.deadline = s.config.timer ? s.startAt + s.config.timer * 1000 : 0;
        await this.setAlarmAt(s.deadline);
        break;
      }

      case 'answers': {
        if (s.phase !== 'playing' && s.phase !== 'stopping') return;
        if (!Array.isArray(msg.answers)) return;
        const filledBefore = (s.answers[pid] || []).filter((a) => norm(a)).length;
        s.answers[pid] = s.roundCategories.map((_, i) => String(msg.answers[i] || '').slice(0, 60));
        const filledAfter = s.answers[pid].filter((a) => norm(a)).length;
        await this.save();
        // solo avisamos a los demás si cambió cuántas categorías completó
        if (s.phase === 'playing' && filledBefore !== filledAfter) this.broadcast();
        return;
      }

      case 'basta': {
        if (s.phase !== 'playing') return;
        if (Date.now() < s.startAt) return;
        if (Array.isArray(msg.answers)) s.answers[pid] = s.roundCategories.map((_, i) => String(msg.answers[i] || '').slice(0, 60));
        const filled = (s.answers[pid] || []).filter((a) => norm(a)).length;
        if (filled < s.roundCategories.length) throw new Error('Para cantar ¡Basta! tenés que completar todas las categorías.');
        await this.doStop(pid);
        return;
      }

      case 'vote': {
        if (s.phase !== 'review') return;
        const { target, ci, value } = msg;
        if (target === pid || !s.checks[target] || !(ci in s.checks[target])) return;
        if (!VOTABLE.has(s.checks[target][ci])) return;
        const key = `${target}:${ci}`;
        s.votes[key] = s.votes[key] || {};
        if (value === 1 || value === -1) s.votes[key][pid] = value;
        else delete s.votes[key][pid];
        await this.updateAutoConfirm();
        break;
      }

      case 'voteAll': {
        // 👍 a todo lo que este jugador todavía no votó
        if (s.phase !== 'review') return;
        for (const target of Object.keys(s.checks)) {
          if (target === pid) continue;
          s.checks[target].forEach((st, ci) => {
            if (!VOTABLE.has(st)) return;
            const key = `${target}:${ci}`;
            s.votes[key] = s.votes[key] || {};
            if (!s.votes[key][pid]) s.votes[key][pid] = 1;
          });
        }
        await this.updateAutoConfirm();
        break;
      }

      case 'next': {
        host();
        if (s.phase !== 'results') return;
        if (!this.availableLetters().length) {
          s.phase = 'final';
          break;
        }
        this.beginSpinPhase();
        break;
      }

      case 'end': {
        host();
        if (s.phase === 'lobby') return;
        await this.setAlarmAt(0);
        s.phase = 'final';
        break;
      }

      case 'lobby': {
        host();
        if (s.phase !== 'final') return;
        s.phase = 'lobby';
        s.round = 0;
        s.usedLetters = [];
        s.roundScores = null;
        for (const p of Object.values(s.players)) p.score = 0;
        break;
      }

      case 'rename': {
        const name = String(msg.name || '').trim().slice(0, 20);
        if (name) s.players[pid].name = name;
        break;
      }

      default:
        return;
    }
    await this.save();
    this.broadcast();
  }
}
