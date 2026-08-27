// blobs — the reference implementation of the visual contract.
//
// Deliberately simple and Canvas2D only. It exists so that (a) there is a
// second visual to switch to, proving the plugin seam holds, and (b) there is
// a short, readable example to copy when writing a new one. No GPU tricks.

const GRID = 40;          // territory is evaluated on a GRID x GRID lattice
const BLOBS = 5;          // soft discs per player

let ctx2d, canvas, W = 1, H = 1, time = 0;
const state = new Map();  // playerId -> smoothed values
let field = new Float32Array(GRID * GRID);
let owner = new Int16Array(GRID * GRID);
let cache = {};

function smooth(p, dt) {
  let s = state.get(p.id);
  if (!s) { s = { x: p.input.x, y: p.input.y, spread: p.input.spread, spin: 0, burst: 0 }; state.set(p.id, s); }
  const k = 1 - Math.exp(-dt * 5);
  s.x += (p.input.x - s.x) * k;
  s.y += (p.input.y - s.y) * k;
  s.spread += (p.input.spread - s.spread) * k;
  s.spin += (p.input.spin - s.spin) * k;
  s.burst = Math.max(s.burst * Math.exp(-dt * 4), p.input.burst);
  return s;
}

export default {
  id: 'blobs',
  label: 'Blobs (2D reference)',
  context: '2d',

  init(c) { ctx2d = c.ctx2d; canvas = c.canvas; time = 0; state.clear(); },

  resize(w, h) {
    W = w; H = h;
    const dpr = canvas.width / Math.max(1, w);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  frame(s) {
    time += s.dt;
    const a = s.audio;

    // Video-feedback warp: recomposite the previous frame slightly rotated,
    // zoomed and hue-shifted before drawing anything new. Plain orbiting
    // blobs on a fading trail read as static; feeding the frame back into
    // itself turns that same motion into a continuously unwinding spiral,
    // which is the classic cheap route to a "psychedelic" look.
    ctx2d.save();
    ctx2d.setTransform(1, 0, 0, 1, 0, 0);
    ctx2d.globalCompositeOperation = 'source-over';
    ctx2d.filter = `hue-rotate(${((0.6 + a.mid * 1.8) * s.dt * 40).toFixed(2)}deg)`;
    const px = canvas.width / 2, py = canvas.height / 2;
    ctx2d.translate(px, py);
    ctx2d.rotate(0.014 + a.bass * 0.03);
    ctx2d.scale(1.006, 1.006);
    ctx2d.translate(-px, -py);
    ctx2d.drawImage(canvas, 0, 0);
    ctx2d.restore();
    ctx2d.filter = 'none';

    ctx2d.globalCompositeOperation = 'source-over';
    ctx2d.fillStyle = `rgba(5, 6, 10, ${0.06 + 0.06 * (1 - a.level)})`;   // trails
    ctx2d.fillRect(0, 0, W, H);
    ctx2d.globalCompositeOperation = 'lighter';

    field.fill(0); owner.fill(-1);


    for (const p of s.players) {
      const st = smooth(p, s.dt);
      const cx = st.x * W, cy = st.y * H;
      const base = Math.min(W, H) * (0.05 + st.spread * 0.30) * (1 + 0.35 * a.beat + st.burst);
      const alpha = (0.85 - st.spread * 0.55) * (0.35 + 0.9 * a.level);

      for (let i = 0; i < BLOBS; i++) {
        const ph = time * (0.5 + 0.6 * a.mid) * (1 + st.spin) + (i / BLOBS) * Math.PI * 2;
        const orbit = base * 0.55 * (0.4 + 0.6 * st.spread);
        const x = cx + Math.cos(ph) * orbit;
        const y = cy + Math.sin(ph * 1.3) * orbit;
        const r = base * (0.55 + 0.45 * Math.sin(ph * 2.1 + i));
        // subtle per-blob hue wobble so a single player's cluster still
        // reads as a moving spread of colour, not one flat swatch
        const hue = p.hue * 360 + Math.sin(ph * 0.6 + i) * 14;

        const g = ctx2d.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `hsla(${hue}deg 95% 62% / ${alpha})`);
        g.addColorStop(1, `hsla(${hue}deg 95% 45% / 0)`);
        ctx2d.fillStyle = g;
        ctx2d.beginPath(); ctx2d.arc(x, y, r, 0, Math.PI * 2); ctx2d.fill();

        stamp(x / W, y / H, r / Math.min(W, H), p.id);
      }
    }

    // territory from the lattice
    const counts = new Map();
    for (let i = 0; i < owner.length; i++) if (owner[i] >= 0) {
      counts.set(owner[i], (counts.get(owner[i]) || 0) + 1);
    }
    cache = {};
    for (const p of s.players) cache[p.id] = (counts.get(p.id) || 0) / owner.length;
  },

  territory() { return cache; },
  dispose() { state.clear(); }
};

function stamp(nx, ny, nr, id) {
  const gx = nx * GRID, gy = ny * GRID, gr = nr * GRID;
  const x0 = Math.max(0, Math.floor(gx - gr)), x1 = Math.min(GRID - 1, Math.ceil(gx + gr));
  const y0 = Math.max(0, Math.floor(gy - gr)), y1 = Math.min(GRID - 1, Math.ceil(gy + gr));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = Math.hypot(x - gx, y - gy) / (gr + 1e-4);
    if (d > 1) continue;
    if (d > 0.95) continue;
    const v = (1 - d) * (1 - d);
    const i = y * GRID + x;
    if (v > field[i]) { field[i] = v; owner[i] = id; }
  }
}
