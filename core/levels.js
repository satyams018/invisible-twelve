// Cases the player can choose. Each restricts the beam family and sets a
// shot budget. The minimum number of beams is computed at runtime by the
// solver, never stored here -- tests assert the values quoted in the blurbs.

export const LEVELS = [
  {
    id: 'classic',
    name: 'The Invisible Twelve',
    blurb: 'Any diagonal beam. Three shots. Exactly enough, if you never waste one.',
    budget: 3,
    filter: () => true,
  },
  {
    id: 'corners',
    name: 'Corner to Corner',
    blurb: 'Only beams that pass through all three layers. Three shots.',
    budget: 3,
    filter: (beam) => beam.kind === 'space',
  },
  {
    id: 'long',
    name: 'Long Shots Only',
    blurb: 'Only beams that cross the whole cube. The machine needs one more shot to corner here: four.',
    budget: 4,
    filter: (beam) => beam.length === 3,
  },
  {
    id: 'two',
    name: 'Prove It Cannot Be Done',
    blurb: 'Any beam, but only two shots. You will lose. Find out exactly why.',
    budget: 2,
    filter: () => true,
  },
];

export function getLevel(id) {
  const level = LEVELS.find((l) => l.id === id);
  if (!level) throw new Error(`Unknown case: ${id}`);
  return level;
}
