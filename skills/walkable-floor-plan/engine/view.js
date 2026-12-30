/* The page: materials, reflections, the overview from above, and walking about. */
const $ = id => document.getElementById(id), canvas = $('view'), FINE = matchMedia('(pointer: fine)').matches;
const UI = HOME.ui, number = (v, digits) => v.toLocaleString(HOME.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
$('load').textContent = UI.loading; $('title').innerHTML = `${esc(HOME.title)} <small>${esc(HOME.subtitle)}</small>`; $('intro').textContent = UI.intro; $('enter').textContent = UI.enter; $('back').textContent = '‹ ' + UI.overview; $('keys').innerHTML = FINE ? UI.keys : UI.touch;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.45;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .04, 400), PAPER = new THREE.Color('#f6f6f4'), SKY = new THREE.Color('#3f7fae');
const roofGroup = new THREE.Group(), capGroup = new THREE.Group(); scene.add(roofGroup, capGroup);
const [X0, Y0, X1, Y1] = HOME.box.map(v => v / 100), MID = [(X0 + X1) / 2, (Y0 + Y1) / 2], SPAN = Math.hypot(X1 - X0, Y1 - Y0);

// Reflections: each room is photographed once from its middle; the lookup is then corrected for where its walls really are
THREE.ShaderChunk.envmap_physical_pars_fragment = 'uniform vec3 roomMin, roomMax, roomEye; uniform vec4 seams[ 8 ];\n' + THREE.ShaderChunk.envmap_physical_pars_fragment
  .replace('return PI * envMapColor.rgb * envMapIntensity;', 'return vec3( 0.0 );')
  .replace('vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', `
    vec3 at = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz;
    vec3 wall = max( ( roomMax - at ) / reflectVec, ( roomMin - at ) / reflectVec );
    reflectVec = at + reflectVec * max( 0.01, min( wall.x, min( wall.y, wall.z ) ) ) - roomEye;
    vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );`);
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace('radiance += iblRadiance;', `
    vec3 at = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz; float d = 9.0;   // where the floor runs on into a room with another photograph, both sides shine evenly, so that no line shows
    if ( at.y < 0.02 ) for ( int i = 0; i < 8; i ++ ) { vec2 e = seams[ i ].zw - seams[ i ].xy, v = at.xz - seams[ i ].xy; d = min( d, length( v - e * clamp( dot( v, e ) / max( dot( e, e ), 1e-6 ), 0.0, 1.0 ) ) ); }
    radiance += mix( irradiance * RECIPROCAL_PI * 0.8, iblRadiance, smoothstep( 0.0, 1.2, d ) ) * smoothstep( 0.0, 0.9, dot( irradiance, vec3( 0.333 ) ) );`);   // no shine where no light gets
const PROBES = (() => {                                             // rooms that are open to each other and make one box together share a photograph
  const boxOf = rs => [0, 1, 0, 1].map((c, i) => (i < 2 ? Math.min : Math.max)(...rs.flatMap(r => r.loops.flat().map(p => p[c])))), groups = HOME.rooms.map(r => [r]), full = rs => { const b = boxOf(rs); return rs.reduce((s, r) => s + r.m2, 0) / ((b[2] - b[0]) * (b[3] - b[1]) / 1e4); };
  for (let again = true; again;) { again = false; for (const a of groups) for (const b of groups) if (!again && a !== b && a[0].outdoor === b[0].outdoor && a.some(r => b.some(q => r.opensTo.includes(q.id))) && full([...a, ...b]) > .88) { a.push(...b); groups.splice(groups.indexOf(b), 1); again = true; } }
  return groups.map(rs => { const b = boxOf(rs).map(v => v / 100), big = [...rs].sort((p, q) => q.m2 - p.m2)[0], far = rs[0].outdoor ? 12 : 0; return { rooms: rs, u: { roomMin: { value: new V3(b[0] - far, 0, b[1] - far) }, roomMax: { value: new V3(b[2] + far, H / 100, b[3] + far) }, roomEye: { value: new V3(big.middle[0] / 100, 1.35, big.middle[1] / 100) },
    seams: { value: Array.from({ length: 8 }, (_, i) => new THREE.Vector4(...rs.flatMap(r => r.seams.filter(s => !rs.some(q => q.id === s[2]))).sort((p, q) => Plan.dist(q[0], q[1]) - Plan.dist(p[0], p[1]))[i]?.slice(0, 2).flat().map(v => v / 100) || [999, 999, 999, 999])) } } }; });
})();
const probeOf = r => PROBES.findIndex(p => p.rooms.includes(r));

