/*
 * Follows elements through time.
 *
 * Nothing in a page says "this is the same button as last week": classes get renamed, text is
 * rewritten, things move. So each element is compared with the ones seen before on everything that
 * identifies it, and the best pairs win. An element that is missing for a few versions, because a
 * commit broke the page for example, can still be picked up again.
 */
const KEEP_MISSING_FOR = 15;
const ENOUGH = 0.45;

const SURELY = 0.85;

/** Share of what two sets have in common. Nothing to compare gives null. */
function overlap(a, b) {
  if (a.size === 0 && b.size === 0) return null;
  let shared = 0;
  for (const item of a) if (b.has(item)) shared += 1;
  return shared / (a.size + b.size - shared);
}

const words = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** React makes up ids such as `:r1:`, `«r1»` and `_r_1_` anew on every load. What is around them was written by a person. */
export function steadyId(id) {
  const kept = id.replace(/:[rR]\w*:|«[rR]\w*»|_[rR]_\w+?_/g, '');
  return kept === id ? id : kept.replace(/^[\w-]*-$|^-*$/, '');
}

const facts = new WeakMap();
/** What identifies an element, worked out once. `grid-cell-3` and `grid_cell` share their parts. */
function factsOf(element) {
  if (!facts.has(element)) {
    facts.set(element, {
      id: steadyId(element.id), classes: new Set(element.classes.flatMap(words)), own: new Set(words(element.ownText)), all: new Set(words(element.text)),
      exactly: JSON.stringify([element.tag, steadyId(element.id), element.classes, element.ownText, element.text, element.box.map(Math.round)]),
    });
  }
  return facts.get(element);
}

function closeness(a, b) {
  const dx = a.box[0] + a.box[2] / 2 - (b.box[0] + b.box[2] / 2);
  const dy = a.box[1] + a.box[3] / 2 - (b.box[1] + b.box[3] / 2);
  const place = Math.exp(-Math.hypot(dx, dy) / 160);
  const size = (Math.min(a.box[2], b.box[2]) / Math.max(a.box[2], b.box[2]))
    * (Math.min(a.box[3], b.box[3]) / Math.max(a.box[3], b.box[3]));
  return 0.6 * place + 0.4 * size;
}

/** How likely it is that two elements are the same one, from 0 to 1. */
export function likeness(a, b, parentsMatch) {
  const [one, other] = [factsOf(a), factsOf(b)];
  const near = closeness(a, b);
  // Boxes share class words such as `flex` all over a page. When no word of their text is the same, they
  // have to look alike in the code and be in about the same place.
  const nothingInCommon = one.all.size > 0 && other.all.size > 0 && overlap(one.all, other.all) === 0 && !(one.id && one.id === other.id);
  if (nothingInCommon && near < 0.8 && (near < 0.3 || (overlap(one.classes, other.classes) ?? 0) < 0.5)) return 0;
  let total = 0; let sum = 0;
  const add = (weight, value) => { if (value !== null) { total += weight; sum += weight * value; } };
  add(2.5, a.tag === b.tag ? 1 : 0);
  if (one.id || other.id) add(4, one.id === other.id ? 1 : 0);
  add(3, overlap(one.classes, other.classes));
  if (a.ownText || b.ownText) add(2.5, overlap(a.ownText ? one.own : one.all, b.ownText ? other.own : other.all));
  else add(1, overlap(one.all, other.all));
  add(2, near);
  if (parentsMatch !== null) add(1.5, parentsMatch ? 1 : 0);
  return sum / total;
}

/** Elements that did not change at all, so that the slow comparison is only for the rest. */
function unchanged(elements, open) {
  const waiting = new Map();
  for (const candidate of open) {
    const key = factsOf(candidate.last).exactly;
    if (!waiting.has(key)) waiting.set(key, []);
    waiting.get(key).push(candidate);
  }
  const trackOf = new Map();
  for (const element of elements) {
    const candidate = waiting.get(factsOf(element).exactly)?.shift();
    if (candidate) trackOf.set(element.index, candidate);
  }
  return trackOf;
}

/** Best pairs first, each element and each track used once. */
function pair(elements, open, at, known, parentOf) {
  const trackOf = new Map(known);
  const taken = new Set(known.values());
  const pairs = [];
  for (const element of elements) {
    if (trackOf.has(element.index)) continue;
    for (const candidate of open) {
      if (taken.has(candidate)) continue;
      const score = likeness(candidate.last, element, parentOf ? parentOf(element) === candidate.parentTrack : null)
        - (at - candidate.lastSeen - 1) * 0.01;
      if (score >= ENOUGH) pairs.push({ score, element, candidate });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  for (const { element, candidate } of pairs) {
    if (trackOf.has(element.index) || taken.has(candidate)) continue;
    trackOf.set(element.index, candidate);
    taken.add(candidate);
  }
  return trackOf;
}

/** Which element of the captured page each live element is. Only sure matches: a guess would show the wrong history. */
export function sameNow(captured, live) {
  const open = captured.map((last) => ({ last }));
  const found = unchanged(live, open);
  const taken = new Set(found.values());
  for (const element of live) {
    if (found.has(element.index)) continue;
    let best = null; let bestScore = SURELY;
    for (const candidate of open) {
      if (taken.has(candidate) || candidate.last.tag !== element.tag || candidate.last.ownText !== element.ownText) continue;
      if ((overlap(factsOf(candidate.last).all, factsOf(element).all) ?? 1) < 0.5) continue;
      const score = likeness(candidate.last, element, null);
      if (score > bestScore) { best = candidate; bestScore = score; }
    }
    if (best) { found.set(element.index, best); taken.add(best); }
  }
  return new Map([...found].map(([index, { last }]) => [index, last.index]));
}

/** @param {{elements: object[]}[]} versions oldest first */
export function track(versions) {
  const tracks = [];
  versions.forEach(({ elements }, at) => {
    const open = tracks.filter((candidate) => at - candidate.lastSeen <= KEEP_MISSING_FOR);
    // First on their own merits, at any depth: an element that got a new wrapper is still itself.
    // Then again, now that parents are known, which settles elements that look alike.
    const same = unchanged(elements, open);
    const first = pair(elements, open, at, same, null);
    const trackOf = pair(elements, open, at, same, (element) => (element.parent < 0 ? null : first.get(element.parent)));
    for (const element of elements) {
      if (!trackOf.has(element.index)) {
        const fresh = { id: tracks.length, seen: [] };
        tracks.push(fresh);
        trackOf.set(element.index, fresh);
      }
      const found = trackOf.get(element.index);
      found.last = element;
      found.lastSeen = at;
      found.seen.push({ at, index: element.index });
    }
    for (const element of elements) trackOf.get(element.index).parentTrack = element.parent < 0 ? null : trackOf.get(element.parent);
  });
  return tracks.map(({ id, seen }) => ({ id, seen }));
}
