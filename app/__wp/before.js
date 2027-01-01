(function sameStart(view, address) {
  // On a public page the app sits in a folder, but its router expects to be at the top.
  if (address) window.history.replaceState(null, '', address);
  // A window of another width would show another layout.
  if (window === top && !address && Math.abs(innerWidth - view.width) > 8) location.replace(`/__wp/frame.html#${encodeURIComponent(location.pathname)}`);
  try { localStorage.clear(); } catch { /* not allowed here, so nothing is stored either */ }
  // Captured in light mode, whatever this computer prefers.
  const ask = window.matchMedia.bind(window);
  window.matchMedia = (query) => ask(query.replace(/\(prefers-color-scheme:\s*dark\)/g, 'not all').replace(/\(prefers-color-scheme:\s*light\)/g, 'all'));
})({"width":1280,"height":900}, '/'); (function steadyPage() {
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
})();