async function start() {
  const most = renderer.capabilities.getMaxAnisotropy(), tex = {}, mean = {}, linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const picture = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
  await Promise.all(Object.entries(ASSETS).map(async ([k, src]) => {
    const img = await picture(src), t = tex[k] = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; if (k === 'view') return; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, most);
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; mean[k] = [0, 1, 2].map(q => { let s = 0; for (let i = q; i < 4096; i += 4) s += linear(d[i] / 255); return s / 1024; });
  }));
  const tinted = name => { const c = new THREE.Color(tintOf(name)), t = paintOf(name) && mean[matOf(name).t]; return t ? c.setRGB(...[c.r, c.g, c.b].map((v, i) => Math.min(4, v / t[i]))) : c; };   // a colour from the plan is what you see on average: the texture's own colour is taken out first
  const colourOf = name => { const c = tinted(name), t = mean[matOf(name).t] || [1, 1, 1]; return [c.r * t[0], c.g * t[1], c.b * t[2]]; };

  let lightTex; const lit = t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = 1; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  if (LIGHT && LIGHT.id === LIGHTMAP.id) lightTex = lit(new THREE.Texture(await picture(LIGHT.src)));
  else { const r = start.traced = await traceLight(renderer, colourOf, { ...LIGHT_OPTIONS, tell: v => { $('load').textContent = `${UI.lighting}… ${Math.round(Math.min(.99, v) * 100)} %`; } }); lightTex = lit(new THREE.DataTexture(r.pixels, r.W, r.H, THREE.RGBAFormat, THREE.UnsignedByteType)); }

  const cache = {}, material = (name, probe) => cache[name + '|' + probe] ||= (() => {
    const m = matOf(name), o = { color: tinted(name), side: m.two ? THREE.DoubleSide : THREE.FrontSide }; if (m.t && tex[m.t]) o.map = tex[m.t];
    if (m.unlit && !m.glass) { const q = new THREE.MeshBasicMaterial({ ...o, toneMapped: !m.flat }); q.color.multiplyScalar(m.unlit); return q; }
    if (!m.glass) { o.lightMap = lightTex; o.lightMapIntensity = TOP; o.dithering = true; } if (m.r === undefined) return new THREE.MeshLambertMaterial(o);
    if (m.glass) Object.assign(o, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const q = new THREE.MeshStandardMaterial({ ...o, roughness: m.r, metalness: m.m || 0 }); q.probe = probe; q.onBeforeCompile = s => Object.assign(s.uniforms, PROBES[probe].u); return q;
  })();
  const bins = new Map();                                           // one mesh per material, room and door
  for (const p of parts) { const probe = matOf(p.mat).r !== undefined ? Math.max(0, probeOf(p.room)) : 0, key = [p.mat, probe, doors.indexOf(p.door), p.roof, p.ghost].join(); (bins.get(key) || bins.set(key, []).get(key)).push(Object.assign(p, { probe })); }
  for (const list of bins.values()) {
    const { mat, probe, door, ghost, roof } = list[0], g = new THREE.BufferGeometry();
    for (const [k, d] of [['position', 3], ['normal', 3], ['uv', 2], ['uv1', 2]]) { const a = new Float32Array(list.reduce((s, p) => s + p.geo.attributes[k].array.length, 0)); let o = 0; for (const p of list) { a.set(p.geo.attributes[k].array, o); o += p.geo.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, d)); }
    const mesh = new THREE.Mesh(g, material(mat, probe));
    if (door) { const k = ghost === 2 ? 'shutGroup' : 'group'; if (!door[k]) { door[k] = new THREE.Group(); door[k].position.set(door.x / 100, 0, door.y / 100); scene.add(door[k]); } mesh.position.set(-door.x / 100, 0, -door.y / 100); door[k].add(mesh); } else (roof ? roofGroup : mat === 'cap' ? capGroup : scene).add(mesh);
  }

  // the view: a garden all round, on a dome about the spot 1.6 m above the lawn where it was photographed; its best side faces the most glass
  const glass = [...windows].sort((a, b) => Math.hypot(...b.e1) * b.e2[1] - Math.hypot(...a.e1) * a.e2[1])[0], facing = glass ? Math.atan2(-glass.n[0], glass.n[2]) * 180 / Math.PI : 180;
  const up = Math.min(HOME.level, 12), dome = new THREE.SphereGeometry(Math.max(17, SPAN * 1.4, up * 4), 96, 40, 0, 2 * Math.PI, rad(5), rad(160)), dv = dome.attributes.uv; for (let i = 0; i < dv.count; i++) dv.setY(i, 1 - ((1 - dv.getY(i)) * 160 - 25) / 135);
  const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ map: tex.view, side: THREE.BackSide })); sky.scale.x = -1; sky.rotation.y = -rad(facing - 270); sky.position.set(MID[0], 1.6 - up, MID[1]); roofGroup.add(sky);
  // soft shadow under the model in the overview
  const blob = document.createElement('canvas'); blob.width = blob.height = 256; const q = blob.getContext('2d'); q.shadowColor = '#000'; q.shadowBlur = 40; q.shadowOffsetX = 300; q.fillRect(-256, 44, 168, 168);
  const shadow = new THREE.Mesh(new Plane((X1 - X0) * 1.52, (Y1 - Y0) * 1.52), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, opacity: .32 })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(MID[0] + .2, -.24, MID[1] + .2); capGroup.add(shadow);
  mirrors.live = mirrors.map(([[x, y, z], w, h, m]) => { const r = new THREE.Reflector(new Plane(w / 100, h / 100), { textureWidth: 1024, textureHeight: 1024, clipBias: .001, color: 0xb9bdbb }); r.quaternion.setFromRotationMatrix(m); r.position.set(x / 100, z / 100, y / 100); r.userData.near = [x, y]; r.visible = false; scene.add(r); return r; });

  // photograph the rooms; the brightest thing in them should be the windows
  const pm = new THREE.PMREMGenerator(renderer); capGroup.visible = false; sky.material.color.setScalar(4); const env = PROBES.map(p => pm.fromScene(scene, 0, .05, 200, { position: p.u.roomEye.value }).texture);
  sky.material.color.setScalar(1.25); pm.dispose(); for (const m of Object.values(cache)) if (m.probe !== undefined) { m.envMap = env[m.probe]; m.needsUpdate = true; }
  overview(); $('load').remove(); renderer.setAnimationLoop(frame);
}

