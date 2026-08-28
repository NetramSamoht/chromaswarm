// Wire protocol shared by server, display and controller.
// Every message is JSON: { t: <type>, ... }

export const MSG = {
  // controller -> server
  JOIN: 'join',           // { name }
  INPUT: 'input',         // { x, y, spread, spin, burst }  (see INPUT_SHAPE)
  LEAVE: 'leave',

  // display -> server
  HELLO_DISPLAY: 'display',
  SCORES: 'scores',       // { scores: { [playerId]: share0to1 }, leader: playerId|null }

  // server -> controller
  WELCOME: 'welcome',     // { id, hue, symmetry, name }
  STANDING: 'standing',   // { share, rank, of, leading }

  // server -> display
  ROSTER: 'roster',       // { players: [Player] }
  PLAYER_INPUT: 'playerInput' // { id, input }
};

// Normalised controller input. The visual plugin never sees anything else.
export const INPUT_SHAPE = {
  x: 0.5,      // 0..1  attractor position on the shared canvas
  y: 0.5,      // 0..1
  spread: 0.5, // 0..1  0 = tight & saturated, 1 = wide & pale   (pinch)
  spin: 0.0,   // -1..1 vorticity the player injects             (two finger twist)
  burst: 0.0,  // 0..1  impulse envelope, decays on the display  (tap)
  color: 0.0,  // 0..1  picked swatch, see COLOR_PALETTE          (palette tap)
  axes: 0.33,  // 0..1  mirror-axis count, see axesFromNorm()     (axes stepper)
  shape: 0.0,  // 0..1  brush type, see BRUSH_SHAPES              (shape tap)
  trigger: 0.0 // 0..1  gating frequency band, see TRIGGER_BANDS  (trigger tap)
};

// Well separated hues, in the order players join.
export const PLAYER_HUES = [0.02, 0.55, 0.30, 0.83, 0.13, 0.68, 0.45, 0.92];
// Visual signature besides colour: n-fold symmetry of the particle sprite.
// Matters for colour blind players and for reading a mixed screen.
export const PLAYER_SYMMETRY = [3, 4, 5, 6, 8, 7, 9, 10];

// Shared discrete choices for visuals with player-picked paint properties
// (currently kaleidoscope). Kept here, not in the visual, so the controller's
// buttons and the visual's buckets can never drift apart.
export function discreteIndex(norm, length) {
  return Math.max(0, Math.min(length - 1, Math.round(norm * (length - 1))));
}

export const COLOR_PALETTE = Array.from({ length: 10 }, (_, i) => i / 10);
export const paletteIndex = (norm) => discreteIndex(norm, COLOR_PALETTE.length);
export function nearestPaletteIndex(hue01) {
  let best = 0, bestDist = Infinity;
  for (let i = 0; i < COLOR_PALETTE.length; i++) {
    const d = Math.abs(COLOR_PALETTE[i] - hue01);
    const wrapped = Math.min(d, 1 - d);
    if (wrapped < bestDist) { bestDist = wrapped; best = i; }
  }
  return best;
}

// Mirror-axis range for kaleidoscope-style visuals.
export const AXES_MIN = 3, AXES_MAX = 12;
export function axesFromNorm(norm) {
  return AXES_MIN + Math.round(norm * (AXES_MAX - AXES_MIN));
}

// Brush shape: what a stroke actually draws, independent of its colour.
export const BRUSH_SHAPES = [
  { id: 'smoke',   label: 'Rauch' },   // soft orbiting daubs, fades like dye
  { id: 'line',    label: 'Linie' },   // a drawn ribbon following the finger
  { id: 'polygon', label: 'Form' },    // a rigid rotating star, axes = points
  { id: 'spark',   label: 'Funken' }   // scattered audio-reactive sparkle
];
export const shapeIndex = (norm) => discreteIndex(norm, BRUSH_SHAPES.length);

// Trigger: which frequency band has to be loud enough for a stroke to render
// (and to count toward scoring) at all. Lets a player paint something that
// only appears on the beamer when the track hits that band.
export const TRIGGER_BANDS = [
  { id: 'always', label: 'Immer' },
  { id: 'bass',   label: 'Bass' },
  { id: 'mid',    label: 'Mitten' },
  { id: 'high',   label: 'Höhen' }
];
export const triggerIndex = (norm) => discreteIndex(norm, TRIGGER_BANDS.length);
