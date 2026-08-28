# Visual plugin contract

A visual is the *only* thing that knows what the game looks like. Everything
else — networking, input normalisation, audio analysis, scoring, leader logic —
lives outside and is handed to the visual once per frame. Swapping a visual must
never require touching the server, the controller or the game loop.

## Module shape

A visual module default-exports one object:

```js
export default {
  id: 'fluid-swarm',            // stable, used in the URL: /display/?v=fluid-swarm
  label: 'Fluid Swarm',         // shown in the on-screen switcher
  context: 'webgl2',            // 'webgl2' | '2d' — which canvas context to hand over

  async init(ctx) {},           // ctx: { canvas, gl?, ctx2d?, width, height }
  resize(width, height) {},     // css pixels; backing store is already sized
  frame(state) {},              // update AND draw. Called every animation frame.
  territory() { return {} },    // { [playerId]: share } — see below
  dispose() {}                  // free GL resources, called on hot swap
};
```

## FrameState handed to `frame(state)`

```
state = {
  dt,      // seconds since last frame, clamped to <= 1/20
  time,    // seconds since the visual was initialised
  width,   // css px
  height,
  players: [
    {
      id,        // number
      hue,       // 0..1
      symmetry,  // 3..10, the player's non-colour signature
      input: {
        x, y,    // 0..1 attractor position, already in canvas space
        spread,  // 0..1  tight/saturated .. wide/pale
        spin,    // -1..1 vorticity
        burst,   // 0..1  impulse envelope, already decayed by the game loop
        color,   // 0..1  picked palette swatch, see shared/protocol.js COLOR_PALETTE
        axes,    // 0..1  mirror-axis count, see shared/protocol.js axesFromNorm()
        shape,   // 0..1  brush type, see shared/protocol.js BRUSH_SHAPES
        trigger  // 0..1  gating frequency band, see shared/protocol.js TRIGGER_BANDS
      }
    }
  ],
  audio: {
    level,   // 0..1 overall loudness, smoothed
    bass, mid, high,  // 0..1 band energies, smoothed
    beat,    // 0..1 envelope that snaps to 1 on an onset and decays
    onset    // boolean, true only on the frame an onset was detected
  }
}
```

Not every visual needs every input field — `fluid-swarm` and `blobs` never read `color`/`axes`
because their colour is the player's fixed identity hue, not a pick. That's fine: the controller
always sends the full shape (see `shared/protocol.js` `INPUT_SHAPE`), a visual just ignores what
it doesn't need.

## `territory()`

Return `{ playerId: share }` with shares in `0..1` summing to at most 1. The
remainder counts as unclaimed. The game loop reads this a few times per second,
derives the leader, and reports back to every phone. A visual that does not
model territory may return `{}` — the game then runs in pure-VJ mode.

Keep it cheap. `fluid-swarm` reads back a 64x64 downsample of the dye field and
bins pixels by hue; do something similarly coarse rather than reading the full
framebuffer.

## Rules of thumb

- Never let a player make the screen ugly. Clamp every parameter to a curated
  range inside the visual; the input is 0..1, the *meaning* of that range is
  yours to choose.
- Smooth everything. Inputs arrive at ~30 Hz over a network; springs and
  exponential smoothing turn them into animation.
- Do not read the DOM or the socket. If you need something new, add it to
  FrameState in `game.js` so every visual can use it.
