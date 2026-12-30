/* The light. Every surface owns a patch in one picture, the light map. The graphics chip fires rays from each dot of it: to the sun, through the
   windows to the sky, to the lamps, then six rounds from surface to surface. Seconds on a normal computer, and nothing to install.
   Normally walk.mjs runs this once and stores the picture in the page; a page without one works it out itself when it opens. */
const SUN = [9, 8.37, 7.38], SKYLIGHT = 2.6, LAMPLIGHT = 1.35, TOP = 3.4, KNEE = 1.3;   // strength of each source; TOP = brightest value the 8-bit picture can hold. Above KNEE light is squeezed below it, as on film: sunny spots keep their texture and the dark tones get more steps

/* ---- layout: one rectangle per surface, packed in rows ---- */
const LIGHTMAP = (() => {
  const charts = [], W = 2048;
  for (const part of parts) {
    const m = matOf(part.mat); if (m.unlit) continue; const g = part.geo, p = g.attributes.position.array, t = g.attributes.uv1.array;
    for (const { start, count } of g.groups.length ? g.groups : [{ start: 0, count: p.length / 3 }]) {
      let A = 0, su = 0, sv = 0, u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (let i = start; i < start + count; i += 3) {
        const x = i * 3, q = i * 2, e0 = p[x + 3] - p[x], e1 = p[x + 4] - p[x + 1], e2 = p[x + 5] - p[x + 2], f0 = p[x + 6] - p[x], f1 = p[x + 7] - p[x + 1], f2 = p[x + 8] - p[x + 2];
        const a = t[q + 2] - t[q], b = t[q + 3] - t[q + 1], c = t[q + 4] - t[q], d = t[q + 5] - t[q + 1], det = a * d - b * c;
        for (let k = 0; k < 6; k += 2) { u0 = Math.min(u0, t[q + k]); u1 = Math.max(u1, t[q + k]); v0 = Math.min(v0, t[q + k + 1]); v1 = Math.max(v1, t[q + k + 1]); }
        if (Math.abs(det) < 1e-12) continue; const w = Math.hypot(e1 * f2 - e2 * f1, e2 * f0 - e0 * f2, e0 * f1 - e1 * f0);
        A += w; su += w * Math.hypot((e0 * d - f0 * b) / det, (e1 * d - f1 * b) / det, (e2 * d - f2 * b) / det); sv += w * Math.hypot((f0 * a - e0 * c) / det, (f1 * a - e1 * c) / det, (f2 * a - e2 * c) / det);
      }
      if (A > 1e-9) charts.push({ part, start, count, u0, v0, du: u1 - u0, dv: v1 - v0, lu: su / A * (u1 - u0), lv: sv / A * (v1 - v0), lm: [m.lm || 40].flat() });
    }
  }
  let H = 0, k = 1;
  for (let round = 0; round < 6; round++) {                         // a big house gets fewer dots per metre rather than a bigger picture
    const n = (len, lm) => clamp(Math.ceil(len * lm * k - 1e-3) + 1, 2, 1200); for (const c of charts) { c.w = n(c.lu, c.lm[0]); c.h = n(c.lv, c.lm[1] || c.lm[0]); }
    charts.sort((a, b) => b.h - a.h || b.w - a.w); let x = 0, y = 0, row = 0; for (const c of charts) { if (x + c.w > W) { x = 0; y += row; row = 0; } c.x = x; c.y = y; x += c.w + 2; row = Math.max(row, c.h + 2); }
    H = y + row; if (H <= 1536) break; k *= Math.sqrt(1500 / H);
  }
  charts.forEach((c, id) => {                                       // patch edges sit on the middle of a dot: no bleeding between patches
    const t = c.part.geo.attributes.uv1; (c.part.charts ||= []).push([c.start, c.count, id]);
    for (let i = c.start; i < c.start + c.count; i++) t.setXY(i, (c.x + .5 + (t.getX(i) - c.u0) / c.du * (c.w - 1)) / W, (c.y + .5 + (t.getY(i) - c.v0) / c.dv * (c.h - 1)) / H);
  });
  return { W, H, charts, id: charts.reduce((q, c) => (q * 31 + c.x * 7 + c.y * 13 + c.w * 3 + c.h) % 999983, 7) };   // id = fingerprint, so an old picture is never used on a changed plan
})();

/* ---- where the sun stands: slanting through the façade with the most glass, if that faces anywhere near the sun's path ---- */
const SUN_AT = HOME.sun || (() => {
  const anyway = HOME.north === undefined, over = HOME.hemisphere === 'south' ? 180 : 0, glass = windows.map(w => { const a = Math.atan2(-w.n[0], w.n[2]) * 180 / Math.PI; return [anyway ? null : ((a - HOME.north) % 360 + 360) % 360, a, Math.hypot(...w.e1) * w.e2[1]]; });
  if (!glass.length) return [180 + over, 35]; const sum = (k, at) => glass.reduce((s, g) => s + g[2] * Math.max(0, Math.cos(rad(g[k] - at))), 0);
  let best = [0, 180 + over]; for (let a = anyway ? 0 : 95 + over; a < (anyway ? 360 : 266 + over); a += 5) { const s = sum(anyway ? 1 : 0, a + 15); if (s > best[0] + 1e-6) best = [s, a]; } return [best[1], 33];
})();
const sunDir = (() => { const a = rad(SUN_AT[0] + (HOME.north || 0)), e = rad(SUN_AT[1]); return new V3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); })();

