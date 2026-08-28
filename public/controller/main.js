// Phone controller. Turns raw touches into the normalised input the protocol
// defines. Deliberately dumb: no game rules live here.

import {
  MSG, COLOR_PALETTE, AXES_MIN, AXES_MAX, nearestPaletteIndex, BRUSH_SHAPES, TRIGGER_BANDS
} from '../shared/protocol.js';

const joinView = document.getElementById('join');
const pad = document.getElementById('pad');
const ring = document.getElementById('ring');
const nameInput = document.getElementById('name');
const status = document.getElementById('status');
const nameOut = document.getElementById('name-out');
const standing = document.getElementById('standing');
const controls = document.getElementById('controls');
const paletteEl = document.getElementById('palette');
const axesValueEl = document.getElementById('axes-value');
const shapesEl = document.getElementById('shapes');
const triggersEl = document.getElementById('triggers');

const SEND_HZ = 30;
const TAP_MS = 220;
const TAP_SLOP = 14; // px

const input = { x: 0.5, y: 0.5, spread: 0.5, spin: 0, burst: 0, color: 0, axes: 0.33, shape: 0, trigger: 0 };
let socket = null, me = null, dirty = true;

// ------------------------------------------------------------------ paint controls
// Colour, axes, shape and trigger are relevant only to the kaleidoscope
// visual, but the controller doesn't (and shouldn't) know which visual is
// live on the beamer — it just always offers the full gesture vocabulary and
// lets the display's active visual pick what it needs from FrameState, same
// as spread/spin/burst.
const swatches = COLOR_PALETTE.map((hue, i) => {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.style.background = `hsl(${Math.round(hue * 360)}deg 90% 55%)`;
  b.setAttribute('aria-label', `Farbe ${i + 1}`);
  b.onclick = () => selectColor(i);
  paletteEl.appendChild(b);
  return b;
});

function selectColor(i) {
  input.color = i / (COLOR_PALETTE.length - 1);
  dirty = true;
  for (const s of swatches) s.classList.toggle('active', s === swatches[i]);
}
selectColor(0);

let axesCount = 6;
function setAxes(n) {
  axesCount = Math.max(AXES_MIN, Math.min(AXES_MAX, n));
  input.axes = (axesCount - AXES_MIN) / (AXES_MAX - AXES_MIN);
  axesValueEl.textContent = `${axesCount}-fach`;
  dirty = true;
}
document.getElementById('axes-minus').onclick = () => setAxes(axesCount - 1);
document.getElementById('axes-plus').onclick = () => setAxes(axesCount + 1);
setAxes(6);

function pillGroup(container, options, onSelect) {
  const buttons = options.map((opt, i) => {
    const b = document.createElement('button');
    b.className = 'pill';
    b.textContent = opt.label;
    b.onclick = () => { onSelect(i); for (const x of buttons) x.classList.toggle('active', x === b); };
    container.appendChild(b);
    return b;
  });
  buttons[0].classList.add('active');
  return buttons;
}

pillGroup(shapesEl, BRUSH_SHAPES, (i) => { input.shape = i / (BRUSH_SHAPES.length - 1); dirty = true; });
pillGroup(triggersEl, TRIGGER_BANDS, (i) => { input.trigger = i / (TRIGGER_BANDS.length - 1); dirty = true; });

nameInput.value = localStorage.getItem('chromaswarm.name') || '';

document.getElementById('go').onclick = () => {
  const name = nameInput.value.trim() || 'Spieler';
  localStorage.setItem('chromaswarm.name', name);
  connect(name);
};
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('go').click(); });

