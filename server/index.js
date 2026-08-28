import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { MSG, PLAYER_HUES, PLAYER_SYMMETRY, INPUT_SHAPE } from '../public/shared/protocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  if (rel.endsWith('/')) rel += 'index.html';

  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403).end('forbidden'); return; }

  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
});

// ---------------------------------------------------------------- game room
// One room, one beamer. Enough for a living room; rooms can come later.

let nextId = 1;
const players = new Map(); // id -> { id, name, hue, symmetry, input, socket }
let display = null;

const roster = () => [...players.values()].map(p => ({
  id: p.id, name: p.name, hue: p.hue, symmetry: p.symmetry
}));

const send = (sock, obj) => {
  if (sock && sock.readyState === 1) sock.send(JSON.stringify(obj));
};

const pushRoster = () => send(display, { t: MSG.ROSTER, players: roster() });

const wss = new WebSocketServer({ server });

wss.on('connection', (sock) => {
  let player = null;
  let isDisplay = false;

  sock.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }

    if (m.t === MSG.HELLO_DISPLAY) {
      isDisplay = true;
      display = sock;
      pushRoster();
      console.log('[display] connected');
      return;
    }

    if (m.t === MSG.JOIN) {
      const slot = players.size % PLAYER_HUES.length;
      player = {
        id: nextId++,
        name: String(m.name || `P${nextId}`).slice(0, 12),
        hue: PLAYER_HUES[slot],
        symmetry: PLAYER_SYMMETRY[slot],
        input: { ...INPUT_SHAPE },
        socket: sock
      };
      players.set(player.id, player);
      send(sock, { t: MSG.WELCOME, id: player.id, hue: player.hue, symmetry: player.symmetry, name: player.name });
      pushRoster();
      console.log(`[join] ${player.name} (#${player.id})`);
      return;
    }

    if (m.t === MSG.INPUT && player) {
      const i = player.input;
      if (Number.isFinite(m.x)) i.x = clamp01(m.x);
      if (Number.isFinite(m.y)) i.y = clamp01(m.y);
      if (Number.isFinite(m.spread)) i.spread = clamp01(m.spread);
      if (Number.isFinite(m.spin)) i.spin = Math.max(-1, Math.min(1, m.spin));
      if (Number.isFinite(m.burst)) i.burst = clamp01(m.burst);
      if (Number.isFinite(m.color)) i.color = clamp01(m.color);
      if (Number.isFinite(m.axes)) i.axes = clamp01(m.axes);
      if (Number.isFinite(m.shape)) i.shape = clamp01(m.shape);
      if (Number.isFinite(m.trigger)) i.trigger = clamp01(m.trigger);
      send(display, { t: MSG.PLAYER_INPUT, id: player.id, input: i });
      return;
    }

    // The display owns the scoring, because only it can see the pixels.
    if (m.t === MSG.SCORES && isDisplay) {
      const entries = Object.entries(m.scores || {})
        .map(([id, share]) => ({ id: Number(id), share }))
        .sort((a, b) => b.share - a.share);
      entries.forEach((e, idx) => {
        const p = players.get(e.id);
        if (p) send(p.socket, {
          t: MSG.STANDING, share: e.share, rank: idx + 1,
          of: entries.length, leading: idx === 0
        });
      });
    }
  });

  sock.on('close', () => {
    if (isDisplay && display === sock) { display = null; console.log('[display] gone'); }
    if (player) { players.delete(player.id); pushRoster(); console.log(`[left] ${player.name}`); }
  });
});

const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;

server.listen(PORT, () => {
  const nets = os.networkInterfaces();
  const lan = Object.values(nets).flat()
    .filter(n => n && n.family === 'IPv4' && !n.internal)
    .map(n => n.address);
  console.log(`\n  chromaswarm running`);
  console.log(`  beamer   ->  http://localhost:${PORT}/display/`);
  for (const ip of lan) console.log(`  phones   ->  http://${ip}:${PORT}/controller/`);
  console.log('');
});
