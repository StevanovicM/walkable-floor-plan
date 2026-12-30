'use strict';
/* plan.json -> outlines, walls, openings, furniture positions, start points, and a list of what is wrong with it.
   Plain geometry, no dependencies: Node runs it for the checks, the page runs it to build the model.
   Centimetres, x to the right, y down the sheet. Outlines run clockwise on the sheet, so a room lies to the right of its edges. */
const Plan = (() => {
const BODY = 17;                                                    // half a person squeezing past
const EPS = .6;                                                     // lines closer than this are the same line
const UNITS = { cm: 1, mm: .1, m: 100, in: 2.54, ft: 30.48 };
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

// floor and wall finish, and how much lamp light a square metre gets when the room has a window / has none
const ROOMS = {
  living: ['herringbone', 'wall', .15, .7], dining: ['herringbone', 'wall', .15, .7], bedroom: ['herringbone', 'wall', .15, .7], office: ['herringbone', 'wall', .2, .8], room: ['herringbone', 'wall', .15, .7],
  hall: ['tile', 'wall', .3, 1], kitchen: ['tile', 'wall', .35, .7], bath: ['tile', 'walltile', .5, 1.1], wc: ['tile', 'walltile', .6, 1.2], laundry: ['tile', 'wall', .5, 1], storage: ['tile', 'wall', .5, 1.1],
  terrace: ['tile', 'facade', 0, 0], balcony: ['tile', 'facade', 0, 0],
};
// default [width along the wall, depth, height]. z: lower edge of things that hang. flat: you walk over it. fixed: its height can't be changed. upright: size is [width, height]
const ITEMS = {
  bed: { s: [160, 200, 106], fixed: 1 }, nightstand: { s: [40, 35, 48] }, wardrobe: { s: [150, 60, 240] }, chest: { s: [120, 45, 80] }, desk: { s: [120, 60, 75] }, bookcase: { s: [80, 32, 200] }, shelves: { s: [100, 40, 215] },
  sofa: { s: [220, 90, 75], fixed: 1 }, armchair: { s: [80, 82, 75], fixed: 1 }, 'coffee-table': { s: [70, 70, 40] }, rail: { s: [120, 55, 205] }, tv: { s: [160, 40, 44] }, dining: { s: [160, 90, 75] }, chair: { s: [44, 46, 82] }, stool: { s: [38, 38, 66] }, 'office-chair': { s: [58, 58, 92] },
  kitchen: { s: [240, 60, 90], fixed: 1 }, island: { s: [180, 90, 90], fixed: 1 }, fridge: { s: [60, 62, 201] }, basin: { s: [80, 46, 86] }, wc: { s: [37, 54, 43], fixed: 1 }, shower: { s: [90, 90, 214], fixed: 1 }, bathtub: { s: [170, 75, 57] }, washer: { s: [60, 60, 85], fixed: 1 },
  plant: { s: [45, 45, 130] }, stairs: { s: [90, 300, 260] }, fireplace: { s: [150, 40, 115] }, box: { s: [60, 60, 100] }, rug: { s: [160, 230, 1.5], flat: 1 }, mat: { s: [75, 48, 1.3], flat: 1 },
  picture: { s: [70, 3, 50], upright: 1 }, mirror: { s: [60, 3, 150], upright: 1 }, coats: { s: [76, 8, 10], z: 166, upright: 1 }, towels: { s: [50, 8, 62], z: 92, upright: 1 },
};
const PAINTS = ['wood', 'fronts', 'stone', 'white', 'sofa', 'bed', 'duvet', 'throw', 'cushion', 'curtain', 'rug', 'frame', 'entry', 'wall', 'herringbone', 'planks', 'tile', 'carpet', 'walltile'], FLOORS = ['herringbone', 'planks', 'tile', 'carpet'], PAINT = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const FIELDS = {                                                    // everything else in a plan is a slip of the pen, and check says so
  plan: 'title subtitle source units ceiling outer outline north hemisphere level view colors lang ui sun rooms openings furniture', room: 'id name note type area size rects poly minus floor wall start lamps roof railing', opening: 'type at width height head sill into hinge panes open leaves curtains',
  furniture: 'item wall center faces room size depth height z color nightstands chair chairs stools round pendant chaise tv screen sink hob upper top stack towels glass mirror',
};
// the page's own words. "ui" in the plan replaces them for a page in another language
const TEXTS = {
  enter: 'Walk in at the front door', intro: 'Drag to turn the model, scroll or pinch to zoom. Pick a room to step inside.', overview: 'Overview',
  open: 'Click or press E to open the door', close: 'Click or press E to close the door', openTouch: 'Tap to open the door', closeTouch: 'Tap to close the door',
  keys: '<b>W A S D</b> or arrows walk · <b>mouse</b> looks · <b>Shift</b> faster · <b>O</b> overview · <b>Esc</b> frees the mouse', touch: 'Left thumb walks · right thumb looks · tap a door',
  loading: 'Loading…', lighting: 'Working out the light', tour: '3D walkthrough', model: '3D model of the home', sorry: 'This page needs WebGL 2, which is switched off or missing in this browser.',
};
const LENGTHS = ['at', 'width', 'height', 'sill', 'head', 'wall', 'center', 'size', 'depth', 'z', 'sink', 'hob', 'chaise', 'tv', 'rects', 'minus', 'poly'];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const go = (a, u, t) => [a[0] + u[0] * t, a[1] + u[1] * t], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), uniq = a => a.sort((p, q) => p - q).filter((v, i) => !i || v - a[i - 1] > .01);
const areaOf = loops => loops.reduce((s, l) => s + l.reduce((q, p, i) => q + cross(p, l[(i + 1) % l.length]), 0) / 2, 0);
const inside = (loops, x, y) => { let c = false; for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > y) !== (l[j][1] > y) && x < (l[j][0] - l[i][0]) * (y - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
const uniqueIds = a => [...new Set(a)];
const inRect = ([a, b, c, d], x, y) => x > a && x < c && y > b && y < d;

// joins directed segments end to start into loops; where two loops touch in a point it turns right, which keeps them apart
function chain(segs) {
  const left = segs.map(s => ({ a: s[0], b: s[1] })), loops = [];
  while (left.length) {
    const first = left.pop(), loop = [first.a]; let cur = first;
    while (dist(cur.b, first.a) > EPS) {
      const d = sub(cur.b, cur.a), next = left.filter(s => dist(s.a, cur.b) < EPS).sort((p, q) => Math.atan2(cross(d, sub(q.b, q.a)), dot(d, sub(q.b, q.a))) - Math.atan2(cross(d, sub(p.b, p.a)), dot(d, sub(p.b, p.a))))[0];
      if (!next) break;
      left.splice(left.indexOf(next), 1); loop.push(next.a); cur = next;
    }
    const clean = loop.filter((p, i) => { const a = loop[(i || loop.length) - 1], b = loop[(i + 1) % loop.length]; return Math.abs(cross(sub(p, a), sub(b, p))) > .01 * (dist(p, a) + dist(b, p)); });
    if (clean.length > 2) loops.push(clean);
  }
  return loops;
}
// outline of the filled cells of a grid
function trace(xs, ys, full) {
  const segs = [], f = (i, j) => i >= 0 && j >= 0 && i < xs.length - 1 && j < ys.length - 1 && full(i, j);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) if (f(i, j)) {
    const [a, b, c, d] = [xs[i], ys[j], xs[i + 1], ys[j + 1]];
    if (!f(i, j - 1)) segs.push([[a, b], [c, b]]); if (!f(i + 1, j)) segs.push([[c, b], [c, d]]);
    if (!f(i, j + 1)) segs.push([[c, d], [a, d]]); if (!f(i - 1, j)) segs.push([[a, d], [a, b]]);
  }
  return chain(segs);
}
const union = (rects, minus = []) => {
  const all = [...rects, ...minus], xs = uniq(all.flatMap(r => [r[0], r[2]])), ys = uniq(all.flatMap(r => [r[1], r[3]]));
  return trace(xs, ys, (i, j) => { const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2; return rects.some(r => inRect(r, x, y)) && !minus.some(r => inRect(r, x, y)); });
};
// what is left of 0..len once the given intervals are taken out
const rest = (len, cuts) => { let t = 0; const out = []; for (const [a, b] of cuts.map(c => [clamp(c[0], 0, len), clamp(c[1], 0, len)]).sort((p, q) => p[0] - q[0])) { if (a - t > EPS) out.push([t, a]); t = Math.max(t, b); } if (len - t > EPS) out.push([t, len]); return out; };

// a piece of furniture on the sheet: (x, y) is the middle of its back, deg its turn (0 = front looks down the sheet), clockwise
const spot = (f, lx, ly) => { const a = f.deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [f.x + lx * c - ly * s, f.y + lx * s + ly * c]; };
const local = (f, p) => { const a = f.deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), q = sub(p, [f.x, f.y]); return [q[0] * c + q[1] * s, -q[0] * s + q[1] * c]; };
const corners = (f, e = 0) => [[-f.w / 2 + e, e], [f.w / 2 - e, e], [f.w / 2 - e, f.d - e], [-f.w / 2 + e, f.d - e]].map(p => spot(f, ...p));
const gapTo = (f, x, y) => { const [lx, ly] = local(f, [x, y]); return Math.hypot(Math.max(Math.abs(lx) - f.w / 2, 0), Math.max(-ly, ly - f.d, 0)); };
// how deep two boxes overlap; <= 0 when they don't
function overlap(f, g) {
  const P = corners(f), Q = corners(g); let least = 1e9;
  for (const h of [f, g]) for (const k of [0, 90]) {
    const a = (h.deg + k) * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], p = P.map(v => dot(v, u)), q = Q.map(v => dot(v, u));
    least = Math.min(least, Math.min(Math.max(...p) - Math.min(...q), Math.max(...q) - Math.min(...p)));
  }
  return least;
}
// the part of segment a-b that runs through box f, in the box's own frame: [x0, y0, x1, y1], or null
function through(f, a, b, e = 1.5) {
  const p = local(f, a), q = local(f, b), d = sub(q, p); let t0 = 0, t1 = 1;
  for (const [o, v, lo, hi] of [[p[0], d[0], -f.w / 2 + e, f.w / 2 - e], [p[1], d[1], e, f.d - e]]) {
    if (Math.abs(v) < 1e-9) { if (o <= lo || o >= hi) return null; continue; }
    const s = [(lo - o) / v, (hi - o) / v].sort((m, n) => m - n); t0 = Math.max(t0, s[0]); t1 = Math.min(t1, s[1]);
  }
  return t1 - t0 > 1e-6 ? [...go(p, d, t0), ...go(p, d, t1)] : null;
}