function connect(name) {
  status.textContent = 'verbinde…';
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${proto}://${location.host}`);
  socket.onopen = () => socket.send(JSON.stringify({ t: MSG.JOIN, name }));
  socket.onclose = () => { status.textContent = 'Verbindung weg — neu laden'; pad.classList.remove('on'); joinView.classList.remove('hidden'); };
  socket.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === MSG.WELCOME) {
      me = m;
      document.documentElement.style.setProperty('--hue', String(Math.round(m.hue * 360)));
      nameOut.textContent = m.name;
      joinView.classList.add('hidden');
      pad.classList.add('on');
      controls.classList.add('on');
      // Default to the palette swatch nearest this player's assigned hue, so
      // players don't accidentally all start parked on the same colour.
      selectColor(nearestPaletteIndex(m.hue));
      navigator.wakeLock?.request('screen').catch(() => {});
      render();
    }
    if (m.t === MSG.STANDING) {
      standing.querySelector('b').textContent = `${Math.round(m.share * 100)}%`;
      standing.querySelector('span').textContent = m.leading ? 'in Führung' : `Platz ${m.rank}/${m.of}`;
      standing.classList.toggle('lead', m.leading);
      if (m.leading) navigator.vibrate?.(12);
    }
  };
}

// ------------------------------------------------------------------ gestures
const touches = new Map();
let gestureStart = null;   // { dist, angle, spread, spin }
let downAt = 0, downX = 0, downY = 0, moved = false;

const rect = () => pad.getBoundingClientRect();

function setFromTouch(t) {
  const r = rect();
  input.x = clamp01((t.clientX - r.left) / r.width);
  input.y = clamp01((t.clientY - r.top) / r.height);
  dirty = true;
}

pad.addEventListener('pointerdown', (e) => {
  pad.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, e);
  if (touches.size === 1) {
    downAt = performance.now(); downX = e.clientX; downY = e.clientY; moved = false;
    setFromTouch(e);
  } else if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    gestureStart = {
      dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      angle: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX),
      spread: input.spread, spin: input.spin
    };
  }
  render();
});

pad.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, e);

  if (touches.size === 1) {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > TAP_SLOP) moved = true;
    setFromTouch(e);
  } else if (touches.size >= 2 && gestureStart) {
    const [a, b] = [...touches.values()];
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const angle = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
    const r = rect();
    // Pinch across ~half the screen covers the full spread range.
    input.spread = clamp01(gestureStart.spread + (dist - gestureStart.dist) / (r.width * 0.55));
    let d = angle - gestureStart.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    input.spin = Math.max(-1, Math.min(1, gestureStart.spin + d / (Math.PI * 0.8)));
    moved = true;
    dirty = true;
  }
  render();
});

function up(e) {
  if (!touches.has(e.pointerId)) return;
  touches.delete(e.pointerId);
  if (touches.size < 2) gestureStart = null;
  if (touches.size === 0) {
    const quick = performance.now() - downAt < TAP_MS;
    if (quick && !moved) {
      input.burst = 1;              // one-shot; the display decays it
      dirty = true;
      navigator.vibrate?.(8);
      ring.animate(
        [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
         { transform: 'translate(-50%,-50%) scale(2.2)', opacity: 0 }],
        { duration: 420, easing: 'ease-out' }
      );
    }
    // Spin is a gesture, not a state: it relaxes when you let go.
    relaxSpin();
  }
  render();
}
pad.addEventListener('pointerup', up);
pad.addEventListener('pointercancel', up);

let relaxTimer = null;
function relaxSpin() {
  clearInterval(relaxTimer);
  relaxTimer = setInterval(() => {
    input.spin *= 0.88;
    dirty = true;
    if (Math.abs(input.spin) < 0.01) { input.spin = 0; clearInterval(relaxTimer); }
  }, 60);
}

// ------------------------------------------------------------------ output
function render() {
  const r = rect();
  pad.style.setProperty('--px', `${input.x * 100}%`);
  pad.style.setProperty('--py', `${input.y * 100}%`);
  const size = 40 + input.spread * Math.min(r.width, r.height) * 0.55;
  ring.style.width = ring.style.height = `${size}px`;
  ring.style.left = `${input.x * 100}%`;
  ring.style.top = `${input.y * 100}%`;
  ring.style.transform = `translate(-50%,-50%) rotate(${input.spin * 180}deg)`;
  ring.style.borderStyle = Math.abs(input.spin) > 0.1 ? 'dashed' : 'solid';
}

setInterval(() => {
  if (!dirty || !socket || socket.readyState !== 1) return;
  socket.send(JSON.stringify({ t: MSG.INPUT, ...input }));
  input.burst = 0;       // burst is an event, not a level
  dirty = false;
}, 1000 / SEND_HZ);

window.addEventListener('resize', render);
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
