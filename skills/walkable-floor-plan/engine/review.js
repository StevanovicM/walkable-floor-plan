/* Only for the person or agent building the page, never part of it: enlarges a drawing with rulers, pictures every room on one sheet,
   and lays the model over the drawing it was read from. walk.mjs loads this into the browser when it needs it. */
const loadImage = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
const sheetOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.font = '600 15px system-ui, sans-serif'; return [c, g]; };
const tagText = (g, text, x, y, back = '#2f4063', fore = '#fff') => { const w = g.measureText(text).width; g.fillStyle = back; g.fillRect(x, y - 16, w + 10, 21); g.fillStyle = fore; g.fillText(text, x + 5, y); };

// the drawing in enlarged tiles; the rulers count pixels of the original picture
async function enlarge(src, crop) {
  const img = await loadImage(src), [x0, y0, x1, y1] = crop || [0, 0, img.width, img.height], w = x1 - x0, h = y1 - y0, z = clampTo(2800 / Math.max(w, h * 1.2), 1, 8), nx = Math.max(1, Math.ceil(w * z / 1420 - .15)), ny = Math.max(1, Math.ceil(h * z / 1120 - .15)), tw = w / nx, th = h / ny, tiles = [], M = 34, step = z < 1.6 ? 100 : 50;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = Math.max(x0, x0 + i * tw - 14), b = Math.max(y0, y0 + j * th - 14), cw = Math.min(x1, x0 + (i + 1) * tw + 14) - a, ch = Math.min(y1, y0 + (j + 1) * th + 14) - b, [c, g] = sheetOf(Math.round(cw * z) + M, Math.round(ch * z) + M);
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, a, b, cw, ch, M, M, cw * z, ch * z); g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#c2185b';
    for (let p = Math.ceil(a / 10) * 10; p <= a + cw; p += 10) { const x = M + (p - a) * z, big = p % step === 0; g.fillRect(x - .5, M - (big ? 12 : 5), 1, big ? 12 : 5); if (big) { g.fillText(p, x, 15); g.globalAlpha = .16; g.fillRect(x - .5, M, 1, c.height); g.globalAlpha = 1; } }
    for (let p = Math.ceil(b / 10) * 10; p <= b + ch; p += 10) { const y = M + (p - b) * z, big = p % step === 0; g.fillRect(M - (big ? 12 : 5), y - .5, big ? 12 : 5, 1); if (big) { g.save(); g.translate(13, y); g.rotate(-Math.PI / 2); g.fillText(p, 0, 0); g.restore(); g.globalAlpha = .16; g.fillRect(M, y - .5, c.width, 1); g.globalAlpha = 1; } }
    tiles.push(c.toDataURL('image/jpeg', .9));
  }
  return { tiles, size: [img.width, img.height] };
}
const clampTo = (v, a, b) => Math.min(b, Math.max(a, v));

// the start page as people will see it, and every room from inside
async function contactSheet(startPage) {
  renderer.setAnimationLoop(null); const CW = 480, CH = 320, views = HOME.rooms.flatMap(r => [[r, r.start], ...(r.back ? [[r, r.back]] : [])]), rows = Math.max(2, Math.ceil((views.length + 4) / 4)), [c, g] = sheetOf(4 * CW, rows * CH); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const shoot = (w, h, x, y) => { renderer.setPixelRatio(2); renderer.setSize(w, h, false); camera.aspect = w / h; camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); renderer.render(scene, camera); g.drawImage(renderer.domElement, x, y, w, h); };
  g.drawImage(await loadImage(startPage), 0, 0, 2 * CW, 2 * CH);
  views.forEach(([r, at], i) => { const n = i < 4 ? [2 + i % 2, i >> 1] : [(i - 4) % 4, 2 + ((i - 4) >> 2)]; stand(at, r.small || at === r.back && r.type === 'bath' ? -.45 : -.12); shoot(CW, CH, n[0] * CW, n[1] * CH); tagText(g, `${r.id} ${r.name}`, n[0] * CW + 6, n[1] * CH + 22); });
  overview(); renderer.setAnimationLoop(frame); return c.toDataURL('image/jpeg', .88);
}

