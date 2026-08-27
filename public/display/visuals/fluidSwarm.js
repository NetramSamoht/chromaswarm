// fluid-swarm — the reference visual.
//
// Each player owns a swarm of particles. The particles splat into a shared
// GPU fluid: colour into a "dye" field, motion into a velocity field. The dye
// field is *also* the scoreboard: it has four channels, one per player, so
// territory is an exact per-pixel argmax rather than a guess about mixed hues.
//
// Consequence of that choice: four players max for now. Widening it means a
// second dye texture, not a redesign.

const MAX_PLAYERS = 4;
const SIM_RES = 192;        // velocity / pressure grid
const DYE_RES = 384;        // dye grid, also the territory source
const SCORE_RES = 64;       // downsample used for reading territory back
const PRESSURE_ITERS = 18;
const PARTICLES = 220;      // per player

const VELOCITY_DISSIPATION = 0.55;
const DYE_DISSIPATION = 0.35;   // low: territory has to be *held*, not just taken
const CURL_STRENGTH = 26;

let gl, canvas;
let width = 1, height = 1;
let time = 0;

let programs = {}, vao, quadReady = false;
let velocity, dye, pressure, divergenceFBO, curlFBO, scoreFBO;
let scorePixels = null;
let particleBuf, particleVAO, particleData;

const swarms = new Map();   // playerId -> { channel, parts:Float32Array-ish, smooth }
const channelOwner = new Array(MAX_PLAYERS).fill(null);
let territoryCache = {};

// ------------------------------------------------------------------ shaders
const VERT_QUAD = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const F_ADVECT = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uSource;
uniform vec2 uTexel; uniform float uDt, uDissipation;
void main() {
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uTexel;
  o = texture(uSource, coord) / (1.0 + uDissipation * uDt);
}`;

const F_DIVERGENCE = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity; uniform vec2 uTexel;
void main() {
  float l = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float t = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  vec2 c = texture(uVelocity, vUv).xy;
  if (vUv.x - uTexel.x < 0.0) l = -c.x;
  if (vUv.x + uTexel.x > 1.0) r = -c.x;
  if (vUv.y - uTexel.y < 0.0) b = -c.y;
  if (vUv.y + uTexel.y > 1.0) t = -c.y;
  o = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}`;

const F_CURL = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity; uniform vec2 uTexel;
void main() {
  float l = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).y;
  float r = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).y;
  float b = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).x;
  o = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
}`;

const F_VORTICITY = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uVelocity, uCurl;
uniform vec2 uTexel; uniform float uCurlStrength, uDt;
void main() {
  float l = texture(uCurl, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uCurl, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uCurl, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uCurl, vUv + vec2(0.0, uTexel.y)).x;
  float c = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(t) - abs(b), abs(r) - abs(l));
  force /= length(force) + 0.0001;
  force *= uCurlStrength * c;
  force.y *= -1.0;
  vec2 v = texture(uVelocity, vUv).xy + force * uDt;
  o = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
}`;

const F_PRESSURE = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uPressure, uDivergence; uniform vec2 uTexel;
void main() {
  float l = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  float d = texture(uDivergence, vUv).x;
  o = vec4((l + r + b + t - d) * 0.25, 0.0, 0.0, 1.0);
}`;

const F_GRADIENT = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uPressure, uVelocity; uniform vec2 uTexel;
void main() {
  float l = texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uPressure, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uPressure, vUv + vec2(0.0, uTexel.y)).x;
  vec2 v = texture(uVelocity, vUv).xy - vec2(r - l, t - b);
  o = vec4(v, 0.0, 1.0);
}`;

const F_CLEAR = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform float uValue;
void main() { o = uValue * texture(uTex, vUv); }`;

// dye channels -> screen colour
const F_DISPLAY = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D uDye;
uniform vec3 uColor[4];
uniform float uHigh, uLevel, uTime;
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec4 d = texture(uDye, vUv);
  vec3 col = uColor[0] * d.r + uColor[1] * d.g + uColor[2] * d.b + uColor[3] * d.a;
  float total = d.r + d.g + d.b + d.a;
  float dominant = max(max(d.r, d.g), max(d.b, d.a));
  // Contested ground desaturates; held ground glows. Makes ownership readable.
  float purity = total > 0.001 ? dominant / total : 0.0;
  col = mix(vec3(dot(col, vec3(0.33))), col, 0.35 + 0.65 * purity);
  col *= 1.0 + 0.8 * uHigh * purity;
  col += vec3(0.02, 0.025, 0.05) * (0.4 + uLevel);
  o = vec4(aces(col * 1.25), 1.0);
}`;

