#!/usr/bin/env node
/* walkable-floor-plan: a floor plan in, one walkable HTML page out. Needs Node 18+; uses the Chrome or Edge that is already installed for the light and the pictures.

   node walk.mjs look  drawing.png [--crop left,top,right,bottom]   enlarged tiles of the drawing with pixel rulers
   node walk.mjs check plan.json                                    what is wrong with the plan, in a second
   node walk.mjs build plan.json [page.html]                        checks, page, light, a test walk, and two pictures to look at
   node walk.mjs view  page.html x,y,heading[,tilt] ...             pictures from chosen spots in a finished page (units of the plan; heading 0 = up the sheet, 90 = right) */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openPage } from './browser.mjs';

const engine = fileURLToPath(new URL('../engine/', import.meta.url)), Plan = createRequire(import.meta.url)(join(engine, 'plan.cjs')), text = f => readFileSync(join(engine, f), 'utf8');
const t0 = performance.now(), secs = () => ((performance.now() - t0) / 1000).toFixed(1) + ' s', stop = m => { console.error(m); process.exit(1); };
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.avif': 'image/avif' };
const dataUrl = file => { const type = MIME[extname(file).toLowerCase()]; if (!type) stop(`${file}: not a picture a browser can open. Save the drawing as PNG first (for a PDF: export or screenshot the page)`); return `data:${type};base64,${readFileSync(file).toString('base64')}`; };
const aside = (file, name) => { const d = join(dirname(resolve(file)), 'review'); mkdirSync(d, { recursive: true }); return join(d, name); };   // working pictures stay out of the way
const savePicture = (file, url) => { writeFileSync(file, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')); return file; };
const debug = env => { if (process.env.WALK_DEBUG) console.log(`  [${secs()}] ${env}`); };
const NO_BROWSER = 'No Chrome, Edge or Chromium found on this computer (set CHROME_PATH if there is one).';

const helpers = page => page.run(`() => { const s = document.createElement('script'); s.textContent = ${JSON.stringify(text('review.js'))}; document.head.append(s); }`);

async function look(file, crop) {
  const page = await openPage('about:blank'); if (!page) stop(`${NO_BROWSER} Open the drawing with your own tools instead.`);
  try {
    await helpers(page);
    const { tiles, size } = await page.run('(src, crop) => enlarge(src, crop)', dataUrl(file), crop), name = basename(file, extname(file)) + (crop ? `-from-${crop[0]}-${crop[1]}` : '');
    console.log(`${basename(file)} is ${size.join(' x ')} px. View these ${tiles.length} tiles (rulers = pixels of the original):`); tiles.forEach((t, i) => console.log('  ' + savePicture(aside(file, `${name}-${i + 1}.jpg`), t)));
  } finally { await page.close(); }
}

function readPlan(file) {
  let plan; try { plan = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { stop(`${file}: ${e.message}`); }
  let home; try { home = Plan.read(plan); } catch (e) { stop(`${file}: ${e.message}`); }
  const unit = home.imperial ? ['sq ft', 10.7639] : ['m²', 1], total = out => home.rooms.filter(r => r.outdoor === out).reduce((s, r) => s + r.m2, 0) * unit[1], known = home.rooms.filter(r => r.printed), off = known.map(r => Math.abs(r.printed / unit[1] / r.m2 / home.typical - 1));
  console.log(`${home.rooms.length} rooms, ${total(false).toFixed(1)} ${unit[0]} indoors wall to wall${total(true) ? ` and ${total(true).toFixed(1)} ${unit[0]} outdoors` : ''}, ${home.openings.length} openings, ${home.items.filter(f => f.item !== 'chaise').length} pieces of furniture`);
  if (known.length) console.log(`printed areas: ${known.length} compared, largest difference ${(Math.max(...off) * 100).toFixed(1)} %` + (known.length > 2 && Math.abs(home.typical - 1) > .01 ? ` (this plan prints ${(home.typical * 100).toFixed(1)} % of the wall-to-wall area throughout, usually plaster)` : ''));
  for (const p of home.problems) console.log(`${p.level === 'fix' ? 'FIX ' : 'LOOK'}  ${p.text}`);
  return { plan, home, broken: home.problems.filter(p => p.level === 'fix').length };
}

function pageOf(plan, home, light, options = {}) {
  const { source, ...shown } = plan, json = v => JSON.stringify(v).replace(/</g, '\\u003c'), bases = new Set(['wood', 'linen', 'rug', ...home.rooms.flatMap(r => [r.floor, r.wall]).map(m => m.split(':')[0])]);   // the drawing and its path stay out of the page
  const view = ['garden', 'street'].includes(plan.view) ? plan.view : 'garden', assets = Object.fromEntries([...['wood', 'linen', 'rug', 'herringbone', 'planks', 'tile', 'walltile'].filter(n => bases.has(n)).map(n => [n, n]), ['view', view]].map(([k, f]) => [k, `data:image/webp;base64,${readFileSync(join(engine, 'textures', f + '.webp')).toString('base64')}`]));
  const plain = s => s.replace(/[&<"]/g, c => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' })[c]), fill = { LANG: plain(home.lang), TITLE: plain(`${home.title} – ${home.ui.tour}`), MODEL: plain(home.ui.model), THREE: text('three.min.js').replace(/<\/script/g, '<\\/script'), DATA: `const PLAN = ${json(shown)};\nconst LIGHT = ${json(light)}, LIGHT_OPTIONS = ${json(options)};\nconst ASSETS = ${json(assets)};`, ENGINE: ['plan.cjs', 'home.js', 'light.js', 'view.js'].map(text).join('\n') };
  return text('page.html').replace(/\/\*(LANG|TITLE|MODEL|THREE|DATA|ENGINE)\*\//g, (_, k) => fill[k]);
}

async function build(file, out) {
  const { plan, home, broken } = readPlan(file); if (broken) stop(`${broken} thing${broken > 1 ? 's' : ''} to fix before the page can be built.`);
  out = resolve(out || join(dirname(file), (home.title.replace(/[\\/:*?"<>|,;%#\s\u0000-\u001f]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'plan') + '.html')); mkdirSync(dirname(out), { recursive: true });
  for (let attempt = 1; ; attempt++) {
    const { lines, problems } = await produce(plan, home, file, out, attempt > 2 || undefined);
    // the connection to the graphics chip can break, when another program keeps it busy for example
    debug([...problems].join('\n')); if (attempt < 3 && [...problems].some(p => /graphics lost|VALIDATE_STATUS false|context was destroyed|navigated or closed/.test(p))) { console.log(attempt < 2 ? 'the connection to the graphics chip broke, trying again' : 'it broke again, going on without the graphics chip: about two minutes'); continue; }
    for (const l of lines) console.log(l); for (const p of problems) console.log(`PAGE ERROR  ${p}`); console.log(`done in ${secs()}. Look at the pictures above before handing the page over.`); if (problems.size) process.exitCode = 1; return;
  }
}

async function produce(plan, home, file, out, software) {
  const lines = [], problems = new Set(), url = pathToFileURL(out).href, stem = basename(out).replace(/\.html?$/i, ''), open = () => openPage(url, { software, onProblem: p => problems.add(p) });
  writeFileSync(out, pageOf(plan, home, null, { budget: 90 })); debug('page written');
  let page = await open(); if (!page) { lines.push(`${NO_BROWSER}\n${out} works all the same: it calculates its light when it is first opened. Nobody has looked at it yet, so open it and check every room.`); return { lines, problems }; }
  try {
    debug('first page open'); const light = await page.run(`async () => { await ready; const { pixels, W, H, stats } = start.traced, c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), W, H), 0, 0);
      const b = await new Promise(r => c.toBlob(r, 'image/webp', 1)), g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return { src: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }), id: LIGHTMAP.id, stats, chip: e && g.getParameter(e.UNMASKED_RENDERER_WEBGL) }; }`);
    writeFileSync(out, pageOf(plan, home, { src: light.src, id: light.id })); lines.push(`light traced in ${(light.stats.ms.done / 1000).toFixed(1)} s on ${light.chip}`); debug(JSON.stringify(light.stats));
    await page.close(); page = await open(); await page.run('() => ready'); debug('second page ready'); if (await page.run('() => !!start.traced')) problems.add('the stored light does not fit the model');
    await helpers(page); const t = await page.run('() => tryOut()'); for (const n of t.lost) problems.add(`the test walk could not get from the front door to ${n}`); for (const n of t.stuck) problems.add(`${n} cannot be opened by hand`);
    lines.push(`page:   ${out}  (${(statSync(out).size / 1e6).toFixed(1)} MB, opens offline)`); if (!problems.size) lines.push(`tested: opens without errors or internet, walked from the front door into all ${home.rooms.filter(r => !r.reachIn).length} rooms${home.rooms.some(r => r.reachIn) ? ' and up to the closets' : ''}, opened all ${t.doors} doors by hand`);
    lines.push(`rooms:  ${savePicture(aside(out, `${stem}-rooms.jpg`), await page.run('src => contactSheet(src)', await page.shot()))}`); debug('rooms pictured');
    if (plan.source?.image) {
      const image = isAbsolute(plan.source.image) ? plan.source.image : join(dirname(resolve(file)), plan.source.image), r = await page.run('(src, crop) => compare(src, crop)', dataUrl(image), plan.source.crop || null); debug('compared');
      lines.push(`plan:   ${savePicture(aside(out, `${stem}-plan.jpg`), r.image)}`, r.good ? `the model lies on the drawing: ${r.found} % of its walls are on dark walls (the others may be drawn hollow, pale or hatched), nine in ten of them within ${Math.max(r.apart, home.say(1))} ${home.U}. On the drawing, 1 ${home.U} is ${+(r.fit[0] * home.k).toFixed(3)} px and [0, 0] is at pixel ${r.fit.slice(1).map(Math.round)}${Math.abs(r.stretch - 1) > .005 ? ` (the scan is stretched: ${Math.abs((r.stretch - 1) * 100).toFixed(1)} % too ${r.stretch > 1 ? 'wide' : 'high'})` : ''}` : 'the model could not be laid over the drawing (rotated, slanted or very faint?): compare them by eye', ...r.notes.map(n => `LOOK  ${n}`));
    }
    if (await page.run('() => renderer.getContext().isContextLost()')) problems.add('graphics lost');
  } catch (e) { problems.add(e.message); } finally { await page.close(); }
  return { lines, problems };
}

async function view(file, spots) {
  if (!existsSync(file) || !spots.length || spots.some(s => s.length < 2 || s.some(Number.isNaN))) stop('usage: node walk.mjs view page.html x,y,heading[,tilt] ...');
  const page = await openPage(pathToFileURL(resolve(file)).href); if (!page) stop(NO_BROWSER);
  try { await page.run('() => ready'); await helpers(page); (await page.run('(s, w, h) => snapshots(s, w, h)', spots, 1000, 640)).forEach((p, i) => console.log(savePicture(aside(file, `${basename(file, extname(file))}-view-${spots[i].join('_')}.jpg`), p))); } finally { await page.close(); }
}

const [command, file, ...more] = process.argv.slice(2), flag = more.indexOf('--crop'), crop = flag >= 0 ? more[flag + 1].split(',').map(Number) : null;
if (!['look', 'check', 'build', 'view'].includes(command) || !file || process.argv.some(a => ['--help', '-h'].includes(a))) stop(readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*([\s\S]*?)\*\//)[1]);
if (command === 'look') await look(file, crop); else if (command === 'view') await view(file, more.map(s => s.split(',').map(Number))); else if (command === 'check') { if (readPlan(file).broken) process.exitCode = 1; else console.log(`ok (${secs()})`); } else await build(file, more.find(a => !a.startsWith('--')));
