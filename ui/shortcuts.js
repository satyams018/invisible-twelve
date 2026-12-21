// Text for the keyboard shortcuts. The keydown handler in app.js binds the
// keys; this only names them, so it can be tested without a DOM.

/** One line naming the shortcuts that work on `screen`, or '' if there are none. */
export function shortcutHint(screen) {
  if (screen === 'play') return 'Keys: F fires the selected beam, U undoes the last shot.';
  if (screen === 'reverse') return 'Keys: type the reading (0 to 3) to answer, U undoes the last answer.';
  return '';
}
