// 🎉 Festejos: confeti, frutitas, corazones y una fanfarria corta.
const COLORS = ['#7a1f3d', '#a33a5c', '#f3a5bf', '#f8c7d7', '#ffffff', '#e8b04b', '#ffd86b', '#d6336c'];
const FRUITS = ['🍓', '🍒', '🍉', '🍑', '🍋', '🍇', '🍊', '🍍', '🥝', '💖', '✨', '🏆'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let canvas = null;
let ctx = null;
let parts = [];
let raf = 0;
let rainUntil = 0;
let dpr = 1;

function ensureCanvas() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '40' });
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  resize();
  addEventListener('resize', resize);
}

function resize() {
  if (!canvas) return;
  dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
}

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function particle(x, y, angle, speed, kind) {
  kind ||= Math.random() < 0.12 ? 'fruit' : Math.random() < 0.15 ? 'heart' : Math.random() < 0.5 ? 'rect' : 'circle';
  return {
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    rot: rand(0, Math.PI * 2),
    vr: rand(-0.25, 0.25),
    wob: rand(0, Math.PI * 2),
    vw: rand(0.05, 0.15),
    size: kind === 'fruit' ? rand(22, 34) : kind === 'heart' ? rand(10, 16) : rand(7, 12),
    color: pick(COLORS),
    emoji: pick(FRUITS),
    kind,
    life: 0,
    max: rand(220, 340),
  };
}

/** chorro de confeti desde (x, y) en dirección angle (radianes) */
export function cannon(x, y, angle, count = 90, spread = 0.55, power = 1) {
  ensureCanvas();
  if (reduced) count = Math.round(count / 4);
  for (let i = 0; i < count; i++) {
    parts.push(particle(x, y, angle + rand(-spread, spread), rand(9, 19) * power));
  }
  loop();
}

/** explosión redonda (por ejemplo, donde tocás la pantalla) */
export function burst(x = innerWidth / 2, y = innerHeight / 2, count = 70) {
  ensureCanvas();
  if (reduced) count = Math.round(count / 4);
  for (let i = 0; i < count; i++) parts.push(particle(x, y, rand(0, Math.PI * 2), rand(4, 13)));
  loop();
}

/** lluvia desde arriba durante ms milisegundos */
export function rain(ms = 4000) {
  if (reduced) return;
  ensureCanvas();
  rainUntil = Math.max(rainUntil, performance.now() + ms);
  loop();
}

function heart(c, s) {
  c.beginPath();
  c.moveTo(0, s * 0.3);
  c.bezierCurveTo(-s, -s * 0.4, -s * 0.5, -s, 0, -s * 0.45);
  c.bezierCurveTo(s * 0.5, -s, s, -s * 0.4, 0, s * 0.3);
  c.fill();
}

function loop() {
  if (raf) return;
  const step = () => {
    const now = performance.now();
    if (now < rainUntil) {
      for (let i = 0; i < 3; i++) {
        const p = particle(rand(0, innerWidth), -20, Math.PI / 2 + rand(-0.3, 0.3), rand(1, 3));
        p.max = 600;
        parts.push(p);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.life < p.max && p.y < innerHeight + 60);
    for (const p of parts) {
      p.life++;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + (p.kind === 'fruit' ? 0.32 : 0.22);
      if (p.vy > 6) p.vy = 6; // caída tipo papelito
      p.x += p.vx + Math.sin(p.wob) * 0.8;
      p.y += p.vy;
      p.rot += p.vr;
      p.wob += p.vw;
      const fade = p.life > p.max - 40 ? (p.max - p.life) / 40 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'fruit') {
        ctx.font = `${p.size}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.emoji, 0, 0);
      } else {
        ctx.fillStyle = p.color;
        ctx.scale(1, Math.cos(p.wob)); // efecto de papel que gira
        if (p.kind === 'rect') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        else if (p.kind === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 3, 0, Math.PI * 2);
          ctx.fill();
        } else heart(ctx, p.size);
      }
      ctx.restore();
    }
    if (parts.length || now < rainUntil) raf = requestAnimationFrame(step);
    else {
      raf = 0;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
    }
  };
  raf = requestAnimationFrame(step);
}

// ---------------------------------------------------------------------------
// Sonido: fanfarria corta con WebAudio (sin archivos)
// ---------------------------------------------------------------------------
let audio = null;
function note(freq, start, dur, type = 'triangle', vol = 0.12) {
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.001, start + dur);
  o.connect(g).connect(audio.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}

export function fanfare(big = true) {
  if (localStorage.getItem('tf_mute') === '1') return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + 0.05;
    if (big) {
      // ta-ta-ta-táaa
      [523.25, 523.25, 523.25].forEach((f, i) => note(f, t + i * 0.13, 0.12));
      note(698.46, t + 0.42, 0.25);
      note(659.25, t + 0.68, 0.12);
      note(698.46, t + 0.82, 0.12);
      [523.25, 659.25, 783.99, 1046.5].forEach((f) => note(f, t + 0.98, 1.1, 'triangle', 0.08));
    } else {
      [659.25, 783.99, 1046.5].forEach((f, i) => note(f, t + i * 0.09, 0.25, 'sine', 0.1));
    }
  } catch {}
}

/** el gran festejo del final */
export function celebrate({ winner = false } = {}) {
  const w = innerWidth;
  const h = innerHeight;
  cannon(0, h, -Math.PI / 3, 110, 0.45, 1.15);
  cannon(w, h, (-2 * Math.PI) / 3, 110, 0.45, 1.15);
  setTimeout(() => burst(w / 2, h * 0.3, 90), 450);
  setTimeout(() => {
    cannon(0, h * 0.7, -Math.PI / 4, 60, 0.5);
    cannon(w, h * 0.7, (-3 * Math.PI) / 4, 60, 0.5);
  }, 1100);
  rain(winner ? 6500 : 4500);
  fanfare(true);
  if (winner && navigator.vibrate) navigator.vibrate([80, 60, 80, 60, 200]);
}

/** festejo chiquito (por ejemplo, ganar una ronda) */
export function miniCelebrate() {
  cannon(innerWidth / 2, innerHeight, -Math.PI / 2, 70, 0.6, 1);
  fanfare(false);
}
