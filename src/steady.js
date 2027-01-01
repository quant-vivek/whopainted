/*
 * Runs inside the page before anything else. Random numbers come out the same on every load.
 *
 * Each place in the code gets its own sequence. With one shared sequence, anything new that asks for
 * a number would shift all numbers after it, and a chart filled with sample data would look
 * redesigned. A built file is one long line, so a place is a stretch of calls close to each other.
 */
export function steadyPage() {
  const FIRST = 1043618065; // a small seed gives numbers close to zero at first
  const NEAR = 300;
  const places = new Map();
  Math.random = () => {
    const [, caller = '', column = '0'] = /^(.*?):(\d+)\)?$/.exec(new Error().stack.split('\n')[2] ?? '') ?? [];
    const at = Number(column);
    if (!places.has(caller)) places.set(caller, []);
    let place = places.get(caller).find(({ from, to }) => at > from - NEAR && at < to + NEAR);
    if (!place) { place = { from: at, to: at, seed: FIRST }; places.get(caller).push(place); }
    place.from = Math.min(place.from, at); place.to = Math.max(place.to, at);
    place.seed = (place.seed * 16807) % 2147483647;
    return place.seed / 2147483647;
  };
}

/** Runs inside the page too. Every version opens at the same moment. Time does pass, since some charts draw themselves by the clock. */
export function sameDay(start) {
  const RealDate = Date;
  const shift = start - RealDate.now();
  window.Date = class extends RealDate {
    constructor(...given) { if (given.length === 0) super(RealDate.now() + shift); else super(...given); }
    static now() { return RealDate.now() + shift; }
  };
}
