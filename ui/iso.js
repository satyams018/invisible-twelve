// Cube drawing. Pure functions that return SVG markup strings.
//
// Frame: x runs down-right, y runs down-left, z runs up. The (0,0,0) corner is
// marked with a fixed square so turning attention never relabels the frame.
//
// A true isometric view maps (x,y,z) and (x+1,y+1,z+1) to the same point, so
// beads would hide each other. These dimetric axes were chosen by searching
// angles and scales for the largest minimum gap between the 27 cell centres
// (0.55 cell widths; a bead is 0.4 wide).

const RAD = Math.PI / 180;
const AX = [Math.cos(26 * RAD), Math.sin(26 * RAD)];
const AY = [-0.55 * Math.cos(60 * RAD), 0.55 * Math.sin(60 * RAD)];
const AZ = 0.95;

export function project([x, y, z], s) {
  return [(x * AX[0] + y * AY[0]) * s, (x * AX[1] + y * AY[1] - z * AZ) * s];
}

const pt = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

/** Wire cage around cells 0..2, corners at -0.5 and 2.5. */
function cage(s, cls = 'cage') {
  const lo = -0.5;
  const hi = 2.5;
  const c = (x, y, z) => project([x, y, z], s);
  const edges = [
    [[lo, lo, lo], [hi, lo, lo]], [[lo, lo, lo], [lo, hi, lo]], [[hi, lo, lo], [hi, hi, lo]], [[lo, hi, lo], [hi, hi, lo]],
    [[lo, lo, hi], [hi, lo, hi]], [[lo, lo, hi], [lo, hi, hi]], [[hi, lo, hi], [hi, hi, hi]], [[lo, hi, hi], [hi, hi, hi]],
    [[lo, lo, lo], [lo, lo, hi]], [[hi, lo, lo], [hi, lo, hi]], [[lo, hi, lo], [lo, hi, hi]], [[hi, hi, lo], [hi, hi, hi]],
  ];
  return edges
    .map(([a, b]) => {
      const pa = c(...a);
      const pb = c(...b);
      return `<line class="${cls}" x1="${pa[0].toFixed(1)}" y1="${pa[1].toFixed(1)}" x2="${pb[0].toFixed(1)}" y2="${pb[1].toFixed(1)}"/>`;
    })
    .join('');
}

/** Floor grid lines at z = -0.5 so heights read clearly. */
function floor(s) {
  const lines = [];
  for (let i = 0.5; i < 2.5; i += 1) {
    const a = project([i, -0.5, -0.5], s);
    const b = project([i, 2.5, -0.5], s);
    const c = project([-0.5, i, -0.5], s);
    const d = project([2.5, i, -0.5], s);
    lines.push(`<polyline class="floor" points="${pt(a)} ${pt(b)}"/>`, `<polyline class="floor" points="${pt(c)} ${pt(d)}"/>`);
  }
  return lines.join('');
}

/** Axis labels with distinct end shapes, and the fixed origin marker. */
function axes(s) {
  const o = project([-0.5, -0.5, -0.5], s);
  const ex = project([3.1, -0.5, -0.5], s);
  const ey = project([-0.5, 3.1, -0.5], s);
  const ez = project([-0.5, -0.5, 3.0], s);
  return `
    <rect class="origin" x="${(o[0] - 5).toFixed(1)}" y="${(o[1] - 5).toFixed(1)}" width="10" height="10"><title>Fixed corner (0,0,0)</title></rect>
    <text class="axis" x="${ex[0] + 4}" y="${ex[1] + 4}">x</text>
    <text class="axis" x="${ey[0] - 14}" y="${ey[1] + 4}">y</text>
    <text class="axis" x="${ez[0] - 4}" y="${ez[1] - 6}">z</text>`;
}

/**
 * Draw the cube.
 *  cells: array of { cell:[x,y,z], kind:'solid'|'ring'|'ghost'|'gone'|'new', label? }
 *  beams: array of { cells, kind:'fired'|'preview'|'hint', label? }
 */
