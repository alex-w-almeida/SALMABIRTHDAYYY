'use strict';
if (location.hash.startsWith('#dev-')) window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16); // solo pruebas
/* =========================================================
   For Salma 🦋 — juego retro → pastel → gatito → carta → final
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wait = ms => new Promise(r => setTimeout(r, ms));
const pick = a => a[Math.floor(Math.random() * a.length)];

function lerpColor(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
// recorre toda la paleta de Salma: rosa → rojo → amarillo → turquesa → azul → morado
const RAINBOW = ['#F49AC1', '#E85D6A', '#FFD84D', '#3FBFB4', '#5B9BE6', '#9B5DE5'];
function paletteAt(t) {
  const k = t * (RAINBOW.length - 1), i = Math.min(RAINBOW.length - 2, Math.floor(k));
  return lerpColor(RAINBOW[i], RAINBOW[i + 1], k - i);
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/* =========================================================
   Sonidos chiptune (sin archivos, WebAudio)
   ========================================================= */
let AC = null;
function unlockAudio() {
  try {
    // iPhone: que la música y los efectos suenen aunque el interruptor de silencio esté puesto
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state !== 'running') AC.resume(); // 'suspended' o 'interrupted' (iOS)
  } catch (e) { /* sin sonido */ }
}
// iOS pausa el audio al cambiar de app o recibir una llamada: se reactiva al volver o al tocar
document.addEventListener('pointerdown', () => { if (AC) unlockAudio(); }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && AC) unlockAudio(); });
function beep(f, dur = .08, { type = 'square', vol = .045, to = null, delay = 0 } = {}) {
  if (!AC) return;
  const t = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + .03);
}
const SFX = {
  start() { [523, 659, 784, 1047].forEach((f, i) => beep(f, .09, { delay: i * .08 })); },
  escape() { beep(988, .05); beep(1319, .08, { delay: .05 }); },
  caught() { [440, 370, 311, 262, 196].forEach((f, i) => beep(f, .15, { delay: i * .13 })); },
  warn() { for (let i = 0; i < 5; i++) beep(220, .12, { delay: i * .25, type: 'sawtooth', vol: .035 }); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => beep(f, .11, { delay: i * .1 })); },
  pop() { beep(620, .08, { type: 'triangle', vol: .09, to: 1100 }); },
  big() { [392, 523, 659, 784, 1047].forEach((f, i) => beep(f, .14, { delay: i * .07, type: 'triangle', vol: .09 })); },
  blow() { beep(420, .5, { type: 'sawtooth', vol: .02, to: 70 }); },
  meow() { beep(700, .12, { type: 'triangle', vol: .08, to: 950 }); beep(950, .2, { type: 'triangle', vol: .07, to: 600, delay: .12 }); },
};

/* =========================================================
   Música arcade del juego (chiptune original, suave, en bucle)
   ========================================================= */
const Music = (() => {
  const STEP = 60 / 150 / 2; // corcheas a 150 bpm
  // melodía: [nota MIDI, duración en corcheas] — 8 compases de 8 corcheas
  const MEL = [
    [76, 2], [79, 1], [81, 1], [79, 2], [76, 2],
    [72, 1], [76, 1], [79, 2], [81, 2], [79, 2],
    [77, 2], [81, 1], [84, 1], [81, 2], [77, 1], [79, 1],
    [79, 3], [74, 1], [79, 2], [83, 2],
    [84, 2], [83, 1], [81, 1], [79, 2], [76, 2],
    [81, 2], [79, 1], [76, 1], [72, 2], [76, 2],
    [77, 1], [81, 1], [84, 2], [83, 1], [81, 1], [79, 2],
    [72, 1], [76, 1], [79, 1], [84, 1], [84, 4],
  ];
  const LEN = 64;
  const lead = Array(LEN).fill(null);
  let s = 0; MEL.forEach(([n, l]) => { lead[s] = [n, l]; s += l; });
  const ROOTS = [48, 45, 41, 43, 48, 45, 41, 48]; // C Am F G C Am F(→G) C
  const root = st => (Math.floor(st / 8) === 6 && st % 8 >= 4) ? 43 : ROOTS[Math.floor(st / 8)];
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  let out = null, timer = null, step = 0, nextT = 0, on = false, noise = null;
  function tone(m, t, dur, type, vol) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(hz(m), t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008);
    g.gain.setValueAtTime(vol, t + dur * .6); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
  }
  function hat(t, vol) {
    if (!noise) {
      noise = AC.createBuffer(1, AC.sampleRate * .05, AC.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    src.buffer = noise; f.type = 'highpass'; f.frequency.value = 6500;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + .04);
    src.connect(f).connect(g).connect(out); src.start(t); src.stop(t + .05);
  }
  function sched() {
    if (nextT < AC.currentTime - .1) nextT = AC.currentTime + .05; // al volver a la app, no amontonar notas
    while (nextT < AC.currentTime + .15) {
      const st = step % LEN;
      if (lead[st]) tone(lead[st][0], nextT, lead[st][1] * STEP * .92, 'square', .03);
      tone(root(st) + (st % 2 ? 12 : 0), nextT, STEP * .8, 'triangle', .09);
      if (st % 2) hat(nextT, .018);
      nextT += STEP; step++;
    }
  }
  function start() {
    if (!AC || on) return;
    on = true;
    const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; // más suave
    out = AC.createGain(); out.gain.setValueAtTime(0, AC.currentTime);
    out.gain.linearRampToValueAtTime(1, AC.currentTime + .6);
    out.connect(lp).connect(AC.destination);
    step = 0; nextT = AC.currentTime + .08;
    sched(); timer = setInterval(sched, 25);
  }
  function stop(fade = .5) {
    if (!on) return;
    on = false; clearInterval(timer);
    const g = out; g.gain.cancelScheduledValues(AC.currentTime);
    g.gain.setValueAtTime(g.gain.value, AC.currentTime);
    g.gain.linearRampToValueAtTime(0, AC.currentTime + fade);
    setTimeout(() => g.disconnect(), fade * 1000 + 400);
  }
  return { start, stop };
})();

/* =========================================================
   Canción del pastel (salmasong1.mp3): suena después del
   juego y se apaga al abrir la carta
   ========================================================= */
