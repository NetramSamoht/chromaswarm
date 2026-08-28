// kaleidoscope — mirrored-stroke mandala.
//
// Every player paints from one shared centre; their brush is echoed across
// `axes` rotational + mirror copies (a dihedral group), the way a toy
// kaleidoscope turns any scribble into a symmetric pattern. That symmetry is
// what makes this visual look intentional almost regardless of what a player
// actually does with their finger — the payoff fluid-swarm and blobs have to
// earn through fluid dynamics or motion, this one gets for free from geometry.
//
// Colour, brush shape, axis count and trigger band are all picked
// independently by the player (shared/protocol.js) rather than bundled into
// one "effect" — a player can paint red smoke, switch to red lines, then
// switch the same lines to blue without losing the shape choice. Colour is a
// small shared palette (COLOR_PALETTE) instead of a fixed per-player hue,
// because the scoring model below is about *which colours* a player claims,
// not about which screen area they hold. See territory() for the rule.

import {
  COLOR_PALETTE, AXES_MIN, AXES_MAX, BRUSH_SHAPES, TRIGGER_BANDS, discreteIndex
} from '../../shared/protocol.js';

const BLOBS = 3;                // smoke daubs per player, each stamped `axes*2` times
const USAGE_DECAY = 0.5;        // per second — a colour a player stops using empties back out
const USAGE_CAP = 6;            // ink units at which a colour's marginal score has ~halved
const USAGE_THRESHOLD = 0.15;   // below this a colour doesn't count as "claimed" yet
const TRAIL_LEN = 40;           // history kept for the "line" brush, ~0.6s at 60fps
const TRIGGER_THRESHOLD = 0.35; // frequency band level a trigger needs to start revealing
const TRIGGER_SOFTNESS = 0.25;  // band level range over which the reveal fades in

let ctx2d, canvas, W = 1, H = 1, time = 0;
let spinDir = 1;      // randomised per load, see init() — nothing forces clockwise
let globalSpin = 0;   // eased average of players' `spin` gesture, drives shared rotation
let hueTimer = 0, hueAccum = 0;  // see frame() — ctx2d.filter is applied throttled, not every frame
const brush = new Map();   // playerId -> smoothed brush state
const usage = new Map();   // playerId -> Float32Array(COLOR_PALETTE.length), decaying ink per colour
let cache = {};

function smoothBrush(p, dt) {
  let s = brush.get(p.id);
  if (!s) {
    s = { x: p.input.x, y: p.input.y, spread: p.input.spread, spin: 0, burst: 0, trail: [] };
    brush.set(p.id, s);
  }
  const k = 1 - Math.exp(-dt * 5);
  s.x += (p.input.x - s.x) * k;
  s.y += (p.input.y - s.y) * k;
  s.spread += (p.input.spread - s.spread) * k;
  s.spin += (p.input.spin - s.spin) * k;
  s.burst = Math.max(s.burst * Math.exp(-dt * 4), p.input.burst);
  // Colour, axes, shape and trigger are deliberate picks on the phone, not
  // continuous gestures — snap straight to them instead of easing.
  s.colorIdx = discreteIndex(p.input.color, COLOR_PALETTE.length);
  s.axes = AXES_MIN + Math.round(p.input.axes * (AXES_MAX - AXES_MIN));
  s.shapeIdx = discreteIndex(p.input.shape, BRUSH_SHAPES.length);
  s.triggerIdx = discreteIndex(p.input.trigger, TRIGGER_BANDS.length);
  return s;
}

function usageFor(id) {
  let u = usage.get(id);
  if (!u) { u = new Float32Array(COLOR_PALETTE.length); usage.set(id, u); }
  return u;
}

function prune(players) {
  const alive = new Set(players.map(p => p.id));
  for (const id of [...brush.keys()]) if (!alive.has(id)) brush.delete(id);
  for (const id of [...usage.keys()]) if (!alive.has(id)) usage.delete(id);
}

// 0 = always visible. bass/mid/high fade in only once that band clears a
// threshold, so a player can paint something that only shows up on a drop.
function triggerVisibility(triggerIdx, a) {
  if (triggerIdx === 0) return 1;
  const band = triggerIdx === 1 ? a.bass : triggerIdx === 2 ? a.mid : a.high;
  return Math.max(0, Math.min(1, (band - TRIGGER_THRESHOLD) / TRIGGER_SOFTNESS));
}

// ------------------------------------------------------------ brush shapes
// Each draws one symmetry copy; the ambient ctx2d transform (already
// translated to centre, rotated to this copy's slice, maybe mirrored) is
// what actually produces the kaleidoscope — these just paint local shapes.

