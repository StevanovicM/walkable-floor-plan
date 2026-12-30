/* The model: walls, floors, doors and furniture as meshes, built from what plan.cjs worked out.
   All inputs are plan centimetres: x right, y down the sheet, z up. Every piece of furniture is drawn in its own frame: back at y = 0, front towards +y, middle at x = 0. */
const HOME = Plan.read(PLAN), H = HOME.H;

/* ---- materials: c tint · t texture, s its real size in m · r roughness (has one = reflects its room) · m metalness
        lm light-map dots per metre (default 40; [across, up] for folds) · two = seen from both sides · unlit = brightness, takes no light ---- */
const MATS = {
  wall: { c: '#f2efe9' }, ceiling: { c: '#f8f6f2', lm: 20 }, facade: { c: '#eeebe5' }, walltile: { t: 'walltile', s: 2.4, r: .3 },
  herringbone: { t: 'herringbone', s: 2.4, r: .4, lm: 80 }, planks: { t: 'planks', s: 2.4, r: .4, lm: 80 }, tile: { t: 'tile', s: 2.4, r: .33 }, carpet: { c: '#cdc4b6', t: 'rug', s: .7 },
  wood: { t: 'wood', s: 1.83, r: .55 }, white: { c: '#f3f1ec', r: .45 }, fronts: { c: '#cfc8bb', r: .5 }, frame: { c: '#f6f6f4', r: .35 }, stone: { c: '#e9e6e0', r: .22 }, ceramic: { c: '#f7f6f3', r: .12 }, entry: { c: '#b9b1a4', r: .5 },
  steel: { c: '#c9c9c6', r: .32, m: 1 }, chrome: { c: '#e2e2e0', r: .12, m: 1 }, black: { c: '#1d1d1f', r: .45 }, screen: { c: '#08080a', r: .12 }, dark: { c: '#2b2a29' },
  sofa: { c: '#d3c9ba', t: 'linen', s: .27 }, bed: { c: '#bfb3a2', t: 'linen', s: .27 }, linen: { c: '#f6f2ea', t: 'linen', s: .27 }, sheet: { c: '#f6f2ea', t: 'linen', s: .27, two: 1 }, duvet: { c: '#e6dfd3', t: 'linen', s: .27, two: 1 },
  throw: { c: '#a8937e', t: 'linen', s: .27, two: 1 }, cushion: { c: '#9d8a78', t: 'linen', s: .27 }, curtain: { c: '#ece5d9', t: 'linen', s: .27, two: 1, lm: [110, 14] }, towel: { c: '#c9bba7', t: 'linen', s: .27, two: 1 }, rug: { c: '#e0d6c7', t: 'rug', s: .7 }, mat: { c: '#6f675d', t: 'rug', s: .4 },
  pot: { c: '#d9d2c6' }, soil: { c: '#3b2f27' }, clay: { c: '#b56a48' }, sand: { c: '#d9b98c' }, ink: { c: '#3c3f45' }, orange: { c: '#d9812e', r: .45 }, pear: { c: '#a9b34a', r: .45 },
  leaf: { c: '#5c8a4a', r: .5, two: 1, lm: 25 }, herb: { c: '#7ba35f', r: .5, two: 1, lm: 25 }, stem: { c: '#5a6b3c', lm: 20 },
  glow: { c: '#fff1da', unlit: 5 }, shade: { c: '#f6d9ab', unlit: 1.5 }, glass: { c: '#000', r: .02, glass: 1, unlit: 1 }, cap: { c: '#f4f3f0', unlit: 1, flat: 1 }, out: { c: '#dddbd6', unlit: 1, flat: 1 },
};
const matOf = name => MATS[name.split(':')[0]], paintOf = name => name.split(':')[1] || HOME.colors[name], tintOf = name => paintOf(name) || matOf(name).c || '#fff';   // "wood:#8a6248" is wood in another colour

/* ---- geometry kit ---- */
const { Vector3: V3, Matrix4: M4, PlaneGeometry: Plane } = THREE;
const parts = [], lamps = [], windows = [], mirrors = [], doors = [];
let T = new M4(), door = null, ghost = 0, roof = false, place = null, seed = 7;
const rad = d => d * Math.PI / 180, { clamp } = Plan;
const rnd = (a = 1, b = 0) => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return b + (a - b) * ((t ^ t >>> 14) >>> 0) / 4294967296; };

const keep = (mat, geo) => { geo.applyMatrix4(T); parts.push({ mat, geo, door, ghost, roof, room: place }); };   // ghost: takes light but blocks none (a door would leave its shadow behind when it moves). 1 = lit where it stands, 2 = lit where it is when shut
function add(mat, geo) {
  if (geo.index) geo = geo.toNonIndexed();
  geo.setAttribute('uv1', geo.attributes.uv);                       // the shape's own 0..1 layout becomes its patch in the light map
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2), s = matOf(mat).s || 1; geo.computeBoundingBox();
  const size = geo.boundingBox.getSize(new V3()).toArray(), o = [rnd(9), rnd(9)], P = p.array, a = new V3(), b = new V3(), c = new V3();
  for (let i = 0; i < p.count; i += 3) {                            // true-scale box projection, grain along the longest side
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const n = b.cross(c).toArray().map(Math.abs), k = n.indexOf(Math.max(...n)), [u, v] = [0, 1, 2].filter(q => q !== k).sort((q, w) => size[w] - size[q]);
    for (let j = i; j < i + 3; j++) { uv[j * 2] = P[j * 3 + u] / s + o[0]; uv[j * 2 + 1] = P[j * 3 + v] / s + o[1]; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); keep(mat, geo);
}
// runs fn in a frame with its origin at x, y (height z), turned deg clockwise on the sheet, tipped about its own x axis
const at = (x, y, deg, fn, z = 0, tip = 0) => { const old = T.clone(); T.multiply(new M4().makeTranslation(x / 100, z / 100, y / 100)).multiply(new M4().makeRotationY(-rad(deg))).multiply(new M4().makeRotationX(rad(tip))); fn(); T = old; };
const toPlan = (x, y, z = 0) => { const v = new V3(x / 100, z / 100, y / 100).applyMatrix4(T); return [v.x * 100, v.z * 100, v.y * 100]; };
const light = (x, y, z, r, power, down = 1) => lamps.push([...toPlan(x, y, z), r, power, down]);