const Song = (() => {
  const a = $('#song');
  const MAX = .85;
  let fadeT = null, wanted = false, unlocked = false;
  function fade(to, ms, done) {
    clearInterval(fadeT);
    const from = a.volume, t0 = performance.now();
    fadeT = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      try { a.volume = from + (to - from) * k; } catch (e) { /* iOS no deja cambiar el volumen */ }
      if (k >= 1) { clearInterval(fadeT); if (done) done(); }
    }, 40);
  }
  // en móviles hay que "desbloquear" el audio dentro de un toque
  function unlock() {
    if (unlocked) return; unlocked = true;
    a.muted = true;
    const p = a.play();
    if (p) p.then(() => { if (!wanted) { a.pause(); a.currentTime = 0; } a.muted = false; }).catch(() => { a.muted = false; unlocked = false; });
    else a.muted = false;
  }
  function play() {
    wanted = true; a.muted = false;
    try { a.currentTime = 0; a.volume = 0; } catch (e) { /* nada */ }
    const p = a.play(); if (p) p.catch(() => {});
    fade(MAX, 1500);
  }
  function ensure() { // si el navegador la bloqueó, que arranque al tocar el pastel
    if (wanted && a.paused) { a.muted = false; const p = a.play(); if (p) p.catch(() => {}); fade(MAX, 800); }
  }
  function stop(ms = 1400) {
    if (!wanted) return;
    wanted = false;
    fade(0, ms, () => { if (!wanted) a.pause(); });
  }
  return { play, stop, ensure, unlock };
})();

function showScene(id) { $$('.scene').forEach(s => s.classList.toggle('active', s.id === id)); }

/* =========================================================
   Transición: la pantalla se cierra con píxeles negros hacia
   el centro y luego se abre desde el centro
   ========================================================= */
const Pix = (() => {
  const cv = $('#pix'), c = cv.getContext('2d');
  let cells = [], cs = 20, busy = false;
  function setup() {
    const w = innerWidth, h = innerHeight;
    cv.width = w; cv.height = h;
    cs = Math.max(14, Math.ceil(Math.min(w, h) / 12));
    const cols = Math.ceil(w / cs) + 1, rows = Math.ceil(h / cs) + 1;
    const ox = (cols * cs - w) / 2, oy = (rows * cs - h) / 2;
    const mx = (cols - 1) / 2, my = (rows - 1) / 2;
    cells = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const d = Math.max(Math.abs(x - mx) / mx, Math.abs(y - my) / my);
      cells.push({ x: x * cs - ox, y: y * cs - oy, d: d * .86 + Math.random() * .14 });
    }
  }
  function paint(test) {
    c.clearRect(0, 0, cv.width, cv.height);
    c.fillStyle = '#07040C';
    for (const k of cells) if (test(k.d)) c.fillRect(k.x, k.y, cs + 1, cs + 1);
  }
  function run(ms, closing) {
    return new Promise(res => {
      const t0 = performance.now(); let last = -1;
      (function f(now) {
        const step = Math.floor((now - t0) / 60); // avanza "a saltos", como consola vieja
        const t = Math.min(1, (step * 60) / ms);
        if (step !== last) { last = step; paint(closing ? d => d >= 1 - t - .001 : d => d > t); }
        if (t < 1) requestAnimationFrame(f); else res();
      })(t0);
    });
  }
  async function go(mid) {
    if (busy) return; busy = true;
    setup(); cv.classList.add('on');
    await run(1000, true);
    await wait(350);
    await mid();
    await wait(250);
    await run(1000, false);
    cv.classList.remove('on'); c.clearRect(0, 0, cv.width, cv.height);
    busy = false;
  }
  return { go };
})();

/* =========================================================
   1. EL JUEGO
   ========================================================= */