/* ---- the tracer ---- */
const GLSL = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tPos, tNor, tBox, tTri, tHit, tLamp, tPane, tDay, tEve, tDay0, tEve0;   // Day = sun and sky, Eve = lamps; ...0 = direct light only
uniform ivec2 uSize; uniform int uMode, uRays, uNodes, uLamps, uPanes, uStep; uniform float uKeen; uniform vec3 uSun; uniform vec4 uMix[3];
layout(location = 0) out vec4 oDay; layout(location = 1) out vec4 oEve;
const vec3 SUN = vec3(${SUN.map(v => v.toFixed(3))}); const float PI = 3.14159265;
ivec2 cell(int i) { return ivec2(i & 2047, i >> 11); }
uint mixed(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
vec3 sky(vec3 d) {
  if (d.y < 0.) return ${SKYLIGHT.toFixed(2)} * vec3(.13, .16, .11) + SUN * vec3(.040, .045, .032);                    // the lawn, with the sun on it
  float t = pow(1. - d.y, 3.), g = pow(max(0., dot(d, uSun)), 12.) * 1.6; return ${SKYLIGHT.toFixed(2)} * (mix(vec3(.50, .68, 1.), vec3(1.02, 1.06, 1.12), t) + g * vec3(1., .95, .85));
}
// first triangle along a ray (any triangle will do for shadows): distance, number, and where on it.
// The tree is stored six times, once per main direction, near side first; each box knows where to go on if the ray misses it, so no stack is needed
vec4 trace(vec3 o, vec3 d, float far, bool any) {
  if (!(dot(d, d) > .5)) return vec4(far, -1., 0., 0.); d += vec3(equal(d, vec3(0.))) * 1e-9; vec3 a = abs(d), inv = 1. / d; int k = a.x > a.y && a.x > a.z ? (d.x > 0. ? 0 : 1) : a.y > a.z ? (d.y > 0. ? 2 : 3) : (d.z > 0. ? 4 : 5);
  int i = k * uNodes, end = i + uNodes; vec4 hit = vec4(far, -1., 0., 0.);
  for (int n = 0; n < 30000; n++) {
    if (i >= end) break;
    vec4 lo = texelFetch(tBox, cell(2 * i), 0), hi = texelFetch(tBox, cell(2 * i + 1), 0); vec3 p = (lo.xyz - o) * inv, q = (hi.xyz - o) * inv, m = min(p, q), w = max(p, q);
    if (max(max(m.x, m.y), max(m.z, 0.)) > min(min(w.x, w.y), min(w.z, hit.x)) * 1.000001) { i = int(lo.w); continue; }
    i++; int leaf = int(hi.w), t = leaf >> 3, last = t + (leaf & 7);
    for (int z = 0; z < 4; z++) {
      if (t >= last) break;
      vec3 v = texelFetch(tTri, cell(3 * t), 0).xyz, e = texelFetch(tTri, cell(3 * t + 1), 0).xyz, f = texelFetch(tTri, cell(3 * t + 2), 0).xyz, h = cross(d, f), s = o - v; float det = dot(e, h), r = 1. / det, u = r * dot(s, h); vec3 c = cross(s, e); float b = r * dot(d, c), x = r * dot(f, c);
      if (abs(det) > 1e-12 && u >= 0. && b >= 0. && u + b <= 1. && x > 1e-5 && x < hit.x) hit = vec4(x, float(t), u, b);
      t++;
    }
    if (any && hit.y >= 0.) break;
  }
  return hit;
}
bool behind(vec4 hit, vec3 d) { int z = int(hit.y); return hit.y >= 0. && texelFetch(tHit, cell(2 * z + 1), 0).w < 2. && dot(d, cross(texelFetch(tTri, cell(3 * z + 1), 0).xyz, texelFetch(tTri, cell(3 * z + 2), 0).xyz)) > 0.; }   // the back of a surface: the ray started inside something
bool buried(vec3 p, vec3 n) { vec3 s = normalize(cross(n, n.yzx + vec3(.3, .1, .2))); for (int i = -1; i < 2; i++) { vec3 d = normalize(n + float(i) * s); if (!behind(trace(p, d, 3., false), d)) return false; } return true; }   // in a closed body it is dark whichever way you look, under an open lamp shade only one way
float shine(vec3 day, vec3 eve) { return dot(vec3(.3, .6, .1), day + ${LAMPLIGHT.toFixed(2)} * eve); }
float chartAt(ivec2 p) { return p.x < 0 || p.y < 0 || p.x >= uSize.x || p.y >= uSize.y ? -1. : texelFetch(tPos, p, 0).w; }`;

const TRACE = GLSL + `
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); vec4 pos = texelFetch(tPos, me, 0); oDay = oEve = vec4(0.); if (pos.w == 0.) return;
  vec4 nor = texelFetch(tNor, me, 0); vec3 n = nor.xyz; bool outdoors = nor.w == 1.;
  // the dot's footprint on its surface, to spread the rays over it; at the edge of a patch only the inner half counts
  bool l = chartAt(me - ivec2(1, 0)) == pos.w, r = chartAt(me + ivec2(1, 0)) == pos.w, b = chartAt(me - ivec2(0, 1)) == pos.w, t = chartAt(me + ivec2(0, 1)) == pos.w;
  vec3 du = r ? texelFetch(tPos, me + ivec2(1, 0), 0).xyz - pos.xyz : l ? pos.xyz - texelFetch(tPos, me - ivec2(1, 0), 0).xyz : vec3(0.), dv = t ? texelFetch(tPos, me + ivec2(0, 1), 0).xyz - pos.xyz : b ? pos.xyz - texelFetch(tPos, me - ivec2(0, 1), 0).xyz : vec3(0.);
  uint h = mixed(uint(me.y * uSize.x + me.x) * 7u + uint(uStep)), h2 = mixed(h); vec4 seed = vec4(h & 0xffffu, h >> 16, h2 & 0xffffu, h2 >> 16) / 65536.;
  vec3 tu = normalize(cross(abs(n.x) > .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.), n)), tv = cross(n, tu), su = normalize(cross(vec3(1., 0., 0.), uSun)), sv = cross(uSun, su);
  float N = float(uRays), wantP = 0., wantL = 0., bad = 0., sunny = 0.; vec3 day = vec3(0.), eve = vec3(0.), dead = vec3(0.), lift = n * .0015; vec2 all1 = vec2(0.), all2 = vec2(0.);
  bool tight = false;                                               // partly buried, by a skirting board for example
  #define PANE(j, k) texelFetch(tPane, ivec2(4 * (j) + (k), 0), 0).xyz
  #define PANEW(j, OUT) { vec3 e1 = PANE(j, 1), e2 = PANE(j, 2), m = PANE(j, 3), c = PANE(j, 0) - pos.xyz; OUT = 0.; if (dot(-c, m) > .002) { c += .5 * (e1 + e2); float q = dot(c, c), s = length(e1) * length(e2), k = sqrt(q); OUT = s * max(dot(c, n) / k, .12) * max(-dot(c, m) / k, .03) / (q + .15 * s); } }
  #define LAMPW(j, OUT) { vec4 a = texelFetch(tLamp, ivec2(2 * (j), 0), 0), c = texelFetch(tLamp, ivec2(2 * (j) + 1, 0), 0); vec3 v = a.xyz - pos.xyz; float q = dot(v, v), k = sqrt(q); OUT = q > 64. ? 0. : c.x * max(dot(v, n) / k, .02) * (c.y > 0. ? max(v.y / k, .02) : 1.) / max(q, a.w * a.w); }
  bool open = outdoors; for (int j = 0; j < uPanes; j++) { if (open) break; vec3 c = pos.xyz - PANE(j, 0), e = PANE(j, 1), f = PANE(j, 2); open = length(c - e * clamp(dot(c, e) / dot(e, e), 0., 1.) - f * clamp(dot(c, f) / dot(f, f), 0., 1.)) < .3; }   // right beside a pane, aiming at it gives nothing but grain: such dots look for the sky in all directions
  if (uMode == 0) { for (int j = 0; j < uPanes; j++) { float w; PANEW(j, w) wantP += w; } for (int j = 0; j < uLamps; j++) { float w; LAMPW(j, w) wantL += w; } if (open) wantP = 0.; }
  int total = uMode == 0 ? 3 * uRays : uRays, pick = -1; float sum = 0., weight = 0.;
  for (int i = uMode == 0 ? -4 : 0; i < total; i++) {
    int kind = uMode == 0 ? max(i, 0) / uRays : 3, s = kind == 3 ? i : i - kind * uRays; float S = float(s); if (s == 0) { pick = -1; sum = 0.; weight = 0.; }
    vec4 R = fract(seed + S * vec4(.7548776662, .5698402910, .6180339887, .4142135624)); vec2 j = R.xy - .5;
    if (i < 0) j = vec2(i % 2 == 0 ? -.5 : .5, i < -2 ? -.5 : .5);              // first the four corners
    if (!r) j.x = -max(abs(j.x), .12); if (!l) j.x = max(abs(j.x), .12); if (!r && !l) j.x = 0.; if (!t) j.y = -max(abs(j.y), .12); if (!b) j.y = max(abs(j.y), .12); if (!t && !b) j.y = 0.;
    vec3 p = pos.xyz + du * j.x + dv * j.y + lift, d = n, value = vec3(0.); float far = 1e6; if ((i < 0 || tight) && buried(p, n)) { if (i < 0) tight = true; else dead[kind]++; continue; } if (i < 0) continue;
    if (kind == 0) { float a = 6.2831853 * R.z, q = .0055 * sqrt(R.w); d = normalize(uSun + su * q * cos(a) + sv * q * sin(a)); if (dot(n, uSun) <= 0.) { i = uRays - 1; continue; } }
    else if (kind == 1) {
      if (wantP <= 0.) { i = 2 * uRays - 1; continue; }
      float goal = (S + seed.z) / N * wantP; for (int g = 0; g < 64; g++) { if (sum > goal || pick >= uPanes - 1) break; pick++; PANEW(pick, weight) sum += weight; }
      vec3 e1 = PANE(pick, 1), e2 = PANE(pick, 2); d = PANE(pick, 0) + e1 * R.z + e2 * R.w - p; float q = dot(d, d); d /= sqrt(q); float c = dot(d, n), m = -dot(d, PANE(pick, 3)); if (c <= 0. || m <= 0. || weight <= 0.) continue;
      value = sky(d) * c * m * length(e1) * length(e2) / max(q, .0025) * wantP / weight;
    } else if (kind == 2) {
      if (wantL <= 0.) break;
      float goal = (S + seed.w) / N * wantL; for (int g = 0; g < 256; g++) { if (sum > goal || pick >= uLamps - 1) break; pick++; LAMPW(pick, weight) sum += weight; }
      vec4 a = texelFetch(tLamp, ivec2(2 * pick, 0), 0), c = texelFetch(tLamp, ivec2(2 * pick + 1, 0), 0); float q = 6.2831853 * R.z, k = a.w * sqrt(R.w); vec3 at = a.xyz + vec3(k * cos(q), c.y > 0. ? 0. : a.w * (2. * R.x - 1.), k * sin(q)); d = at - p; q = dot(d, d); far = sqrt(q); d /= far; far *= .995;
      float e = dot(d, n) * (c.y > 0. ? max(0., d.y) : 1.); if (e <= 0. || weight <= 0.) continue; value = vec3(1., .84, .63) * c.x * e / max(q, .01) * wantL / weight;
    } else { float a = (S + seed.z) / N, q = 6.2831853 * fract(seed.w + S * .6180339887), k = sqrt(a); d = normalize(tu * k * cos(q) + tv * k * sin(q) + n * sqrt(1. - a)); }
    vec4 hit = trace(p, d, far, kind < 3);
    vec3 day1 = vec3(0.), eve1 = vec3(0.);
    if (kind == 0) sunny += hit.y < 0. ? 1. : 0.; else if (kind == 1) day1 = hit.y < 0. ? value : vec3(0.); else if (kind == 2) eve1 = hit.y < 0. ? value : vec3(0.);
    else if (hit.y < 0.) { if (open) day1 = sky(d) * PI; }
    else {
      if (behind(hit, d)) { bad++; continue; } int z = int(hit.y); vec4 A = texelFetch(tHit, cell(2 * z), 0), B2 = texelFetch(tHit, cell(2 * z + 1), 0);
      ivec2 at = ivec2((A.xy * (1. - hit.z - hit.w) + A.zw * hit.z + B2.xy * hit.w) * vec2(uSize)); vec3 c = floor(mod(B2.z / vec3(1., 256., 65536.), 256.)) / 255.; c *= c;
      if (A.x >= 0.) { day1 = c * min(texelFetch(tDay, at, 0).rgb, vec3(10.)); eve1 = c * min(texelFetch(tEve, at, 0).rgb, vec3(4.)); }   // capped: a dot right beside a lamp would come back as a white speck
    }
    day += day1; eve += eve1; float v = shine(day1, eve1); all1[kind & 1] += v; all2[kind & 1] += v * v;
  }
  if (uMode == 0) { dead = max(vec3(1.), N - dead); sunny *= max(0., dot(n, uSun)) / dead.x; oDay = vec4(day / dead.y + SUN * sunny, sunny); vec2 k = vec2(dead.z, dead.y), s = max(all2 / k - all1 * all1 / k / k, 0.) / k; oEve = vec4(eve / dead.z, 1. + .5 * sqrt(s.x + s.y)); }
  else { float good = max(1., N - bad), s = max(all2.y / good - all1.y * all1.y / good / good, 0.) / good; vec4 d0 = texelFetch(tDay0, me, 0), e0 = texelFetch(tEve0, me, 0); oDay = vec4(d0.rgb + day / good, d0.a); oEve = vec4(e0.rgb + eve / good, bad < .8 * N ? 1. + sqrt(s + (e0.a - 1.) * (e0.a - 1.)) : 0.); }   // Eve.a: 0 = no use, otherwise 1 + how far off this brightness may be
}`;
// smooths the grain inside each patch and stops at contact shadows. Sunlight straight from the sun only gets a soft rim, one dot wide
const SMOOTH = GLSL + `
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); float id = texelFetch(tPos, me, 0).w; vec4 d0 = texelFetch(tDay, me, 0), e0 = texelFetch(tEve, me, 0); oDay = d0; oEve = e0; if (id == 0. || e0.a == 0.) return;
  vec3 day = vec3(0.), eve = vec3(0.); float sum = 0., rim = 0., sunny = 0., l0 = shine(d0.rgb - SUN * d0.a, e0.rgb) + .01, grain = 0., near = 0., rest = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = me + ivec2(x, y); float a = texelFetch(tEve, q, 0).a; if (chartAt(q) == id && a > 0.) { grain += a - 1.; near++; } } grain /= near;
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    ivec2 o = ivec2(x, y) * uStep; if (chartAt(me + o) != id || chartAt(me - o) != id) continue;      // only in mirrored pairs: a one-sided average at a patch edge shows as a seam
    vec4 d = texelFetch(tDay, me + o, 0), e = texelFetch(tEve, me + o, 0); if (e.a == 0.) continue; if (uStep == 1 && max(abs(x), abs(y)) < 2) { float w = (2. - abs(float(x))) * (2. - abs(float(y))); rim += w; sunny += w * d.a; } vec3 c = d.rgb - SUN * d.a; float l = shine(c, e.rgb) + .01, r = (l - l0) / ((l + l0) / uKeen + 2. * grain), w = exp(-r * r - float(x * x + y * y) / 6.); sum += w; day += w * c; eve += w * e.rgb; rest += w * w * (e.a - 1.) * (e.a - 1.);
  }
  sunny = rim > 0. ? sunny / rim : d0.a; oDay = vec4(day / sum + SUN * sunny, sunny); oEve = vec4(eve / sum, 1. + sqrt(rest) / sum);
}`;
// dots buried in other objects borrow from their own patch, the gaps between patches from whatever is next to them
const SPREAD = GLSL + `
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); float id = texelFetch(tPos, me, 0).w; oDay = texelFetch(tDay, me, 0); oEve = texelFetch(tEve, me, 0); if (oEve.a > 0. || (id == 0. && uStep == 0)) return;
  vec4 d = vec4(0.), e = vec4(0.); float n = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = me + ivec2(x, y); float c = chartAt(q); if (c < 0. || (id > 0. && c != id)) continue; vec4 v = texelFetch(tEve, q, 0); if (v.a == 0.) continue; n++; d += texelFetch(tDay, q, 0); e += v; }
  if (n > 0.) { oDay = d / n; oEve = e / n; }
}`;
const FINISH = GLSL + `
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy); vec3 v = texelFetch(tDay, me, 0).rgb * uMix[0].rgb + texelFetch(tEve, me, 0).rgb * uMix[1].rgb; if (texelFetch(tNor, me, 0).w == 1.) v *= uMix[2].x;
  const float K = ${KNEE.toFixed(1)}, T = ${TOP.toFixed(1)}; v = clamp(mix(v, K + (T - K) * (1. - exp((K - v) / (T - K))), step(K, v)) / T, 0., 1.); float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;   // half a step of grain, or slow gradients come out in stripes
  oDay = vec4(mix(v * 12.92, 1.055 * pow(v, vec3(1. / 2.4)) - .055, step(.0031308, v)) + grain / 255., 1.); oEve = oDay;
}`;

async function traceLight(renderer, colourOf, { rays = 1, budget = 45, tell = () => {} } = {}) {
  const { W, H: HH } = LIGHTMAP, t0 = performance.now(), times = {}, mark = k => { times[k] = Math.round(performance.now() - t0); };
  /* the scene as plain numbers */
  const seen = parts.filter(p => !['glass', 'glow', 'shade'].includes(p.mat)).sort((a, b) => !!a.ghost - !!b.ghost), count = l => l.reduce((s, p) => s + p.geo.attributes.position.count / 3, 0), n = count(seen.filter(p => !p.ghost)), P = new Float32Array(count(seen) * 9), Q = new Float32Array(count(seen) * 6), I = new Float32Array(count(seen) * 2), pos = new Float32Array(W * HH * 4), nor = new Float32Array(W * HH * 4);
  let z = 0;
  for (const part of seen) {
    const m = matOf(part.mat), a = part.geo.attributes, p = a.position.array, g = a.normal.array, t = a.uv1.array, c = m.unlit ? [.6, .6, .6] : colourOf(part.mat).map(v => v * (m.m ? .6 : 1)), pack = c.reduce((s, v, k) => s + Math.round(Math.sqrt(clamp(v, 0, 1)) * 255) * [1, 256, 65536][k], 0);
    const kind = part.room?.outdoor ? 1 : part.room && ['wall', 'ceiling', 'herringbone', 'planks', 'tile', 'carpet', 'walltile'].includes(part.mat.split(':')[0]) && daylit(part.room) ? 2 : 0, chart = new Int32Array(p.length / 9).fill(-1); for (const [s, l, id] of part.charts || []) chart.fill(id, s / 3, (s + l) / 3);
    for (let i = 0; i < p.length / 9; i++, z++) {
      const q = i * 9, u = i * 6, e = [p[q + 3] - p[q], p[q + 4] - p[q + 1], p[q + 5] - p[q + 2]], f = [p[q + 6] - p[q], p[q + 7] - p[q + 1], p[q + 8] - p[q + 2]], flip = (e[1] * f[2] - e[2] * f[1]) * (g[q] + g[q + 3] + g[q + 6]) + (e[2] * f[0] - e[0] * f[2]) * (g[q + 1] + g[q + 4] + g[q + 7]) + (e[0] * f[1] - e[1] * f[0]) * (g[q + 2] + g[q + 5] + g[q + 8]) < 0, o = flip ? [0, 2, 1] : [0, 1, 2], id = chart[i];
      for (let k = 0; k < 3; k++) { for (let c = 0; c < 3; c++) P[z * 9 + k * 3 + c] = p[q + o[k] * 3 + c]; Q[z * 6 + k * 2] = id < 0 ? -1 : t[u + o[k] * 2]; Q[z * 6 + k * 2 + 1] = id < 0 ? -1 : t[u + o[k] * 2 + 1]; } I[z * 2] = pack; I[z * 2 + 1] = m.two ? 2 : 1; if (id < 0) continue;
      // every dot this triangle covers: where it is and which way it faces
      const ax = t[u] * W, ay = t[u + 1] * HH, ux = t[u + 2] * W - ax, uy = t[u + 3] * HH - ay, vx = t[u + 4] * W - ax, vy = t[u + 5] * HH - ay, det = ux * vy - uy * vx; if (Math.abs(det) < 1e-6) continue;
      for (let y = Math.max(0, Math.floor(ay + Math.min(0, uy, vy))); y <= ay + Math.max(0, uy, vy) && y < HH; y++) for (let x = Math.max(0, Math.floor(ax + Math.min(0, ux, vx))); x <= ax + Math.max(0, ux, vx) && x < W; x++) {
        const k = (y * W + x) * 4; if (pos[k + 3]) continue; const px = x + .5 - ax, py = y + .5 - ay, s = (px * vy - py * vx) / det, r = (py * ux - px * uy) / det; if (s < -.02 || r < -.02 || s + r > 1.02) continue; const w = 1 - s - r;
        for (let c = 0; c < 3; c++) { pos[k + c] = p[q + c] * w + p[q + 3 + c] * s + p[q + 6 + c] * r; nor[k + c] = g[q + c] * w + g[q + 3 + c] * s + g[q + 6 + c] * r; } let l = Math.hypot(nor[k], nor[k + 1], nor[k + 2]); if (l < 1e-3) { [nor[k], nor[k + 1], nor[k + 2]] = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; l = Math.hypot(nor[k], nor[k + 1], nor[k + 2]); if (!l) continue; }   // the tip of a leaf has no normal of its own, and a ray without a direction would wander through the whole model
        nor[k] /= l; nor[k + 1] /= l; nor[k + 2] /= l; pos[k + 3] = id + 1; nor[k + 3] = kind;
      }
    }
  }
  mark('scene');
  /* a tree of boxes around the triangles, split where it saves the most work */
  const lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), order = new Uint32Array(n), nodes = []; for (let i = 0; i < n; i++) { order[i] = i; for (let c = 0; c < 3; c++) { const a = P[i * 9 + c], b = P[i * 9 + 3 + c], d = P[i * 9 + 6 + c]; lo[i * 3 + c] = Math.min(a, b, d); hi[i * 3 + c] = Math.max(a, b, d); } }
  const BINS = 12, bl = new Float32Array(BINS * 3), bh = new Float32Array(BINS * 3), bn = new Int32Array(BINS), ra = new Float32Array(BINS), rn = new Int32Array(BINS), half = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], w = b[2] - a[2]; return x < 0 ? 0 : x * y + y * w + w * x; };
  const split = (first, count) => {
    const id = nodes.length, l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9], cl = [1e9, 1e9, 1e9], ch = [-1e9, -1e9, -1e9]; for (let i = first; i < first + count; i++) for (let c = 0; c < 3; c++) { const k = order[i] * 3 + c, a = lo[k], b = hi[k], m = a + b; if (a < l[c]) l[c] = a; if (b > h[c]) h[c] = b; if (m < cl[c]) cl[c] = m; if (m > ch[c]) ch[c] = m; }
    const node = { l, h, first, count, a: -1, b: -1 }; nodes.push(node); if (count <= 2) return id; let best = 1e30, axis = -1, cut = 0;
    for (let c = 0; c < 3; c++) {
      const e = ch[c] - cl[c]; if (e < 1e-7) continue; bl.fill(1e9); bh.fill(-1e9); bn.fill(0);
      for (let i = first; i < first + count; i++) { const k = order[i] * 3, b = Math.min(BINS - 1, ((lo[k + c] + hi[k + c] - cl[c]) / e * BINS) | 0); bn[b]++; for (let q = 0; q < 3; q++) { if (lo[k + q] < bl[b * 3 + q]) bl[b * 3 + q] = lo[k + q]; if (hi[k + q] > bh[b * 3 + q]) bh[b * 3 + q] = hi[k + q]; } }
      let al = [1e9, 1e9, 1e9], ah = [-1e9, -1e9, -1e9], m = 0; const grow = b => { for (let q = 0; q < 3; q++) { al[q] = Math.min(al[q], bl[b * 3 + q]); ah[q] = Math.max(ah[q], bh[b * 3 + q]); } m += bn[b]; };
      for (let b = BINS - 1; b > 0; b--) { grow(b); ra[b] = half(al, ah); rn[b] = m; } al = [1e9, 1e9, 1e9]; ah = [-1e9, -1e9, -1e9]; m = 0;
      for (let b = 0; b < BINS - 1; b++) { grow(b); if (!m || !rn[b + 1]) continue; const s = half(al, ah) * m + ra[b + 1] * rn[b + 1]; if (s < best) { best = s; axis = c; cut = b; } }
    }
    let i = first, j = first + count - 1; if (axis < 0) { if (count <= 4) return id; i = first + (count >> 1); }
    else { if (best > half(l, h) * count && count <= 4) return id; const e = ch[axis] - cl[axis]; while (i <= j) { const k = order[i] * 3 + axis; if (Math.min(BINS - 1, ((lo[k] + hi[k] - cl[axis]) / e * BINS) | 0) <= cut) i++; else { const s = order[i]; order[i] = order[j]; order[j--] = s; } } if (i === first || i === first + count) i = first + (count >> 1); }
    node.a = split(first, i - first); node.b = split(i, first + count - i); return id;
  };
  split(0, n); const N = nodes.length, rows = c => Math.ceil(c / 2048), box = new Float32Array(rows(12 * N) * 2048 * 4), tri = new Float32Array(rows(3 * n) * 2048 * 4), info = new Float32Array(rows(2 * n) * 2048 * 4);
  let w = 0; for (let k = 0; k < 6; k++) { const c = k >> 1, sign = k & 1 ? -1 : 1, put = id => { const q = nodes[id], at = w++; box.set(q.l, at * 8); box.set(q.h, at * 8 + 4); if (q.a < 0) box[at * 8 + 7] = q.first * 8 + q.count; else { const A = nodes[q.a], B = nodes[q.b], near = (A.l[c] + A.h[c] - B.l[c] - B.h[c]) * sign <= 0; put(near ? q.a : q.b); put(near ? q.b : q.a); } box[at * 8 + 3] = w; }; put(0); }
  for (let i = 0; i < n; i++) { const s = order[i], q = s * 9, o = i * 12; for (let c = 0; c < 3; c++) { tri[o + c] = P[q + c]; tri[o + 4 + c] = P[q + 3 + c] - P[q + c]; tri[o + 8 + c] = P[q + 6 + c] - P[q + c]; } info.set(Q.subarray(s * 6, s * 6 + 6), i * 8); info[i * 8 + 6] = I[s * 2]; info[i * 8 + 7] = I[s * 2 + 1]; }
  mark('tree');
  /* on the graphics chip */
  const tex = (d, x, y) => { const t = new THREE.DataTexture(d, x, y, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }, lampData = new Float32Array(Math.max(1, lamps.length) * 8), paneData = new Float32Array(Math.max(1, windows.length) * 16);
  lamps.forEach(([x, y, h, r, power, down], i) => lampData.set([x / 100, h / 100, y / 100, r / 100, power, down, 0, 0], i * 8)); windows.forEach((v, i) => [[v.corner[0], v.corner[2], v.corner[1]], v.e1, v.e2, v.n.map(k => k * 100)].forEach((a, k) => paneData.set(a.map(q => q / 100), i * 16 + k * 4)));
  const maps = { tPos: tex(pos, W, HH), tNor: tex(nor, W, HH), tBox: tex(box, 2048, box.length / 8192), tTri: tex(tri, 2048, tri.length / 8192), tHit: tex(info, 2048, info.length / 8192), tLamp: tex(lampData, lampData.length / 4, 1), tPane: tex(paneData, paneData.length / 4, 1) };
  const target = (type = THREE.HalfFloatType, count = 2, x = W, y = HH) => new THREE.WebGLRenderTarget(x, y, { count, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }), [direct, one, two] = [target(), target(), target()], still = new THREE.Camera(), stage = new THREE.Scene();
  const screen = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); screen.frustumCulled = false; stage.add(screen);
  const uniforms = Object.fromEntries([...Object.entries(maps), ['tDay', null], ['tEve', null], ['tDay0', null], ['tEve0', null], ['uSize', new THREE.Vector2(W, HH)], ['uMode', 0], ['uRays', 1], ['uNodes', N], ['uLamps', lamps.length], ['uPanes', windows.length], ['uStep', 1], ['uKeen', 24], ['uSun', sunDir], ['uMix', [0, 1, 2].map(() => new THREE.Vector4())]].map(([k, value]) => [k, { value }]));
  const program = fragmentShader => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position, 1.); }', fragmentShader, uniforms, depthTest: false, depthWrite: false }), [tracing, smoothing, spreading, finishing] = [TRACE, SMOOTH, SPREAD, FINISH].map(program), one4 = new Uint16Array(4), auto = renderer.autoClear; renderer.autoClear = false;
  const draw = (mat, to, x = 0, y = 0, a = W, b = HH) => { to.scissorTest = true; to.scissor.set(x, y, a, b); screen.material = mat; renderer.setRenderTarget(to); renderer.render(stage, still); }, from = t => { uniforms.tDay.value = t.textures[0]; uniforms.tEve.value = t.textures[1]; };
  // small tiles, sized so that each keeps the chip busy for about 40 ms: the screen stays alive and no driver runs out of patience
  let speed = 2e3, done = 0, pause = performance.now(); const wait = (to, x, y) => { renderer.readRenderTargetPixels(to, x, y, 1, 1, one4); if (renderer.getContext().isContextLost()) throw new Error('graphics lost'); }, total = l => l.reduce((a, b) => a + b, 0); let ROUNDS = [24, 24, 24, 24, 32, 128].map(r => Math.max(8, Math.round(r * rays))), DIRECT = Math.max(16, Math.round(64 * rays)), work = 3 * DIRECT + total(ROUNDS);
  async function tiles(to, count, mode, step) {
    Object.assign(uniforms.uMode, { value: mode }); uniforms.uRays.value = count; uniforms.uStep.value = step; const cost = mode ? count : count * 3;
    for (let y = 0; y < HH;) { const side = clamp(Math.round(Math.sqrt(speed * 40 / cost) / 16) * 16, 16, 2048), b = Math.min(side, HH - y); for (let x = 0; x < W; x += side) { const t = performance.now(), a = Math.min(side, W - x); draw(tracing, to, x, y, a, b); wait(to, x, y); speed = clamp(a * b * cost / Math.max(.5, performance.now() - t), speed * .3, speed * 1.6); if (performance.now() - pause > 120) { tell((done + (y + b * x / W) / HH * cost) / work); await new Promise(r => setTimeout(r)); pause = performance.now(); } } y += side; }
    done += cost;
  }
  draw(tracing, direct, 0, 0, 1, 1); wait(direct, 0, 0); mark('compile');
  { // how fast is this chip? A strip across the middle tells; slow ones (or no graphics chip at all) get fewer rays, never a longer wait
    uniforms.uMode.value = 0; uniforms.uRays.value = 4; const h = 24, y = (HH >> 1) - h, t = performance.now(); draw(tracing, direct, 0, y, W, h); wait(direct, 0, y); speed = clamp(W * h * 12 / Math.max(.5, performance.now() - t), 50, 5e6);
    const k = Math.min(1, budget * 1000 / (W * HH * work / speed)); if (k < 1) { DIRECT = Math.max(6, Math.round(DIRECT * k)); ROUNDS = k < .3 ? [6, 6, 8, Math.max(12, Math.round(total(ROUNDS) * k) - 20)] : ROUNDS.map(r => Math.max(6, Math.round(r * k))); work = 3 * DIRECT + total(ROUNDS); uniforms.uKeen.value = clamp(24 * Math.sqrt(k), 7, 24); }   // fewer rays leave more grain, so smooth harder
  }
  await tiles(direct, DIRECT, 0, 0); mark('direct');
  uniforms.tDay0.value = direct.textures[0]; uniforms.tEve0.value = direct.textures[1]; let src = direct, dst = one; for (const [i, r] of ROUNDS.entries()) { from(src); await tiles(dst, r, 1, i + 1); src = dst; dst = src === one ? two : one; } mark('bounces');
  const pass = (mat, step) => { uniforms.uStep.value = step; from(src); draw(mat, dst); [src, dst] = [dst, src]; }; for (let i = 0; i < 10; i++) pass(spreading, 0); for (const s of [1, 2, 4, 1]) pass(smoothing, s); for (let i = 0; i < 4; i++) pass(spreading, 1);
  /* exposure and white balance: daylit rooms are brought to the same brightness, and white walls keep a third of the light's colour */
  const few = target(THREE.FloatType, 2, 256, 256), day = new Float32Array(262144), eve = new Float32Array(262144), PROBE = GLSL + `void main() { ivec2 p = ivec2(gl_FragCoord.xy * vec2(uSize) / 256.); vec4 n = texelFetch(tNor, p, 0); oDay = vec4(texelFetch(tDay, p, 0).rgb, texelFetch(tPos, p, 0).w > 0. ? n.w + 1. : 0.); oEve = vec4(texelFetch(tEve, p, 0).rgb, texelFetch(tDay, p, 0).a); }`, probing = program(PROBE); from(src); draw(probing, few, 0, 0, 256, 256); renderer.readRenderTargetPixels(few, 0, 0, 256, 256, day, undefined, 0); renderer.readRenderTargetPixels(few, 0, 0, 256, 256, eve, undefined, 1);
  const pickAll = (d, kinds) => { const out = []; for (let i = 0; i < 65536; i++) if (kinds.includes(day[i * 4 + 3])) out.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]); return out; }, middle = a => a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : 0;
  const white = d => { const v = pickAll(d, [1, 3]).map(c => [...c, c[0] + c[1] + c[2]]).sort((a, b) => a[3] - b[3]), s = v.slice(Math.floor(v.length * .35), Math.floor(v.length * .92)); if (!s.length) return [1, 1, 1]; const m = [0, 1, 2].map(c => middle(s.map(q => q[c]))); return m.map(q => clamp((m[1] / (q || 1)) ** .65, .5, 2)); };
  const lum = c => c[0] * .3 + c[1] * .6 + c[2] * .1, room = pickAll(day, [3]).map(lum).filter(v => v < 4), level = room.length ? room.reduce((a, b) => a + b, 0) / room.length : 0, gain = level ? clamp(.46 / level, .6, 3.2) : 1, out = middle(pickAll(day, [2]).map(lum)), wd = white(day), we = white(eve);
  uniforms.uMix.value[0].set(...wd.map(v => v * gain), 0); uniforms.uMix.value[1].set(...we.map(v => v * LAMPLIGHT), 0); uniforms.uMix.value[2].set(out ? 1.8 / (out * gain) : 1, 0, 0, 0);
  const last = target(THREE.UnsignedByteType, 2), pixels = new Uint8Array(W * HH * 4); from(src); draw(finishing, last); renderer.readRenderTargetPixels(last, 0, 0, W, HH, pixels, undefined, 0); if (renderer.getContext().isContextLost()) throw new Error('graphics lost'); mark('done');
  renderer.setRenderTarget(null); renderer.autoClear = auto; for (const d of [...Object.values(maps), direct, one, two, few, last, tracing, smoothing, spreading, finishing, probing, screen.geometry]) d.dispose();
  return { pixels, W, H: HH, stats: { rays: [DIRECT, ...ROUNDS], triangles: n, boxes: N, dots: pos.reduce((s, v, i) => s + (i % 4 === 3 && v > 0 ? 1 : 0), 0), raysPerDot: work, gain: +gain.toFixed(2), level: +level.toFixed(3), outdoors: +out.toFixed(2), wd: wd.map(v => +v.toFixed(2)), we: we.map(v => +v.toFixed(2)), ms: times } };
}