const B = (mat, x0, y0, x1, y1, z0, z1, r = 0, seg = 2) => { const w = (x1 - x0) / 100, h = (z1 - z0) / 100, d = (y1 - y0) / 100; if (w > 0 && h > 0 && d > 0) add(mat, (r ? new THREE.RoundedBoxGeometry(w, h, d, seg, Math.min(r / 100, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d)).translate((x0 + x1) / 200, (z0 + z1) / 200, (y0 + y1) / 200)); };
const C = (mat, x, y, z0, z1, r, r2 = r, seg = 24) => add(mat, new THREE.CylinderGeometry(r2 / 100, r / 100, (z1 - z0) / 100, seg).translate(x / 100, (z0 + z1) / 200, y / 100));
const L = (mat, x, y, z, pts, sx = 1, sy = 1, seg = 28) => add(mat, new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0] / 100, p[1] / 100)), seg).scale(sx, 1, sy).translate(x / 100, z / 100, y / 100));
const U = (mat, pts, r, seg = pts.length * 5) => add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0] / 100, p[2] / 100, p[1] / 100)), false, 'centripetal'), seg, r / 100, 8));
const slab = (mat, x0, y0, x1, y1, z, hole) => {                    // horizontal sheet, optionally with an oval hole [x, y, rx, ry]
  const s = new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => new THREE.Vector2(p[0] / 100, -p[1] / 100))); if (hole) s.holes.push(new THREE.Path().absellipse(hole[0] / 100, -hole[1] / 100, hole[2] / 100, hole[3] / 100, 0, 2 * Math.PI));
  add(mat, new THREE.ShapeGeometry(s, 24).rotateX(-Math.PI / 2).translate(0, z / 100, 0));
};
function bow(mat, w, h, t, bend, y, z) { const g = new THREE.BoxGeometry(w / 100, h / 100, t / 100, 14, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - bend / 100 * (1 - (200 * p.getX(i) / w) ** 2)); g.computeVertexNormals(); add(mat, g.translate(0, z / 100, y / 100)); }
function pillow(mat, x, y, z, w, d, h, deg = 0, tip = 0) {
  const g = new THREE.BoxGeometry(2, 2, 2, 12, 1, 12), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getZ(i), f = Math.sqrt((1 - a ** 4) * (1 - b ** 4)); p.setXYZ(i, a * (1 - .07 * (1 - b * b)) * w / 200, p.getY(i) * f * h / 200, b * (1 - .07 * (1 - a * a)) * d / 200); }
  g.computeVertexNormals(); at(x, y, deg, () => add(mat, g), z, tip);
}
const folds = () => Array.from({ length: 5 }, () => [rnd(.16, -.16), rnd(.16, -.16), rnd(6), rnd(1, .4)]);
function cloth(mat, x0, y0, x1, y1, top, over, puff = .5, k = folds(), R = 4) {   // lies on a block and hangs over it: over = [left, back, right, front]; layers with the same k nest
  const w = x1 - x0 + over[0] + over[2], d = y1 - y0 + over[1] + over[3], g = new Plane(1, 1, Math.ceil(w / 5), Math.ceil(d / 5)), p = g.attributes.position, uv = g.attributes.uv;
  const bend = (s, a, b) => { const o = s < a ? a - s : s > b ? s - b : 0, t = Math.min(o / R, Math.PI / 2); return o ? [(s < a ? a : b) + Math.sign(s - a) * R * Math.sin(t), R * (1 - Math.cos(t)) + Math.max(0, o - R * Math.PI / 2)] : [s, 0]; };
  for (let i = 0; i < p.count; i++) {
    const s = x0 - over[0] + uv.getX(i) * w, t = y0 - over[1] + (1 - uv.getY(i)) * d, [x, a] = bend(s, x0, x1), [y, b] = bend(t, y0, y1), hang = Math.min(1, Math.max(a, b) / 14);
    const n = Math.max(-.6, k.reduce((q, [u, v, f, m]) => q + m * Math.sin(u * s + v * t + f), 0) * puff), wave = hang * 1.3 * Math.sin((a > b ? t : s) * .42);
    p.setXYZ(i, (x + (a > b ? Math.sign(s - x0 - 1) * wave : 0)) / 100, (top + 1 + n * (1 - hang) - Math.max(a, b)) / 100, (y + (b > a ? wave : 0)) / 100);
  }
  g.computeVertexNormals(); add(mat, g);
}
function drape(x0, x1, y, z1) {                                     // gathered curtain
  const g = new Plane(1, 1, Math.round((x1 - x0) * 1.3), 1), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = x0 + (x1 - x0) * uv.getX(i); p.setXYZ(i, x / 100, (uv.getY(i) ? z1 : 1.5) / 100, (y + 2.4 * Math.sin(x * .85) + .8 * Math.sin(x * .31)) / 100); }
  g.computeVertexNormals(); add('curtain', g);
}
function blade(mat, P, az, pitch, len, wid, droop) {                // one leaf, cupped along its rib and bending down
  const n = 7, g = new Plane(1, 1, 2, n), p = g.attributes.position, uv = g.attributes.uv, X = [[0, 0]];
  for (let i = 0; i < n; i++) { const a = rad(pitch - droop * (i + .5) / n); X.push([X[i][0] + Math.cos(a) * len / n, X[i][1] + Math.sin(a) * len / n]); }
  for (let i = 0; i < p.count; i++) {
    const v = uv.getY(i), [r, z] = X[Math.round(v * n)], s = uv.getX(i) * 2 - 1, half = wid / 2 * Math.sin(Math.PI * v ** .7) ** .8 || 0;
    p.setXYZ(i, (P[0] + Math.cos(az) * r - Math.sin(az) * s * half) / 100, (P[2] + z + Math.abs(s) * half * .3) / 100, (P[1] + Math.sin(az) * r + Math.cos(az) * s * half) / 100);
  }
  g.computeVertexNormals(); add(mat, g);
}
function greenery(x, y, z, { pot, high, n, h, len, spread, mat = 'leaf' }) {
  L('pot', x, y, z, [[0, 0], [pot * .72, 0], [pot * .8, 2], [pot, high - 1], [pot, high], [pot - 1.5, high], [pot - 2, high - 4]]); C('soil', x, y, z + high - 5, z + high - 3, pot - 1.6);
  for (let i = 0; i < n; i++) {
    let a = i * 2.4 + rnd(.5); const t = (i + .6) / n, r = spread * (1 - t * .75) * rnd(1.15, .85), top = high + h * (.3 + .7 * t) * rnd(1.05, .92);
    const hits = () => { for (let q = 5; q < r + len + 5; q += 5) { const [u, v] = toPlan(x + Math.cos(a) * q, y + Math.sin(a) * q); if (!HOME.roomAt(u, v)) return true; } };
    for (let k = 0; k < 20 && hits(); k++) a += 2.4;                 // leaves grow away from walls and railings
    const P = [x + Math.cos(a) * r, y + Math.sin(a) * r, z + top];
    U('stem', [[x + Math.cos(a) * 2, y + Math.sin(a) * 2, z + high - 4], [x + Math.cos(a) * r * .45, y + Math.sin(a) * r * .45, z + high + (top - high) * .7], P], pot > 8 ? .45 : .2, 8);
    blade(mat, P, a, 35 + t * 35, len * rnd(1.1, .8), len * .66 * rnd(1.1, .85), 75);
  }
}
// cupboard with nx × nz fronts and 3 mm joints; pull 'v' or 'h' adds black bars
function cab(mat, x0, y0, x1, y1, z0, z1, nx = 1, nz = 1, pull = '') {
  B(mat, x0, y0, x1, y1 - 1.8, z0, z1); if (z1 > 200) B('cap', x0, y0, x1, y1, z1 + .1, z1 + .3);   // from above: a lid in the colour of the cut walls
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const w = (x1 - x0) / nx, h = (z1 - z0) / nz, a = x0 + i * w + (i && .15), b = x0 + (i + 1) * w - (i < nx - 1 && .15), c = z0 + j * h + (j && .15), d = z0 + (j + 1) * h - (j < nz - 1 && .15); B(mat, a, y1 - 1.8, b, y1, c, d);
    if (pull === 'v') { const k = i % 2 ? a + 4 : b - 5; B('black', k, y1, k + 1, y1 + 2.4, 95, 125); } if (pull === 'h') B('black', (a + b) / 2 - 9, y1, (a + b) / 2 + 9, y1 + 2.2, d - 5, d - 4);
  }
}