/* ---- moving about ---- */
const EYE = Math.min(165, H - 40), { BODY } = Plan, me = { x: 0, y: 0, yaw: 0, pitch: 0, vx: 0, vy: 0 }, keys = new Set(), touch = new Map();
const orbit = new THREE.OrbitControls(camera, canvas); Object.assign(orbit, { enableDamping: true, maxPolarAngle: 1.35, minDistance: 3, maxDistance: 90 });
const dpr = Math.min(devicePixelRatio, 2);                          // desktops draw up to 1.5x and scale down, which keeps thin joints and edges steady
let walking = false, near = null, last = 0, slow = 0, sharp = FINE ? Math.max(dpr, Math.min(1.5, Math.sqrt(9e6 / (innerWidth * innerHeight)))) : dpr;
const feet = cm => { const i = Math.round(cm / 2.54); return `${Math.floor(i / 12)}'${i % 12}"`; }, big = r => { const v = r.printed ?? (HOME.imperial ? r.m2 * 10.7639 : r.m2); return HOME.imperial ? `${number(v, 0)} sq ft` : `${number(v, r.printed ? 2 : 1)} m²`; };
const sizes = r => { const b = r.rects?.length <= 3 ? r.rects : [[0, 0, ...[0, 1].map(c => { const v = r.loops[0].map(p => p[c]); return Math.max(...v) - Math.min(...v); })]]; return (r.rects?.length <= 3 ? '' : 'max. ') + b.map(q => [q[2] - q[0], q[3] - q[1]].map(v => HOME.imperial ? feet(v) : Math.round(v)).join(' × ')).join(' + ') + (HOME.imperial ? '' : ' cm'); };
const tags = HOME.rooms.map(r => {
  const b = document.createElement('button'); if (r.closet) { b.className = 'small'; b.title = r.name; } b.innerHTML = `<b>${esc(r.id)}</b><span>${esc(r.name)}<small>${big(r)}</small></span>`; b.onclick = () => walk(r.start, r); $('tags').append(b); return { b, p: new V3(r.middle[0] / 100, H / 100 - .25, r.middle[1] / 100) };
});
function overview() {
  walking = false; document.exitPointerLock?.(); document.body.className = 'plan'; orbit.enabled = true; roofGroup.visible = false; capGroup.visible = true; scene.background = PAPER; camera.fov = 32; camera.near = 1; resize(); orbit.target.set(MID[0], .8, MID[1]); fit(new V3(.2, .8, .57));
}
function fit(from) {                                                // steps back in this direction until the whole model is in view
  const corners = [X0, X1].flatMap(x => [0, H / 100].flatMap(y => [Y0, Y1].map(z => new V3(x, y, z)))), card = innerWidth > 760 ? $('card').getBoundingClientRect() : { right: 0, bottom: 0 }; let d = 6;
  const edge = HOME.outline.flatMap(l => l.flatMap((a, i) => { const b = l[(i + 1) % l.length], n = Math.ceil(Plan.dist(a, b) / 60); return Array.from({ length: n }, (_, k) => new V3((a[0] + (b[0] - a[0]) * k / n) / 100, H / 100, (a[1] + (b[1] - a[1]) * k / n) / 100)); })), under = p => { const q = p.clone().project(camera); return (q.x + 1) / 2 * innerWidth < card.right + 12 && (1 - q.y) / 2 * innerHeight < card.bottom + 12; };   // on a computer the model keeps clear of the title
  do { d += .5; camera.position.copy(orbit.target).addScaledVector(from, d); orbit.update(); camera.updateMatrixWorld(); } while (d < 85 && corners.some(p => { const q = p.clone().project(camera); return Math.abs(q.x) > .96 || Math.abs(q.y) > .92; }) || d < 85 && edge.some(under));
}
function stand([x, y, h], pitch, picked = null) {        // picked: the room to name although you may be standing just outside it, looking in
  Object.assign(me, { x, y, yaw: -rad(h), pitch: pitch ?? (picked?.small ? -.35 : -.06), vx: 0, vy: 0, picked, from: [x, y] }); place3.room = null; walking = true; orbit.enabled = false; document.body.className = 'walk'; roofGroup.visible = true; capGroup.visible = false; scene.background = SKY; camera.near = .04; resize(); place3();
}
function walk(to = HOME.home, room = null) { $('fade').className = 'on'; if (FINE) lock(); setTimeout(() => { $('fade').className = ''; stand(to, undefined, room); }, 330); }
function lock(refused = () => { }) { try { canvas.requestPointerLock()?.catch?.(refused); } catch { refused(); } }   // refused in some embeds: dragging still turns the view
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setPixelRatio(sharp); renderer.setSize(w, h, false); camera.aspect = w / h; if (walking) camera.fov = w > h ? 64 : 78;
  walking ? camera.clearViewOffset() : w > 760 ? camera.setViewOffset(w, h, -w * .05, -h * .02, w, h) : camera.setViewOffset(w, h, 0, -h * .07, w, h); camera.updateProjectionMatrix();   // the model sits beside the title, on phones below it
}
const look = (dx, dy) => { me.yaw -= dx * .0023; me.pitch = clamp(me.pitch - dy * .0023, -1.45, 1.45); };
function place3() {
  camera.position.set(me.x / 100, EYE / 100, me.y / 100); camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ'); for (const r of mirrors.live) r.visible = Plan.dist(r.userData.near, [me.x, me.y]) < 420;
  if (me.picked && Plan.dist(me.from, [me.x, me.y]) > 60) me.picked = null; const r = me.picked || HOME.roomAt(me.x, me.y); if (!r || r === place3.room) return; place3.room = r; $('where').innerHTML = `<b>${esc(r.id)}</b><span>${esc(r.name)} ${r.note ? `<i>${esc(r.note)}</i>` : ''}<small>${sizes(r)} · ${big(r)}</small></span>`;
}
function step(dt) {
  const k = (...c) => c.some(q => keys.has(q)) ? 1 : 0; let f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), s = k('KeyD') - k('KeyA'); me.yaw += (k('ArrowLeft') - k('ArrowRight')) * 1.9 * dt;
  for (const t of touch.values()) if (t.stick) { f -= clamp((t.y - t.y0) / 45, -1, 1); s += clamp((t.x - t.x0) / 45, -1, 1); }
  const n = Math.max(1, Math.hypot(f, s)), v = (k('ShiftLeft', 'ShiftRight') ? 300 : 155) / n, c = Math.cos(me.yaw), q = Math.sin(me.yaw), e = 1 - Math.exp(-12 * dt); me.vx += ((s * c - f * q) * v - me.vx) * e; me.vy += ((-s * q - f * c) * v - me.vy) * e;
  const hops = Math.ceil(Math.hypot(me.vx, me.vy) * dt / 4) || 1, lines = [...HOME.barriers, ...doors.filter(d => !d.open).map(d => d.shut)], push = (x, y) => { const dx = me.x - x, dy = me.y - y, d = Math.hypot(dx, dy); if (d && d < BODY) { me.x += dx / d * (BODY - d); me.y += dy / d * (BODY - d); } };   // open leaves don't block, so a door can't trap you
  for (let i = 0; i < hops; i++) {
    me.x += me.vx * dt / hops; me.y += me.vy * dt / hops;
    for (let j = 0; j < 2; j++) {
      for (const [a, b] of lines) { const x = b[0] - a[0], y = b[1] - a[1], t = clamp(((me.x - a[0]) * x + (me.y - a[1]) * y) / (x * x + y * y), 0, 1); push(a[0] + x * t, a[1] + y * t); }
      for (const g of HOME.solids) { const [x, y] = Plan.local(g, [me.x, me.y]); push(...Plan.spot(g, clamp(x, -g.w / 2, g.w / 2), clamp(y, 0, g.d))); }
    }
  }
}
// the door you are facing, if it is in reach and no wall is in between
function doorAhead(nx = 0, ny = 0) {
  const ray = new V3(nx, ny, .5).unproject(camera).sub(camera.position), aside = p => { const x = p[0] - me.x, y = p[1] - me.y; return Math.atan2(ray.x * y - ray.z * x, ray.x * x + ray.z * y); }; let best = null, least = 400;
  for (const d of doors) {
    const [a, b] = d.open ? d.ajar : d.shut, p = aside(a), q = aside(b), off = p * q < 0 && Math.abs(p - q) < Math.PI ? 0 : Math.min(Math.abs(p), Math.abs(q)); if (off > .2) continue;   // up to 11° beside the leaf
    const t = off ? Math.abs(p) < Math.abs(q) ? .15 : .85 : Math.abs(p) / (Math.abs(p) + Math.abs(q)), m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], far = Plan.dist(m, [me.x, me.y]), cost = far + 400 * off;
    if (far > 210 || cost > least || [.2, .35, .5, .65, .8].some(s => HOME.wallAt(me.x + (m[0] - me.x) * s, me.y + (m[1] - me.y) * s))) continue; best = d; least = cost;
  }
  return best;
}
const swingDoor = d => { if (d) { const open = !d.open; for (const q of doors) if (q.twin === d.twin) q.open = open; } };

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; keys.add(e.code); if (walking && /^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (walking && e.code === 'KeyE' && !e.repeat) swingDoor(near); if (walking && e.code === 'KeyO') overview();
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); addEventListener('resize', () => { resize(); if (!walking) fit(camera.position.clone().sub(orbit.target).normalize()); });
canvas.addEventListener('pointerdown', e => { if (!walking) return; touch.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, stick: e.pointerType === 'touch' && e.clientX < innerWidth * .4 }); if (!document.pointerLockElement) canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => { if (!walking) return; if (document.pointerLockElement) return look(e.movementX, e.movementY); const t = touch.get(e.pointerId); if (!t) return; if (!t.stick) look((t.x - e.clientX) * -1.7, (t.y - e.clientY) * -1.7); t.x = e.clientX; t.y = e.clientY; });
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, e => {
  const t = touch.get(e.pointerId); touch.delete(e.pointerId); if (!t || ev !== 'pointerup' || Math.hypot(e.clientX - t.x0, e.clientY - t.y0) > 8) return; if (document.pointerLockElement) return swingDoor(near);
  const d = doorAhead(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); e.pointerType === 'mouse' ? lock(() => swingDoor(d)) : swingDoor(d);
});
$('enter').onclick = () => walk(); $('back').onclick = overview;

