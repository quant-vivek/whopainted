/** Runs in the page before the app, so that it starts out the way it was captured. */
export function sameStart(view, address) {
  // On a public page the app sits in a folder, but its router expects to be at the top.
  if (address) window.history.replaceState(null, '', address);
  // A window of another width would show another layout.
  if (window === top && !address && Math.abs(innerWidth - view.width) > 8) location.replace(`/__wp/frame.html#${encodeURIComponent(location.pathname)}`);
  try { localStorage.clear(); } catch { /* not allowed here, so nothing is stored either */ }
  // Captured in light mode, whatever this computer prefers.
  const ask = window.matchMedia.bind(window);
  window.matchMedia = (query) => ask(query.replace(/\(prefers-color-scheme:\s*dark\)/g, 'not all').replace(/\(prefers-color-scheme:\s*light\)/g, 'all'));
}
