// node tools/test.mjs: lengths, the example in SKILL.md, then the invented homes, built and test-walked and laid over their drawings, once right and once with mistakes that have to be noticed
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), skill = join(root, 'skills', 'walkable-floor-plan'), Plan = createRequire(import.meta.url)(join(skill, 'engine', 'plan.cjs')), dir = mkdtempSync(join(tmpdir(), 'walkable-test-'));
let bad = 0; const ok = (what, good, info) => { bad += !good; console.log(good ? `ok    ${what}` : `FAIL  ${what}\n${info}`); };
const walk = (command, name, plan) => { const file = join(dir, `${name}.json`); writeFileSync(file, JSON.stringify(plan)); const r = spawnSync(process.execPath, [join(skill, 'scripts', 'walk.mjs'), command, file], { encoding: 'utf8' }); return r.stdout + r.stderr; };
const home = name => ({ ...JSON.parse(readFileSync(join(root, 'evals', 'truth', `${name}.json`), 'utf8')), source: { image: join(root, 'evals', 'drawings', `${name}.png`) } });

for (const [text, unit, cm] of [[`12'6"`, 1, 381], [`10'-7 1/2"`, 1, 323.85], ['12’ 6”', 1, 381], ['7 1/2"', 1, 19.05], ['12 ft 6 in', 1, 381], ['3.5 m', 1, 350], [120, 2.54, 304.8]]) ok(`${text} is ${cm} cm`, Math.abs(Plan.length(text, unit) - cm) < .01, Plan.length(text, unit));

let out = walk('check', 'example', JSON.parse(readFileSync(join(skill, 'SKILL.md'), 'utf8').match(/```json\r?\n([\s\S]*?)\r?\n```/)[1])); ok('the example in SKILL.md is a valid plan', /^ok /m.test(out) && !/FIX|LOOK/.test(out), out);

const slips = home('flat'); slips.rooms[2].floor = 'walnut'; slips.colors = { fronts: 'green' }; slips.rooms[1].size = `9' x 9'`; slips.furniture[0].heigth = 60;
out = walk('check', 'slips', slips); for (const t of ['floor "walnut"', '"green" for fronts', 'the plan prints 274 x 274 cm', 'no field "heigth"']) ok(`check notices: ${t}`, out.includes(t), out);

const porch = Plan.read({ outer: 30, level: .5, rooms: [{ id: 1, type: 'bedroom', rects: [[0, 0, 400, 300]] }, { id: 2, type: 'storage', rects: [[412, 100, 472, 250]] }, { id: 3, type: 'terrace', rects: [[100, 330, 300, 450]] }],
  openings: [{ type: 'entrance', at: [200, 315] }, { type: 'door', at: [406, 175], into: 1, hinge: 'N' }], furniture: [{ item: 'rail', wall: [472, 175], size: [140, 55] }] }), [, closet, outside] = porch.rooms, said = JSON.stringify(porch.problems);
ok('a front door behind a porch opens, and a porch at ground level has no railing', porch.openings[0].works && outside.onFoot > 1 && !outside.railing, said); ok('a closet you can only reach into is fine', closet.reachIn && !said.includes('fix'), said);

for (const name of ['flat', 'us', 'slanted']) { out = walk('build', name, home(name)); ok(`${name}: built, walked through and in line with its drawing`, /^tested:/m.test(out) && /^the model lies on the drawing/m.test(out) && !/ERROR|is drawn/.test(out), out); }

const wrong = home('flat'); wrong.rooms[2].rects = [[202, 0, 565, 318]]; wrong.rooms[3].rects = [[577, 0, 900, 318]]; wrong.openings[12].at = [915, 660]; wrong.furniture = [];   // a wall 5 cm and a window 20 cm out of place
out = walk('build', 'wrong', wrong); for (const t of ['its E wall is drawn at x = 560', 'its gap is drawn from y = 58']) ok(`build notices: ${t}`, out.includes(t), out);

rmSync(dir, { recursive: true, force: true }); console.log(bad ? `${bad} failed` : 'all good'); process.exitCode = bad ? 1 : 0;
