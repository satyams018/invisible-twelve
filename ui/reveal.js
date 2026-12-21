// The reveal's headline. It leads with the outcome, so a player who lost
// sees where at once, without reading the whole timeline first.

/**
 * @param {{ solved: boolean, letter?: string, shots: number, losingTurn?: number|null, branch?: boolean }} r
 *   losingTurn: index of the shot where control was lost, -1 if the case
 *   cannot be won, null/undefined if control was never lost.
 */
export function revealHeading({ solved, letter, shots, losingTurn, branch }) {
  if (branch) return 'An alternative timeline.';
  if (solved) return `It was ${letter}, in ${shots} ${shots === 1 ? 'shot' : 'shots'}. Every answer fit.`;
  if (losingTurn === -1) return 'This case cannot be won. Every answer fit.';
  if (Number.isInteger(losingTurn)) return `You lost control at shot ${losingTurn + 1}. Every answer still fit.`;
  return 'Every answer fit.';
}