const Game = (() => {
  const cv = $('#gc'), ctx = cv.getContext('2d');
  const hudCount = $('#count'), bar = $('#bar');
  const startEl = $('#g-start'), overEl = $('#g-over'), warnEl = $('#g-warn');
  const TOTAL = 21;

  let S = 3, W = 130, H = 280, NET_R = 11;
  let bgCanvas, netSpr, bflyFrames = [], flowerSpr = [], cloudSpr;
  let state = 'title'; // title · play · final · caught · over · won
  let bf, nets = [], giant = null, escaped = 0, spawned = 0, spawnT = 0, time = 0;
  let flowers = [], clouds = [], shake = 0, flash = 0, running = false, lastT = 0;
  let onWin = () => {};
  let god = false; // solo para pruebas (#dev-…)
  // 1ª partida: modo imposible (la pierde sí o sí) · 2ª en adelante: se puede ganar
  let tries = 0, hard = true, best = 0;

  /* ---------- marcador ---------- */
  (function buildHud() {
    const heart = ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'];
    $('#heart').innerHTML = heart.map((r, y) => [...r].map((ch, x) => ch === 'x'
      ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${(x === 1 && y === 1) ? '#FFC9D4' : '#E85D6A'}"/>` : '').join('')).join('');
    for (let i = 0; i < TOTAL; i++) {
      const s = document.createElement('i');
      s.style.setProperty('--c', paletteAt(i / (TOTAL - 1)));
      bar.appendChild(s);
    }
  })();
  function updateHud(bump) {
    hudCount.textContent = String(escaped).padStart(2, '0') + '/' + TOTAL;
    [...bar.children].forEach((c, i) => c.classList.toggle('on', i < escaped));
    if (bump) { hudCount.classList.remove('bump'); void hudCount.offsetWidth; hudCount.classList.add('bump'); }
  }

  /* ---------- sprites pixel ---------- */
  function px(c, x, y, col) { c.fillStyle = col; c.fillRect(x, y, 1, 1); }

  // mariposa morada (se genera pixel a pixel; f = qué tan abiertas están las alas)
  function makeButterfly(f) {
    const w = 19, h = 13, cxx = 9, cyy = 6;
    const COL = { P: '#9B5DE5', D: '#7B3FC4', m: '#F7A8D8', L: '#D7BDF7', k: '#3A1D5C', b: '#2A1640' };
    const g = Array.from({ length: h }, () => Array(w).fill(null));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.abs(x - cxx), dy = y - cyy;
      if (dx < 1) continue;
      const ux = (dx - .5) / f;
      const up = ((ux - 4) / 4) ** 2 + ((dy + 2.2) / 3.6) ** 2 <= 1;
      const lo = ((ux - 2.8) / 2.9) ** 2 + ((dy - 2.4) / 2.6) ** 2 <= 1;
      if (!up && !lo) continue;
      let col = 'P';
      if (up && ((ux - 4.7) / 1.6) ** 2 + ((dy + 2.6) / 1.4) ** 2 <= 1) col = 'm';
      else if (lo && !up && ((ux - 2.7) / 1.2) ** 2 + ((dy - 2.9) / 1.0) ** 2 <= 1) col = 'L';
      else if (ux < 1.7) col = 'D';
      g[y][x] = col;
    }
    // contorno
    const out = g.map(r => r.slice());
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (g[y][x]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => g[y + b] && g[y + b][x + a])) out[y][x] = 'k';
    }
    // cuerpo y antenas
    for (let dy = -3; dy <= 4; dy++) out[cyy + dy][cxx] = 'b';
    [[-1, -4], [1, -4], [-2, -5], [2, -5]].forEach(([a, b]) => { out[cyy + b][cxx + a] = 'b'; });
    const c = makeCanvas(w, h), x2 = c.getContext('2d');
    out.forEach((r, y) => r.forEach((ch, x) => { if (ch) px(x2, x, y, COL[ch]); }));
    return c;
  }

  // red para cazar mariposas (aro + malla + palo de madera)
  function makeNet(r) {
    const L = Math.round(r * 2.4), w = L + 2 * r + 4, h = 2 * r + 4 + Math.round(r * .5);
    const c = makeCanvas(w, h), x = c.getContext('2d');
    const cx = L + r + 2, cy = r + 2;
    const hy0 = cy + Math.round(r * .45);
    for (let i = 0; i <= L + 2; i++) {
      const y = Math.round(hy0 + (cy - hy0) * (i / (L + 2)));
      px(x, i, y - 1, '#4A2A12'); px(x, i, y, '#D9A066'); px(x, i, y + 1, '#A0662F'); px(x, i, y + 2, '#4A2A12');
    }
    for (let py = -r - 1; py <= r + 1; py++) for (let pxx = -r - 1; pxx <= r + 1; pxx++) {
      const d = Math.hypot(pxx, py);
      if (d <= r + .5 && d > r - 1.3) {
        px(x, cx + pxx, cy + py, d > r - .25 ? '#4A2A12' : (py < 0 ? '#F0C27F' : '#C98B4F'));
      } else if (d <= r - 1.3) {
        const m = (((pxx + py) % 3) + 3) % 3 === 0 || (((pxx - py) % 3) + 3) % 3 === 0;
        px(x, cx + pxx, cy + py, m ? 'rgba(255,255,255,.92)' : 'rgba(255,255,255,.16)');
      }
    }
    return { c, L, r, ox: cx, oy: cy };
  }

  // florecitas que caen (pixel)
  function makeFlowers() {
    const shapes = [
      ['.x.', 'xyx', '.x.'],
      ['x.x', '.y.', 'x.x'],
      ['..x..', '.xxx.', 'xxyxx', '.xxx.', '..x..'],
      ['.x.x.', 'xxxxx', '.xyx.', 'xxxxx', '.x.x.'],
    ];
    const cols = ['#F49AC1', '#B57EDC', '#FFFFFF', '#8EC5F0', '#F26D7D', '#FFE066'];
    const out = [];
    cols.forEach(col => {
      const set = shapes.map(sh => {
        const c = makeCanvas(sh[0].length, sh.length), x = c.getContext('2d');
        sh.forEach((r, y) => [...r].forEach((ch, xx) => {
          if (ch === 'x') px(x, xx, y, col);
          if (ch === 'y') px(x, xx, y, col === '#FFE066' ? '#FFFFFF' : '#FFE066');
        }));
        return c;
      });
      out.push(set);
    });
    return out;
  }

  function makeCloud() {
    const w = 34, h = 13, c = makeCanvas(w, h), x = c.getContext('2d');
    const blobs = [[9, 8, 6], [17, 6, 7], [25, 8, 6], [13, 9, 5], [21, 9, 5]];
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
      if (blobs.some(([bx, by, br]) => Math.hypot(xx - bx, (y - by) * 1.2) <= br) && y <= 11) {
        px(x, xx, y, y >= 9 ? '#E2F3FB' : '#FFFFFF');
      }
    }
    return c;
  }

  function makeBg() {
    const c = makeCanvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#BDE5F6'; x.fillRect(0, 0, W, H);
    const bands = [[.70, '#C8EAF8'], [.80, '#D3EFFA'], [.89, '#DFF4FB']];
    bands.forEach(([p, col]) => {
      const y0 = Math.round(H * p);
      x.fillStyle = col; x.fillRect(0, y0, W, H - y0);
      for (let xx = 0; xx < W; xx += 2) px(x, xx + (y0 % 2), y0 - 1, col); // borde tramado
    });
    return c;
  }

  /* ---------- tamaño ---------- */
  function resize() {
    const vw = Math.max(120, innerWidth || 375), vh = Math.max(120, innerHeight || 700);
    S = Math.max(2, Math.round(Math.min(vw, vh) / 120));
    W = Math.ceil(vw / S); H = Math.ceil(vh / S);
    cv.width = W; cv.height = H;
    cv.style.width = W * S + 'px'; cv.style.height = H * S + 'px';
    document.documentElement.style.setProperty('--px', S + 'px');
    NET_R = Math.max(8, Math.round(Math.min(W, H) * .085));
    netSpr = makeNet(NET_R);
    bgCanvas = makeBg();
    const n = Math.round((W * H) / 650);
    flowers = Array.from({ length: n }, () => newFlower(true));
    clouds = Array.from({ length: 4 }, (_, i) => ({ x: rand(-30, W), y: rand(H * .04, H * .6), v: rand(2, 5), i }));
    if (bf) { bf.x = clamp(bf.x, 4, W - 4); bf.y = clamp(bf.y, 4, H - 4); bf.tx = bf.x; bf.ty = bf.y; }
  }
  function newFlower(anywhere) {
    return {
      x: rand(0, W), y: anywhere ? rand(-10, H) : rand(-14, -4),
      v: rand(7, 16), sway: rand(2, 6), ph: rand(0, 6.28),
      col: Math.floor(rand(0, 6)), big: Math.random() < .3, spin: rand(.5, 1.1),
    };
  }

  /* ---------- partida ---------- */
  function startRun() {
    tries++; hard = tries === 1;
    state = 'play';
    escaped = 0; spawned = 0; spawnT = 1.1; nets = []; giant = null;
    bf = { x: W * .62, y: H * .55, tx: W * .62, ty: H * .55 };
    overEl.classList.remove('show'); startEl.classList.remove('show');
    warnEl.className = ''; warnEl.textContent = '';
    updateHud();
    Music.start();
  }

  function spawnNet(forceY) {
    const i = spawned++, d = Math.min(1, i / 19);
    let type = 'line';
    if (hard) {
      if (i >= 1) type = Math.random() < .5 ? 'aim' : 'wave';
      if (i === 13) type = 'hunt'; // red cazadora: la sigue y no falla
    } else {
      if (i >= 4) type = pick(['line', 'wave', 'aim']);
      if (i >= 12 && Math.random() < .2) type = 'aim';
    }
    const r = NET_R;
    let y0 = forceY != null ? forceY : (type === 'aim' ? bf.y : rand(r + 4, H - r - 4));
    y0 = clamp(y0, r + 3, H - r - 3);
    nets.push({
      x: -r - 3, y: y0, y0, r, type, t: 0,
      v: hard ? W * (.62 + .55 * d) + rand(-3, 3) : W * (.32 + .32 * d) + rand(-3, 3),
      A: hard ? rand(H * .15, H * .28) : rand(H * .07, H * .15), w: rand(1.5, 2.6) + d, ph: rand(0, 6.28),
      done: false, stop: false,
    });
    return y0;
  }

  function caught() {
    state = 'caught'; shake = .35; flash = .12;
    nets.forEach(n => { n.stop = true; });
    Music.stop(.3);
    SFX.caught();
    setTimeout(() => {
      best = Math.max(best, escaped);
      $('#over-count').innerHTML = 'NETS ' + String(escaped).padStart(2, '0') + '/' + TOTAL + '<br>BEST ' + String(best).padStart(2, '0') + '/' + TOTAL;
      overEl.classList.add('show'); state = 'over';
    }, 1000);
  }

  function startFinal() {
    state = 'final';
    warnEl.textContent = 'WARNING!! NET 21';
    warnEl.className = 'show';
    SFX.warn();
    giant = { x: -NET_R * 2, y: H * .5, R: NET_R, t: 0 };
  }

  function win() {
    state = 'won'; shake = .45; flash = .15;
    escaped = TOTAL; updateHud(true);
    Music.stop(.8);
    SFX.win();
    warnEl.innerHTML = '★ LEVEL 21 ★<br>HAPPY BIRTHDAY';
    warnEl.className = 'show win';
    setTimeout(() => onWin(), 2300);
  }

  /* ---------- actualizar ---------- */
  function update(dt) {
    time += dt;
    // fondo
    for (const f of flowers) {
      f.y += f.v * dt; f.ph += dt * 1.6;
      if (f.y > H + 6) Object.assign(f, newFlower(false));
    }
    for (const c of clouds) { c.x += c.v * dt; if (c.x > W + 4) { c.x = -40; c.y = rand(H * .04, H * .6); } }
    shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt);

    if (state === 'title') {
      bf = bf || { x: W / 2, y: H * .7 };
      bf.x = W / 2 + Math.sin(time * .9) * W * .22;
      bf.y = H * .78 + Math.sin(time * 1.9) * H * .04;
      return;
    }
    if (state === 'play' || state === 'final') {
      const k = Math.min(1, dt * 14);
      bf.x += (bf.tx - bf.x) * k; bf.y += (bf.ty - bf.y) * k;
    }
    // redes normales
    for (const n of nets) {
      if (n.stop) continue;
      n.t += dt; n.x += n.v * dt;
      if (n.type === 'wave') n.y = clamp(n.y0 + n.A * Math.sin(n.ph + n.t * n.w), n.r + 2, H - n.r - 2);
      if (n.type === 'hunt' && state === 'play') {
        n.v = Math.max(n.v, W * 1.1);
        n.y += (bf.y - n.y) * Math.min(1, dt * 9);
        if (bf.x - n.x < W * .3) n.y = bf.y; // ya no hay escapatoria
      }
      if (!n.done && n.x - n.r > W) {
        n.done = true;
        if (state === 'play') { escaped++; updateHud(true); SFX.escape(); }
      }
      if (state === 'play' && !god && Math.hypot(n.x - bf.x, n.y - bf.y) < n.r - 2.5) { caught(); break; }
      if (n.type === 'hunt' && state === 'play' && !god && n.x >= bf.x - 2 && n.x - n.v * dt <= bf.x + 2) { caught(); break; }
    }
    nets = nets.filter(n => n.x - netSpr.L - n.r < W + 4);

    if (state === 'play') {
      if (spawned < 20) {
        spawnT -= dt;
        if (spawnT <= 0) {
          const d = spawned / 19;
          const y = spawnNet();
          // a veces vienen dos juntas (muy seguido en la 1ª partida)
          const two = hard ? (spawned >= 3 && spawned !== 14 && Math.random() < .55) : (spawned >= 14 && Math.random() < .25);
          if (two && spawned < 20) {
            spawnNet(y > H / 2 ? rand(NET_R + 4, H * .35) : rand(H * .65, H - NET_R - 4));
          }
          spawnT = hard ? .8 - .35 * d + rand(-.08, .08) : 1.55 - .6 * d + rand(-.12, .12);
        }
      } else if (escaped >= 20 && nets.length === 0) {
        startFinal();
      }
    }

    // la red enorme (la 21): crece, persigue y no hay escapatoria
    if (state === 'final' && giant) {
      giant.t += dt;
      if (giant.t > 1.5) {
        if (warnEl.classList.contains('show') && giant.t < 1.6) warnEl.className = '';
        const t2 = giant.t - 1.5, p = Math.min(1, t2 / 2.4), e = p * p * (3 - 2 * p);
        giant.R = NET_R + (Math.max(W, H) * .95 - NET_R) * e;
        const k = Math.min(1, dt * (1.6 + 3.5 * p));
        giant.x += (bf.x - giant.x) * k; giant.y += (bf.y - giant.y) * k;
        if ((t2 > 1.1 && Math.hypot(giant.x - bf.x, giant.y - bf.y) < giant.R * .5) || t2 > 2.8) win();
      }
    }
  }

  /* ---------- dibujar ---------- */
  function drawNet(x, y, k = 1) {
    const s = netSpr;
    if (k === 1) ctx.drawImage(s.c, Math.round(x - s.ox), Math.round(y - s.oy));
    else ctx.drawImage(s.c, Math.round(x - s.ox * k), Math.round(y - s.oy * k), Math.round(s.c.width * k), Math.round(s.c.height * k));
  }
  function draw() {
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (shake > 0) ctx.translate(Math.round(rand(-2, 2)), Math.round(rand(-2, 2)));
    ctx.drawImage(bgCanvas, 0, 0);
    for (const c of clouds) ctx.drawImage(cloudSpr, Math.round(c.x), Math.round(c.y));
    for (const f of flowers) {
      const set = flowerSpr[f.col];
      const spr = f.big ? set[2 + (Math.floor(time * f.spin * 2 + f.ph) % 2)] : set[Math.floor(time * f.spin * 3 + f.ph) % 2];
      ctx.drawImage(spr, Math.round(f.x + Math.sin(f.ph) * f.sway), Math.round(f.y));
    }
    if (bf) {
      const slow = state === 'caught' || state === 'over' || state === 'won';
      const seq = [0, 1, 2, 1];
      const fr = bflyFrames[seq[Math.floor(time * (slow ? 5 : 12)) % 4]];
      const bob = slow ? 0 : Math.round(Math.sin(time * 6) * .8);
      ctx.drawImage(fr, Math.round(bf.x - 9), Math.round(bf.y - 6 + bob));
    }
    for (const n of nets) drawNet(n.x, n.y);
    if (giant) drawNet(giant.x, giant.y, giant.R / NET_R);
    if (flash > 0) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }

  function loop(now) {
    if (!running) return;
    const dt = clamp((now - lastT) / 1000 || 0, 0, .05); lastT = Math.max(lastT, now);
    update(dt); draw();
    requestAnimationFrame(loop);
  }
  function run() { if (running) return; running = true; lastT = performance.now(); requestAnimationFrame(loop); }
  function stop() { running = false; }

  /* ---------- controles ---------- */
  let drag = null;
  const playing = () => state === 'play' || state === 'final';
  cv.addEventListener('pointerdown', e => {
    if (!playing()) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, mouse: e.pointerType === 'mouse' };
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* nada */ }
    if (drag.mouse) { bf.tx = e.clientX / S; bf.ty = e.clientY / S; }
  });
  cv.addEventListener('pointermove', e => {
    if (!playing()) return;
    if (e.pointerType === 'mouse') { // con mouse: la mariposa sigue al cursor
      bf.tx = clamp(e.clientX / S, 4, W - 4); bf.ty = clamp(e.clientY / S, 4, H - 4); return;
    }
    if (!drag || drag.id !== e.pointerId) return; // con el dedo: arrastrar en cualquier parte
    bf.tx = clamp(bf.tx + (e.clientX - drag.x) / S * 1.3, 4, W - 4);
    bf.ty = clamp(bf.ty + (e.clientY - drag.y) / S * 1.3, 4, H - 4);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const endDrag = () => { drag = null; };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  addEventListener('keydown', e => {
    if (!playing()) return;
    const step = 7, m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (m) { e.preventDefault(); bf.tx = clamp(bf.tx + m[0], 4, W - 4); bf.ty = clamp(bf.ty + m[1], 4, H - 4); }
  });

  startEl.addEventListener('click', () => { unlockAudio(); Song.unlock(); SFX.start(); startRun(); });
  overEl.addEventListener('click', () => { if (state !== 'over') return; SFX.start(); startRun(); });

  function init(cb) {
    onWin = cb;
    bflyFrames = [1, .72, .42].map(makeButterfly);
    flowerSpr = makeFlowers();
    cloudSpr = makeCloud();
    resize();
    addEventListener('resize', resize);
    updateHud();
    run();
  }
  function toTitle() {
    state = 'title'; nets = []; giant = null; escaped = 0; bf = null; tries = 0; best = 0;
    warnEl.className = ''; overEl.classList.remove('show'); startEl.classList.add('show');
    updateHud(); run();
  }
  return { init, stop, toTitle, dev: { info: () => ({ state, tries, hard, spawned, escaped, nets: nets.length, time: +time.toFixed(2), spawnT: +spawnT.toFixed(2) }), god: v => { god = v; }, start: () => { unlockAudio(); startRun(); } } };
})();