// walks from the front door into every room with the page's own controls, and tries every door
function tryOut() {
  const was = doors.map(d => d.open), lost = [], stuck = []; renderer.setAnimationLoop(null); for (const d of doors) d.open = true;
  for (const r of HOME.rooms) if (!r.reachIn) { stand(HOME.home); keys.add('KeyW'); for (const p of HOME.route(...r.start)) for (let i = 0; i < 40 && Plan.dist(p, [me.x, me.y]) > 6; i++) { me.yaw = Math.atan2(me.x - p[0], me.y - p[1]); step(1 / 60); } keys.clear(); if (Plan.dist(r.start, [me.x, me.y]) > 25) lost.push(r.name); }
  for (const [i, d] of doors.entries()) if (doors.findIndex(q => q.twin === d.twin) === i) { d.open = false; const [a, b] = d.shut, l = Plan.dist(a, b), n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], ok = [80, -80, 110, -110, 60, -60].some(q => { const p = Plan.go(d.mid, n, q); if (!HOME.roomAt(...p)) return false; stand([...p, Math.atan2(d.mid[0] - p[0], p[1] - d.mid[1]) * 180 / Math.PI]); camera.updateMatrixWorld(); return doorAhead()?.twin === d.twin; }); if (!ok) stuck.push(`the door to ${d.into.name}`); d.open = true; }
  doors.forEach((d, i) => { d.open = was[i]; }); overview(); renderer.setAnimationLoop(frame); return { lost, stuck, doors: new Set(doors.map(d => d.twin)).size };
}

// pictures from chosen spots: [x, y, heading, tilt]
function snapshots(spots, w, h) {                                    // x and y in the units of the plan
  renderer.setAnimationLoop(null); const out = spots.map(([x, y, a = 0, tilt = -6]) => { stand([x * HOME.k, y * HOME.k, a], rad(tilt)); renderer.setPixelRatio(1.5); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); renderer.render(scene, camera); return renderer.domElement.toDataURL('image/jpeg', .88); });
  overview(); renderer.setAnimationLoop(frame); return out;
}

