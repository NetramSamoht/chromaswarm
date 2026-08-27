// kaleidoscope — mirrored-stroke mandala.
//
// Every player paints from one shared centre; their brush is echoed across
// `axes` rotational + mirror copies (a dihedral group), the way a toy
// kaleidoscope turns any scribble into a symmetric pattern. That symmetry is
// what makes this visual look intentional almost regardless of what a player
// actually does with their finger — the payoff fluid-swarm and blobs have to
// earn through fluid dynamics or motion, this one gets for free from geometry.
//
// Colour is picked by the player from a small shared palette (COLOR_PALETTE
// in shared/protocol.js) instead of being a fixed per-player hue, because the
// scoring model below is about *which colours* a player claims, not about
// which screen area they hold. See territory() for the rule.

import { COLOR_PALETTE, AXES_MIN, AXES_MAX } from '../../shared/protocol.js';

const BLOBS = 3;                // ink daubs per player, each stamped `axes*2` times
const USAGE_DECAY = 0.5;        // per second — a colour a player stops using empties back out
const USAGE_CAP = 6;            // ink units at which a colour's marginal score has ~halved
const USAGE_THRESHOLD = 0.15;   // below this a colour doesn't count as "claimed" yet

let ctx2d, canvas, W = 1, H = 1, time = 0;
const brush = new Map();   // playerId -> smoothed brush state
const usage = new Map();   // playerId -> Float32Array(COLOR_PALETTE.length), decaying ink per colour
let cache = {};

function smoothBrush(p, dt) {
  let s = brush.get(p.id);
  if (!s) { s = { x: p.input.x, y: p.input.y, spread: p.input.spread, spin: 0, burst: 0 }; brush.set(p.id, s); }
  const k = 1 - Math.exp(-dt * 5);
  s.x += (p.input.x - s.x) * k;
  s.y += (p.input.y - s.y) * k;
  s.spread += (p.input.spread - s.spread) * k;
  s.spin += (p.input.spin - s.spin) * k;
  s.burst = Math.max(s.burst * Math.exp(-dt * 4), p.input.burst);
  // Colour and axis count are deliberate picks on the phone, not continuous
  // gestures — snap straight to them instead of easing, like a UI selection.
  s.colorIdx = Math.max(0, Math.min(COLOR_PALETTE.length - 1, Math.round(p.input.color * (COLOR_PALETTE.length - 1))));
  s.axes = AXES_MIN + Math.round(p.input.axes * (AXES_MAX - AXES_MIN));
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

export default {
  id: 'kaleidoscope',
  label: 'Kaleidoscope',
  context: '2d',

  init(c) { ctx2d = c.ctx2d; canvas = c.canvas; time = 0; brush.clear(); usage.clear(); },

  resize(w, h) {
    W = w; H = h;
    const dpr = canvas.width / Math.max(1, w);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  frame(s) {
    time += s.dt;
    const a = s.audio;
    prune(s.players);

    // ---- feedback warp -----------------------------------------------
    // The previous frame is recomposited slightly rotated, zoomed and
    // hue-shifted before anything new is drawn, so motion turns into a
    // continuously unwinding spiral instead of sitting flat on the trail.
    const pcx = canvas.width / 2, pcy = canvas.height / 2;
    ctx2d.save();
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.globalCompositeOperation = 'source-over';
    ctx2d.filter = `hue-rotate(${((0.5 + a.mid * 1.5) * s.dt * 30).toFixed(2)}deg)`;
    ctx2d.translate(pcx, pcy);
    ctx2d.rotate(0.01 + a.bass * 0.02);
    ctx2d.scale(1.004, 1.004);
    ctx2d.translate(-pcx, -pcy);
    ctx2d.drawImage(canvas, 0, 0);
    ctx2d.restore();
    ctx2d.filter = 'none';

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

    for (const p of s.players) {
      const st = smoothBrush(p, s.dt);
      const u = usageFor(p.id);
      const hue = COLOR_PALETTE[st.colorIdx] * 360;
      const alpha = (0.55 - st.spread * 0.28) * (0.4 + 0.85 * a.level);
      const base = Math.min(W, H) * (0.035 + st.spread * 0.16) * (1 + 0.35 * a.beat + st.burst);
      u[st.colorIdx] += (0.6 + st.spread * 0.9) * (0.4 + a.level) * s.dt * 4;

      // Brush position relative to the shared mandala centre.
      const dx = (st.x - 0.5) * W, dy = (st.y - 0.5) * H;
      const step = (2 * Math.PI) / st.axes;

      for (let i = 0; i < BLOBS; i++) {
        const ph = time * (0.6 + 0.5 * a.mid) * (1 + st.spin * 1.4) + (i / BLOBS) * Math.PI * 2;
        const orbit = base * 0.5 * (0.4 + 0.6 * st.spread);
        const bx = dx + Math.cos(ph) * orbit;
        const by = dy + Math.sin(ph * 1.3) * orbit;
        const r = base * (0.55 + 0.45 * Math.sin(ph * 2.1 + i));

        const g = ctx2d.createRadialGradient(bx, by, 0, bx, by, r);
        g.addColorStop(0, `hsla(${hue}deg 95% 65% / ${alpha})`);
        g.addColorStop(1, `hsla(${hue}deg 95% 45% / 0)`);
        ctx2d.fillStyle = g;

        // Dihedral echo: `axes` rotations, each drawn twice (mirrored),
        // around the shared centre — the actual "kaleidoscope" part.
        for (let k = 0; k < st.axes; k++) {
          for (let mirror = 0; mirror < 2; mirror++) {
            ctx2d.save();
            ctx2d.translate(cx, cy);
            ctx2d.rotate(k * step);
            if (mirror) ctx2d.scale(1, -1);
            ctx2d.beginPath(); ctx2d.arc(bx, by, r, 0, Math.PI * 2); ctx2d.fill();
            ctx2d.restore();
          }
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
    // on one, without needing a separate "diversity" bonus term.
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