/* =========================================================
   2. EL PASTEL (tema conejito) — velas de dos en dos
   ========================================================= */
const Cake = (() => {
  const box = $('#cake'), svg = $('#cake-svg'), hint = $('#cake-hint');
  const CX = 160;
  const BT = { top: 182, rx: 120, ry: 26, bot: 252 };   // piso de abajo
  const TT = { top: 116, rx: 58, ry: 14, bot: 182 };    // piso de arriba
  const RING = { rx: 95, ry: 21 };
  const COLORS = ['#F49AC1', '#5B9BE6', '#E85D6A', '#FFD84D', '#FFFFFF', '#2B2233', '#9B5DE5', '#FF8FA3', '#8EC5F0', '#F7B733'];
  let placed = 0, state = 'adding', pairs = [], order = [];

  function drip(t, n, maxL) {
    let d = `M${CX - t.rx},${t.top} A${t.rx},${t.ry} 0 0 0 ${CX + t.rx},${t.top}`;
    const drips = Array.from({ length: n }, (_, i) => ({ x: CX - t.rx + 12 + i * ((2 * t.rx - 24) / (n - 1)) + rand(-4, 4), l: rand(5, maxL) }));
    for (let x = CX + t.rx; x >= CX - t.rx; x -= 3) {
      const edge = t.top + t.ry * Math.sqrt(Math.max(0, 1 - ((x - CX) / t.rx) ** 2));
      let dd = 5;
      drips.forEach(dp => { dd += dp.l * Math.exp(-((x - dp.x) ** 2) / 20); });
      d += ` L${x.toFixed(1)},${(edge + dd).toFixed(1)}`;
    }
    return d + 'Z';
  }
  const body = (t, fill) => `<path d="M${CX - t.rx},${t.top} L${CX - t.rx},${t.bot} A${t.rx},${t.ry} 0 0 0 ${CX + t.rx},${t.bot} L${CX + t.rx},${t.top}Z" fill="${fill}"/>`;

  function bunny(x, y, s, rot) {
    return `<g transform="translate(${x},${y}) rotate(${rot}) scale(${s})">
      <ellipse cx="-4.5" cy="-13" rx="3.2" ry="8.5" fill="#fff" stroke="#D3E4EC"/>
      <ellipse cx="4.5" cy="-13" rx="3.2" ry="8.5" fill="#fff" stroke="#D3E4EC"/>
      <ellipse cx="-4.5" cy="-13" rx="1.4" ry="5.5" fill="#F7B8D3"/>
      <ellipse cx="4.5" cy="-13" rx="1.4" ry="5.5" fill="#F7B8D3"/>
      <circle r="9" fill="#fff" stroke="#D3E4EC"/>
      <circle cx="-3.2" cy="-1" r="1.3" fill="#3A2A3A"/><circle cx="3.2" cy="-1" r="1.3" fill="#3A2A3A"/>
      <circle cx="-5.5" cy="3" r="2" fill="#F7B8D3" opacity=".7"/><circle cx="5.5" cy="3" r="2" fill="#F7B8D3" opacity=".7"/>
      <path d="M-1.3,1.6 L1.3,1.6 L0,3Z" fill="#E87FA6"/>
      <path d="M0,3 q-1.5,2 -3,1 M0,3 q1.5,2 3,1" stroke="#C9A3B6" stroke-width=".8" fill="none"/>
    </g>`;
  }
  const carrot = (x, y, rot) => `<g transform="translate(${x},${y}) rotate(${rot})">
      <path d="M-3.2,0 L3.2,0 L0,13Z" fill="#F29A3A"/><path d="M-1.5,4 l2.5,0 M-1,8 l2,0" stroke="#D9772A" stroke-width=".9"/>
      <path d="M0,0 l-3,-5 M0,0 l0,-6 M0,0 l3,-5" stroke="#7FB069" stroke-width="1.6" stroke-linecap="round"/></g>`;
  const star = (x, y, s, d, col = '#FFE9A8') => `<g transform="translate(${x},${y}) scale(${s})"><path class="spk" style="--d:${d}s" d="M0,-6 C1,-1 1,-1 6,0 C1,1 1,1 0,6 C-1,1 -1,1 -6,0 C-1,-1 -1,-1 0,-6Z" fill="${col}"/></g>`;

  function candle(x, y, col, big = false) {
    const h = big ? 54 : 24, w = big ? 11 : 6, stripe = col === '#FFFFFF' ? '#E85D6A' : '#fff';
    const stripes = [];
    for (let s = 6; s < h; s += big ? 8 : 7) stripes.push(`M${-w / 2},${-s} l${w},-3`);
    const fs = big ? 1.7 : 1;
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><g class="candle${big ? ' big' : ''}" style="--fd:${(Math.random() * .4).toFixed(2)}s">
      <rect x="${-w / 2}" y="${-h}" width="${w}" height="${h}" rx="${big ? 3 : 2}" fill="${col}" ${col === '#FFFFFF' ? 'stroke="#EADCF7" stroke-width=".8"' : ''}/>
      <path d="${stripes.join(' ')}" stroke="${stripe}" stroke-width="${big ? 2.6 : 1.3}" opacity="${big ? .95 : .7}"/>
      <line x1="0" y1="${-h}" x2="0" y2="${-h - 4}" stroke="#4A3529" stroke-width="1.2"/>
      <g class="flame"><ellipse cy="${-h - 9 * fs}" rx="${3.2 * fs}" ry="${6 * fs}" fill="#F5B841"/><ellipse cy="${-h - 8 * fs}" rx="${1.5 * fs}" ry="${3.4 * fs}" fill="#FFF3C4"/></g>
      <path class="smoke" d="M0,${-h - 6} c-3,-4 3,-7 0,-11 c-3,-4 3,-7 0,-10"/>
    </g></g>`;
  }

  function build() {
    // 10 pares simétricos (izquierda/derecha) + la vela grande
    const P = [];
    [12, 26, 40, 54, 68, 82].forEach(a => P.push([a, 180 - a, 'front']));
    [[190, 350], [201, 339], [212, 328], [223, 317]].forEach(([a, b]) => P.push([a, b, 'back']));
    pairs = P.map((p, i) => ({ angles: [p[0], p[1]], side: p[2], col: COLORS[i % COLORS.length], id: i }));
    const pos = a => ({ x: CX + RING.rx * Math.cos(a * Math.PI / 180), y: BT.top + RING.ry * Math.sin(a * Math.PI / 180) });
    const list = side => pairs.filter(p => p.side === side)
      .flatMap(p => p.angles.map(a => ({ ...pos(a), col: p.col, id: p.id })))
      .sort((a, b) => a.y - b.y)
      .map(c => `<g data-pair="${c.id}">${candle(c.x, c.y, c.col)}</g>`).join('');

    const poms = (t, n, r, from, to) => Array.from({ length: n }, (_, i) => {
      const a = (from + (to - from) * (i / (n - 1))) * Math.PI / 180;
      return `<circle cx="${(CX + t.rx * Math.cos(a)).toFixed(1)}" cy="${(t.bot + t.ry * Math.sin(a)).toFixed(1)}" r="${r}" fill="url(#g-pom)"/>`;
    }).join('');

    svg.innerHTML = `
      <defs>
        <linearGradient id="g-bt" x1="0" x2="1"><stop offset="0" stop-color="#3DB5AB"/><stop offset=".45" stop-color="#7EDDD3"/><stop offset="1" stop-color="#35A89F"/></linearGradient>
        <linearGradient id="g-tt" x1="0" x2="1"><stop offset="0" stop-color="#6FD3C9"/><stop offset=".45" stop-color="#B5F0E9"/><stop offset="1" stop-color="#62C9BF"/></linearGradient>
        <radialGradient id="g-pom" cx=".35" cy=".35"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#D7EEF0"/></radialGradient>
      </defs>
      <ellipse class="cake-glow" cx="160" cy="120" rx="140" ry="90" fill="#FFE7A8" opacity=".55" style="filter:blur(20px)"/>
      ${star(30, 70, 1, 0)}${star(292, 96, .8, .8)}${star(48, 150, .6, 1.5)}${star(276, 168, .7, .4)}${star(250, 40, .6, 1.9, '#fff')}${star(74, 30, .7, 1.1, '#fff')}
      <ellipse cx="160" cy="284" rx="148" ry="21" fill="#4E8FD6"/>
      <ellipse cx="160" cy="280" rx="140" ry="17" fill="#D4E9FB"/>
      ${body(BT, 'url(#g-bt)')}
      <text x="160" y="250" text-anchor="middle" font-family="Caveat, cursive" font-weight="700" font-size="29" fill="#E04A62" stroke="#fff" stroke-width="3.5" paint-order="stroke" stroke-linejoin="round">Happy Birthday</text>
      ${bunny(64, 244, .95, -8)}${bunny(256, 244, .95, 8)}
      ${carrot(88, 258, 20)}${carrot(232, 258, -20)}
      ${poms(BT, 15, 6, 6, 174)}
      <path d="${drip(BT, 11, 15)}" fill="#F49AC1"/>
      <ellipse cx="${CX}" cy="${BT.top}" rx="${BT.rx}" ry="${BT.ry}" fill="#FBC6DC"/>
      <g id="back-c">${list('back')}</g>
      <g transform="translate(136,124) rotate(-14)"><g class="ear">
        <path d="M-9,0 C-12,-40 -8,-70 0,-72 C8,-70 12,-40 9,0Z" fill="#fff" stroke="#D3E4EC" stroke-width="1.2"/>
        <path d="M-4.5,-6 C-6,-36 -4,-60 0,-62 C4,-60 6,-36 4.5,-6Z" fill="#F7B8D3"/></g></g>
      <g transform="translate(184,124) rotate(12)"><g class="ear r">
        <path d="M-9,0 C-11,-25 -9,-44 -3,-48 L6,-46 C10,-38 11,-20 9,0Z" fill="#fff" stroke="#D3E4EC" stroke-width="1.2"/>
        <path d="M-4.5,-5 C-5.5,-24 -4,-38 -1,-42 L3.5,-41 C6,-32 6,-18 4.5,-5Z" fill="#F7B8D3"/>
        <path d="M-3,-48 C4,-58 17,-58 23,-45 C15,-43 9,-44 6,-46Z" fill="#fff" stroke="#D3E4EC" stroke-width="1.2"/></g></g>
      ${body(TT, 'url(#g-tt)')}
      <ellipse cx="160" cy="166" rx="21" ry="14" fill="#fff" stroke="#FFD84D" stroke-width="2"/>
      <text x="160" y="173" text-anchor="middle" font-family="'Bodoni Moda', Didot, serif" font-weight="700" font-size="19" fill="#2B2233">21</text>
      ${star(132, 160, .45, .3, '#FFD84D')}${star(188, 160, .45, 1.2, '#E85D6A')}
      ${poms(TT, 8, 4.5, 12, 168)}
      <path d="${drip(TT, 7, 10)}" fill="#FFFFFF"/>
      <ellipse cx="${CX}" cy="${TT.top}" rx="${TT.rx}" ry="${TT.ry}" fill="#FFF8EC"/>
      <g id="front-c">${list('front')}</g>
      <g id="big-c">${candle(CX, TT.top + 3, '#E85D6A', true)}</g>
      <g id="fx"></g>`;
    order = pairs.map(p => p.id).sort(() => Math.random() - .5);
  }

  const setHint = html => { hint.innerHTML = html; };
  function burst(x, y) {
    const fx = $('#fx', svg);
    fx.insertAdjacentHTML('beforeend', `<g transform="translate(${x},${y})"><g class="burst">
      ${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<circle cx="${(Math.cos(a) * 14).toFixed(1)}" cy="${(Math.sin(a) * 14).toFixed(1)}" r="2.2" fill="${COLORS[i % 5]}"/>`; }).join('')}
    </g></g>`);
  }

  function tap() {
    if (state === 'adding') {
      if (placed < 20) {
        const id = order[placed / 2];
        $$(`[data-pair="${id}"] .candle`, svg).forEach((el, j) => setTimeout(() => el.classList.add('in'), j * 90));
        placed += 2; SFX.pop();
        setHint(placed < 20 ? `tap the cake to add candles, two by two · <b>${placed}</b> / 21`
          : `and now the big one… ✨ tap again · <b>20</b> / 21`);
      } else {
        placed = 21; state = 'wait';
        $('#big-c .candle', svg).classList.add('in');
        SFX.big(); burst(CX, TT.top - 40);
        setHint('<b>21</b> / 21 ✨');
        setTimeout(() => {
          box.classList.add('lit'); state = 'lit';
          setHint('all 21 are lit ✨<br>make a wish… then tap to blow them out');
        }, 800);
      }
    } else if (state === 'lit') {
      state = 'done';
      box.classList.add('blown'); SFX.blow();
      confetti();
      setHint('<span lang="ar" dir="rtl">الله يحقق ليك كاع الأماني ديالك 💜</span>');
      setTimeout(() => Cat.show(), 1800);
    }
  }
  box.addEventListener('click', () => { unlockAudio(); Song.ensure(); tap(); });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });

  function confetti() {
    const c = $('#confetti');
    const cols = ['#9B5DE5', '#F49AC1', '#5B9BE6', '#E85D6A', '#FFD84D', '#FFFFFF', '#2B2233', '#3FBFB4'];
    for (let i = 0; i < 70; i++) {
      const el = document.createElement('i');
      el.style.cssText = `--x:${rand(0, 100)}vw;--s:${rand(5, 10)}px;--c:${pick(cols)};--r:${Math.random() < .5 ? '50%' : '2px'};--t:${rand(2.4, 4.2)}s;--d:${rand(0, .8)}s;--dx:${rand(-20, 20)}vw`;
      c.appendChild(el);
    }
    setTimeout(() => { c.innerHTML = ''; }, 5500);
  }

  function reset() {
    placed = 0; state = 'adding';
    box.classList.remove('lit', 'blown');
    build();
    setHint('tap the cake to add candles, two by two · <b>0</b> / 21');
  }
  return { reset };
})();