/* ---- walls, floors, ceilings ---- */
// flat pieces that share one patch of light: quads = [[corner, corner, corner, corner]...] in [x, y, z], counter-clockwise from the front; m maps a corner to its texture and its patch
function panel(mat, quads, normal, toUv, toPatch) {
  const g = new THREE.BufferGeometry(), v = quads.flatMap(q => [0, 1, 2, 0, 2, 3].map(i => q[i])), set = (k, d, f) => g.setAttribute(k, new THREE.Float32BufferAttribute(v.flatMap(f), d));
  set('position', 3, p => [p[0] / 100, p[2] / 100, p[1] / 100]); set('normal', 3, () => normal); set('uv', 2, toUv); set('uv1', 2, toPatch); parts.push({ mat, geo: g, door: null, roof, room: place });
}
const wallMat = r => r.wall[0] === '#' ? 'wall:' + r.wall : r.wall, floorMat = r => r.floor;
const biggest = HOME.rooms.filter(r => !r.outdoor).sort((a, b) => b.m2 - a.m2)[0] || HOME.rooms[0], spanOf = r => [0, 1].map(c => { const v = r.loops[0].map(p => p[c]); return Math.max(...v) - Math.min(...v); }), alongX = spanOf(biggest)[0] > spanOf(biggest)[1];
const floorUv = mat => { const s = (matOf(mat).s || 1) * 100, k = Math.SQRT1_2; return mat.startsWith('herringbone') ? (x, y) => [(y + x) * k / s, (y - x) * k / s] : alongX ? (x, y) => [x / s, y / s] : (x, y) => [y / s, x / s]; };
function wallFace(w) {
  const r = w.room, z0 = r ? 0 : -22, ts = [...new Set([0, w.len, ...w.holes.flatMap(h => [h.t0, h.t1])])].sort((a, b) => a - b), e = .03, quads = [];
  const P = (t, z) => [w.a[0] + w.u[0] * t, w.a[1] + w.u[1] * t, z], q = (a, b, c, d) => d - c > .1 && quads.push([P(a - e, c - e), P(b + e, c - e), P(b + e, d + e), P(a - e, d + e)]);
  for (let i = 0; i < ts.length - 1; i++) if (ts[i + 1] - ts[i] > .05) { const m = (ts[i] + ts[i + 1]) / 2, h = w.holes.find(h => h.t0 < m && h.t1 > m); if (h) { q(ts[i], ts[i + 1], z0, h.z0); q(ts[i], ts[i + 1], h.z1, H); } else q(ts[i], ts[i + 1], z0, H); }
  const mat = r ? wallMat(r) : `out:rgb(${[0, -2, -7].map(c => Math.round(211 + 14 * w.n[1] ** 2 + 5 * w.n[1] + 4 * w.n[0] + c))})`, s = (matOf(mat).s || 1) * 100, along = p => (p[0] - w.a[0]) * w.u[0] + (p[1] - w.a[1]) * w.u[1], shift = w.a[0] * w.u[0] + w.a[1] * w.u[1];
  panel(mat, quads, [w.n[0], 0, w.n[1]], p => [(along(p) + shift) / s, p[2] / s], p => [along(p) / w.len, p[2] / H]);
  if (r && !r.outdoor && mat.startsWith('wall') && mat !== 'walltile') at(...w.a, Math.atan2(w.u[1], w.u[0]) * 180 / Math.PI, () => { for (const [a, b] of Plan.rest(w.len, w.holes.filter(h => h.z0 < 8).map(h => [h.t0 - 6, h.t1 + 6]))) B('white', a, 0, b, 1.2, 0, 7); });
}
function ground(mat, loops, z, up, uvOf) {                          // floor or ceiling over room outlines (clockwise = solid, the others are holes)
  const v2 = l => l.map(p => new THREE.Vector2(p[0] / 100, -p[1] / 100)), solid = loops.filter(l => Plan.areaOf([l]) > 0), holes = loops.filter(l => Plan.areaOf([l]) < 0);
  const shapes = solid.map(l => { const s = new THREE.Shape(v2(l)); s.holes = holes.filter(h => Plan.inside([l], (h[0][0] + h[1][0]) / 2 + .01, (h[0][1] + h[1][1]) / 2 + .01)).map(h => new THREE.Path(v2(h))); return s; });
  let g = new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2).translate(0, z / 100, 0); if (!up) { const i = g.index.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; g.attributes.normal.array.forEach((v, k, n) => { n[k] = -v; }); }
  g = g.toNonIndexed(); const p = g.attributes.position, uv = [], uv1 = [], X = solid.flat().map(q => q[0]), Y = solid.flat().map(q => q[1]), x0 = Math.min(...X), y0 = Math.min(...Y), w = Math.max(...X) - x0, h = Math.max(...Y) - y0;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 100, y = p.getZ(i) * 100; uv.push(...uvOf(x, y)); uv1.push((x - x0) / w, (y - y0) / h); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); parts.push({ mat, geo: g, door: null, roof, room: place });
}
for (const w of HOME.walls) { place = w.room; wallFace(w); }
for (const r of HOME.rooms) {
  place = r; ground(floorMat(r), r.loops, 0, true, floorUv(floorMat(r)));
  const around = r.loops.flat().length && HOME.walls.filter(w => w.room === r).reduce((s, w) => s + w.len, 0) / r.loops.reduce((s, l) => s + l.reduce((q, p, i) => q + Plan.dist(p, l[(i + 1) % l.length]), 0), 0);
  if (!r.outdoor || (r.roof ?? around > .5)) { roof = true; ground(r.outdoor ? 'facade' : 'ceiling', r.loops, H, false, () => [0, 0]); roof = false; }
}
place = null;
{ // the lid over the cut walls: the building's outline with the rooms cut out; free-standing columns are islands in it
  const holes = HOME.lid.filter(l => Plan.areaOf([l]) > 0), islands = HOME.lid.filter(l => Plan.areaOf([l]) < 0), turn = l => [...l].reverse();
  ground('cap', [...HOME.outline, ...holes.map(turn)], H, true, () => [0, 0]); for (const l of islands) ground('cap', [turn(l)], H, true, () => [0, 0]);
}

/* ---- doors and windows; frame of an opening: x along the wall from the left jamb as seen from the room, y = 0 the wall face, +y into the room ---- */
const rim = (mat, w, z0, z1, b, y0, y1) => { B(mat, 0, y0, b, y1, z0, z1); B(mat, w - b, y0, w, y1, z0, z1); B(mat, b, y0, w - b, y1, z1 - b, z1); B(mat, b, y0, w - b, y1, z0, z0 + b); };
const pane = (w, z0, z1, b) => add('glass', new Plane((w - 2 * b) / 100, (z1 - z0 - 2 * b) / 100).translate(w / 200, (z0 + z1) / 200, 0));
const lever = (x, z, y, s, q = 1) => { C('steel', x, y, z - 6, z + 6, 1.2); U('steel', [[x, y, z], [x, y + s * 4.5, z], [x - 3 * q, y + s * 5, z], [x - 11 * q, y + s * 5, z]], .75); };
const grip = (x, z, y, s) => { B('steel', x - 1.3, Math.min(y, y + s * .8), x + 1.3, Math.max(y, y + s * .8), z - 3.5, z + 3.5); U('steel', [[x, y, z], [x, y + s * 4, z], [x, y + s * 4.6, z - 2.5], [x, y + s * 4.6, z - 12]], .8); };

function leafOf(o, j) {                                             // a door leaf
  const right = o.leaves > 1 ? j === 1 : o.right, w = (o.w - 2 * o.edge) / o.leaves, p = Plan.go(Plan.go([o.x, o.y], o.u, right ? o.w - o.edge : o.edge), o.n, -o.inset), dir = o.deg + (right ? 180 : 0), swing = right ? -o.swing : o.swing, s = -Math.sign(swing), tip = a => Plan.go(p, [Math.cos(rad(dir + a)), Math.sin(rad(dir + a))], w);
  door = { x: p[0], y: p[1], swing, open: o.open, baked: o.open, turn: 0, shut: [p, tip(0)], ajar: [p, tip(swing)], mid: Plan.go(p, [Math.cos(rad(dir)), Math.sin(rad(dir))], w / 2), midOpen: Plan.go(p, [Math.cos(rad(dir + swing)), Math.sin(rad(dir + swing))], w / 2), into: o.into, twin: o.i };
  const leaf = () => {
    if (o.type === 'glass') { rim('frame', w, 2.2, o.head - 5, 8, -3, 3); pane(w, 2.2, o.head - 5, 8); if (!j) grip(w - 4, 105, 3 * Math.sign(swing), Math.sign(swing)); }
    else { B(o.type === 'entrance' ? 'entry' : 'white', .3, Math.min(0, 4 * s), w - (o.leaves > 1 ? .04 : .3), Math.max(0, 4 * s), .8, o.head - 2.4); for (const q of [0, 4 * s]) lever(w - 6, 104, q, q ? s : -s); }
  };
  ghost = o.type === 'door' ? 1 : 0; at(...p, dir + (o.open ? swing : 0), leaf); if (o.open) { ghost = 2; at(...p, dir, leaf); } ghost = 0;
  doors.push(door); door = null;
}
for (const o of HOME.openings) at(o.x, o.y, o.deg, () => {
  const D = o.depth, w = o.w, r = o.into; place = r;
  const Q = (mat, a, b, c, d, n, uv, patch) => panel(mat, [[a, b, c, d].map(p => toPlan(...p))], new V3(...n).transformDirection(T).toArray(), p => uv(p[0], p[1]), patch), flat = () => [0, 0], face = wallMat(r).startsWith('wall:') ? wallMat(r) : 'wall';
  const span = () => { let k = 0; return () => [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]][k++ % 6]; };
  const sill = (mat, y0, y1) => Q(mat, [0, y0, o.sill], [w, y0, o.sill], [w, y1, o.sill], [0, y1, o.sill], [0, 1, 0], floorUv(mat), span());
  const shut = { window: -Math.min(13, D * .45), entrance: o.works ? -o.inset : -Math.min(7, D / 2), glass: -o.inset, sliding: -o.inset }[o.type];   // where the frame sits. Beyond it the reveal gets its own patch, so that no daylight bleeds round the frame
  for (const [y0, y1] of shut ? [[0, shut], [shut, -D]] : [[0, -D]]) {
    Q(face, [0, y0, o.sill], [0, y1, o.sill], [0, y1, o.head], [0, y0, o.head], [1, 0, 0], flat, span()); Q(face, [w, y1, o.sill], [w, y0, o.sill], [w, y0, o.head], [w, y1, o.head], [-1, 0, 0], flat, span());
    roof = o.head >= H; Q(roof ? 'ceiling' : face, [0, y1, o.head], [w, y1, o.head], [w, y0, o.head], [0, y0, o.head], [0, -1, 0], flat, span()); roof = false;
    sill(o.type === 'window' ? 'wall' : floorMat(y0 && o.from || r), y0, y1);
  }

  if (o.type === 'door' || o.type === 'entrance') for (const [y0, y1, on] of [[0, 1.4, true], [-D - 1.4, -D, o.from && !o.from.outdoor]]) if (on) { B('white', -6, y0, 0, y1, 0, o.head + 6); B('white', w, y0, w + 6, y1, 0, o.head + 6); B('white', 0, y0, w, y1, o.head, o.head + 6); }
  if (o.type === 'entrance' && !o.works) at(0, shut, 0, () => {
    const x = o.right ? 8 : w - 8, q = o.right ? -1 : 1; B('entry', 1, -2, w - 1, 3, .5, o.head - 1); B('entry', 8, 3, w - 8, 3.6, 12, o.head - 12, .3); lever(x, 104, 3, 1, q); C('steel', x, 3.5, 117, 121, 1.6);
    if (!o.from) B('out:#b3aa9c', -.3, -D - shut - .2, w + .3, -D - shut + 1, 0, o.head + .3);
  });
  if (o.type === 'window' || o.type === 'glass' || o.type === 'sliding') {
    const y = shut, n = o.panes, q = (w - 8) / n;
    at(0, y, 0, () => { rim('frame', w, o.type === 'window' ? o.sill : -3.5, o.head, 5.5, -3.5, 3.5);
      if (o.type === 'window') for (let i = 0; i < n; i++) at(4 + i * q, 1, 0, () => { rim('frame', q, o.sill + 4, o.head - 4, 7, -3, 3.5); pane(q, o.sill + 4, o.head - 4, 7); grip(i % 2 ? 3.5 : q - 3.5, (o.sill + o.head) / 2 - 12, 3.5, 1); });
      if (o.type === 'sliding') for (const s of [0, 1]) at(s ? w / 2 - 3 : 5, s ? -3 : 3, 0, () => { const v = w / 2 - 2; if (s) door = { slide: Plan.go([0, 0], o.u, -(w / 2 - 8)), x: 0, y: 0, open: o.open, baked: false, turn: 0, shut: [toPlan(0, 0).slice(0, 2), toPlan(v, 0).slice(0, 2)], ajar: [toPlan(8 - w / 2, 0).slice(0, 2), toPlan(v - w / 2 + 8, 0).slice(0, 2)], mid: toPlan(v / 2, 0).slice(0, 2), midOpen: toPlan(v / 2 - w / 2 + 8, 0).slice(0, 2), into: r, twin: o.i }; rim('frame', v, 2.2, o.head - 5, 6, -2.5, 2.5); pane(v, 2.2, o.head - 5, 6); if (s) { grip(3, 105, 2.5, 1); doors.push(door); door = null; } });
    });
    if (o.outside) windows.push({ corner: toPlan(5, y, o.sill + 5), e1: [o.u[0] * (w - 10), 0, o.u[1] * (w - 10)], e2: [0, o.head - o.sill - 10, 0], n: [o.n[0], 0, o.n[1]] });
    if (o.type === 'window' && o.sill > 20) B('stone', -3, -Math.min(10, D * .4), w + 3, 4, o.sill, o.sill + 2.2, .5);
    const [a, b] = o.drapes, z = Math.min(H - 6, Math.max(o.head + 14, H - 7)); if (a) drape(-2 - a, -2, 8, z - 1); if (b) drape(w + 2, w + 2 + b, 8, z - 1); if (a || b) U('steel', [[a ? -a - 5 : -1, 8, z], [b ? w + b + 5 : w + 1, 8, z]], .9);
  }
});
for (const o of HOME.openings) if (o.works) { place = o.into; for (let j = 0; j < o.leaves; j++) leafOf(o, j); }