// finds the model in the drawing it was read from, draws one over the other and lists where they disagree
async function compare(src, crop) {
  const img = await loadImage(src), [x0, y0, x1, y1] = crop || [0, 0, img.width, img.height], q = Math.min(1, 1800 / Math.max(x1 - x0, y1 - y0)), W = Math.round((x1 - x0) * q), Hh = Math.round((y1 - y0) * q), [a, ag] = sheetOf(W, Hh); ag.fillStyle = '#fff'; ag.fillRect(0, 0, W, Hh); ag.drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, W, Hh);
  const px = ag.getImageData(0, 0, W, Hh).data, ink = new Float32Array(W * Hh); for (let i = 0; i < W * Hh; i++) ink[i] = 255 - (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11);
  const sum = new Float64Array((W + 1) * (Hh + 1)); for (let y = 0; y < Hh; y++) for (let x = 0, s = 0; x < W; x++) { s += ink[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + s; }
  const box = (x, y, r) => { const l = clampTo(Math.round(x - r), 0, W), t = clampTo(Math.round(y - r), 0, Hh), e = clampTo(Math.round(x + r) + 1, 0, W), b = clampTo(Math.round(y + r) + 1, 0, Hh); return e > l && b > t ? (sum[b * (W + 1) + e] - sum[t * (W + 1) + e] - sum[b * (W + 1) + l] + sum[t * (W + 1) + l]) / ((e - l) * (b - t)) : 0; };
  const [bx0, by0, bx1, by1] = HOME.box, wallPts = [], roomPts = [], G = 4, inWall = (x, y) => Plan.inside(HOME.outline, x, y) && HOME.wallAt(x, y); for (let y = by0 + 2; y < by1; y += G) for (let x = bx0 + 2; x < bx1; x += G) if (inWall(x, y)) wallPts.push([x, y]); else if (HOME.roomAt(x, y)) roomPts.push([x, y]);
  let z = 9; const mixUp = l => { for (let i = l.length - 1; i > 0; i--) { z = (z * 16807) % 2147483647; const j = z % (i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }; mixUp(wallPts); mixUp(roomPts);
  const faces = mixUp(HOME.walls.filter(w => w.room && !w.room.outdoor).flatMap(w => { const out = []; for (let t = 10; t < w.len - 8; t += 5) if (!w.holes.some(h => t > h.t0 - 8 && t < h.t1 + 8)) out.push([w.a[0] + w.u[0] * t, w.a[1] + w.u[1] * t, ...w.n, HOME.walls.indexOf(w)]); return out; })), inked = wallPts.flatMap((p, i) => [p, faces[i % faces.length]]);   // walls may be filled, hatched or just two lines: look for ink inside them and along their faces
  // how much darker the drawing is under the walls than inside the rooms, for a given scale and position; first on a small copy, then exactly
  const f = Math.max(1, Math.max(W, Hh) / 330), cw = Math.floor(W / f), ch = Math.floor(Hh / f), small = new Float32Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) small[y * cw + x] = box((x + .5) * f, (y + .5) * f, f / 2);
  const score = (s, ox, oy, n, pic = ink, w = W, h = Hh) => { let a = 0, b = 0; const A = Math.min(n, inked.length), R = Math.min(n, roomPts.length), at = p => { const x = (ox + p[0] * s) | 0, y = (oy + p[1] * s) | 0; return x >= 0 && y >= 0 && x < w && y < h ? pic[y * w + x] : 0; }; for (let i = 0; i < A; i++) a += at(inked[i]); for (let i = 0; i < R; i++) b += at(roomPts[i]); return a / A - b / R; };
  const tops = [], top = Math.min(cw / (bx1 - bx0), ch / (by1 - by0)) * 1.03; for (let s = top; s > top * .3; s *= .975) { let best = [-1e9]; const w = (bx1 - bx0) * s, h = (by1 - by0) * s; for (let oy = -.02 * h; oy <= ch - h * .98; oy += 1.5) for (let ox = -.02 * w; ox <= cw - w * .98; ox += 1.5) { const v = score(s, ox - bx0 * s, oy - by0 * s, 130, small, cw, ch) * s ** .15; if (v > best[0]) best = [v, s * f, (ox - bx0 * s) * f, (oy - by0 * s) * f]; } tops.push(best); }
  const settle = ([, s, ox, oy], value, d, e, least = .2) => { let v = value(s, ox, oy); for (; d > least; d /= 1.6, e /= 1.6) for (let again = true; again;) { again = false; for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const S = s * (1 + k * e), X = ox + i * d + (s - S) * (bx0 + bx1) / 2, Y = oy + j * d + (s - S) * (by0 + by1) / 2, q = value(S, X, Y); if (q > v + 1e-6) { v = q; s = S; ox = X; oy = Y; again = true; } } } return [v, s, ox, oy]; };
  const by = n => (s, ox, oy) => score(s, ox, oy, n), rough = settle(tops.sort((a, b) => b[0] - a[0]).slice(0, 6).map(t => settle(t, by(900), 2 * f, .014)).sort((a, b) => b[0] - a[0])[0], by(4000), 2, .004);
  // the wall faces decide the last fractions of a pixel: dark right on them, pale just in front
  const dot = (i, j) => i >= 0 && j >= 0 && i < W && j < Hh ? ink[j * W + i] : 0, soft = (x, y) => { x -= .5; y -= .5; const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; return (dot(i, j) * (1 - u) + dot(i + 1, j) * u) * (1 - v) + (dot(i, j + 1) * (1 - u) + dot(i + 1, j + 1) * u) * v; };
  const step = r => { const g = r > 3 ? (x, y) => box(x, y, r / 2) : soft; return (s, ox, oy) => faces.reduce((t, [x, y, a, b]) => { x = ox + x * s; y = oy + y * s; return t + g(x, y) - g(x + a * r, y + b * r); }, 0); }, even = [6, 4, 2.5, 1.6].reduce((at, r) => settle(at, step(r), r / 2, r / 1500, .02), rough);
  let sx = even[1], sy = sx, ox = even[2], oy = even[3]; { const g = (a, b, c, d) => faces.reduce((t, [x, y, n, m]) => { x = c + x * a; y = d + y * b; return t + soft(x, y) - soft(x + n * 1.6, y + m * 1.6); }, 0); let v = g(sx, sy, ox, oy); for (let d = 1, e = .004; d > .02; d /= 1.6, e /= 1.6) for (let again = true; again;) { again = false; for (const [a, b, i, j] of [[1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1]]) { const p = sx * (1 + a * e), q = sy * (1 + b * e), X = ox + i * d + (sx - p) * (bx0 + bx1) / 2, Y = oy + j * d + (sy - q) * (by0 + by1) / 2, w = g(p, q, X, Y); if (w > v + 1e-6 && Math.abs(p / q - 1) < .04) { v = w; sx = p; sy = q; ox = X; oy = Y; again = true; } } } }   // scans are often stretched a little: width and height settle separately at the end
  const s = Math.sqrt(sx * sy);
  const P = (x, y) => [ox + x * sx, oy + y * sy], mean = l => l.reduce((t, p) => t + box(...P(...p), 0), 0) / l.length, dark = mean(wallPts), pale = mean(roomPts), at2 = p => `[${p.map(HOME.say).join(', ')}]`, level = (x, y, r) => (box(...P(x, y), r * s) - pale) / Math.max(8, dark - pale), solid = dark - pale > 22, found = solid ? wallPts.filter(p => level(...p, 5) > .45).length / wallPts.length : faces.filter(([x, y, a, b]) => [-1.5, 0, 1.5].some(r => soft(ox + x * sx + a * r, oy + y * sy + b * r) > 60)).length / faces.length, notes = [], good = found > (solid ? .6 : .7);
  // every wall against the line drawn for it: how far apart are they?
  const dotCm = 1 / s, few = l => { l.sort((p, q) => q[0] - p[0]); for (const [, t] of l.slice(0, 6)) if (!notes.includes(t)) notes.push(t); if (l.length > 6) notes.push(`... and ${l.length - 6} smaller differences like these`); };   // cm per dot of the drawing
  let apart = [], off = []; if (good) for (const [i, w] of HOME.walls.entries()) {
    const own = faces.filter(f => f[4] === i); if (own.length < 7) continue; const at = d => own.reduce((t, [x, y, a, b]) => { x = ox + (x + a * d) * sx; y = oy + (y + b * d) * sy; return t + soft(x, y) - soft(x + a * 1.6, y + b * 1.6); }, 0) / own.length;
    const all = Array.from({ length: 61 }, (_, k) => (k + 1 >> 1) * (k % 2 ? .5 : -.5)).map(d => [d, at(d)]), top = Math.max(...all.map(v => v[1])); if (top < 50) continue; const d = all.find(v => v[1] > .7 * top)[0]; apart.push(Math.abs(d)); if (Math.abs(d) < Math.max(2.5, 1.7 * dotCm)) continue;
    const c = Math.abs(w.n[0]) > .99 ? 0 : Math.abs(w.n[1]) > .99 ? 1 : -1, note = `room ${w.room.id}: ` + (c < 0 ? `its slanted wall is drawn ${HOME.say(Math.abs(d))} ${HOME.U} further ${d > 0 ? 'in' : 'out'}` : `its ${c ? w.n[1] > 0 ? 'N' : 'S' : w.n[0] > 0 ? 'W' : 'E'} wall is drawn at ${'xy'[c]} = ${HOME.say(w.a[c] + w.n[c] * d)}, the plan has ${HOME.say(w.a[c])}`); if (!off.some(o => o[1] === note)) off.push([Math.abs(d), note]);
  }
  few(off); off = [];
  apart = apart.sort((a, b) => a - b)[Math.floor(apart.length * .9)];
  if (good && solid) {
    for (const w of HOME.walls.filter(w => w.room && !w.room.outdoor)) {                     // walls of the model that the drawing does not have
      const bad = []; for (let t = 8; t < w.len - 7; t += 6) { const m = [w.a[0] + w.u[0] * t - w.n[0] * 5, w.a[1] + w.u[1] * t - w.n[1] * 5]; if (!w.holes.some(h => t > h.t0 - 6 && t < h.t1 + 6) && level(...m, 4) < .22) bad.push(m); }
      if (bad.length * 6 > 34) notes.push(`room ${w.room.id}: the drawing has no solid wall along ${at2(bad[0])} to ${at2(bad[bad.length - 1])} (fine if that is a hatched column or a pale wall)`);
    }
    for (const o of HOME.openings) {                                                         // the gap drawn for each door and window: where does it begin and end?
      const m = HOME.middle(o, -o.depth / 2), l = [-.3, -.15, 0, .15, .3].map(k => level(m[0] + o.u[0] * o.w * k, m[1] + o.u[1] * o.w * k, Math.min(4, o.depth / 3))).sort((p, q) => p - q)[2]; if (l > .72) { notes.push(`the ${o.type} at ${at2(m)} lies on solid wall in the drawing`); continue; }
      const free = t => [.2, .35, .5, .65, .8].map(k => soft(...P(o.x + o.u[0] * t - o.n[0] * o.depth * k, o.y + o.u[1] * t - o.n[1] * o.depth * k))).sort((p, q) => p - q)[2] < (dark + pale) / 2, c = Math.abs(o.u[0]) > .99 ? 0 : Math.abs(o.u[1]) > .99 ? 1 : -1;
      let a = o.w / 2, b = a; while (a > -60 && free(a)) a -= .5; while (b < o.w + 60 && free(b)) b += .5; if (c < 0 || a <= -60 || b >= o.w + 60 || b - a < 30 || o.type !== 'door' && b - a < .6 * o.w || Math.abs(a + b - o.w) < Math.max(8, 4 * dotCm) && Math.abs(b - a - o.w) < Math.max(13, 6 * dotCm)) continue;   // a frame drawn inside the opening makes it look narrower, but not off centre, and the bars of a window cut its gap short
      const run = l => l.map(t => [o.x, o.y][c] + o.u[c] * t).sort((p, q) => p - q).map(HOME.say).join(' to '); off.push([Math.abs(a + b - o.w) + Math.abs(b - a - o.w), `the ${o.type} at ${at2(m)}: its gap is drawn from ${'xy'[c]} = ${run([a, b])}, the plan has ${run([0, o.w])}`]);
    }
    few(off);
    const lumps = []; for (let y = by0; y < by1; y += 6) for (let x = bx0; x < bx1; x += 6) if (HOME.roomAt(x, y) && [[0, 9], [0, -9], [9, 0], [-9, 0]].every(d => HOME.roomAt(x + d[0], y + d[1])) && !HOME.items.some(f => Plan.gapTo(f, x, y) < 6) && level(x, y, 4.5) > .85) { const l = lumps.find(l => l.some(p => Math.hypot(p[0] - x, p[1] - y) < 13)); l ? l.push([x, y]) : lumps.push([[x, y]]); }
    for (const l of lumps.filter(l => l.length > 3 && [0, 1].every(k => Math.max(...l.map(p => p[k])) - Math.min(...l.map(p => p[k])) + 6 > Math.max(12, 5 * dotCm))).sort((p, q) => q.length - p.length).slice(0, 5)) { const c = [0, 1].map(k => l.map(p => p[k])); notes.push(`room ${HOME.roomAt(...l[0]).id}: solid dark shape around ${at2(c.map(v => Math.min(...v)))} to ${at2(c.map(v => Math.max(...v)))}, a missing wall or column?`); }
  }
  // the picture: drawing in grey underneath, model on top, the plan's own units along the edges
  const K = clampTo(1500 / ((bx1 - bx0 + 80) * s), .4, 3.2), M = 40, [c, g] = sheetOf(Math.round((bx1 - bx0 + 80) * s * K), Math.round((by1 - by0 + 80) * s * K)), X = x => (x - bx0 + 40) * s * K, Y = y => (y - by0 + 40) * s * K; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.globalAlpha = .75; g.drawImage(a, X(0) - ox * K * s / sx, Y(0) - oy * K * s / sy, W * K * s / sx, Hh * K * s / sy); g.globalAlpha = 1;
  const poly = (pts, close = true) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); if (close) g.closePath(); g.stroke(); }, ring = (o, y0, y1) => [[0, y0], [o.w, y0], [o.w, y1], [0, y1]].map(([p, q]) => [o.x + o.u[0] * p + o.n[0] * q, o.y + o.u[1] * p + o.n[1] * q]);
  g.lineWidth = 1.6; g.strokeStyle = 'rgba(225,40,40,.85)'; g.font = '600 12px system-ui, sans-serif'; for (const f of HOME.items) { if (f.round) { const [x, y] = Plan.spot(f, 0, f.d / 2); g.beginPath(); g.arc(X(x), Y(y), f.w / 2 * s * K, 0, 7); g.stroke(); } else poly(Plan.corners(f)); if (!f.parent && Math.min(f.w, f.d) * s * K > 26) { g.fillStyle = 'rgba(190,20,20,.95)'; const p = Plan.spot(f, 0, f.d / 2); g.textAlign = 'center'; g.fillText(f.item, X(p[0]), Y(p[1]) + 4); } }
  g.strokeStyle = 'rgba(20,80,235,.95)'; g.lineWidth = 2; for (const w of HOME.walls) poly([w.a, w.b], false); g.lineWidth = 3; g.strokeStyle = '#0a9b3c'; for (const o of HOME.openings) poly(ring(o, 0, -o.depth)); g.strokeStyle = '#d012c8'; for (const d of doors) if (!d.slide) { const p = [d.x, d.y], l = Plan.dist(p, d.mid) * 2, u = [(d.midOpen[0] - p[0]) * 2 / l, (d.midOpen[1] - p[1]) * 2 / l]; poly([p, [p[0] + u[0] * l, p[1] + u[1] * l]], false); }
  for (const o of HOME.openings) if (o.type === 'entrance' && !o.works) { const p = Plan.go([o.x, o.y], o.u, o.right ? o.w : 0); poly([p, Plan.go(p, o.n, o.w)], false); }
  g.textAlign = 'center'; for (const r of HOME.rooms) { const [x, y] = r.middle; g.fillStyle = '#2f4063'; g.beginPath(); g.arc(X(x), Y(y), 14, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '700 14px system-ui, sans-serif'; g.fillText(r.id, X(x), Y(y) + 5); }
  g.fillStyle = '#333'; g.font = '600 12px system-ui, sans-serif'; const least = 80 / HOME.k, ten = 10 ** Math.floor(Math.log10(least)), nice = [1, 2, 5, 10].find(v => v * ten >= least) * ten, ticks = (a, b, draw) => { for (let i = Math.ceil(a / HOME.k / nice); i * nice * HOME.k <= b; i++) draw(i * nice * HOME.k, +(i * nice).toFixed(3)); };
  ticks(bx0, bx1, (x, v) => { g.fillText(v, X(x), 13); g.fillRect(X(x), 17, 1, 9); }); g.textAlign = 'left'; ticks(by0, by1, (y, v) => { g.fillText(v, 3, Y(y) + 4); g.fillRect(30, Y(y), 9, 1); });
  return { image: c.toDataURL('image/jpeg', .88), good, found: Math.round(found * 100), fit: [s / q, ox / q + x0, oy / q + y0], stretch: sx / sy, apart: HOME.say(apart), notes };
}