/* lluvia suave y mariposas en el fondo del pastel */
(function cakeBackground() {
  const rain = $('#rain');
  for (let i = 0; i < 45; i++) {
    const el = document.createElement('i');
    el.style.cssText = `--x:${rand(0, 110)}vw;--h:${rand(6, 14)}vh;--t:${rand(1.1, 2.2)}s;--d:${rand(-2.5, 0)}s;--o:${rand(.3, .8)}`;
    rain.appendChild(el);
  }
  const fl = $('#flutter');
  const bfSvg = c => `<svg viewBox="0 0 40 32">
    <g class="wl"><path d="M19,15 C12,2 2,0 2,9 C2,16 10,17 19,16Z" fill="${c}"/><path d="M19,17 C10,18 5,26 10,29 C15,31 18,24 19,18Z" fill="${c}" opacity=".85"/></g>
    <g class="wr"><path d="M21,15 C28,2 38,0 38,9 C38,16 30,17 21,16Z" fill="${c}"/><path d="M21,17 C30,18 35,26 30,29 C25,31 22,24 21,18Z" fill="${c}" opacity=".85"/></g>
    <rect x="19" y="10" width="2" height="14" rx="1" fill="#3A1D5C"/></svg>`;
  [['8vw', '18vh', '34px', '#9B5DE5', '9s'], ['80vw', '30vh', '28px', '#F49AC1', '11s'], ['70vw', '78vh', '30px', '#5B9BE6', '10s'], ['12vw', '70vh', '24px', '#FFD84D', '12s'], ['45vw', '8vh', '22px', '#E85D6A', '13s']]
    .forEach(([x, y, s, c, t]) => {
      const d = document.createElement('div');
      d.className = 'bfly';
      d.style.cssText = `--x:${x};--y:${y};--s:${s};--t:${t}`;
      d.innerHTML = bfSvg(c);
      fl.appendChild(d);
    });
})();

