// Visual registry. Modules are imported lazily so that a broken experimental
// visual cannot take the whole display down.

export const VISUALS = [
  { id: 'fluid-swarm',  label: 'Fluid Swarm', load: () => import('./fluidSwarm.js') },
  { id: 'blobs',        label: 'Blobs (2D reference)', load: () => import('./blobs.js') },
  { id: 'kaleidoscope', label: 'Kaleidoscope', load: () => import('./kaleidoscope.js') }
];

export const DEFAULT_VISUAL = 'fluid-swarm';

export async function loadVisual(id) {
  const entry = VISUALS.find(v => v.id === id) || VISUALS.find(v => v.id === DEFAULT_VISUAL);
  const mod = await entry.load();
  return mod.default;
}
