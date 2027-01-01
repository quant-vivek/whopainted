/* Runs inside the page. Lists every visible element with what identifies it and how it looks. */
export function snapshotPage() {
  const LOOK = ['color', 'background-color', 'background-image', 'font-family', 'font-size', 'font-weight',
    'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration-line', 'border-radius',
    'fill', 'stroke', 'border-top', 'border-bottom', 'border-left', 'border-right', 'box-shadow', 'padding', 'opacity', 'display'];
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'BR', 'TITLE', 'HEAD', 'IFRAME']);
  const elements = [];
  for (const old of document.querySelectorAll('[data-wp]')) old.removeAttribute('data-wp');

  /** An icon or a chart is one thing to a person, not a pile of lines. This tells whether the drawing changed. */
  const drawingOf = (svg) => {
    const lines = [...svg.querySelectorAll('*')].map((line) => { const { fill, stroke, opacity } = getComputedStyle(line); return [line.tagName, line.getAttribute('d'), line.textContent, fill, stroke, opacity].join(); }).join(';');
    let sum = 0;
    for (let at = 0; at < lines.length; at += 1) sum = (Math.imul(sum, 31) + lines.charCodeAt(at)) | 0;
    return sum;
  };

  const brush = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const mixed = new Map();
  /** The colour that is left when one is painted over another, in any notation the browser knows. */
  const over = (colour, below) => {
    const key = `${colour}/${below}`;
    if (!mixed.has(key)) {
      for (const paint of [below, colour]) { brush.fillStyle = paint; brush.fillRect(0, 0, 1, 1); }
      mixed.set(key, `rgb(${[...brush.getImageData(0, 0, 1, 1).data].slice(0, 3).join(', ')})`);
    }
    return mixed.get(key);
  };

  const visit = (node, parent, behind) => {
    if (SKIP.has(node.tagName)) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return;
    const box = node.getBoundingClientRect();
    let index = parent;
    const paper = over(style.backgroundColor, behind);
    if (box.width >= 4 && box.height >= 4 && node !== document.body) {
      index = elements.length;
      node.setAttribute('data-wp', String(index));
      const ownText = [...node.childNodes].filter((child) => child.nodeType === 3)
        .map((child) => child.textContent.trim()).join(' ').trim();
      elements.push({
        index,
        parent,
        tag: node.tagName.toLowerCase(),
        id: node.id || '',
        classes: [...node.classList],
        ownText,
        text: node.textContent.replace(/\s+/g, ' ').trim().slice(0, 300),
        box: [box.left + scrollX, box.top + scrollY, box.width, box.height].map((value) => Math.round(value * 100) / 100),
        look: Object.fromEntries(LOOK.map((name) => [name, style.getPropertyValue(name)])),
        behind,
        paper,
        ...(node.tagName.toLowerCase() === 'svg' && { drawing: drawingOf(node) }),
      });
    }
    if (node.tagName.toLowerCase() === 'svg') return;
    for (const child of node.children) visit(child, index, paper);
  };
  visit(document.body, -1, over(getComputedStyle(document.documentElement).backgroundColor, 'white'));
  return elements;
}