/* =========================================================
   GATITO PIXEL naranja con la carta en la boca
   ========================================================= */
const Cat = (() => {
  const btn = $('#cat'), cv = $('#cat-c'), c = cv.getContext('2d');
  const GW = 22, GH = 19, OX = 5, OY = 2;
  cv.width = GW; cv.height = GH;
  const COL = { o: '#F2963A', O: '#FFC27A', d: '#C8641E', w: '#FFF4E6', p: '#F7A6BE', e: '#2B1A10', L: '#FFF6E0', l: '#C9A27A', r: '#D2465A', k: '#3B2213' };
  const BODY = [
    '.o........o.',
    '.oo......oo.',
    '.opo....opo.',
    '.ooodoodooo.',
    '.ooooddoooo.',
    '.ooeooooeoo.',
    '.OOeooooeOO.',
    '.OOooppooOO.',
    '.OOwwwwwwOO.',
    '..wwwwwwww..',
    '..oowwwwoo..',
    '.ooowwwwooo.',
    '.ooowwwwooo.',
    '.oodwwwwdoo.',
    '.owwoooowwo.',
  ];
  const TAIL = [
    [[11, 14], [12, 14], [13, 13], [13, 12, 'd'], [14, 11], [14, 10], [13, 9]],
    [[11, 14], [12, 14], [13, 13], [14, 12, 'd'], [15, 11], [15, 10], [15, 9]],
  ];
  const LETTER = ['LLLLLLL', 'lLLLLLl', 'LllrllL', 'LLLLLLL'];

  function render({ tail = 0, blink = false, bob = 0 } = {}) {
    const g = Array.from({ length: GH }, () => Array(GW).fill(null));
    const set = (x, y, ch) => { x += OX; y += OY - bob; if (x >= 0 && y >= 0 && x < GW && y < GH) g[y][x] = ch; };
    BODY.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') set(x, y, ch); }));
    TAIL[tail].forEach(([x, y, ch = 'o']) => set(x, y, ch));
    if (blink) { set(3, 5, 'o'); set(8, 5, 'o'); }
    LETTER.forEach((r, y) => [...r].forEach((ch, x) => set(x - 3, y + 8, ch)));
    const out = g.map(r => r.slice());
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      if (g[y][x]) continue;
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => g[y + b] && g[y + b][x + a])) out[y][x] = 'k';
    }
    c.clearRect(0, 0, GW, GH);
    out.forEach((r, y) => r.forEach((ch, x) => { if (ch) { c.fillStyle = COL[ch]; c.fillRect(x, y, 1, 1); } }));
  }

  let timer = null, tick = 0, walking = false;
  function animate() {
    clearInterval(timer);
    timer = setInterval(() => {
      tick++;
      render({ tail: Math.floor(tick / 3) % 2, blink: tick % 22 === 0, bob: walking ? tick % 2 : 0 });
    }, 140);
  }
  function show() {
    walking = true; render();
    btn.classList.add('show'); animate();
    SFX.meow();
    setTimeout(() => { walking = false; }, 1500);
    setTimeout(() => btn.scrollIntoView({ behavior: 'smooth', block: 'end' }), 300);
  }
  function reset() { btn.classList.remove('show'); clearInterval(timer); }
  btn.addEventListener('click', () => { if (btn.classList.contains('show')) { SFX.meow(); Letter.open(); } });
  render();
  return { show, reset };
})();

