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
  burst: 0.0   // 0..1  impulse envelope, decays on the display  (tap)
};

// Well separated hues, in the order players join.
export const PLAYER_HUES = [0.02, 0.55, 0.30, 0.83, 0.13, 0.68, 0.45, 0.92];
// Visual signature besides colour: n-fold symmetry of the particle sprite.
// Matters for colour blind players and for reading a mixed screen.
export const PLAYER_SYMMETRY = [3, 4, 5, 6, 8, 7, 9, 10];