for (const r of HOME.rails) { place = r.room; at(...r.a, Math.atan2(r.u[1], r.u[0]) * 180 / Math.PI, () => {
  const end = r.len + (HOME.wallAt(...Plan.go(Plan.go(r.a, r.u, r.len + 4), r.n, -4)) ? 0 : 12), n = Math.max(1, Math.round(r.len / 80)), s = r.len / n; B('facade', 0, -12, end, 0, -21.5, 0); B('out', 0, -12.4, end, -12, -22, .2); if (!r.room.railing) return;
  for (let i = 0; i <= n; i++) { const x = clamp(i * s, 2, r.len - 2); B('steel', x - 2, -8, x + 2, -4, 0, 104); if (i < n) add('glass', new Plane((s - 6) / 100, .9).translate((i + .5) * s / 100, .56, -.06)); }
  U('steel', [[0, -6, 105], [r.len, -6, 105]], 2.2, 4); B('steel', 0, -7, r.len, -5, 7, 9);
}); }

/* ---- furniture ---- */
const tint = (f, mat) => f.color ? `${mat}:${f.color}` : mat, kids = f => HOME.items.filter(g => g.parent === f);
const tap = (x, y, z, h, reach) => { C('chrome', x, y, z, z + 1, 2.6); U('chrome', [[x, y, z], [x, y, z + h * .75], [x, y + reach * .2, z + h * .97], [x, y + reach * .6, z + h], [x, y + reach * .95, z + h * .88], [x, y + reach, z + h * .7]], 1.1, 24); U('chrome', [[x + 1, y, z + 5], [x + 7, y, z + 7]], .6); };
const tvSet = (f, w, z) => { const h = w * .5625, wall = f.back < 60, y = wall ? -f.back : f.d * .35, v = wall ? z : f.h + 5; if (!wall) { B('black', -w * .2, y - 9, w * .2, y + 14, f.h, f.h + 1, .4); B('black', -4, y, 4, y + 3, f.h, v + 4); } B('black', -w / 2, y, w / 2, y + 3.5, v, v + h, .5); B('screen', -w / 2 + .8, y + 3.4, w / 2 - .8, y + 3.8, v + 1.2, v + h - .8); };   // on the wall behind its unit, or on a foot where there is no wall
const mirrorAt = (w, h, z, frame = 'black') => { B(frame, -w / 2, 0, w / 2, 1.6, z, z + h); B('chrome', -w / 2 + .8, 1.6, w / 2 - .8, 1.7, z + .8, z + h - .8); mirrors.push([toPlan(0, 1.9, z + h / 2), w - 1.6, h - 1.6, T.clone()]); };
const book = (x, y, z, w, d, h, deg, mat) => at(x, y, deg, () => B(mat, -w / 2, -d / 2, w / 2, d / 2, z, z + h, .2));
const vase = (x, y, z, mat, k = 1) => L(mat, x, y, z, [[0, 0], [5, 0], [6.5, 6], [5.5, 14], [2, 20], [2, 26], [1.4, 26]].map(p => p.map(v => v * k)));
const legs = (mat, w, d, h, r = 1.2, e = 6) => { for (const x of [-w / 2 + e, w / 2 - e]) for (const y of [e, d - e]) C(mat, x, y, 0, h, r); };
const sinkBowl = (x, y, z) => { L('steel', x, y, z, [[21.6, 0], [21.5, .3], [19.8, .25], [19.5, -2], [18.5, -15], [16, -17], [2.5, -17.4], [0, -17.6]]); C('chrome', x, y, z - 17.6, z - 17.1, 4); tap(x, y - 23, z, 32, 20); };
const hobTop = (x, y, z) => { B('screen', x - 29, y - 26, x + 29, y + 26, z, z + .6, .25); for (const [a, b, r] of [[-15, -12, 8], [15, -13, 9.5], [-15, 13, 10], [15, 12, 7]]) add('fronts', new THREE.RingGeometry((r - .25) / 100, r / 100, 40).rotateX(-Math.PI / 2).translate((x + a) / 100, (z + .67) / 100, (y + b) / 100)); };
const oven = (x, d) => {
  B('fronts', x - 30, d - 12, x + 30, d - 4, 10, 86); B('screen', x - 29.7, d - 4, x + 29.7, d - 2, 13, 72); B('steel', x - 29.7, d - 4, x + 29.7, d - 2, 72.4, 85.8); U('steel', [[x - 24, d + 1, 66], [x + 24, d + 1, 66]], .7); for (const s of [-23, 23]) U('steel', [[x + s, d - 4, 66], [x + s, d + 1, 66]], .5);
  for (const s of [-20, -10, 10, 20]) add('black', new THREE.CylinderGeometry(.016, .016, .02, 20).rotateX(Math.PI / 2).translate((x + s) / 100, .79, (d - 1) / 100));
};
const units = (x0, x1, fn) => { const n = Math.max(1, Math.round((x1 - x0) / 60)); if (x1 - x0 > 4) fn(x0, x1, n); };