export function cubeSVG({ size = 70, cells = [], beams = [], title = '', showAxes = true, className = '' }) {
  const s = size;
  const pad = s * 0.9;
  const corners = [];
  for (const x of [-0.5, 2.5]) for (const y of [-0.5, 2.5]) for (const z of [-0.5, 2.5]) corners.push(project([x, y, z], s));
  const minX = Math.min(...corners.map((c) => c[0]));
  const minY = Math.min(...corners.map((c) => c[1]));
  const w = Math.max(...corners.map((c) => c[0])) - minX + pad * 2;
  const h = Math.max(...corners.map((c) => c[1])) - minY + pad * 2;
  const ox = pad - minX;
  const oy = pad - minY;
  const all = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) all.push([x, y, z]);
  const byCell = new Map(cells.map((c) => [c.cell.join(''), c]));
  // Painter's order: far cells (small x+y+z) first.
  all.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]) || a[2] - b[2]);

  const dots = all
    .map((cell) => {
      const [px, py] = project(cell, s);
      // Depth cue: nearer cells (larger x+y+z) are drawn slightly larger.
      const r = s * (0.17 + 0.009 * (cell[0] + cell[1] + cell[2]));
      const info = byCell.get(cell.join(''));
      const name = `(${cell.join(',')})`;
      if (!info) return `<circle class="cell" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${(s * 0.035).toFixed(1)}"/>`;
      const label = info.label !== undefined ? `<text class="cell-count" x="${px.toFixed(1)}" y="${(py + s * 0.07).toFixed(1)}">${info.label}</text>` : '';
      return `<g class="bead ${info.kind}"><title>${name}${info.title ? ` ${info.title}` : ''}</title><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${r.toFixed(1)}"/>${label}</g>`;
    })
    .join('');

  const rays = beams
    .map((b) => {
      const a = b.cells[0];
      const z = b.cells[b.cells.length - 1];
      const d = b.cells[1].map((v, i) => v - a[i]);
      // Extend half a step beyond each end so the beam visibly enters and exits.
      const p0 = project(a.map((v, i) => v - d[i] * 0.75), s);
      const p1 = project(z.map((v, i) => v + d[i] * 0.75), s);
      const tag = b.label !== undefined ? `<text class="beam-tag ${b.kind}" x="${(p1[0] + 6).toFixed(1)}" y="${(p1[1] + 4).toFixed(1)}">${b.label}</text>` : '';
      return `<line class="beam ${b.kind}" x1="${p0[0].toFixed(1)}" y1="${p0[1].toFixed(1)}" x2="${p1[0].toFixed(1)}" y2="${p1[1].toFixed(1)}"/>${tag}`;
    })
    .join('');

  return `<svg class="cube ${className}" viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}" role="img" aria-label="${title}">
    <g transform="translate(${ox.toFixed(1)},${oy.toFixed(1)})">
      ${floor(s)}${cage(s)}${showAxes ? axes(s) : ''}${dots}${rays}
    </g></svg>`;
}

/** Three 3x3 layer diagrams (z = 0, 1, 2), the flat view used on cards and in print. */
export function layersSVG(cells, { size = 12, highlight = [] } = {}) {
  const occupied = new Set(cells.map((c) => c.join('')));
  const marked = new Set(highlight.map((c) => c.join('')));
  const gap = size;
  const grid = size * 3;
  const w = grid * 3 + gap * 2;
  const parts = [];
  for (let z = 0; z < 3; z++) {
    const gx = z * (grid + gap);
    parts.push(`<text class="layer-label" x="${gx + grid / 2}" y="${grid + size * 1.1}">z${z}</text>`);
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        const k = `${x}${y}${z}`;
        const cls = occupied.has(k) ? (marked.has(k) ? 'on mark' : 'on') : 'off';
        // Rows are x (top to bottom), columns are y (left to right).
        parts.push(`<rect class="lc ${cls}" x="${gx + y * size}" y="${x * size}" width="${size - 1}" height="${size - 1}"/>`);
      }
    }
    parts.push(`<rect class="lc-origin" x="${gx - 1}" y="-1" width="${size * 0.45}" height="${size * 0.45}"/>`);
  }
  return `<svg class="layers" viewBox="-2 -2 ${w + 4} ${grid + size * 1.4 + 4}" aria-hidden="true">${parts.join('')}</svg>`;
}
