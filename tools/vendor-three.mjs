// Rebuilds skills/walkable-floor-plan/engine/three.min.js: the parts of three.js the engine uses, in one file. Only needed to update three.js.
// usage: npm install --no-save three@0.188.0 esbuild && node tools/vendor-three.mjs
import { build } from 'esbuild';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const engine = fileURLToPath(new URL('../skills/walkable-floor-plan/engine/', import.meta.url)), addons = { RoundedBoxGeometry: 'geometries', Reflector: 'objects', OrbitControls: 'controls' };
const used = new Set(['home.js', 'light.js', 'view.js'].flatMap(f => { const s = readFileSync(engine + f, 'utf8'); return [...s.matchAll(/THREE\.(\w+)/g)].map(m => m[1]).concat([...s.matchAll(/const \{([^}]+)\} = THREE/g)].flatMap(m => m[1].split(',').map(n => n.split(':')[0].trim()))); }));
await build({
  stdin: { contents: `export { ${[...used].filter(n => !addons[n]).sort().join(', ')} } from 'three';\n` + Object.entries(addons).map(([n, d]) => `export { ${n} } from 'three/examples/jsm/${d}/${n}.js';`).join('\n'), resolveDir: process.cwd() },
  bundle: true, minify: true, format: 'iife', globalName: 'THREE', legalComments: 'inline', outfile: engine + 'three.min.js', logLevel: 'warning',
});
console.log('three.min.js', Math.round(statSync(engine + 'three.min.js').size / 1024), 'KB,', used.size, 'names');