const FURNITURE = {
  bed(f) {
    const a = f.w / 2, b = f.d, m = tint(f, 'bed'), k = folds(), s2 = f.w > 125 ? [-1, 1] : [0];
    B(m, -a - 3, 0, a + 3, 9, 6, 106, 3.5, 4); B(m, -a - 1, 8, a + 1, b - 1, 7, 30, 3, 3); B('linen', -a, 9, a, b, 29, 49, 6, 4); for (const x of [-a + 6, a - 6]) for (const y of [16, b - 8]) C('black', x, y, 0, 8, 2);
    cloth('duvet', -a, 52, a, b - 3, 50.5, [24, 0, 24, 16], .9, k); cloth('sheet', -a - 1.2, 47, a + 1.2, 72, 52, [21, 0, 21, 0], .9, k); cloth('throw', -a - 1.8, b * .64, a + 1.8, b * .87, 52.2, [27, 0, 27, 0], .9, k);
    for (const s of s2) { pillow(m, s * f.w * .2375, 20, 70, 68, 46, 17, s * 2, 66); pillow('linen', s * f.w * .23, 33, 64, 64, 44, 17, s * -3, 48); } pillow('cushion', 3, 48, 60, 46, 32, 14, 4, 50);
  },
  nightstand(f) {
    const a = f.w / 2, b = f.d; B('wood', -a, 0, a, b, 44, 46.5, .5); B('wood', -a, 0, -a + 2, b, 12, 44); B('wood', a - 2, 0, a, b, 12, 44); B('wood', -a + 2, 0, a - 2, 1.5, 12, 44); B('wood', -a + 2, 1.5, a - 2, b - .5, 12, 14); cab('wood', -a + 2, 1.5, a - 2, b - .4, 29, 43.6, 1, 1, 'h'); B('ink', -10, 9, 8, 22, 14, 17, .2); legs('black', f.w, b, 12, 1, 2);
    at(0, b * .47, 0, () => { L('wood', 0, 0, 46.5, [[0, 0], [6, 0], [6.5, 1], [5, 11], [1.2, 13], [1.2, 17], [0, 17]]); C('shade', 0, 0, 61.5, 80.5, 10.5, 8.5); light(0, 0, 71.5, 9, .16, 0); });
  },
  wardrobe(f) { cab(tint(f, 'white'), -f.w / 2, 0, f.w / 2, f.d, 3, f.h, Math.max(1, Math.round(f.w / 50)), 1, 'v'); },
  chest(f) { cab(tint(f, 'fronts'), -f.w / 2, 0, f.w / 2, f.d, 8, f.h, Math.max(1, Math.round(f.w / 56)), f.h > 95 ? 4 : f.h > 72 ? 3 : 2, 'h'); if (f.tv) tvSet(f, f.tv, f.h + 16); else { vase(-f.w / 2 + 16, f.d / 2, f.h, 'ink'); book(f.w / 2 - 22, f.d / 2, f.h, 24, 17, 3, 8, 'linen'); } },
  tv(f) {
    const a = f.w / 2, w = f.screen ?? clamp(f.w * .75, 80, 165), z = f.h; cab(tint(f, 'fronts'), -a, 1, a, f.d, Math.min(13, z * .3), z, Math.max(1, Math.round(f.w / 55))); legs('black', f.w, f.d, Math.min(13, z * .3)); tvSet(f, w, Math.max(82, z + 14));
    vase(a - 15, f.d * .52, z, 'ink'); L('ceramic', a - 34, f.d * .57, z, [[0, 0], [5, 0], [6, 5], [5.5, 9], [4.9, 9]]); book(-a + 24, f.d * .48, z, 23, 16, 2.5, 0, 'linen'); book(-a + 24, f.d * .48, z + 2.5, 18, 13, 2, 4, 'clay');
  },
  desk(f) {
    const a = f.w / 2, h = f.h; B(tint(f, 'wood'), -a, 0, a, f.d, h - 3, h, .6); legs('black', f.w, f.d, h - 3, 1.6, 5); at(0, 12, 0, () => { B('black', -12, 0, 12, 14, h, h + 1.2, .4); B('black', -2, 2, 2, 4, h, h + 20); B('black', -31, 3, 31, 6, h + 12, h + 48, .6); B('screen', -30, 5.9, 30, 6.2, h + 13, h + 47); });
    B('white', -21, f.d - 24, 21, f.d - 10, h, h + 1.4, .5); book(a - 22, 20, h, 23, 16, 4, 10, 'clay'); C('ceramic', -a + 18, 18, h, h + 9, 4);
  },
  'office-chair'(f) { at(0, f.d / 2, 0, () => { B('ink', -24, -23, 24, 24, 45, 52, 3, 3); at(0, -22, 0, () => B('ink', -22, -3, 22, 3, 0, 42, 2.6, 3), 56, -7); B('black', -3, -25, 3, -20, 44, 66); C('steel', 0, 0, 10, 45, 2.4); for (let i = 0; i < 5; i++) { const x = Math.sin(i * 1.257) * 27, y = Math.cos(i * 1.257) * 27; U('black', [[0, 0, 12], [x, y, 7]], 1.8, 3); C('black', x, y, 0, 6, 2.6); } }); },
  bookcase(f) {
    const a = f.w / 2, n = Math.max(1, Math.round(f.h / 36)), s = f.h / n, m = tint(f, 'wood'), tones = ['ink', 'clay', 'sand', 'cushion', 'white', 'fronts', 'linen']; B(m, -a, 0, a, 1.5, 0, f.h); for (const x of [-a, a - 2]) B(m, x, 0, x + 2, f.d, 0, f.h);
    for (let i = 0; i <= n; i++) { const z = Math.min(i * s, f.h - 2); B(m, -a, 0, a, f.d, z, z + 2); if (i < n) for (let x = -a + 4, end = a - 6 - rnd(f.w * .45); x < end;) { const w = rnd(4.6, 2), h = Math.min(s - 6, rnd(28, 19)); B(tones[Math.floor(rnd(7))], x, 3, x + w, 3 + Math.min(f.d - 7, rnd(22, 16)), z + 2, z + 2 + h); x += w + .15; } }
  },
  shelves(f) {
    const a = f.w / 2, b = f.d, box = [['sand', .08, .46, 26, 2], ['fronts', .53, .91, 30, 2], ['white', .08, .4, 22, 1], ['cushion', .44, .91, 18, 3], ['fronts', .08, .54, 28, 2], ['ink', .6, .88, 24, 1], ['linen', .1, .88, 16, 5]]; for (const x of [-a + 1, a - 3]) B(tint(f, 'white'), x, 0, x + 2, b, 0, f.h);
    for (let i = 0; i < 5; i++) { const z = 35 + i * (f.h - 35) / 4; B(tint(f, 'white'), -a, 0, a, b, z, z + 2); } const put = ([m, x0, x1, h, r], z) => B(m, -a + x0 * f.w, 6, -a + x1 * f.w, b - 3, z, z + h, r); put(box[0], 2); put(box[1], 2); for (let i = 0; i < 4; i++) { const z = 37 + i * (f.h - 35) / 4; if (i < 3) { put(box[i * 2], z); put(box[i * 2 + 1], z); } else put(box[6], z); }
  },
  rail(f) {                                                         // hanging clothes under a shelf
    const a = f.w / 2, d = f.d, h = f.h, m = tint(f, 'white'), stuff = ['linen', 'ink', 'clay', 'sand', 'cushion', 'fronts', 'bed', 'throw', 'dark']; B(m, -a, 0, a, d * .72, h - 2.5, h); for (const x of [-a, a - 2]) B(m, x, 0, x + 2, d * .72, h - 34, h - 2.5); U('steel', [[-a + 2, d / 2, h - 13], [a - 2, d / 2, h - 13]], 1.3);
    for (let x = -a + 6; x < a - 8;) { const w = rnd(5, 2.6), l = rnd(Math.min(112, h - 60), 62), e = d / 2 - rnd(5, 2); B(stuff[Math.floor(rnd(9))], x, d / 2 - e, x + w, d / 2 + e, h - 18 - l, h - 18, 1.2, 2); U('steel', [[x + w / 2, d / 2, h - 18], [x + w / 2, d / 2, h - 12]], .25, 2); x += w + rnd(3.4, .5); }
  },
  sofa(f) {
    const a = f.w / 2, d = f.d, n = Math.max(1, Math.round((f.w - 30) / 76)), s = (f.w - 30) / n, m = tint(f, 'sofa'), side = f.chaise ? Math.sign(f.chaise[0]) : 0, far = f.chaise ? f.chaise[1] : d;
    B(m, -a, 0, a, d - 5, 7, 28, 3, 3); B(m, -a + 1, 0, a - 1, 15, 20, 70, 5, 4); B(m, -a, 1, -a + 14.5, d - 4, 10, 56, 5, 4); B(m, a - 14.5, 1, a, d - 4, 10, 56, 5, 4);
    for (let i = 0; i < n; i++) {
      const x = -a + 15 + i * s, y = side && i === (side < 0 ? 0 : n - 1) ? far : d; if (y > d) { B(m, x + .5, 14, x + s - .5, y - 3, 7, 28, 3, 3); for (const q of [x + 6, x + s - 6]) C('black', q, y - 8, 1, 7, 1.6); cloth('throw', x + 9, y - 56, x + s - 9, y, 44, [0, 0, 0, 16], .5); }
      B(m, x + .3, 12, x + s - .3, y, 27, 44, 5, 4); at(x + s / 2, 19, 0, () => B(m, -s / 2 + 2.5, 0, s / 2 - 2.5, 16, 0, 40, 7, 4), 43, -12);
    }
    for (const x of [-a + 6, a - 6]) C('black', x, d - 9, 1, 7, 1.6); const e = side || 1; pillow('cushion', -e * (a - 37), 35, 62, 44, 44, 15, -e * 12, 62); if (f.w > 130) { pillow('linen', -e * (a - 70), 38, 60, 40, 40, 14, e * 10, 60); pillow('linen', e * (a - 37), 42, 61, 46, 46, 15, e * 10, 58); }
  },
  armchair(f) { const a = f.w / 2, d = f.d, m = tint(f, 'sofa'); B(m, -a, 0, a, d - 3, 10, 30, 4, 3); B(m, -a, 0, a, 16, 20, 75, 6, 4); for (const s of [-1, 1]) B(m, s < 0 ? -a : a - 12, 2, s < 0 ? -a + 12 : a, d - 3, 12, 56, 5, 4); B(m, -a + 12.5, 13, a - 12.5, d, 29, 45, 5, 4); legs('black', f.w, d - 3, 11, 1.5); pillow('cushion', 0, 27, 60, 42, 40, 14, 0, 64); },
  'coffee-table'(f) {
    const a = f.w / 2, b = f.d / 2, h = f.h, m = tint(f, 'wood'); if (f.round) { C(m, 0, b, h - 3, h, a, a, 40); for (let i = 0; i < 3; i++) { const t = i * 2.094 + .5; U('black', [[Math.cos(t) * a * .73, b + Math.sin(t) * a * .73, h - 3], [Math.cos(t) * a * .79, b + Math.sin(t) * a * .79, .5]], 1, 3); } } else { B(m, -a, 0, a, f.d, h - 3.5, h, .8); legs('black', f.w, f.d, h - 3.5, 1.4, 5); }
    book(-a * .2, b * .7, h, 22, 16, 2.4, 0, 'ink'); book(-a * .2, b * .7, h + 2.4, 20, 14, 2, 12, 'linen'); L('clay', a * .4, b * 1.35, h, [[0, 0], [4, 0], [5.5, 4], [4.5, 10], [2, 13], [2.4, 15], [1.8, 15]]);
  },
  dining(f) {
    const a = f.w / 2, d = f.d, b = d / 2, h = f.h, out = f.room.outdoor, m = out ? 'fronts' : tint(f, 'wood');
    if (f.round) { C(m, 0, b, h - 3, h, a, a, 40); C(out ? 'steel' : m, 0, b, 2, h - 3, out ? 1.8 : 5); C(out ? 'steel' : m, 0, b, 0, 2.5, a * .62); } else { B(m, -a, 0, a, d, h - 3.5, h, .8); for (const x of [-a + 4, a - 11]) for (const y of [4, d - 11]) B(m, x, y, x + 7, y + 7, 0, h - 3.5, .5); for (const y of [6, d - 8.5]) B(m, -a + 10, y, a - 10, y + 2.5, h - 12, h - 3.5); }
    if (out) { greenery(0, b, h, { pot: 5, high: 8, n: 14, h: 11, len: 7, spread: 5 }); return; }
    L('ceramic', 0, b, h, [[0, 0], [6, 0], [7.5, 4], [7, 14], [4.5, 19], [5, 21], [4.4, 21], [3.8, 18]]);
    for (let i = 0; i < 13; i++) { const t = i * 2.4, r = rnd(15, 7), P = [Math.cos(t) * r, b + Math.sin(t) * r, h + rnd(45, 25)]; U('stem', [[0, b, h + 9], [Math.cos(t) * r * .35, b + Math.sin(t) * r * .35, h + 25], P], .18, 6); for (let j = 0; j < 4; j++) blade('herb', [P[0] - Math.cos(t) * j * 1.6, P[1] - Math.sin(t) * j * 1.6, P[2] - j * 4], t + j * 1.7, 30, 8, 4.5, 50); }
    for (const c of kids(f).slice(0, 2)) { const p = Plan.local(f, Plan.spot(c, 0, c.d + 11)), x = clamp(p[0], -a + 16, a - 16), y = clamp(p[1], 16, d - 16); L('ceramic', x, y, h, [[0, 0], [8, 0], [13.5, 1.6], [13.3, 2], [8, .7], [0, .7]]); L('fronts', x, y, h + .8, [[0, 0], [6, 0], [9.5, 1.2], [9.3, 1.6], [6, .6], [0, .6]]); }
    if (f.pendant !== false && H > 225) { roof = true; for (const x of a > 68 ? [-a * .42, a * .42] : [0]) { U('black', [[x, b, 188], [x, b, H]], .25); C('black', x, b, H - 2, H, 5); L('black', x, b, 165, Array.from({ length: 19 }, (_, i) => [15 * Math.cos(i * Math.PI / 36) ** .7, 22 * Math.sin(i * Math.PI / 36) ** 1.4])); C('glow', x, b, 165.6, 166.2, 14.8); light(x, b, 165, 12, .55); } roof = false; }
  },
  chair(f) { const [w, s] = f.room.outdoor ? ['fronts', 'linen'] : [tint(f, 'wood'), 'sofa']; at(0, 25.6, 0, () => { B(w, -20, -19, 20, 20, 41, 44, 1); B(s, -20.5, -19.5, 20.5, 20.5, 43.6, 47.6, 1.7, 3); for (const q of [-1, 1]) { U(w, [[q * 18.3, 18, 43], [q * 19.6, 19.5, 0]], 1.5, 4); U(w, [[q * 19.6, -21.5, 0], [q * 18.3, -18.5, 43], [q * 18, -20.5, 62], [q * 17.6, -23, 79]], 1.5, 12); } bow(w, 40, 13, 1.8, 4, -21.5, 73); }); },
  stool(f) { const r = f.w / 2, z = f.h; C('sofa', 0, r, z - 5, z, r - 1, r - 1.5, 28); C('wood', 0, r, z - 7, z - 5, r); for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + .785; U('wood', [[Math.cos(t) * r * .7, r + Math.sin(t) * r * .7, z - 7], [Math.cos(t) * r, r + Math.sin(t) * r, 0]], 1.4, 3); } },
  kitchen(f) {
    const a = f.w / 2, d = f.d, front = tint(f, 'fronts'), hob = f.hob && clamp(f.hob[0], -a + 30, a - 30), sink = f.sink && clamp(f.sink[0], -a + 24, a - 24), top = tint({ color: f.top }, 'stone');
    const panes = HOME.openings.filter(o => o.type !== 'door').map(o => ({ o, x: [0, o.w].map(t => Plan.local(f, Plan.go([o.x, o.y], o.u, t))) })).filter(p => Math.abs(p.x[0][1]) < 25 && Math.abs(p.x[1][1]) < 25).map(p => [Math.min(p.x[0][0], p.x[1][0]) - 3, Math.max(p.x[0][0], p.x[1][0]) + 3, p.o]);
    B('dark', -a, 0, a, d - 7, 0, 10); for (const x of [-a, a - 1.8]) B(front, x, 0, x + 1.8, d - 2, 10, 86); for (const [x0, x1] of Plan.rest(f.w, hob === undefined ? [] : [[hob + a - 30, hob + a + 30]])) units(x0 - a, x1 - a, (p, q, n) => cab(front, p, d - 10, q, d - 2, 10, 86, n)); if (hob !== undefined) { oven(hob, d); hobTop(hob, d / 2 + 1, 90); }
    slab(top, -a, 0, a, d, 90, sink !== undefined && [sink, 30, 20, 20]); B(top, -a, d - 2, a, d, 86, 89.9); for (const x of [-a, a - 2]) B(top, x, 0, x + 2, d - 2, 86, 89.9); if (sink !== undefined) sinkBowl(sink, 30, 90);
    const under = f.upper === false ? 118 : 145, hood = hob !== undefined && !panes.some(p => p[0] < hob + 30 && p[1] > hob - 30); for (const [x0, x1] of Plan.rest(f.w, panes.map(p => [p[0] + a, p[1] + a]))) B(top, x0 - a, 0, x1 - a, 1, 90, under); for (const p of panes) if (p[2].sill > 91) B(top, Math.max(-a, p[0]), 0, Math.min(a, p[1]), 1, 90, Math.min(under, p[2].sill));
    if (hood && f.upper === false) { B('steel', hob - 13, 0, hob + 13, 26, 164, H - 1); B('steel', hob - 30, 0, hob + 30, 45, 157, 164); light(hob, 24, 156.6, 6, .3); }
    if (f.upper !== false) {
      const wood = typeof f.upper === 'string' ? 'fronts:' + f.upper : f.color ? front : 'wood', busy = panes.map(p => [p[0] + a, p[1] + a]); if (hood) busy.push([hob + a - 30, hob + a + 30]);
      if (H - 235 < 48) for (const [x0, x1] of Plan.rest(f.w, panes.map(p => [p[0] + a, p[1] + a]))) { B('white', x0 - a, 0, x1 - a, 34, 235.2, H - .4); B('cap', x0 - a, 0, x1 - a, 34, H - .3, H - .1); }   // a low slot under the ceiling would only be dark: it is boxed in, as fitters do
      for (const [x0, x1] of Plan.rest(f.w, busy)) if (x1 - x0 > 18) { units(x0 - a, x1 - a, (p, q, n) => cab(wood, p, 0, q, 35, 145, 235, n)); B('glow', x0 - a + 4, 27, x1 - a - 4, 29, 144.4, 145.1); for (let x = x0 + 30; x < x1; x += 70) light(Math.min(x, x1 - 12) - a, 28, 144, 6, .22); }
      if (hood) { cab(wood, hob - 30, 0, hob + 30, 35, 164, 235); B('steel', hob - 29, 0, hob + 29, 33, 157, 164); light(hob, 18, 156.6, 6, .3); }
    }
    const spare = []; for (let x = -a + 20; x < a - 18; x += 4) if ((sink === undefined || Math.abs(x - sink) > 46) && (hob === undefined || Math.abs(x - hob) > 48) && !spare.some(s => Math.abs(s - x) < 34)) spare.push(x);
    const put = [x => { L('ceramic', x, 28, 90, [[0, 0], [6, 0], [7, 1], [14, 7], [13.4, 7.2], [6, 1.8], [0, 1.4]]); for (const [m, p, q, z] of [['orange', -5, 26, 96], ['orange', 3, 24, 96], ['pear', 0, 33, 96], ['orange', -1, 28, 101]]) add(m, new THREE.SphereGeometry(.04, 14, 10).translate((x + p) / 100, z / 100, q / 100)); },
      x => at(x, 26, 200, () => { L('steel', 0, 0, 90, [[0, 0], [8.5, 0], [9, 1], [7.6, 15], [5.5, 18.5], [1, 19.5], [1, 21], [0, 21.4]]); U('black', [[0, -7.5, 107], [0, -13, 106], [0, -13.5, 97], [0, -9, 93]], .9); U('steel', [[0, 7, 100], [0, 11.5, 106]], 1.2); }),
      x => { at(x - 6, 5, 0, () => B('wood', -13, 0, 13, 2, 0, 36, .8), 90.2, -8); at(x + 6, 9, 0, () => B('wood', -9, 0, 9, 1.8, 0, 26, .8), 90.2, -10); }, x => greenery(x, 26, 90, { pot: 6, high: 9, n: 14, h: 14, len: 9, spread: 6, mat: 'herb' })];
    if (sink !== undefined) { if (spare.length > 2) spare.reverse(); put.push(put.shift()); } spare.slice(0, 4).forEach((x, i) => put[i](x)); if (sink !== undefined && sink + 27 < a - 4) { C('white', sink + 27, 10, 90, 104, 3); C('black', sink + 27, 10, 104, 107, 1); }
  },
  island(f) {
    const a = f.w / 2, d = f.d, back = d - (kids(f).length ? 28 : 3), hob = f.hob && clamp(f.hob[0], -a + 32, a - 32), sink = f.sink && clamp(f.sink[0], -a + 26, a - 26), front = tint(f, 'fronts'); B('dark', -a + 5, 5, a - 5, back - 4, 0, 10);
    B(front, -a + 2, 6, -a + 4, back, 10, 86); B(front, a - 4, 6, a - 2, back, 10, 86); B(front, -a + 2, back - 2, a - 2, back, 10, 86); at(0, 10, 180, () => units(-a + 2, a - 2, (p, q, n) => cab(front, p, 0, q, 8, 10, 86, n))); slab('stone', -a, 0, a, d, 90, sink !== undefined && [sink, 30, 20, 20]); for (const [y0, y1] of [[0, 2], [d - 2, d]]) B('stone', -a, y0, a, y1, 86, 89.9); for (const x of [-a, a - 2]) B('stone', x, 2, x + 2, d - 2, 86, 89.9); slab('stone', -a, 0, a, d, 86.02);
    if (hob !== undefined) hobTop(hob, 32, 90); if (sink !== undefined) sinkBowl(sink, 30, 90); if (hob === undefined && sink === undefined) L('ceramic', a * .3, d / 2, 90, [[0, 0], [6, 0], [7, 1], [14, 7], [13.4, 7.2], [6, 1.8], [0, 1.4]]);
  },
  fridge(f) { const a = f.w / 2, d = f.d, m = tint(f, 'steel'), h = f.h; B(m, -a, 0, a, d - 4.5, 2, h); B(m, -a + .5, d - 4, a - .5, d - .5, 3, h * .37, .8); B(m, -a + .5, d - 4, a - .5, d - .5, h * .375, h - .5, .8); for (const [p, q] of [[h * .2, h * .35], [h * .4, h * .6]]) { U('steel', [[-a + 5, d + 2.5, p], [-a + 5, d + 2.5, q]], .8); for (const z of [p + 2, q - 2]) U('steel', [[-a + 5, d - 1, z], [-a + 5, d + 2.5, z]], .6); } B('cap', -a, 0, a, d, h + .1, h + .3); },
  basin(f) {
    const w = f.w, a = w / 2, d = f.d, z = f.h, rx = Math.min(23, a - 6), ry = Math.min(15, d / 2 - 6), y = Math.min(24, d - ry - 5), m = tint(f, 'wood'), behind = HOME.openings.some(o => o.type === 'window' && Math.abs(Plan.local(f, HOME.middle(o))[1]) < 20 && Math.abs(Plan.local(f, HOME.middle(o))[0]) < a + o.w / 2);
    cab(m, -a, d - 5, a, d, 42, z - 4, 1, 2, 'h'); B(m, -a, 0, a, d - 5, 42, 44); for (const s of [-a, a - 1.8]) B(m, s, 0, s + 1.8, d - 5, 44, z - 4);   // hollow: the bowl hangs inside
    slab('ceramic', -a, 0, a, d, z, [0, y, rx, ry]); B('ceramic', -a, d - 1.5, a, d, z - 4, z - .1); for (const s of [-a, a - 1.5]) B('ceramic', s, 0, s + 1.5, d - 1.5, z - 4, z - .1);
    L('ceramic', 0, y, z, [[24.5, -.1], [22.9, -.1], [22, -1.5], [18, -9], [9, -12], [2, -12.4], [0, -12.4]].map(p => [p[0] * rx / 23, p[1]]), 1, ry / rx, 36); C('chrome', 0, y, z - 12.4, z - 12, 2.2); tap(0, Math.max(3.5, y - ry - 4.5), z, 17, 13); if (a > 34) { C('white', a - 9, 10, z, z + 13, 3); C('black', a - 9, 10, z + 13, z + 16, .9); }
    if (f.mirror !== false && !behind) { mirrorAt(w, 80, 112); B('white', -a + 8, 0, a - 8, 5, 197, 200); B('glow', -a + 9, 1, a - 9, 4.8, 196, 197); for (const x of w > 60 ? [-w / 4, w / 4] : [0]) light(x, 3, 195.8, 8, .3); }
  },
  wc() { L('ceramic', 0, 27, 0, [[0, 14], [9, 15], [14, 22], [17.5, 38], [18, 41], [17, 41.4], [0, 41.4]], 1, 1.45, 36); L('white', 0, 28, 41.6, [[0, 0], [17.8, 0], [18, 1], [17.4, 2.2], [0, 2.6]], 1, 1.42, 36); B('ceramic', -15, 0, 15, 16, 18, 42.5, 2.5, 3); B('steel', -12, 0, 12, .9, 100, 116, .3); },
  shower(f) {
    U('chrome', [[0, 4, 100], [0, 4, 208], [0, 8, 214], [0, 40, 214]], 1.1, 30); L('chrome', 0, 40, 207, [[0, 0], [12.5, 0], [12.5, .8], [2, 3], [1.4, 7], [0, 7]]); B('chrome', -13, 2, 13, 6, 108, 112, 1.5, 3); C('chrome', 0, 4, 98, 104, 1.8); U('chrome', [[7, 5, 108], [9, 9, 80], [13, 9, 74], [15, 6, 96], [14, 5, 130]], .6, 30); U('chrome', [[14, 5, 130], [14, 9, 144]], 1.3); for (const z of [150, 204]) U('chrome', [[0, 0, z], [0, 4, z]], .8);
    B('steel', -25, f.d - 11, 25, f.d - 5, 0, .4); for (const [p, q] of f.screens) { const a = Plan.local(f, p), b = Plan.local(f, q), w = Plan.dist(a, b), h = 205; at(...a, Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, () => { add('glass', new Plane(w / 100, h / 100).translate(w / 200, h / 200, 0)); B('steel', 0, -1, 1.6, 1, 0, h); B('steel', 0, -.8, w, .8, 0, 1.5); B('steel', w - .6, -.5, w, .5, 0, h); B('steel', 0, -.8, w, .8, h - 1, h); }); }
    roof = true; at(0, Math.min(45, f.d / 2), 0, () => disc(0, 0, 6, 1.4)); roof = false;
  },
  bathtub(f) {
    const a = f.w / 2, d = f.d, z = f.h, rx = a - 9, ry = d / 2 - 8; slab('ceramic', -a, 0, a, d, z, [0, d / 2, rx, ry]); B('ceramic', -a, d - 2, a, d, 0, z - .1); for (const s of [-a, a - 2]) B('ceramic', s, 0, s + 2, d - 2, 0, z - .1);
    L('ceramic', 0, d / 2, z, [[1.02, -.1], [.995, -.4], [.97, -4], [.9, -30], [.78, -40], [.5, -43], [0, -43.5]].map(p => [p[0] * rx, p[1]]), 1, ry / rx, 48); C('chrome', rx * .55, d / 2, z - 43.4, z - 43, 2.6);
    at(rx * .55, 0, 0, () => { B('chrome', -13, 0, 13, 5, z + 18, z + 22, 1.5, 3); U('chrome', [[0, 4, z + 20], [0, 17, z + 20], [0, 19, z + 16]], 1.3); U('chrome', [[9, 4, z + 20], [12, 8, z + 4], [18, 8, z + 20], [18, 5, z + 52]], .6, 30); U('chrome', [[18, 5, z + 52], [18, 9, z + 66]], 1.3); });
  },
  washer(f) { for (const k of f.stack ? [0, 1] : [0]) at(0, 0, 0, () => { const a = f.w / 2, b = f.d; B('white', -a + 1, 0, a - 1, b - 1, 1, 85, 1.2, 3); add('chrome', new THREE.TorusGeometry(.165, .018, 10, 40).translate(0, .43, (b - .5) / 100)); add('screen', new THREE.CircleGeometry(.155, 36).translate(0, .43, (b - .4) / 100)); B('fronts', -26, b - 1.5, 26, b - .6, 72, 81); C('steel', 0, b - .4, 75, 78, 1.6); }, k * 86); if (!f.stack && f.towels !== false) { B('wood', -22, 0, 22, 22, 118, 121, .5); for (let i = 0; i < 3; i++) B(i % 2 ? 'linen' : 'towel', -16, 2, 16, 20, 121 + i * 6, 126.6 + i * 6, 2.4, 3); } },
  plant(f) { const high = clamp(f.h * .21, 7, 32), len = clamp(f.h * .19, 6, 32), small = f.h < 45; greenery(0, f.d / 2, f.z, { pot: clamp(f.w * .43, 4.5, 21), high, n: small ? 14 : 17, h: Math.max(6, f.h - high - len * .4), len, spread: f.w * .52, mat: small ? 'herb' : 'leaf' }); },
  fireplace(f) {
    const a = f.w / 2, d = f.d, h = f.h, m = tint(f, 'stone'), o = clamp(a - 24, 20, 48), z = clamp(h - 32, 40, 80), e = d - 4; for (const [x0, x1] of [[-a + 4, -o], [o, a - 4]]) B(m, x0, 0, x1, e, 0, h - 5); B(m, -o, 0, o, e, z, h - 5); B('dark', -o, 0, o, 2, 0, z); B('dark', -o, 2, o, e + 3, 0, 2); B('wood', -a, 0, a, d, h - 5, h, .8);
    for (const [y, t, k] of [[d * .35, 6, -4], [d * .6, 6, 5], [d * .48, 14, -2]]) U('wood', [[-o * .55, y - k, t], [o * .55, y + k, t]], 4.2, 3); vase(-a + 20, d / 2, h, 'ink', .8); L('clay', a - 22, d / 2, h, [[0, 0], [4, 0], [5.5, 4], [4.5, 10], [2, 13], [2.4, 15], [1.8, 15]]);
  },
  stairs(f) {                                                       // you step on at the front and climb towards the back
    const a = f.w / 2, n = Math.max(2, Math.round(f.h / 17.5)), t = f.d / n, m = tint(f, 'wood'); for (let i = 0; i < n; i++) { const y = f.d - (i + 1) * t, z = f.z + (i + 1) * f.h / n; B('white', -a, y, a, y + t, f.z ? Math.max(0, z - 2.2 * f.h / n) : 0, z - 3); B(m, -a, y, a, y + t + (i ? 2 : 0), z - 3, z, .5); }
  },
  box(f) { B(f.color ? `white:${f.color}` : 'white', -f.w / 2, 0, f.w / 2, f.d, f.z, f.z + f.h, 1.2, 3); },
  rug(f) { B(tint(f, 'rug'), -f.w / 2, 0, f.w / 2, f.d, .1, 1.5, .6); }, mat(f) { B(tint(f, 'mat'), -f.w / 2, 0, f.w / 2, f.d, .1, 1.3, .5); },
  picture(f) {
    const w = f.w, h = f.h, z = f.z + h / 2; let n = 0; at(-w / 2 - 1.5, 0, 0, () => rim(tint(f, 'wood'), w + 3, f.z - 1.5, f.z + h + 1.5, 1.8, 0, 2.6)); add('linen', new Plane(w / 100, h / 100).translate(0, z / 100, .012));
    const m = Math.min(w, h * 1.3), motif = HOME.items.filter(g => g.item === 'picture').indexOf(f) % 4, c = (mat, x, y, r, a = 0, b = 2 * Math.PI) => add(mat, new THREE.CircleGeometry(r * m / 100, 40, a, b).translate(x * m / 100, (z + y * m) / 100, .0135 + n++ * 4e-4)); if (motif === 0) { c('sand', -.12, .06, .24); c('clay', .1, -.09, .26, 0, Math.PI); c('ink', .2, .17, .06); } else if (motif === 1) { c('clay', 0, .11, .2); c('ink', 0, -.06, .28, Math.PI, Math.PI); c('sand', 0, -.13, .15, Math.PI, Math.PI); }
    else if (motif === 2) { c('fronts', .1, .08, .27); c('sand', -.13, -.1, .2); c('ink', -.13, -.1, .11); } else { c('sand', 0, -.18, .32, 0, Math.PI); c('cushion', 0, -.18, .22, 0, Math.PI); c('clay', 0, -.18, .12, 0, Math.PI); c('ink', .22, .2, .05); }
  },
  mirror(f) { mirrorAt(f.w, f.h, f.z, tint(f, 'black')); },
  coats(f) { const a = f.w / 2, n = Math.max(2, Math.round(f.w / 19)); B(tint(f, 'wood'), -a, 0, a, 2, 166, 174, .6); for (let i = 0; i < n; i++) { const x = -a + (i + .5) * f.w / n; U('black', [[x, 2, 171], [x, 6, 170], [x, 7, 173]], .6); } },
  towels(f) { const a = f.w / 2; U('steel', [[-a, 5, 150], [a, 5, 150]], .8); for (const x of [-a + 1, a - 1]) U('steel', [[x, 0, 150], [x, 5, 150]], .7); cloth(tint(f, 'towel'), -a + 7, 4.9, a - 7, 5.1, 150.2, [0, 52, 0, 60], .1, folds(), 1); },
};
const disc = (x, y, r, p) => { C('white', x, y, H - 4.5, H, r + 1.5); C('glow', x, y, H - 5, H - 4.4, r); light(x, y, H - 5.2, r, p); };
for (const f of HOME.items) { place = f.room; at(f.x, f.y, f.deg, () => FURNITURE[f.item]?.(f)); }

/* ---- ceiling lights: enough for the floor area, more where no window helps ---- */
const daylit = r => HOME.openings.some(o => o.outside && o.type !== 'entrance' && (o.into === r || o.from === r));
for (const r of HOME.rooms) if (!r.outdoor && r.lamps !== false) {
  place = r; const big = (r.rects || []).filter(q => (q[2] - q[0]) * (q[3] - q[1]) > 12000).flatMap(q => { const w = q[2] - q[0], h = q[3] - q[1], n = w * h > 24e4 && Math.max(w, h) > 520 ? 2 : 1; return Array.from({ length: n }, (_, i) => w > h ? [q[0] + (i + .5) * w / n, (q[1] + q[3]) / 2] : [(q[0] + q[2]) / 2, q[1] + (i + .5) * h / n]); }).filter(p => HOME.roomAt(...p) === r);
  const spots = Array.isArray(r.lamps) ? r.lamps : big.length ? big : [r.middle], power = r.m2 * r.lampPower[daylit(r) ? 2 : 3] / spots.length; roof = true; for (const [x, y] of spots) disc(x, y, clamp(8 + r.m2 / spots.length * .7, 9, 21), power); roof = false;
}
place = null;