function drawSmoke(st, dx, dy, base, hue, alpha, ph0) {
  for (let i = 0; i < BLOBS; i++) {
    const ph = ph0 + (i / BLOBS) * Math.PI * 2;
    const orbit = base * 0.5 * (0.4 + 0.6 * st.spread);
    const bx = dx + Math.cos(ph) * orbit;
    const by = dy + Math.sin(ph * 1.3) * orbit;
    const r = base * (0.55 + 0.45 * Math.sin(ph * 2.1 + i));
    const g = ctx2d.createRadialGradient(bx, by, 0, bx, by, r);
    g.addColorStop(0, `hsla(${hue}deg 95% 65% / ${alpha})`);
    g.addColorStop(1, `hsla(${hue}deg 95% 45% / 0)`);
    ctx2d.fillStyle = g;
    ctx2d.beginPath(); ctx2d.arc(bx, by, r, 0, Math.PI * 2); ctx2d.fill();
  }
}

function drawLine(trail, base, hue, alpha) {
  if (trail.length < 2) return;
  ctx2d.beginPath();
  ctx2d.moveTo(trail[0].x, trail[0].y);
  for (let i = 1; i < trail.length; i++) ctx2d.lineTo(trail[i].x, trail[i].y);
  ctx2d.strokeStyle = `hsla(${hue}deg 95% 65% / ${alpha})`;
  ctx2d.lineWidth = Math.max(1.5, base * 0.5);
  ctx2d.lineCap = 'round'; ctx2d.lineJoin = 'round';
  ctx2d.stroke();
}

function drawPolygon(dx, dy, base, hue, alpha, points, rot) {
  const outer = base, inner = base * 0.45;
  ctx2d.beginPath();
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const r = i % 2 === 0 ? outer : inner;
    const x = dx + Math.cos(a) * r, y = dy + Math.sin(a) * r;
    if (i === 0) ctx2d.moveTo(x, y); else ctx2d.lineTo(x, y);
  }
  ctx2d.closePath();
  ctx2d.fillStyle = `hsla(${hue}deg 95% 60% / ${alpha})`;
  ctx2d.fill();
}

function drawSpark(dx, dy, base, hue, alpha, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * base;
    const x = dx + Math.cos(a) * d, y = dy + Math.sin(a) * d;
    const sz = 1 + Math.random() * 2.2;
    ctx2d.beginPath(); ctx2d.arc(x, y, sz, 0, Math.PI * 2);
    ctx2d.fillStyle = `hsla(${hue}deg 100% 75% / ${alpha})`;
    ctx2d.fill();
  }
}

