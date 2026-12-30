// Compares a plan.json with a reference solution: node tools/score.mjs evals/truth/flat.json their-plan.json
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const Plan = createRequire(import.meta.url)('../skills/walkable-floor-plan/engine/plan.cjs'), [truth, tried] = process.argv.slice(2).map(f => Plan.read(JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))));
const list = (name, ok, n, notes) => { console.log(`${name.padEnd(12)}${ok} of ${n}` + (notes.length ? '   ' + notes.join('; ') : '')); return n - ok; }, spread = h => h.rooms.flatMap(r => r.loops.flat()), corner = h => [0, 1].map(c => Math.min(...spread(h.rooms.some(r => !r.outdoor) ? { rooms: h.rooms.filter(r => !r.outdoor) } : h).map(p => p[c]))), [a, b] = [corner(truth), corner(tried)], move = p => [p[0] + a[0] - b[0], p[1] + a[1] - b[1]];
let notes = [], ok = 0; const pairs = new Map();
for (const r of truth.rooms) { // the room that lies in the same place, and how far its corners are off
  const m = tried.rooms.map(q => { const inR = q.loops[0].map(move), c = [0, 1].map(i => (Math.min(...inR.map(p => p[i])) + Math.max(...inR.map(p => p[i]))) / 2); return { q, d: Plan.dist(c, [0, 1].map(i => (Math.min(...r.loops[0].map(p => p[i])) + Math.max(...r.loops[0].map(p => p[i]))) / 2)) }; }).sort((x, y) => x.d - y.d)[0].q;
  pairs.set(r, m); const far = Math.max(...r.loops[0].map(p => Math.min(...m.loops[0].map(q => Plan.dist(p, move(q))))));
  if (far <= 6) ok++; else notes.push(`${r.name}: a corner is ${far.toFixed(0)} cm off`);
}
let wrong = list('rooms', ok, truth.rooms.length, notes); notes = []; ok = 0;
for (const o of truth.openings) {
  const m = truth.middle(o, -o.depth / 2), near = tried.openings.map(q => ({ q, d: Plan.dist(m, move(tried.middle(q, -q.depth / 2))) })).sort((x, y) => x.d - y.d)[0], what = `${o.type} at ${m.map(Math.round)}`;
  const swing = q => { const h = Plan.go([q.x, q.y], q.u, q.right ? q.w : 0); return [h, Plan.go(h, q.n, 40)]; };
  if (!near || near.d > 25) { notes.push(`${what} missing`); continue; } const q = near.q, faults = [near.d > 12 && `${near.d.toFixed(0)} cm off`, Math.abs(q.w - o.w) > 10 && `width ${q.w.toFixed(0)} not ${o.w.toFixed(0)}`, (q.type === 'window') !== (o.type === 'window') && `is a ${q.type}`, o.type === 'door' && q.type === 'door' && swing(o).some((p, i) => Plan.dist(p, move(swing(q)[i])) > 45) && 'swings the wrong way'].filter(Boolean);
  if (faults.length) notes.push(`${what}: ${faults.join(', ')}`); else ok++;
}
wrong += list('openings', ok, truth.openings.length, notes); notes = []; ok = 0; const big = truth.items.filter(f => !f.parent && !['picture', 'coats', 'towels', 'mirror', 'mat', 'plant', 'rug'].includes(f.item)), mid = (h, f) => Plan.spot(f, 0, f.d / 2);
for (const f of big) { const near = tried.items.map(g => ({ g, d: Plan.dist(mid(truth, f), move(mid(tried, g))) })).filter(x => x.g.item === f.item || x.d < 15).sort((x, y) => x.d - y.d)[0]; if (near && near.d < 30) ok++; else notes.push(`${f.item} in ${f.room.name}${near ? ` ${near.d.toFixed(0)} cm off` : ' missing'}`); }
list('furniture', ok, big.length, notes); const h = Math.abs(truth.H - tried.H); if (h > 3) console.log(`ceiling     ${tried.H.toFixed(0)} not ${truth.H.toFixed(0)}`); process.exitCode = wrong ? 1 : 0;
