/**
 * GitHub-compatible heading slugger.
 *
 * Reproduces GitHub's markdown heading-id algorithm: lowercase, strip
 * punctuation (keeping letters/digits/spaces/underscore/hyphen), then
 * replace each space with a hyphen WITHOUT collapsing the result. This
 * matters because a stripped character (e.g. an em dash or "&") leaves
 * behind a run of spaces that becomes a run of hyphens, not a single one:
 *
 *   "Chapter 3 — Local Airspace & Traffic Evidence"
 *   -> "chapter-3--local-airspace--traffic-evidence"
 *
 * METHODOLOGY.md's own internal links were hand-written assuming exactly
 * this algorithm, so this function must match GitHub's output exactly.
 */
function githubSlug(headingText, seen) {
  let slug = headingText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/ /g, '-');

  if (seen.has(slug)) {
    const n = seen.get(slug) + 1;
    seen.set(slug, n);
    slug = `${slug}-${n}`;
  } else {
    seen.set(slug, 0);
  }
  return slug;
}