// ------------------------------------------------------------- particle pass
const V_PARTICLE = `#version 300 es
precision highp float;
in vec2 aPos; in vec2 aVel; in vec4 aChan; in vec3 aMeta; // size, intensity, symmetry
out vec4 vChan; out vec2 vVel; out float vInt; out float vSym;
void main() {
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = aMeta.x;
  vChan = aChan; vVel = aVel; vInt = aMeta.y; vSym = aMeta.z;
}`;

const F_PARTICLE_DYE = `#version 300 es
precision highp float;
in vec4 vChan; in vec2 vVel; in float vInt; in float vSym;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  // n-fold signature so players stay apart without relying on hue alone
  float edge = 0.72 + 0.28 * cos(vSym * a);
  float m = smoothstep(edge, edge * 0.25, r);
  o = vChan * (m * vInt);
}`;

const F_PARTICLE_VEL = `#version 300 es
precision highp float;
in vec4 vChan; in vec2 vVel; in float vInt; in float vSym;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float m = smoothstep(1.0, 0.0, length(p));
  o = vec4(vVel * m, 0.0, 1.0);
}`;

// ------------------------------------------------------------------- helpers
function compile(vsSrc, fsSrc) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, '');
    uniforms[name] = gl.getUniformLocation(p, name);
  }
  return { program: p, u: uniforms };
}

function makeFBO(w, h, internalFormat, format, type, filter) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return {
    tex, fbo, width: w, height: h, texel: [1 / w, 1 / h],
    bind(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return unit; }
  };
}

function makeDouble(w, h, iF, f, t, filter) {
  let a = makeFBO(w, h, iF, f, t, filter);
  let b = makeFBO(w, h, iF, f, t, filter);
  return {
    width: w, height: h, texel: a.texel,
    get read() { return a; }, get write() { return b; },
    swap() { const tmp = a; a = b; b = tmp; }
  };
}

