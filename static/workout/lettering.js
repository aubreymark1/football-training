/* Build SVG outlines from the letterforms in a first-party score image. */
(() => {
  'use strict';

  const cutoff = 160.5;
  const tolerance = 0.01;

  async function readPixels(image, width, height) {
    if (image.data && image.width === width && image.height === height) return image.data;
    if (typeof image.decode === 'function') await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.drawImage(image, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  }

  function grayscaleCrop(rgba, sourceWidth, box) {
    const stride = box.width + 2;
    const grid = new Float32Array(stride * (box.height + 2)).fill(255);
    for (let y = 0; y < box.height; y++) {
      let source = 4 * ((box.y + y) * sourceWidth + box.x);
      let target = (y + 1) * stride + 1;
      for (let x = 0; x < box.width; x++, target++, source += 4) {
        const luma = (54 * rgba[source] + 183 * rgba[source + 1] + 19 * rgba[source + 2]) / 256;
        grid[target] = 255 + (luma - 255) * rgba[source + 3] / 255;
      }
    }
    return grid;
  }

  function contourPaths(grid, width, height) {
    const stride = width + 2;
    const links = new Map();
    // An edge ID identifies its first pixel and direction. Adjacent cells therefore
    // meet at the same crossing, even when that crossing is between pixel centers.
    function join(a, b) {
      if (!links.has(a)) links.set(a, []);
      if (!links.has(b)) links.set(b, []);
      links.get(a).push(b);
      links.get(b).push(a);
    }
    for (let y = 0; y <= height; y++) {
      for (let x = 0; x <= width; x++) {
        const i = y * stride + x;
        const a = grid[i] - cutoff, b = grid[i + 1] - cutoff;
        const c = grid[i + stride + 1] - cutoff, d = grid[i + stride] - cutoff;
        const crossings = [];
        if ((a < 0) !== (b < 0)) crossings.push(2 * i);                   // top
        if ((b < 0) !== (c < 0)) crossings.push(2 * (i + 1) + 1);         // right
        if ((d < 0) !== (c < 0)) crossings.push(2 * (i + stride));       // bottom
        if ((a < 0) !== (d < 0)) crossings.push(2 * i + 1);              // left
        if (crossings.length === 2) {
          join(crossings[0], crossings[1]);
        } else if (crossings.length === 4) {
          // The bilinear saddle distinguishes a diagonal pen stroke from the gap
          // between two strokes. For a perfectly symmetric saddle, keep ink joined.
          const saddle = a * c - b * d;
          if (saddle > 0 || (saddle === 0 && a < 0)) {
            join(crossings[0], crossings[1]);
            join(crossings[2], crossings[3]);
          } else {
            join(crossings[0], crossings[3]);
            join(crossings[1], crossings[2]);
          }
        }
      }
    }
    function crossingPoint(edge) {
      const index = Math.floor(edge / 2);
      const down = edge % 2 === 1;
      const next = index + (down ? stride : 1);
      const fraction = (cutoff - grid[index]) / (grid[next] - grid[index]);
      return [index % stride - 0.5 + (down ? 0 : fraction),
        Math.floor(index / stride) - 0.5 + (down ? fraction : 0)];
    }
    const visited = new Set();
    const paths = [];
    for (const start of links.keys()) {
      if (visited.has(start)) continue;
      const ring = [];
      let edge = start, previous = -1;
      do {
        visited.add(edge);
        ring.push(crossingPoint(edge));
        const [a, b] = links.get(edge);
        const next = a === previous ? b : a;
        previous = edge;
        edge = next;
      } while (edge !== start);
      const polygon = simplifyRing(ring);
      paths.push('M' + polygon.map(([x, y]) => `${round(x)},${round(y)}`).join(' ') + 'Z');
    }
    return paths.join('');
  }

  const round = value => Math.round(value * 100) / 100;

  // Polygon simplification keeps the interpolation's subpixel edge positions.
  // Closing a ring before simplification gives the shape a repeatable seam.
  function simplifyRing(ring) {
    if (ring.length < 5) return ring;
    const points = [...ring, ring[0]];
    const keep = new Uint8Array(points.length);
    keep[0] = keep[points.length - 1] = 1;
    const spans = [[0, points.length - 1]];
    while (spans.length) {
      const [start, end] = spans.pop();
      const [x, y] = points[start];
      const dx = points[end][0] - x, dy = points[end][1] - y;
      const denominator = dx * dx + dy * dy;
      let split = -1, greatest = tolerance * tolerance;
      for (let i = start + 1; i < end; i++) {
        const px = points[i][0] - x, py = points[i][1] - y;
        const along = denominator ? Math.max(0, Math.min(1, (px * dx + py * dy) / denominator)) : 0;
        const difference = (px - along * dx) ** 2 + (py - along * dy) ** 2;
        if (difference > greatest) { greatest = difference; split = i; }
      }
      if (split !== -1) {
        keep[split] = 1;
        spans.push([start, split], [split, end]);
      }
    }
    const simplified = ring.filter((_, i) => keep[i]);
    return simplified.length >= 3 ? simplified : ring;
  }

  // Accept a decoded image, a loadable HTMLImageElement, or matching RGBA ImageData.
  // Coordinates are relative to each glyph box. Render d with the evenodd fill rule.
  async function trace(image, manifest) {
    const {referenceWidth, referenceHeight, phrases} = manifest;
    const rgba = await readPixels(image, referenceWidth, referenceHeight);
    const result = [];
    for (const phrase of phrases) {
      const rows = {};
      for (const [language, boxes] of Object.entries(phrase.rows)) {
        rows[language] = boxes.map(box => {
          const {syllable, width, height} = box;
          const grid = grayscaleCrop(rgba, referenceWidth, box);
          return {syllable, width, height, d: contourPaths(grid, width, height)};
        });
      }
      result.push({number: phrase.number, rows});
    }
    return result;
  }

  globalThis.LingnanLettering = Object.freeze({trace});
})();