export default {
  id: 'kaleidoscope',
  label: 'Kaleidoscope',
  context: '2d',

  init(c) {
    ctx2d = c.ctx2d; canvas = c.canvas; time = 0;
    brush.clear(); usage.clear();
    spinDir = Math.random() < 0.5 ? 1 : -1;
    globalSpin = 0;
    hueTimer = 0; hueAccum = 0;
  },

  resize(w, h) {
    W = w; H = h;
    const dpr = canvas.width / Math.max(1, w);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  frame(s) {
    time += s.dt;
    const a = s.audio;
    prune(s.players);

    // Smooth every player once, and always keep the line-brush trail warm
    // (even if a player isn't currently using it) so switching to "line"
    // mid-session doesn't start from an empty stroke.
    const states = s.players.map(p => {
      const st = smoothBrush(p, s.dt);
      const dx = (st.x - 0.5) * W, dy = (st.y - 0.5) * H;
      st.trail.push({ x: dx, y: dy });
      if (st.trail.length > TRAIL_LEN) st.trail.shift();
      return { p, st, dx, dy };
    });

    // Players collectively steer the shared rotation with the same
    // two-finger twist gesture fluid-swarm uses for vorticity. Letting go
    // settles it back to a faint randomised idle drift, not a fixed
    // direction — there was never a reason it had to always turn clockwise,
    // that was just an unexamined constant.
    const avgSpin = states.length
      ? states.reduce((sum, { st }) => sum + st.spin, 0) / states.length : 0;
    globalSpin += (avgSpin - globalSpin) * (1 - Math.exp(-s.dt * 0.8));

    // ---- feedback warp -----------------------------------------------
    // The previous frame is recomposited slightly rotated, zoomed and
    // hue-shifted before anything new is drawn, so motion turns into a
    // continuously unwinding spiral instead of sitting flat on the trail.
    const pcx = canvas.width / 2, pcy = canvas.height / 2;
    const rot = spinDir * (0.006 + a.bass * 0.006) + globalSpin * 0.025;

    // ctx2d.filter is drastically more expensive than a plain drawImage (measured
    // ~4.5x slower full-frame with 5 players under software rendering — 11fps vs
    // 50fps). The rotate/zoom spiral still needs to run every frame to look
    // smooth, but the eye can't tell a slow hue drift from one applied 8x/second
    // instead of 60x/second, so only pay for the filter that often.
    hueTimer += s.dt;
    hueAccum += (0.5 + a.mid * 1.5) * s.dt * 30;
    const applyHue = hueTimer > 0.12;

    ctx2d.save();
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.globalCompositeOperation = 'source-over';
    if (applyHue) ctx2d.filter = `hue-rotate(${hueAccum.toFixed(2)}deg)`;
    ctx2d.translate(pcx, pcy);
    ctx2d.rotate(rot);
    ctx2d.scale(1.004, 1.004);
    ctx2d.translate(-pcx, -pcy);
    ctx2d.drawImage(canvas, 0, 0);
    ctx2d.restore();
    ctx2d.filter = 'none';
    if (applyHue) { hueTimer = 0; hueAccum = 0; }

    ctx2d.globalCompositeOperation = 'source-over';
    ctx2d.fillStyle = `rgba(5, 6, 10, ${0.05 + 0.05 * (1 - a.level)})`;
    ctx2d.fillRect(0, 0, W, H);
    // 'lighten' (per-channel max), not 'lighter' (additive): each brush gets
    // echoed axes*2 times around the centre, and those copies overlap along
    // the ring. Additive blending stacked that fast washes to white within
    // a few seconds — the same failure mode fluid-swarm's dye field had.
    ctx2d.globalCompositeOperation = 'lighten';

    // ---- ink usage decays every frame, then this frame's painting tops
    // it back up for whichever colour each player currently has selected --
    for (const u of usage.values()) {
      const decay = Math.exp(-s.dt * USAGE_DECAY);
      for (let i = 0; i < u.length; i++) u[i] *= decay;
    }

    const cx = W / 2, cy = H / 2;

    for (const { p, st, dx, dy } of states) {
      const u = usageFor(p.id);
      const hue = COLOR_PALETTE[st.colorIdx] * 360;
      const vis = triggerVisibility(st.triggerIdx, a);
      if (vis <= 0.002) continue;   // gated off this frame — nothing to draw or score

      const alpha = (0.55 - st.spread * 0.28) * (0.4 + 0.85 * a.level) * vis;
      const base = Math.min(W, H) * (0.035 + st.spread * 0.16) * (1 + 0.35 * a.beat + st.burst);
      u[st.colorIdx] += (0.6 + st.spread * 0.9) * (0.4 + a.level) * s.dt * 4 * vis;

      const step = (2 * Math.PI) / st.axes;
      const ph0 = time * (0.6 + 0.5 * a.mid) * (1 + st.spin * 1.4) + p.id * 0.7;
      const sparkCount = 2 + Math.round(a.level * 3) + (a.onset ? 3 : 0);

      // Dihedral echo: `axes` rotations, each drawn twice (mirrored), around
      // the shared centre — the actual "kaleidoscope" part.
      for (let k = 0; k < st.axes; k++) {
        for (let mirror = 0; mirror < 2; mirror++) {
          ctx2d.save();
          ctx2d.translate(cx, cy);
          ctx2d.rotate(k * step);
          if (mirror) ctx2d.scale(1, -1);
          switch (st.shapeIdx) {
            case 0: drawSmoke(st, dx, dy, base, hue, alpha, ph0); break;
            case 1: drawLine(st.trail, base, hue, alpha); break;
            case 2: drawPolygon(dx, dy, base, hue, alpha, st.axes, ph0 * 0.3); break;
            case 3: drawSpark(dx, dy, base, hue, alpha, sparkCount); break;
          }
          ctx2d.restore();
        }
      }
    }

    // ---- scoring --------------------------------------------------------
    // A colour pays out only while exactly one player is actively using it;
    // the moment a second player's usage crosses the threshold too, that
    // colour goes dead for everyone until it decays back down. That makes
    // copying an opponent's colour a way to destroy its value, not steal it.
    // Each colour's own contribution saturates (USAGE_CAP) — the fifth unit
    // of a colour you already hold buys far less than the first unit of a
    // colour nobody has touched — so spreading across colours beats parking
    // on one, without needing a separate "diversity" bonus term. A colour
    // gated behind a trigger only accrues (and only counts) while its band
    // is loud enough — see triggerVisibility().
    const raw = new Map();
    for (let c = 0; c < COLOR_PALETTE.length; c++) {
      let owner = null, contested = false;
      for (const [id, u] of usage) {
        if (u[c] > USAGE_THRESHOLD) {
          if (owner === null) owner = id; else contested = true;
        }
      }
      if (owner !== null && !contested) {
        const amount = usage.get(owner)[c];
        const contribution = (USAGE_CAP * amount) / (amount + USAGE_CAP);
        raw.set(owner, (raw.get(owner) || 0) + contribution);
      }
    }
    const maxTotal = COLOR_PALETTE.length * USAGE_CAP;
    cache = {};
    for (const p of s.players) cache[p.id] = (raw.get(p.id) || 0) / maxTotal;
  },

  territory() { return cache; },
  dispose() { brush.clear(); usage.clear(); }
};