function drawQuad(target) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
  gl.viewport(0, 0, target ? target.width : gl.drawingBufferWidth,
                    target ? target.height : gl.drawingBufferHeight);
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function hsvToRgb(h, s, v) {
  const f = (n) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

// ------------------------------------------------------------------- swarms
function ensureSwarm(p) {
  let s = swarms.get(p.id);
  if (s) return s;
  let channel = channelOwner.indexOf(null);
  if (channel < 0) return null;             // more than MAX_PLAYERS: spectate
  channelOwner[channel] = p.id;
  const px = new Float32Array(PARTICLES * 4); // x, y, vx, vy
  for (let i = 0; i < PARTICLES; i++) {
    const a = (i / PARTICLES) * Math.PI * 2;
    px[i * 4 + 0] = 0.5 + Math.cos(a) * 0.08;
    px[i * 4 + 1] = 0.5 + Math.sin(a) * 0.08;
  }
  s = { channel, px, phase: new Float32Array(PARTICLES).map((_, i) => Math.random() * 6.283),
        sx: 0.5, sy: 0.5, spread: 0.5, spin: 0, hue: p.hue, symmetry: p.symmetry };
  for (let i = 0; i < PARTICLES; i++) s.phase[i] = Math.random() * 6.283;
  swarms.set(p.id, s);
  return s;
}

function pruneSwarms(players) {
  const alive = new Set(players.map(p => p.id));
  for (const [id, s] of swarms) {
    if (!alive.has(id)) { channelOwner[s.channel] = null; swarms.delete(id); }
  }
}

// ------------------------------------------------------------------- visual
export default {
  id: 'fluid-swarm',
  label: 'Fluid Swarm',
  context: 'webgl2',

  init(ctx) {
    gl = ctx.gl; canvas = ctx.canvas;
    time = 0;

    const ext = gl.getExtension('EXT_color_buffer_float');
    if (!ext) throw new Error('EXT_color_buffer_float fehlt — Fluid braucht Float-Rendertargets.');
    const filter = gl.LINEAR;   // half-float linear filtering is core in WebGL2

    vao = gl.createVertexArray();          // empty VAO, gl_VertexID does the work

    programs = {
      advect: compile(VERT_QUAD, F_ADVECT),
      divergence: compile(VERT_QUAD, F_DIVERGENCE),
      curl: compile(VERT_QUAD, F_CURL),
      vorticity: compile(VERT_QUAD, F_VORTICITY),
      pressure: compile(VERT_QUAD, F_PRESSURE),
      gradient: compile(VERT_QUAD, F_GRADIENT),
      clear: compile(VERT_QUAD, F_CLEAR),
      display: compile(VERT_QUAD, F_DISPLAY),
      pDye: compile(V_PARTICLE, F_PARTICLE_DYE),
      pVel: compile(V_PARTICLE, F_PARTICLE_VEL)
    };

    const RGBA16F = gl.RGBA16F, RG16F = gl.RG16F, R16F = gl.R16F;
    velocity = makeDouble(SIM_RES, SIM_RES, RG16F, gl.RG, gl.HALF_FLOAT, filter);
    dye      = makeDouble(DYE_RES, DYE_RES, RGBA16F, gl.RGBA, gl.HALF_FLOAT, filter);
    pressure = makeDouble(SIM_RES, SIM_RES, R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);
    divergenceFBO = makeFBO(SIM_RES, SIM_RES, R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);
    curlFBO       = makeFBO(SIM_RES, SIM_RES, R16F, gl.RED, gl.HALF_FLOAT, gl.NEAREST);
    scoreFBO      = makeFBO(SCORE_RES, SCORE_RES, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    scorePixels = new Uint8Array(SCORE_RES * SCORE_RES * 4);

    // interleaved: pos(2) vel(2) chan(4) meta(3) = 11 floats
    particleData = new Float32Array(MAX_PLAYERS * PARTICLES * 11);
    particleBuf = gl.createBuffer();
    particleVAO = gl.createVertexArray();
    gl.bindVertexArray(particleVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, particleData.byteLength, gl.DYNAMIC_DRAW);
    const stride = 11 * 4;
    const attr = (loc, size, offset) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset * 4);
    };
    for (const prog of [programs.pDye, programs.pVel]) {
      gl.bindAttribLocation(prog.program, 0, 'aPos');
      gl.bindAttribLocation(prog.program, 1, 'aVel');
      gl.bindAttribLocation(prog.program, 2, 'aChan');
      gl.bindAttribLocation(prog.program, 3, 'aMeta');
      gl.linkProgram(prog.program);
    }
    attr(0, 2, 0); attr(1, 2, 2); attr(2, 4, 4); attr(3, 3, 8);
    gl.bindVertexArray(null);

    quadReady = true;
  },

  resize(w, h) { width = w; height = h; },

  frame(state) {
    if (!quadReady) return;
    const dt = state.dt;
    time += dt;
    const a = state.audio;

    pruneSwarms(state.players);

    // ---- swarm integration (CPU) -----------------------------------------
    let count = 0;
    for (const p of state.players) {
      const s = ensureSwarm(p);
      if (!s) continue;
      s.hue = p.hue; s.symmetry = p.symmetry;

      // Smooth the network input into something animatable.
      const k = 1 - Math.exp(-dt * 6);
      s.sx += (p.input.x - s.sx) * k;
      s.sy += (1 - p.input.y - s.sy) * k;      // GL y is up
      s.spread += (p.input.spread - s.spread) * k * 0.6;
      s.spin += (p.input.spin - s.spin) * k;

      const radius = 0.02 + s.spread * 0.28;
      const stiffness = 9 - s.spread * 5;
      const damping = Math.exp(-dt * (2.2 + (1 - s.spread) * 2.5));
      const drive = (0.6 + a.level * 1.4) * (1 + p.input.burst * 3);

      for (let i = 0; i < PARTICLES; i++) {
        const o = i * 4;
        const ph = s.phase[i] + time * (0.35 + 0.5 * a.mid) * (1 + s.spin * 1.6);
        const tx = s.sx + Math.cos(ph) * radius * (0.55 + 0.45 * Math.sin(ph * 1.7 + i));
        const ty = s.sy + Math.sin(ph) * radius * (0.55 + 0.45 * Math.cos(ph * 1.3 + i));
        let vx = s.px[o + 2], vy = s.px[o + 3];
        vx += (tx - s.px[o]) * stiffness * dt * drive;
        vy += (ty - s.px[o + 1]) * stiffness * dt * drive;
        // beat kick, radially away from the swarm centre
        if (a.onset || p.input.burst > 0.4) {
          const dx = s.px[o] - s.sx, dy = s.px[o + 1] - s.sy;
          const l = Math.hypot(dx, dy) + 1e-4;
          const kick = (a.bass * 0.6 + p.input.burst * 1.6) * dt * 6;
          vx += (dx / l) * kick; vy += (dy / l) * kick;
        }
        vx *= damping; vy *= damping;
        let x = s.px[o] + vx * dt, y = s.px[o + 1] + vy * dt;
        if (x < 0.01 || x > 0.99) { vx = -vx * 0.6; x = Math.min(0.99, Math.max(0.01, x)); }
        if (y < 0.01 || y > 0.99) { vy = -vy * 0.6; y = Math.min(0.99, Math.max(0.01, y)); }
        s.px[o] = x; s.px[o + 1] = y; s.px[o + 2] = vx; s.px[o + 3] = vy;

        // pack for the GPU
        const q = count * 11;
        particleData[q + 0] = x;
        particleData[q + 1] = y;
        particleData[q + 2] = vx * 260;
        particleData[q + 3] = vy * 260;
        particleData[q + 4] = s.channel === 0 ? 1 : 0;
        particleData[q + 5] = s.channel === 1 ? 1 : 0;
        particleData[q + 6] = s.channel === 2 ? 1 : 0;
        particleData[q + 7] = s.channel === 3 ? 1 : 0;
        // tight = small & strong, wide = big & pale — the core trade-off
        particleData[q + 8] = (6 + s.spread * 26) * (1 + 0.35 * a.beat);
        particleData[q + 9] = (0.9 - s.spread * 0.62) * (0.55 + 0.75 * a.level) * dt * 26;
        particleData[q + 10] = s.symmetry;
        count++;
      }
    }

    // ---- splat particles into the fields ---------------------------------
    if (count > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData, 0, count * 11);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(particleVAO);

      // Velocity keeps summing — many particles pushing the same way should add up.
      gl.blendEquation(gl.FUNC_ADD);
      gl.useProgram(programs.pVel.program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, velocity.read.fbo);
      gl.viewport(0, 0, velocity.width, velocity.height);
      gl.drawArrays(gl.POINTS, 0, count);

      // Dye uses MAX, not ADD. A tight swarm packs ~220 particles into a few
      // pixels; additive blending there blew dye density past 10x within a
      // couple of frames and the ACES tonemap flattens any such overexposure
      // to white regardless of hue. MAX keeps each pixel at the strongest
      // contribution it has seen recently (decaying via dissipation between
      // hits) instead of summing every overlapping particle.
      gl.blendEquation(gl.MAX);
      gl.useProgram(programs.pDye.program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dye.read.fbo);
      gl.viewport(0, 0, dye.width, dye.height);
      gl.drawArrays(gl.POINTS, 0, count);

      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }

    // ---- fluid step -------------------------------------------------------
    const curlAmount = CURL_STRENGTH * (0.5 + a.mid * 1.4);

    gl.useProgram(programs.curl.program);
    gl.uniform2fv(programs.curl.u.uTexel, velocity.texel);
    gl.uniform1i(programs.curl.u.uVelocity, velocity.read.bind(0));
    drawQuad(curlFBO);

    gl.useProgram(programs.vorticity.program);
    gl.uniform2fv(programs.vorticity.u.uTexel, velocity.texel);
    gl.uniform1i(programs.vorticity.u.uVelocity, velocity.read.bind(0));
    gl.uniform1i(programs.vorticity.u.uCurl, curlFBO.bind(1));
    gl.uniform1f(programs.vorticity.u.uCurlStrength, curlAmount);
    gl.uniform1f(programs.vorticity.u.uDt, dt);
    drawQuad(velocity.write); velocity.swap();

    gl.useProgram(programs.divergence.program);
    gl.uniform2fv(programs.divergence.u.uTexel, velocity.texel);
    gl.uniform1i(programs.divergence.u.uVelocity, velocity.read.bind(0));
    drawQuad(divergenceFBO);

    gl.useProgram(programs.clear.program);
    gl.uniform1i(programs.clear.u.uTex, pressure.read.bind(0));
    gl.uniform1f(programs.clear.u.uValue, 0.8);
    drawQuad(pressure.write); pressure.swap();

    gl.useProgram(programs.pressure.program);
    gl.uniform2fv(programs.pressure.u.uTexel, velocity.texel);
    gl.uniform1i(programs.pressure.u.uDivergence, divergenceFBO.bind(0));
    for (let i = 0; i < PRESSURE_ITERS; i++) {
      gl.uniform1i(programs.pressure.u.uPressure, pressure.read.bind(1));
      drawQuad(pressure.write); pressure.swap();
    }

    gl.useProgram(programs.gradient.program);
    gl.uniform2fv(programs.gradient.u.uTexel, velocity.texel);
    gl.uniform1i(programs.gradient.u.uPressure, pressure.read.bind(0));
    gl.uniform1i(programs.gradient.u.uVelocity, velocity.read.bind(1));
    drawQuad(velocity.write); velocity.swap();

    gl.useProgram(programs.advect.program);
    gl.uniform2fv(programs.advect.u.uTexel, velocity.texel);
    gl.uniform1f(programs.advect.u.uDt, dt);
    gl.uniform1f(programs.advect.u.uDissipation, VELOCITY_DISSIPATION);
    gl.uniform1i(programs.advect.u.uVelocity, velocity.read.bind(0));
    gl.uniform1i(programs.advect.u.uSource, velocity.read.bind(0));
    drawQuad(velocity.write); velocity.swap();

    gl.uniform1f(programs.advect.u.uDissipation, DYE_DISSIPATION);
    gl.uniform1i(programs.advect.u.uVelocity, velocity.read.bind(0));
    gl.uniform1i(programs.advect.u.uSource, dye.read.bind(1));
    drawQuad(dye.write); dye.swap();

    // ---- present ----------------------------------------------------------
    const colors = new Float32Array(12);
    for (const s of swarms.values()) {
      const [r, g, b] = hsvToRgb(s.hue, 0.85, 1.0);
      colors[s.channel * 3 + 0] = r;
      colors[s.channel * 3 + 1] = g;
      colors[s.channel * 3 + 2] = b;
    }
    gl.useProgram(programs.display.program);
    gl.uniform1i(programs.display.u.uDye, dye.read.bind(0));
    gl.uniform3fv(programs.display.u.uColor, colors);
    gl.uniform1f(programs.display.u.uHigh, a.high);
    gl.uniform1f(programs.display.u.uLevel, a.level);
    gl.uniform1f(programs.display.u.uTime, time);
    drawQuad(null);
  },

  territory() {
    if (!quadReady || swarms.size === 0) return {};
    gl.useProgram(programs.clear.program);
    gl.uniform1i(programs.clear.u.uTex, dye.read.bind(0));
    gl.uniform1f(programs.clear.u.uValue, 1.0);
    drawQuad(scoreFBO);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scoreFBO.fbo);
    gl.readPixels(0, 0, SCORE_RES, SCORE_RES, gl.RGBA, gl.UNSIGNED_BYTE, scorePixels);

    const counts = [0, 0, 0, 0];
    const total = SCORE_RES * SCORE_RES;
    for (let i = 0; i < total; i++) {
      const o = i * 4;
      let best = -1, bestV = 24;   // below this the pixel counts as unclaimed
      for (let c = 0; c < 4; c++) {
        if (scorePixels[o + c] > bestV) { bestV = scorePixels[o + c]; best = c; }
      }
      if (best >= 0) counts[best]++;
    }
    const out = {};
    for (const [id, s] of swarms) out[id] = counts[s.channel] / total;
    territoryCache = out;
    return out;
  },

  dispose() {
    quadReady = false;
    swarms.clear();
    channelOwner.fill(null);
    for (const k in programs) gl.deleteProgram(programs[k].program);
    programs = {};
  }
};
