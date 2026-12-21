// Per-game view state. Every path that puts a different game on screen (a new
// game, a shared link, a rewind, putting the original back) starts from this,
// so nothing from the previous game leaks in: an error banner, a held card, a
// what-if note about a timeline that is no longer shown.

/** The view fields a game starts with. `keep` overrides some, e.g. the transcript "Put the original back" restores. */
export function freshView(keep = {}) {
  return {
    tour: false,
    selected: null,
    hint: null,
    pins: [],
    swapped: false,
    original: null,
    secret: null,
    countForMe: false,
    error: null,
    conflict: null,
    branch: null,
    ...keep,
  };
}

/** A link to the game in `transcript`, built from the page address whatever its hash holds now. */
export function gameLink(href, transcript) {
  const url = new URL(href);
  url.hash = `g=${encodeURIComponent(transcript)}`;
  return url.href;
}