// 12'6  12'-6 1/2"  6"  12 ft 6 in  3.5 m  "85" -> centimetres; plain numbers are in the plan's own unit k
function length(v, k) {
  if (typeof v === 'number') return v * k; const s = String(v).trim().replace(/[′’]/g, "'").replace(/[″”]|''/g, '"'), m = s.match(/^([\d.]+)\s*(mm|cm|m)?$/i); if (m) return +m[1] * (m[2] ? UNITS[m[2].toLowerCase()] : k);
  const f = s.match(/^(?:([\d.]+)\s*(?:'|ft\.?|feet)\s*-?\s*)?(?:([\d.]+)?(?:(?:^|\s*-?\s*)(\d+)\/(\d+))?\s*(?:"|in\.?|inch(?:es)?)?)?$/i); if (!s || !f) throw new Error(`"${v}" is not a length`);
  return ((+f[1] || 0) * 12 + (+f[2] || 0) + (f[4] ? f[3] / f[4] : 0)) * 2.54;
}

function read(src) {
  const problems = [], fix = t => problems.push({ level: 'fix', text: t }), look = t => problems.push({ level: 'look', text: t });
  const k = UNITS[src.units || 'cm']; if (!k) throw new Error(`units "${src.units}": use ${Object.keys(UNITS).join(', ')}`);
  const cm = v => Array.isArray(v) ? v.map(cm) : typeof v === 'number' || typeof v === 'string' ? length(v, k) : v, U = src.units || 'cm';
  const say = v => +(v / k).toFixed(k > 20 ? 2 : k > 1 ? 1 : 0), at2 = p => `[${p.map(say).join(', ')}]`;   // everything it says is in the units the plan is written in
  const scaled = (o, what, kind) => {
    for (const q in o) if (!/^[_/$]/.test(q) && !FIELDS[kind].split(' ').includes(q)) look(`${what}: there is no field "${q}", so it does nothing`);
    for (const q of ['color', 'upper', 'top']) if (o[q] !== undefined && typeof o[q] !== 'boolean' && !PAINT.test(o[q])) fix(`${what}: ${q} "${o[q]}" has to look like #8a6248`);
    try { return Object.fromEntries(Object.entries(o).map(([q, v]) => [q, q === 'size' && typeof v === 'string' ? cm(v.split(/\s*(?:[x×*]|by)\s*/i)) : LENGTHS.includes(q) && !(kind === 'room' && q === 'wall') ? cm(v) : v])); } catch (e) { throw new Error(`${what}: ${e.message}`); }
  };
  for (const q in src) if (!/^[_/$]/.test(q) && !FIELDS.plan.split(' ').includes(q)) look(`the plan has no field "${q}", so it does nothing`);
  for (const [q, v] of Object.entries(src.colors || {})) if (!PAINTS.includes(q)) fix(`colors: there is no "${q}". Use ${PAINTS.join(', ')}`); else if (!PAINT.test(v)) fix(`colors: "${v}" for ${q} has to look like #8a6248`);
  const H = cm(src.ceiling ?? 260 / k), north = src.north, sides = src.outer && typeof src.outer === 'object' ? src.outer : { N: src.outer, E: src.outer, S: src.outer, W: src.outer }, [oN, oE, oS, oW] = ['N', 'E', 'S', 'W'].map(q => cm(sides[q] ?? 30 / k)), outer = Math.max(oN, oE, oS, oW);
  const missing = src.lang && !/^en/i.test(src.lang) ? Object.keys(TEXTS).filter(q => !src.ui?.[q]) : []; if (missing.length) look(`the page itself still speaks English. Translate these into "ui" (keep the <b> tags): ${JSON.stringify(Object.fromEntries(missing.map(q => [q, TEXTS[q]])))}`);

  /* ---- rooms ---- */
  const rooms = (src.rooms || []).map((r, i) => {
    r = scaled(r, `room ${r.id ?? i + 1}`, 'room'); const type = r.type || 'room', std = ROOMS[type];
    if (r.floor && !(FLOORS.includes(r.floor.split(':')[0]) && (!r.floor.includes(':') || PAINT.test(r.floor.split(':')[1])))) fix(`room ${r.id}: floor "${r.floor}" is not known. Use ${FLOORS.join(', ')}, or one of them in another colour: "planks:#6b4a33"`);
    if (r.wall && !PAINT.test(r.wall) && !(['wall', 'walltile'].includes(r.wall.split(':')[0]) && (!r.wall.includes(':') || PAINT.test(r.wall.split(':')[1])))) fix(`room ${r.id}: wall "${r.wall}" is not known. Use a colour such as "#dfe5dc", or walltile`);
    if (!std) fix(`room ${r.id}: type "${type}" is not known. Use ${Object.keys(ROOMS).join(', ')}`);
    const [floor, wall] = std || ROOMS.room, id = String(r.id ?? i + 1);
    if (!r.rects && !r.poly) { fix(`room ${id} has neither "rects" nor "poly"`); r.rects = [[0, 0, 1, 1]]; }
    for (const q of r.rects || []) if (!(q[2] > q[0] && q[3] > q[1])) fix(`room ${id}: ${at2(q)} is not [left, top, right, bottom]`);
    let loops = r.poly ? [areaOf([r.poly]) < 0 ? [...r.poly].reverse() : r.poly] : union(r.rects, r.minus);
    return { id, name: r.name || type, note: r.note || '', type, printed: r.area, size: r.size, outdoor: type === 'terrace' || type === 'balcony', floor: r.floor || floor, wall: r.wall || wall, lampPower: std || ROOMS.room, lamps: r.lamps, roof: r.roof, start: r.start, rects: r.rects, loops, m2: areaOf(loops) / 1e4, railing: r.railing ?? (src.level ?? 3) >= 1 };
  });
  if (!rooms.length) throw new Error('the plan has no "rooms"');
  for (const r of rooms) r.small = ['bath', 'wc', 'laundry', 'storage'].includes(r.type) && r.m2 < 4.5;   // here you look down at what stands in it
  for (const r of rooms) r.closet = !r.outdoor && r.m2 < 2.5 && Math.min(...[0, 1].map(c => { const v = r.loops[0].map(p => p[c]); return Math.max(...v) - Math.min(...v); })) < 95;   // too shallow to stand in once it is furnished: it is enough to reach its door
  const byId = id => rooms.find(r => r.id === String(id));
  const roomAt = (x, y) => rooms.find(r => inside(r.loops, x, y)) || null;
  rooms.forEach((r, i) => { if (rooms.findIndex(q => q.id === r.id) !== i) fix(`two rooms have the id ${r.id}`); });

  // edges; where two rooms touch there is no wall
  const edges = rooms.flatMap(r => r.loops.flatMap(l => l.map((a, i) => { const b = l[(i + 1) % l.length], len = dist(a, b), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; return { room: r, a, b, len, u, n: [-u[1], u[0]], open: [] }; })));
  const against = (e, f, same) => {                                 // the stretch of e that f runs along
    if ((same ? dot(e.u, f.u) : -dot(e.u, f.u)) < .999 || Math.abs(dot(sub(f.a, e.a), e.n)) > EPS) return null;
    const p = dot(sub(f.a, e.a), e.u), q = dot(sub(f.b, e.a), e.u), t = [Math.max(0, Math.min(p, q)), Math.min(e.len, Math.max(p, q))]; return t[1] - t[0] > EPS ? t : null;
  };
  const thin = new Set();
  for (const e of edges) for (const f of edges) if (e.room !== f.room) {
    const t = against(e, f); if (t) e.open.push([...t, f.room]);
    else if (dot(e.u, f.u) < -.999) {
      const g = -dot(sub(f.a, e.a), e.n), p = dot(sub(f.a, e.a), e.u), q = dot(sub(f.b, e.a), e.u), n = [e.room.id, f.room.id].sort().join(' and '), over = Math.min(e.len, Math.max(p, q)) - Math.max(0, Math.min(p, q));
      if (over > 2 && g > EPS && g < 4 && !thin.has(n)) { thin.add(n); look(`rooms ${n} are ${+(g / k).toFixed(2)} ${U} apart near ${at2(mid(e.a, e.b))}: let them touch (no wall) or leave a real wall`); }
      if (over > 2 && g < -EPS && inside(f.room.loops, ...go(mid(e.a, e.b), e.n, .5)) && !thin.has('o' + n)) { thin.add('o' + n); fix(`rooms ${n} overlap by ${say(-g)} ${U} near ${at2(mid(e.a, e.b))}`); }
    }
  }

  /* ---- the building: everything within a wall's thickness of an indoor room, gaps and shafts filled in ---- */
  const indoor = rooms.filter(r => !r.outdoor);
  let outline;
  if (src.outline) { const o = cm(src.outline); outline = [areaOf([o]) < 0 ? [...o].reverse() : o]; }
  else if (edges.some(e => Math.min(Math.abs(e.u[0]), Math.abs(e.u[1])) > .001 && !e.room.outdoor)) { fix('this plan has slanted walls: add "outline", the corners of the outside face of the outer walls (leave terraces out)'); outline = []; }
  if (!outline?.length) {
    const own = c => rooms.flatMap(r => r.loops.flat().map(p => p[c])), near = c => indoor.flatMap(r => r.loops.flat().flatMap(p => [p[c] - (c ? oN : oW), p[c] + (c ? oS : oE)]));
    const xs = uniq([...own(0), ...near(0)]), ys = uniq([...own(1), ...near(1)]), nx = xs.length - 1, ny = ys.length - 1, cx = i => (xs[i] + xs[i + 1]) / 2, cy = j => (ys[j] + ys[j + 1]) / 2;
    const g = Array.from({ length: nx }, (_, i) => Array.from({ length: ny }, (_, j) => { const r = roomAt(cx(i), cy(j)); return r ? r.outdoor ? 3 : 2 : 0; }));
    const boxes = []; g.forEach((c, i) => c.forEach((v, j) => v === 2 && boxes.push([xs[i] - oW, ys[j] - oN, xs[i + 1] + oE, ys[j + 1] + oS])));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (!g[i][j] && boxes.some(b => inRect(b, cx(i), cy(j)))) g[i][j] = 1;
    const close = (n, m, get, set, at) => { for (let q = 0; q < m; q++) for (let p = 0; p < n; p++) if (!get(p, q)) { let e = p; while (e < n && !get(e, q)) e++; if (p && e < n && at[e] - at[p] < Math.max(45, 2 * outer)) for (let z = p; z < e; z++) set(z, q); p = e; } };
    for (let z = 0; z < 2; z++) { close(nx, ny, (i, j) => g[i][j], (i, j) => { g[i][j] = 1; }, xs); close(ny, nx, (j, i) => g[i][j], (j, i) => { g[i][j] = 1; }, ys); }
    const seen = new Set(), todo = []; for (let i = -1; i <= nx; i++) todo.push([i, -1]);
    while (todo.length) { const [i, j] = todo.pop(), key = i + ',' + j; if (i < -1 || j < -1 || i > nx || j > ny || seen.has(key) || g[i]?.[j]) continue; seen.add(key); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (!g[i][j] && !seen.has(i + ',' + j)) g[i][j] = 1;
    outline = trace(xs, ys, (i, j) => g[i][j] === 1 || g[i][j] === 2);
  }
  const mass = (x, y) => inside(outline, x, y) && !roomAt(x, y);

  /* ---- wall faces, each seen from its own side; room null = the outside of the building ---- */
  const walls = [], rails = [], face = (room, e, t0, t1) => walls.push({ room, a: go(e.a, e.u, t0), b: go(e.a, e.u, t1), u: e.u, n: e.n, len: t1 - t0, holes: [] });
  for (const e of edges) for (const [t0, t1] of rest(e.len, e.open)) {
    if (!e.room.outdoor) { face(e.room, e, t0, t1); continue; }
    const solid = t => mass(...go(go(e.a, e.u, t), e.n, -3)); let from = t0, was = solid(t0 + 1);
    const end = (t, s) => { if (t - from > 1) s ? face(e.room, e, from, t) : rails.push({ room: e.room, a: go(e.a, e.u, from), b: go(e.a, e.u, t), u: e.u, n: e.n, len: t - from }); from = t; };
    for (let t = t0 + 3; t < t1; t += 2) if (solid(t) !== was) { let a = t - 2, b = t; while (b - a > .05) solid((a + b) / 2) === was ? a = (a + b) / 2 : b = (a + b) / 2; end(b, was); was = !was; }
    end(t1, was);
  }
  const hidden = walls.filter(w => w.room.outdoor);
  for (const l of outline) for (let i = 0; i < l.length; i++) {
    const a = l[(i + 1) % l.length], b = l[i], len = dist(a, b), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], e = { a, b, len, u, n: [-u[1], u[0]] };
    for (const [t0, t1] of rest(len, hidden.map(f => against(e, f, true)).filter(Boolean))) face(null, e, t0, t1);
  }

  /* ---- doors and windows ---- */
  const openings = [], label = r => r ? `${r.id} (${r.name})` : 'outside';
  (src.openings || []).forEach((raw, i) => {
    const o = scaled(raw, `opening ${i + 1}`, 'opening'), type = o.type || 'door', what = `${type} ${i + 1} at ${o.at && at2(o.at)}`, P = o.at;
    if (!['door', 'entrance', 'glass', 'sliding', 'window', 'gap'].includes(type)) return fix(`opening ${i + 1}: type "${type}" is not known. Use door, entrance, glass, sliding, window or gap`);
    if (!P) return fix(`opening ${i + 1} (${type}) needs "at": a point inside the wall`);
    const w = o.width ?? { door: 80, entrance: 95, glass: 90, sliding: 200, window: 120, gap: 90 }[type];
    const seen = walls.map(f => { const q = sub(P, f.a); return { f, t: dot(q, f.u), s: -dot(q, f.n) }; }).filter(c => c.t > -3 && c.t < c.f.len + 3 && c.s > -12 && c.s < 90).sort((p, q) => Math.abs(p.s) - Math.abs(q.s) || !!q.f.room - !!p.f.room);
    const A = seen[0], B = A && seen.filter(c => dot(c.f.n, A.f.n) < -.98 && A.s + c.s > 1.5).sort((p, q) => p.s - q.s)[0];
    if (!B) { const n = walls.filter(f => f.room).map(f => { const t = clamp(dot(sub(P, f.a), f.u), 0, f.len), q = go(f.a, f.u, t); return [dist(P, q), q, f]; }).sort((p, q) => p[0] - q[0])[0]; return fix(`${what} is not inside a wall. The nearest wall face is at ${at2(n[1])}, in room ${label(n[2].room)}`); }
    const sides = [A, B].map(c => ({ room: c.f.room, f: c.f, t: c.t })); let shift = 0;
    for (const s of sides) { const lo = s.t - w / 2, hi = s.f.len - s.t - w / 2, e = Math.min(lo, hi); if (e < -3.5) return fix(`${what} is ${say(w)} wide, but sticks ${say(-e)} ${U} past the corner of ${label(s.room)}. That wall runs ${at2(s.f.a)} to ${at2(s.f.b)}`); if (e < 0) shift = (lo < hi ? -e : e) * (s === sides[0] ? 1 : -1); }
    sides[0].t += shift; sides[1].t -= shift;
    const isDoor = type !== 'window', sill = isDoor ? 0 : o.sill ?? 90, head = Math.min(o.head ?? (o.height ? sill + o.height : type === 'gap' ? H : { door: 205, entrance: 210, glass: 220, sliding: 220, window: 220 }[type]), type === 'gap' ? H : H - 4);
    for (const s of sides) { const h = { t0: s.t - w / 2, t1: s.t + w / 2, z0: sill, z1: head }, c = s.f.holes.find(q => q.t0 < h.t1 - .5 && q.t1 > h.t0 + .5); if (c) return fix(`${what} overlaps another opening in the same wall`); s.hole = h; }
    for (const s of sides) s.f.holes.push(s.hole);
    const [p, q] = sides, indoorOf = [p, q].filter(s => s.room && !s.room.outdoor);
    if (!indoorOf.length) return fix(`${what} does not touch an indoor room`);
    let into = o.into !== undefined ? sides.find(s => s.room?.id === String(o.into)) : indoorOf.sort((m, n) => (m.room.type === 'hall') - (n.room.type === 'hall') || m.room.m2 - n.room.m2)[0];
    if (!into) return fix(`${what} is between ${label(p.room)} and ${label(q.room)}, so it cannot open into ${o.into}`);
    if (type === 'window' || type === 'entrance') into = indoorOf[0];
    if (type === 'window' && indoorOf.length > 1) look(`${what} is between two indoor rooms, ${label(p.room)} and ${label(q.room)}: is that right?`);
    const from = into === p ? q : p, f = into.f, O = go(f.a, f.u, into.t - w / 2);
    let right = f.len - into.t < into.t;                            // hinges sit at the jamb nearest a corner unless the plan says otherwise
    if (o.hinge) { const d = DIRS[o.hinge]; if (!d || Math.abs(dot(d, f.u)) < .3) return fix(`${what}: hinge "${o.hinge}" does not name one of its two sides. Use ${Math.abs(f.u[0]) > .7 ? 'W or E' : 'N or S'}`); right = dot(d, f.u) > 0; }
    openings.push({ type, i, x: O[0], y: O[1], u: f.u, n: f.n, deg: Math.atan2(f.u[1], f.u[0]) * 180 / Math.PI, w, depth: dist(go(f.a, f.u, into.t), go(from.f.a, from.f.u, from.t)), sill, head, inset: isDoor && type !== 'door' ? Math.min(12, dist(go(f.a, f.u, into.t), go(from.f.a, from.f.u, from.t)) * .4) : 0, into: into.room, from: from.room, right, open: o.open ?? type === 'door', works: ['door', 'glass'].includes(type) || type === 'entrance' && !!from.room, leaves: o.leaves ?? (type === 'glass' && w > 130 || (type === 'door' || type === 'entrance' && from.room) && w > 115 ? 2 : 1), panes: o.panes ?? Math.max(1, Math.round(w / 115)), curtains: o.curtains, swing: 90, edge: type === 'glass' ? 5 : .3, reach: [f.len, into.t], wall: f, outside: !p.room || !q.room || p.room.outdoor || q.room.outdoor });
  });
  const middle = (o, y = 0) => go(go([o.x, o.y], o.u, o.w / 2), o.n, y);
  const passage = o => ({ x: middle(o, -o.depth)[0], y: middle(o, -o.depth)[1], deg: o.deg, w: o.w, d: o.depth });
  const wallAt = (x, y) => !roomAt(x, y) && !openings.some(o => o.sill < 100 && gapTo(passage(o), x, y) === 0);

  /* ---- furniture ---- */
  const items = [];
  const settle = f => {                                             // steps out from the wall if a column stands behind it
    let moved = 0; for (let z = 0; z < 3; z++) { const y = Math.max(0, ...walls.filter(w => w.room).map(w => through(f, w.a, w.b)).filter(Boolean).map(s => Math.max(s[1], s[3])).filter(v => v < 36)); if (y < .5 || y > 35) break; const p = spot(f, 0, y); f.x = p[0]; f.y = p[1]; moved += y; } return moved;
  };
  const inHome = f => corners(f, 1.5).every(p => roomAt(...p)) && !walls.some(w => w.room && through(f, w.a, w.b));
  const seatOf = (f, g) => ['chair', 'stool', 'office-chair'].includes(f.item) && ['dining', 'desk', 'island'].includes(g.item);
  const clash = (f, g) => !f.flat && !g.flat && !seatOf(f, g) && !seatOf(g, f) && f.parent !== g && g.parent !== f && (!f.parent || f.parent !== g.parent) && f.z < g.z + g.h - 1 && g.z < f.z + f.h - 1 ? overlap(f, g) : 0;
  (src.furniture || []).forEach((raw, i) => {
    const o = scaled(raw, `furniture ${i + 1}`, 'furniture'), std = ITEMS[o.item], what = `${o.item} ${i + 1}`; if (!std) return fix(`furniture ${i + 1}: there is no "${o.item}". Use ${Object.keys(ITEMS).join(', ')}`);
    let [w, d, h] = std.s; if (o.size) { if (std.upright) [w, h] = [o.size[0], o.size[1] ?? h]; else [w, d, h] = [o.size[0], o.size[1] ?? d, o.size[2] ?? h]; }
    if (o.depth) d = o.depth; if (o.height) h = o.height; else if (!(o.size && o.size[2]) && (o.item === 'stairs' || o.item === 'wardrobe' && H - h < 45)) h = H - 1.5 - (o.z || 0);
    if (std.fixed && Math.abs(h - std.s[2]) > 1) { look(`${what} is always ${say(std.s[2])} ${U} high: the height you give does nothing`); h = std.s[2]; }
    const f = { ...o, i, w, d, h, z: o.z ?? std.z ?? (o.item === 'picture' ? 150 - h / 2 : o.item === 'mirror' ? Math.max(20, 190 - h) : 0), flat: std.flat, deg: 0 };
    if (o.wall) {
      const two = Array.isArray(o.wall[0]), p = two ? mid(...o.wall) : o.wall; if (two) f.w = dist(...o.wall);
      const c = walls.filter(q => q.room && (o.room === undefined || q.room.id === String(o.room))).map(q => ({ q, s: dot(sub(p, q.a), q.n), t: dot(sub(p, q.a), q.u) })).filter(c => Math.abs(c.s) < 40 && c.t > -2 && c.t < c.q.len + 2).sort((m, n) => Math.abs(m.s) - Math.abs(n.s))[0];
      if (!c) return fix(`${what}: no wall within ${say(40)} ${U} of ${at2(p)}. "wall" is the point on the wall behind the middle of its back`);
      [f.x, f.y] = go(c.q.a, c.q.u, c.t); f.deg = Math.atan2(-c.q.n[0], c.q.n[1]) * 180 / Math.PI; const y = settle(f); if (y > 2) look(`${what} stands ${say(y)} ${U} off the wall, because a column or wall stub is behind it`);
    } else if (o.center) {
      const a = DIRS[o.faces ?? 'S'] ? { N: 0, E: 90, S: 180, W: 270 }[o.faces ?? 'S'] : +o.faces; if (Number.isNaN(a)) return fix(`${what}: "faces" is N, E, S, W or degrees clockwise from up`);
      f.deg = a - 180; [f.x, f.y] = o.center; [f.x, f.y] = spot(f, 0, -d / 2);
    } else return fix(`${what} needs "wall" (a point on the wall behind it) or "center" and "faces"`);
    for (const q of ['sink', 'hob', 'chaise']) if (Array.isArray(o[q])) f[q] = local(f, o[q]);
    f.room = roomAt(...spot(f, 0, Math.min(d / 2, 20))) || roomAt(...spot(f, 0, d / 2)); if (!f.room) return fix(`${what} at ${at2([f.x, f.y])} is not in a room`);
    if (o.item === 'tv' || o.tv) for (f.back = 0; f.back < 60 && roomAt(...spot(f, 0, -f.back - .5)); f.back++);   // the wall a television can hang on; none within 60 cm: it stands on its unit
    items.push(f);
  });
  // the long end of a corner sofa, and the glass of a shower on the sides that have no wall
  for (const f of [...items]) {
    if (f.item === 'sofa' && f.chaise && f.chaise[1] > f.d + 10) { const n = Math.max(1, Math.round((f.w - 30) / 76)), w = (f.w - 30) / n, s = Math.sign(f.chaise[0]), p = spot(f, s * (f.w / 2 - 15 - w / 2), f.d); items.push({ item: 'chaise', parent: f, x: p[0], y: p[1], deg: f.deg, w, d: f.chaise[1] - f.d, h: 44, z: 0, room: f.room }); }
    if (f.item === 'shower') {
      const a = f.w / 2, d = f.d, open = [[[-a, 0], [-a, d], [-4, 0]], [[a, 0], [a, d], [4, 0]], [[-a, d], [a, d], [0, 4]]].filter(([p, q, o]) => roomAt(...spot(f, (p[0] + q[0]) / 2 + o[0], (p[1] + q[1]) / 2 + o[1])));
      f.screens = f.glass === false ? [] : open.map(([p, q]) => { const l = dist(p, q), k = open.length === 1 && l > 115 ? Math.max(70, l - 72) / l : 1; return [spot(f, ...p), spot(f, p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k)]; });
    }
  }
  // chairs, night stands and stools come with the piece they belong to, wherever there is space for them
  const door = o => [0, -o.depth - 55].map(y => ({ x: middle(o, y)[0], y: middle(o, y)[1], deg: o.deg, w: o.w - 6, d: 55, z: 0, h: 180 }));
  const doorways = openings.filter(o => o.sill < 30).flatMap(o => door(o).map(z => ({ ...z, o })));
  const extra = (parent, item, lx, ly, turn, more = {}) => {        // (lx, ly) = middle of the piece in its parent's frame
    const std = ITEMS[item], f = { item, parent, w: std.s[0], d: std.s[1], h: std.s[2], z: 0, deg: parent.deg + turn, ...more }, p = spot(parent, lx, ly); [f.x, f.y] = p; [f.x, f.y] = spot(f, 0, -f.d / 2);
    if (item === 'nightstand') settle(f); f.room = roomAt(...p);
    return f.room && inHome(f) && !items.some(g => clash(f, g) > 1.5) && !doorways.some(z => overlap(f, z) > 8) ? f : null;
  };
  for (const f of [...items]) {
    if (f.item === 'bed' && f.nightstands !== false) for (const s of [-1, 1]) { const n = extra(f, 'nightstand', s * (f.w / 2 + 24), 17.5, 0); if (n) items.push(n); }
    if (f.item === 'desk' && f.chair !== false) { const n = extra(f, 'office-chair', 0, f.d + 14, 180); if (n) items.push(n); }
    if (f.item === 'island' && f.stools !== 0) { const n = f.stools ?? Math.floor(f.w / 55); for (let i = 0; i < n; i++) { const s = extra(f, 'stool', (i + .5) / n * f.w - f.w / 2, f.d + 12, 180); if (s) items.push(s); } }
    if (f.item === 'dining' && f.chairs !== 0) {
      let sat = 0; const seatOne = (...a) => { const c = extra(f, 'chair', ...a, { color: f.color }); if (c) { items.push(c); sat++; } };
      const long = Math.max(1, Math.floor((f.w - 8) / 57)), end = Math.max(1, Math.floor((f.d - 8) / 57)), drawn = typeof f.chairs === 'object' ? f.chairs : null, sideOf = d => { const v = DIRS[d], a = f.deg * Math.PI / 180, s = [['front', -Math.sin(a), Math.cos(a)], ['back', Math.sin(a), -Math.cos(a)], ['left', -Math.cos(a), -Math.sin(a)], ['right', Math.cos(a), Math.sin(a)]]; return s.sort((p, q) => dot(q.slice(1), v) - dot(p.slice(1), v))[0][0]; }, want = drawn ? Object.values(drawn).reduce((s, n) => s + n, 0) : f.chairs ?? (f.round ? Math.max(2, Math.round(f.w / 28)) : 2 * long);
      if (f.round) { const at = drawn ? Object.keys(drawn).filter(d => DIRS[d] && drawn[d]).map(d => Math.atan2(...local({ x: 0, y: 0, deg: f.deg }, DIRS[d]))) : Array.from({ length: want }, (_, i) => i * 2 * Math.PI / want); for (const a of at) { seatOne(Math.sin(a) * (f.w / 2 + 13), f.d / 2 + Math.cos(a) * (f.d / 2 + 13), 180 - a * 180 / Math.PI); } }
      else {
      const seat = { front: q => [q * f.w, f.d + 13, 180], back: q => [q * f.w, -13, 0], left: q => [-f.w / 2 - 13, f.d / 2 + q * f.d, 270], right: q => [f.w / 2 + 13, f.d / 2 + q * f.d, 90] }, max = { front: long, back: long, left: end, right: end }, n = { front: 0, back: 0, left: 0, right: 0 };
      const free = Object.keys(seat).filter(s => extra(f, 'chair', ...seat[s](0))); let left = want;
      if (drawn) { for (const d in drawn) if (DIRS[d]) n[sideOf(d)] += drawn[d]; } else for (const pair of f.w >= f.d ? [['front', 'back'], ['left', 'right']] : [['left', 'right'], ['front', 'back']]) for (let more = true; left && more;) { more = false; for (const s of pair) if (left && free.includes(s) && n[s] < max[s]) { n[s]++; left--; more = true; } }
      for (const s in n) for (let i = 0; i < n[s]; i++) seatOne(...seat[s]((i + .5) / n[s] - .5)); }
      if (f.chairs && sat < want) look(`dining ${f.i + 1}: only ${sat} of ${want} chairs fit${f.round ? '. The first one sits where it "faces": turn it' : ''}`);
    }
  }

  /* ---- checks ---- */
  const called = f => `${f.item}${f.i === undefined ? '' : ' ' + (f.i + 1)} in room ${f.room.id}`;
  for (const f of items) {
    if (f.parent || f.item === 'plant' && inHome({ ...f, ...{ w: f.w * .7, d: f.d * .7 } })) continue;
    const out = corners(f, 1.5).filter(p => !roomAt(...p)), cut = walls.filter(w => w.room).map(w => through(f, w.a, w.b)).find(Boolean);
    if ((out.length || cut) && !f.flat && !ITEMS[f.item]?.upright) fix(`${called(f)} runs into a wall near ${at2(out[0] || spot(f, cut[0], cut[1]))}. It covers ${corners(f).map(at2).join(' ')}`);
  }
  items.forEach((f, i) => items.slice(i + 1).forEach(g => { const v = clash(f, g); if (v > 2.5) fix(`${called(f)} and ${called(g)} overlap by ${say(v)} ${U}`); }));
  for (const f of items) for (const z of doorways) if (!f.flat && !f.room.closet && f.z < 180 && f.z + f.h > 25) { const v = overlap(f, z); if (v > 12) { look(`${called(f)} stands in front of the ${z.o.type} between ${label(z.o.into)} and ${label(z.o.from)}`); break; } }
  for (const f of items) if (!ITEMS[f.item]?.upright && !['plant', 'curtain'].includes(f.item)) for (const o of openings) if (o.type === 'window' && o.into === f.room && f.z + f.h > o.sill + 12) { const m = middle(o), z = { x: m[0], y: m[1], deg: o.deg, w: o.w - 16, d: 14 }; if (overlap(f, z) > 4) look(`${called(f)} is ${say(f.z + f.h)} high and covers the window with its sill at ${say(o.sill)}`); }
  // doors open as far as the furniture lets them
  const leaf = (o, a, j = 0) => { const r = o.leaves > 1 ? !!j : o.right, w = (o.w - 2 * o.edge) / o.leaves, h = go(go([o.x, o.y], o.u, r ? o.w - o.edge : o.edge), o.n, -o.inset), deg = o.deg + (r ? 180 - a : a), f = { x: h[0], y: h[1], deg, w, d: 4 }; [f.x, f.y] = spot(f, w / 2, r ? 0 : -4); return f; };
  for (const o of openings) if (o.works) {
    for (let j = 0; j < o.leaves; j++) for (let a = 15; a <= o.swing; a += 5) { const b = items.find(f => !f.flat && f.z < o.head && overlap(leaf(o, a, j), f) > 2); if (b) { o.swing = a - 5; o.stop = b; break; } }
    if (o.swing < 80) look(`the ${o.type} between ${label(o.into)} and ${label(o.from)} opens only ${o.swing}°, then hits ${called(o.stop)}`);
  }
  // printed areas and sizes. Many plans print a constant share of the wall-to-wall area (plaster), so rooms are compared with each other
  const known = rooms.filter(r => r.printed), unit = src.units === 'ft' || src.units === 'in' ? 10.7639 : 1, share = known.map(r => r.printed / unit / r.m2).sort((a, b) => a - b), typical = share.length ? share[share.length >> 1] : 1;
  for (const r of known) { const v = r.printed / unit / r.m2 / typical - 1; if (Math.abs(v) > .025 && Math.abs(v * r.m2) > .08) look(`room ${label(r)}: the plan prints ${r.printed}, this outline has ${(r.m2 * unit).toFixed(2)} (${v > 0 ? 'too small' : 'too big'} by ${Math.abs(v * 100).toFixed(0)} % next to the other rooms). Re-read its sizes`); }
  for (const r of rooms) if (r.size) { const boxes = [...(r.rects || []), [Math.min(...r.loops[0].map(p => p[0])), Math.min(...r.loops[0].map(p => p[1])), Math.max(...r.loops[0].map(p => p[0])), Math.max(...r.loops[0].map(p => p[1]))]].map(q => [q[2] - q[0], q[3] - q[1]]), ok = b => Math.max(Math.abs(b[0] - r.size[0]), Math.abs(b[1] - r.size[1])) < Math.max(4, .015 * Math.max(...r.size)); if (!boxes.some(b => ok(b) || ok([b[1], b[0]]))) look(`room ${label(r)}: the plan prints ${r.size.map(say).join(' x ')} ${U}, this outline is ${boxes[boxes.length - 1].map(say).join(' x ')} ${U}`); }

  /* ---- on foot: a raster of where a person fits, then a walk from the front door ---- */
  const all = rooms.flatMap(r => r.loops.flat()), x0 = Math.min(...all.map(p => p[0])) - 60, y0 = Math.min(...all.map(p => p[1])) - 60, G = 5, nx = Math.ceil((Math.max(...all.map(p => p[0])) + 60 - x0) / G), ny = Math.ceil((Math.max(...all.map(p => p[1])) + 60 - y0) / G);
  const barriers = [];                                              // what stops you: walls between their doorways, door jambs, railings
  for (const w of walls) for (const [t0, t1] of rest(w.len, w.holes.filter(h => h.z0 < 30).map(h => [h.t0, h.t1]))) barriers.push([go(w.a, w.u, t0), go(w.a, w.u, t1)]);
  for (const o of openings) if (o.sill < 30) for (const t of [0, o.w]) { const p = go([o.x, o.y], o.u, t); barriers.push([p, go(p, o.n, -o.depth)]); }
  for (const r of rails) barriers.push([r.a, r.b]);
  for (const o of openings) if (o.sill < 30 && !o.from) barriers.push([[o.x, o.y], go([o.x, o.y], o.u, o.w)].map(p => go(p, o.n, o.type === 'entrance' ? -o.depth / 2 : -o.depth)));   // nobody walks out of the model
  for (const f of items) if (f.item === 'shower' && Math.max(f.w, f.d) > 115) barriers.push(...f.screens);
  const solids = items.filter(f => !f.flat && f.z < 160 && !(f.item === 'shower' && Math.max(f.w, f.d) > 115));
  const toLine = (p, a, b) => { const d = sub(b, a), t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1), 0, 1); return dist(p, go(a, d, t)); };
  const free = new Uint8Array(nx * ny), clear = new Float32Array(nx * ny).fill(400), cell = (x, y) => Math.floor((y - y0) / G) * nx + Math.floor((x - x0) / G), centre = c => [x0 + (c % nx + .5) * G, y0 + (Math.floor(c / nx) + .5) * G];
  const owner = new Int16Array(nx * ny).fill(-1); for (let c = 0; c < nx * ny; c++) { const p = centre(c); owner[c] = rooms.findIndex(r => inside(r.loops, ...p)); free[c] = owner[c] >= 0 || !wallAt(...p) ? 1 : 0; }
  const stamp = (pts, reach, fn) => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); for (let j = Math.max(0, Math.floor((Math.min(...ys) - reach - y0) / G)); j <= Math.min(ny - 1, (Math.max(...ys) + reach - y0) / G); j++) for (let i = Math.max(0, Math.floor((Math.min(...xs) - reach - x0) / G)); i <= Math.min(nx - 1, (Math.max(...xs) + reach - x0) / G); i++) fn(j * nx + i, centre(j * nx + i)); };
  for (const [a, b] of barriers) stamp([a, b], BODY, (c, p) => { if (toLine(p, a, b) < BODY) free[c] = 0; });
  for (const w of [...walls.filter(w => w.room), ...rails]) stamp([w.a, w.b], 400, (c, p) => { clear[c] = Math.min(clear[c], toLine(p, w.a, w.b)); });
  for (const f of solids) stamp(corners(f), BODY, (c, p) => { if (gapTo(f, ...p) < BODY) free[c] = 0; });
  const front = openings.find(o => o.type === 'entrance'), roomOf = c => rooms[owner[c]] || null;
  let begin = front && front.into && (() => { for (let y = 30; y < 200; y += 10) { const c = cell(...middle(front, y)); if (free[c]) return c; } })();
  if (begin === undefined || begin === false) begin = free.findIndex((v, c) => v && roomOf(c) === (front?.into || indoor[0]));
  const walked = new Uint8Array(nx * ny), cameFrom = new Int32Array(nx * ny).fill(-1), queue = begin >= 0 ? [begin] : [], steps = new Map(); if (begin >= 0) walked[begin] = 1;
  for (let head = 0; head < queue.length; head++) { const c = queue[head]; const r = roomOf(c); if (r) steps.set(r, (steps.get(r) || 0) + 1); for (const d of [1, -1, nx, -nx]) if (free[c + d] && !walked[c + d]) { walked[c + d] = 1; cameFrom[c + d] = c; queue.push(c + d); } }
  if (!front) look('there is no opening of type "entrance": the walk starts in the first room');
  for (const r of rooms) {
    r.onFoot = (steps.get(r) || 0) * G * G / 1e4; r.reachIn = r.onFoot < .15 && r.closet && openings.some(o => o.sill < 30 && (o.into === r || o.from === r) && [30, 45, 60, 80].some(y => walked[cell(...middle(o, o.into === r ? -o.depth - y : y))]));
    if (r.onFoot < .15 && !r.reachIn) { const own = openings.some(o => o.sill < 30 && (o.into === r || o.from === r)) || edges.some(e => e.room === r && e.open.length); fix(`room ${label(r)} cannot be reached on foot from ${front ? 'the entrance' : 'the first room'}: ${own ? 'furniture or a missing door is in the way' : 'it has no door'}`); } }

  const route = (x, y) => { const way = []; for (let c = cell(x, y); c >= 0 && walked[c]; c = cameFrom[c]) way.unshift(centre(c)); return way; };   // from the front door to (x, y), empty if you can't get there

  /* ---- where to stand and look in each room: the spot that sees the most floor, with a window in view if there is one ---- */
  const block = [...walls.filter(w => w.room).map(w => [w.a, w.b]), ...items.map(f => f.item === 'kitchen' && f.upper !== false ? { ...f, d: 35, h: 235 } : f).filter(f => f.z + f.h > 125 && f.z < 150 && !ITEMS[f.item]?.upright && f.item !== 'plant').flatMap(f => { const c = corners(f); return c.map((p, i) => [p, c[(i + 1) % 4]]); }), ...openings.filter(o => o.works && o.open).flatMap(o => Array.from({ length: o.leaves }, (_, j) => { const c = corners(leaf(o, o.swing, j)); return [c[0], c[1]]; }))];
  const ray = (p, d) => {                                           // how far you see before a wall or something tall
    let t = 900; for (const [a, b] of block) { const e = sub(b, a), q = cross(d, e); if (Math.abs(q) < 1e-9) continue; const w = sub(a, p), s = cross(w, e) / q, v = cross(w, d) / q; if (s > 0 && s < t && v >= 0 && v <= 1) t = s; } return t; };
  const sees = ([x, y, h], f) => { const p = spot(f, 0, f.d / 2), a = Math.atan2(p[0] - x, y - p[1]) * 180 / Math.PI - h; return dist(p, [x, y]) > 60 && Math.abs((a + 900) % 360 - 180) < 40; };
  for (const [me, r] of rooms.entries()) {
    const inner = [], cells = [], own = items.filter(f => f.room === r && !f.flat && !f.parent && !ITEMS[f.item].upright && f.item !== 'plant'); for (let c = 0; c < nx * ny; c++) if (owner[c] === me) inner.push(c);
    const far = Math.max(0, ...inner.map(c => clear[c])), mean = [0, 1].map(q => inner.reduce((s, c) => s + centre(c)[q], 0) / (inner.length || 1));
    r.middle = inner.filter(c => clear[c] > far - 4).map(centre).sort((a, b) => dist(a, mean) - dist(b, mean))[0] || mean;
    if (r.reachIn && !r.start) {                                    // stand before its door and look in
      const [y, o] = [110, 95, 80, 60, 45, 30].flatMap(y => openings.filter(o => o.sill < 30 && (o.into === r || o.from === r)).map(o => [o.into === r ? -o.depth - y : y, o])).find(([y, o]) => walked[cell(...middle(o, y))]) || [], p = o && middle(o, y), m = o && middle(o, -o.depth / 2);
      if (o) { r.start = [...p, Math.atan2(m[0] - p[0], p[1] - m[1]) * 180 / Math.PI]; r.back = null; continue; }
    }
    const doorless = r.type === 'hall' ? [] : edges.filter(e => e.room === r).flatMap(e => e.open.filter(o => o[1] - o[0] > 60).map(o => [go(e.a, e.u, o[0]), go(e.a, e.u, o[1])]));   // an open side: you may also look in from next door
    for (let c = 0; c < nx * ny; c++) if (walked[c] && (owner[c] === me || doorless.length && owner[c] >= 0 && doorless.some(d => toLine(centre(c), ...d) < 130))) cells.push(c);
    const lit = openings.filter(o => o.outside && o.type !== 'entrance' && (o.into === r || o.from === r)).map(o => middle(o)), views = [];
    for (let i = 0, step = Math.max(1, cells.length / 110); i < cells.length; i += step) {
      const p = centre(cells[Math.floor(i)]), R = [], seen = [];
      for (let q = 0; q < 72; q++) { const d = [Math.sin(q * Math.PI / 36), -Math.cos(q * Math.PI / 36)], t = ray(p, d); let s = 0; for (let z = 10; z < Math.min(t, 700); z += 20) s += z * (owner[cell(p[0] + d[0] * z, p[1] + d[1] * z)] === me ? 1 : .04); R.push(t); seen.push(s); }
      for (let q = 0; q < 72; q += 3) {
        let s = 0, close = 1e9; for (let j = -9; j <= 9; j++) { s += seen[(q + j + 72) % 72] * Math.cos(j * .14); close = Math.min(close, R[(q + j + 72) % 72]); }
        if (close < 120) s *= (close / 120) ** 2; for (const w of lit) { const v = sub(w, p), a = Math.atan2(v[0], -v[1]) * 180 / Math.PI - q * 5, off = Math.abs((a + 540) % 360 - 180); if (off < 35 && Math.hypot(...v) > 150) { s *= 1.5; break; } }
        views.push([s * (1 + .8 * own.filter(f => sees([...p, q * 5], f)).length / (own.length || 1)), p[0], p[1], q * 5]);
      }
    }
    views.sort((a, b) => b[0] - a[0]);
    r.start = r.start ? [...cm(r.start.slice(0, 2)), r.start[2] ?? 0] : (views[0] || [0, ...r.middle, 0]).slice(1);
    // a second view for the pictures: the one that shows what the first leaves out, or in bigger rooms the opposite direction
    const hidden = own.filter(f => !sees(r.start, f)); let most = 0; r.back = null;
    for (const [, ...q] of views) { const n = hidden.filter(f => sees(q, f)).length; if (n > most) { most = n; r.back = q; } }
    if (!r.back && r.m2 > 7) r.back = views.find(q => Math.abs((q[3] - r.start[2] + 900) % 360 - 180) > 110)?.slice(1) || null;
  }
  const home = front && begin >= 0 ? [...centre(begin), Math.atan2(front.n[0], -front.n[1]) * 180 / Math.PI] : (front?.into || indoor[0] || rooms[0]).start;

  /* ---- curtains where people sit and sleep, as wide as the wall beside the window allows ---- */
  for (const o of openings) {
    o.drapes = [0, 0]; if (o.type === 'door' || o.type === 'entrance' || o.type === 'gap' || !o.outside || o.curtains === false || !(o.curtains || ['living', 'bedroom', 'dining', 'office', 'room'].includes(o.into.type))) continue;
    const t = o.reach[1], others = o.wall.holes, before = Math.max(0, ...others.filter(h => h.t1 < t).map(h => h.t1 + 6)), after = Math.min(o.wall.len, ...others.filter(h => h.t0 > t).map(h => h.t0 - 6));
    [t - o.w / 2 - before, after - t - o.w / 2].forEach((space, i) => { let w = clamp(space - 6, 0, 36); while (w > 0) { const p = go(go([o.x, o.y], o.u, i ? o.w + 2 + w / 2 : -2 - w / 2), o.n, 3), c = { x: p[0], y: p[1], deg: o.deg, w, d: 10 }; if (!items.some(f => !f.flat && f.item !== 'plant' && f.z + f.h > 60 && overlap(c, f) > 1)) break; w -= 4; } o.drapes[i] = w > 11 ? w : 0; });
  }
  for (const r of rooms) { r.seams = edges.filter(e => e.room === r).flatMap(e => e.open.map(o => [go(e.a, e.u, o[0]), go(e.a, e.u, o[1]), o[2].id])); r.opensTo = uniqueIds(r.seams.filter(s => dist(s[0], s[1]) > 60).map(s => s[2])); }   // where it touches other rooms without a wall

  /* ---- holes for the lid over the cut walls ---- */
  const lid = chain(walls.filter(w => w.room && !w.room.outdoor).map(w => [w.a, w.b])), box = [0, 1, 0, 1].map((c, i) => (i < 2 ? Math.min : Math.max)(...[...outline.flat(), ...all].map(p => p[c])));
  const side = o => { const v = [-o.n[0], -o.n[1]]; return north === undefined ? null : ((Math.atan2(v[0], -v[1]) * 180 / Math.PI - north) % 360 + 360) % 360; };   // compass direction a window looks
  return { title: src.title || 'Floor plan', subtitle: src.subtitle || '', lang: src.lang || 'en', ui: { ...TEXTS, ...src.ui }, k, U, say, imperial: unit > 1, colors: src.colors || {}, level: src.level ?? 3, sun: src.sun, north, hemisphere: src.hemisphere, view: src.view, H, outer, rooms, walls, rails, outline, lid, openings, items, solids, barriers, box, home, typical, problems, roomAt, wallAt, byId, middle, side, route };
}
return { read, length, spot, local, corners, gapTo, clamp, go, dist, rest, areaOf, inside, BODY, ITEMS, ROOMS };
})();
if (typeof module !== 'undefined') module.exports = Plan;
