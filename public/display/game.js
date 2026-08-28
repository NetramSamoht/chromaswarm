// The game loop. Owns everything that is NOT the look: networking, input
// normalisation, audio, scoring, leader logic, hot swapping of visuals.
// See visuals/CONTRACT.md for what a visual gets and what it must return.

import { MSG } from '../shared/protocol.js';
import { AudioEngine } from './audio.js';
import { VISUALS, DEFAULT_VISUAL, loadVisual } from './visuals/index.js';

let canvas = document.getElementById('stage');
const hud = document.getElementById('hud');
const lobby = document.getElementById('lobby');
const lobbyUrl = document.getElementById('lobby-url');
const audioLabel = document.getElementById('audio-label');
const visualLabel = document.getElementById('visual-label');
const bars = document.getElementById('bars');

const SCORE_INTERVAL = 0.4;   // seconds between territory readings
const BURST_DECAY = 3.2;      // per second

const state = {
  dt: 0, time: 0, width: 0, height: 0,
  players: [],
  audio: { level: 0, bass: 0, mid: 0, high: 0, beat: 0, onset: false }
};

const byId = new Map();       // id -> player object (identity kept across roster updates)
let visual = null;
let visualCtx = null;
let scores = {};
let scoreTimer = 0;
let socket = null;

// ------------------------------------------------------------------ canvas
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = canvas.clientWidth;
  state.height = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(state.width * dpr));
  canvas.height = Math.max(1, Math.round(state.height * dpr));
  if (visual) visual.resize(state.width, state.height);
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ visuals
async function setVisual(id) {
  if (visual) { try { visual.dispose(); } catch (e) { console.warn(e); } visual = null; }

  // A fresh canvas per visual: you cannot get a 2d context from a canvas that
  // has handed out a webgl one, and vice versa.
  const fresh = canvas.cloneNode(false);
  canvas.replaceWith(fresh);
  fresh.id = 'stage';
  canvas = fresh;

  const v = await loadVisual(id);
  const el = canvas;
  visualCtx = { canvas: el, width: state.width, height: state.height };
  if (v.context === 'webgl2') {
    visualCtx.gl = el.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!visualCtx.gl) { alert('WebGL2 wird von diesem Browser nicht unterstützt.'); return; }
  } else {
    visualCtx.ctx2d = el.getContext('2d');
  }
  resize();
  visualCtx.width = state.width;
  visualCtx.height = state.height;
  await v.init(visualCtx);
  v.resize(state.width, state.height);
  visual = v;
  visualLabel.textContent = v.label;
  history.replaceState(null, '', `?v=${v.id}`);
}

// ------------------------------------------------------------------ network
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${proto}://${location.host}`);
  socket.onopen = () => socket.send(JSON.stringify({ t: MSG.HELLO_DISPLAY }));
  socket.onclose = () => setTimeout(connect, 1000);
  socket.onmessage = (ev) => {
    const m = JSON.parse(ev.data);

    if (m.t === MSG.ROSTER) {
      const seen = new Set();
      for (const p of m.players) {
        seen.add(p.id);
        const existing = byId.get(p.id);
        if (existing) Object.assign(existing, { hue: p.hue, symmetry: p.symmetry, name: p.name });
        else byId.set(p.id, { ...p, input: { x: 0.5, y: 0.5, spread: 0.5, spin: 0, burst: 0, color: 0, axes: 0.33, shape: 0, trigger: 0 } });
      }
      for (const id of [...byId.keys()]) if (!seen.has(id)) byId.delete(id);
      state.players = [...byId.values()];
      lobby.classList.toggle('hidden', state.players.length > 0);
      renderBars();
    }

    if (m.t === MSG.PLAYER_INPUT) {
      const p = byId.get(m.id);
      if (!p) return;
      p.input.x = m.input.x;
      p.input.y = m.input.y;
      p.input.spread = m.input.spread;
      p.input.spin = m.input.spin;
      p.input.color = m.input.color;
      p.input.axes = m.input.axes;
      p.input.shape = m.input.shape;
      p.input.trigger = m.input.trigger;
      // A tap arrives as burst=1; the loop is what decays it.
      if (m.input.burst > p.input.burst) p.input.burst = m.input.burst;
    }
  };
}

// ------------------------------------------------------------------ scoring
function pushScores() {
  if (!socket || socket.readyState !== 1) return;
  socket.send(JSON.stringify({ t: MSG.SCORES, scores }));
}

function renderBars() {
  bars.innerHTML = '';
  for (const p of state.players) {
    const el = document.createElement('div');
    el.className = 'bar';
    el.dataset.id = p.id;
    el.style.background = `hsl(${p.hue * 360}deg 90% 60%)`;
    el.style.flexGrow = '0.0001';
    bars.appendChild(el);
  }
}

function updateBars() {
  for (const el of bars.children) {
    const share = scores[el.dataset.id] || 0;
    el.style.flexGrow = String(Math.max(0.0001, share));
  }
}

// ------------------------------------------------------------------ loop
const audio = new AudioEngine();
let last = performance.now();

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  state.dt = dt;
  state.time += dt;
  state.audio = audio.sample(state.time);

  for (const p of state.players) {
    p.input.burst = Math.max(0, p.input.burst - BURST_DECAY * dt);
  }

  if (visual) {
    try { visual.frame(state); } catch (e) { console.error('[visual]', e); }
    scoreTimer += dt;
    if (scoreTimer >= SCORE_INTERVAL) {
      scoreTimer = 0;
      try { scores = visual.territory() || {}; } catch { scores = {}; }
      updateBars();
      pushScores();
    }
  }
}

// ------------------------------------------------------------------ chrome
document.getElementById('btn-mic').onclick = async () => {
  try { audioLabel.textContent = await audio.useMicrophone(); }
  catch (e) { audioLabel.textContent = 'Mikrofon abgelehnt'; }
};
document.getElementById('file').onchange = async (e) => {
  if (e.target.files[0]) audioLabel.textContent = await audio.useFile(e.target.files[0]);
};

const select = document.getElementById('visual-select');
for (const v of VISUALS) {
  const o = document.createElement('option');
  o.value = v.id; o.textContent = v.label;
  select.appendChild(o);
}
select.onchange = () => setVisual(select.value);

window.addEventListener('keydown', (e) => {
  if (e.key === 'h') hud.classList.toggle('hidden');
  if (e.key === 'f') document.documentElement.requestFullscreen?.();
  if (e.key === 'v') {
    const idx = VISUALS.findIndex(v => v.id === select.value);
    select.value = VISUALS[(idx + 1) % VISUALS.length].id;
    setVisual(select.value);
  }
});

lobbyUrl.textContent = `${location.protocol}//${location.host}/controller/`;

const wanted = new URLSearchParams(location.search).get('v') || DEFAULT_VISUAL;
select.value = VISUALS.some(v => v.id === wanted) ? wanted : DEFAULT_VISUAL;
await setVisual(select.value);
connect();
requestAnimationFrame(loop);