/* =========================================================
   SOBRE Y CARTA
   ========================================================= */
const Letter = (() => {
  const stage = $('#env-stage'), env = $('#envelope'), overlay = $('#letter-overlay'), paper = $('#paper');
  let busy = false;
  async function open() {
    if (busy) return; busy = true;
    Song.stop();
    stage.classList.add('show');
    await wait(750);
    env.classList.add('open');
    await wait(1300);
    overlay.scrollTop = 0;
    paper.classList.remove('fold');
    overlay.classList.add('show'); overlay.setAttribute('aria-hidden', 'false');
    await wait(400);
    stage.classList.remove('show'); env.classList.remove('open');
    busy = false;
  }
  async function close() {
    if (busy) return; busy = true;
    paper.classList.add('fold');
    await wait(750);
    overlay.classList.remove('show'); overlay.setAttribute('aria-hidden', 'true');
    Final.show();
    busy = false;
  }
  $('#fold-btn').addEventListener('click', close);
  return { open };
})();

/* =========================================================
   FINAL + PLAY AGAIN
   ========================================================= */
const Final = (() => {
  const el = $('#final'), fx = $('#final-fx');
  const cols = ['#9B5DE5', '#F49AC1', '#8EC5F0', '#E85D6A', '#FFE066', '#FFFFFF'];
  const flower = c => `<svg viewBox="-10 -10 20 20"><g fill="${c}">${[0, 72, 144, 216, 288].map(a => `<ellipse cy="-5" rx="3.4" ry="5" transform="rotate(${a})"/>`).join('')}</g><circle r="2.6" fill="#FFE9A8"/></svg>`;
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('span');
    s.style.cssText = `--x:${rand(0, 100)}vw;--s:${rand(10, 22)}px;--o:${rand(.45, .9)};--t:${rand(9, 16)}s;--d:${rand(-16, 0)}s;--dx:${rand(-40, 40)}px`;
    s.innerHTML = flower(pick(cols));
    fx.appendChild(s);
  }
  function show() {
    showScene('final');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  }
  $('#again').addEventListener('click', () => {
    unlockAudio(); SFX.start();
    Pix.go(async () => {
      el.classList.remove('in');
      Song.stop(300);
      Cake.reset(); Cat.reset();
      showScene('game');
      Game.toTitle();
    });
  });
  return { show };
})();