const turnDoors = dt => { for (const d of doors) { d.turn += ((d.open ? 1 : 0) - (d.baked ? 1 : 0) - d.turn) * (1 - Math.exp(-7 * dt)); if (d.slide) d.group.position.set(d.slide[0] * d.turn / 100, 0, d.slide[1] * d.turn / 100); else d.group.rotation.y = -rad(d.turn * d.swing); if (d.shutGroup) { d.shutGroup.rotation.y = -rad((d.turn + 1) * d.swing); d.shutGroup.visible = !(d.group.visible = d.turn > -.5); } } };
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; slow = dt > (sharp > dpr ? .022 : .036) ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 40 && sharp > .7) { sharp *= .8; slow = 0; resize(); }   // under 45 fps give up the extra sharpness, under 28 fps draw fewer pixels still
  turnDoors(dt);
  if (walking) { step(dt); place3(); const d = doorAhead(); if (d !== near || d?.open !== frame.was) { near = d; frame.was = d?.open; $('hint').textContent = d ? UI[(d.open ? 'close' : 'open') + (FINE ? '' : 'Touch')] : ''; } }
  else { orbit.update(); for (const r of mirrors.live) r.visible = false; const v = new V3(); for (const { b, p } of tags) { v.copy(p).project(camera); b.style.transform = `translate(-50%,-50%) translate(${((v.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - v.y) / 2 * innerHeight).toFixed(1)}px)`; } }
  renderer.render(scene, camera);
}
// a graphics driver that restarts, after sleep for example, takes everything with it: start afresh, but not for ever
canvas.addEventListener('webglcontextlost', () => { if (!LIGHT) return; let n = 9; try { n = +sessionStorage.lost || 0; sessionStorage.lost = n + 1; } catch { /* no storage */ } if (n < 3) setTimeout(() => location.reload(), 1000); });
const ready = start().catch(e => { $('load').textContent = UI.sorry; console.error(e); throw e; });
