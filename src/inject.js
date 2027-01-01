/** Puts our scripts before everything else in a page. Leaving out the head tag is allowed in HTML, and some pages do. */
export function inject(page, tags) {
  for (const place of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i, /<!doctype[^>]*>/i]) {
    if (place.test(page)) return page.replace(place, (found) => found + tags);
  }
  return tags + page;
}