/* =========================================================
   ARRANQUE
   ========================================================= */
Cake.reset();
Game.init(() => {
  Pix.go(async () => {
    Game.stop();
    Cake.reset();
    showScene('cake-scene');
    $('#cake-scene').scrollTop = 0;
    Song.play();
  });
});

/* ---- pruebas: abre la página con #dev-game, #dev-cake, #dev-letter o #dev-final ---- */
(function dev() {
  const h = location.hash;
  if (!h.startsWith('#dev-')) return;
  if (h === '#dev-game') { Game.dev.god(true); Game.dev.start(); }
  setInterval(() => { document.title = JSON.stringify(Game.dev.info()); }, 500);
  if (h === '#dev-over') { Game.dev.start(); }
  if (h.startsWith('#dev-cake') || h === '#dev-letter' || h === '#dev-final') {
    Game.stop(); showScene('cake-scene'); Song.play();
    const taps = h === '#dev-cake' ? 0 : h === '#dev-cake-half' ? 5 : 11;
    for (let i = 0; i < taps; i++) setTimeout(() => $('#cake').click(), 300 + i * 150);
    if (taps === 11 && h !== '#dev-cake-lit') setTimeout(() => $('#cake').click(), 3600);
  }
  if (h === '#dev-letter') setTimeout(() => Letter.open(), 6000);
  if (h === '#dev-final') setTimeout(() => Final.show(), 4000);
})();
