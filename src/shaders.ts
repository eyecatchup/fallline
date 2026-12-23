const COMMON = /* wgsl */`
struct G { vp: mat4x4f, lvp: mat4x4f, eye: vec4f, right: vec4f, up: vec4f, fwd: vec4f, sun: vec4f, sunC: vec4f, top: vec4f, hor: vec4f, fog: vec4f, amb: vec4f, misc: vec4f }
// eye.w Zeit, right.w tan(x), up.w tan(y), sun.w Nebeldichte, misc: x Tempo, y Abend, z Flow, w Höhe der Kamera
@group(0) @binding(0) var<uniform> g: G;
fn h21(p: vec2f) -> f32 { var q = fract(p * vec2f(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
fn vn(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2f(1, 0)), u.x), mix(h21(i + vec2f(0, 1)), h21(i + vec2f(1, 1)), u.x), u.y); }
fn fbm(p0: vec2f) -> f32 { var p = p0; var a = .5; var s = 0.; for (var i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.; a *= .5; } return s; }
fn sky(d: vec3f, ridges: bool) -> vec3f {
  let e = d.y; let sd = max(dot(d, g.sun.xyz), 0.);
  var c = mix(g.hor.rgb, g.top.rgb, pow(clamp(e * 1.55 + .02, 0., 1.), .62));
  c += g.sunC.rgb * (pow(sd, 6.) * .05 + pow(sd, 60.) * .16);
  let az = atan2(d.x, d.z);
  if (ridges) {
    c += g.sunC.rgb * smoothstep(.9992, .99955, sd) * 6.;
    let cl = fbm(vec2f(az * 2.4 + g.eye.w * .002, e * 11. + 3.)); let band = smoothstep(.03, .2, e) * (1. - smoothstep(.35, .8, e));
    c = mix(c, mix(g.hor.rgb * 1.15, vec3f(1.), .3) + g.sunC.rgb * pow(sd, 4.) * .12, smoothstep(.5, .78, cl) * band * .75);
    // Gestaffelte Bergketten, jede näher, dunkler und tiefer
    for (var i = 0; i < 4; i++) {
      let k = f32(i); let f = 2.1 + k * 1.3; let s = k * 31.7;
      let r = abs(vn(vec2f(az * f + s, s)) - .5) * -1.5 + .75 + (fbm(vec2f(az * f * 4. + s, 2.)) - .5) * .5;
      let top = mix(.2, -.13, k / 3.) * r * select(1., 1.6, k == 3.) + .035 - k * .045;
      let inside = smoothstep(0., .0022, top - e);
      let depth = (top - e);
      var rc = mix(g.hor.rgb, g.top.rgb * .45 + g.fog.rgb * .12, .28 + k * .15);
      let snow = smoothstep(.45, .6, vn(vec2f(az * 60. + e * 25., e * 90.)) + (.05 - depth) * 5.) * select(0., 1., i < 2) * smoothstep(.02, .08, e);
      rc = mix(rc, g.hor.rgb * .6 + g.sunC.rgb * .14, snow * .75);
      rc = mix(rc, g.fog.rgb, smoothstep(.0, .19, depth) * .85);
      c = mix(c, rc, inside);
    }
  }
  c = mix(c, g.fog.rgb + g.sunC.rgb * pow(sd, 5.) * .07, smoothstep(.0, -.2, e) * .9);
  return c;
}
fn fogged(c: vec3f, w: vec3f) -> vec3f {
  let v = w - g.eye.xyz; let l = length(v); let d = v / l;
  let sd = max(dot(d, g.sun.xyz), 0.);
  let low = exp(-max(w.y - g.misc.w + 26., 0.) * .035) * .5;
  let f = 1. - exp(-pow(l * g.sun.w * (1. + low), 1.45));
  return mix(c, g.fog.rgb + g.sunC.rgb * pow(sd, 5.) * .1, clamp(f, 0., 1.));
}
`
const LIT = COMMON + /* wgsl */`
@group(0) @binding(1) var sm: texture_depth_2d;
@group(0) @binding(2) var ss: sampler_comparison;
fn shadow(w: vec3f, n: vec3f) -> f32 {
  let p = g.lvp * vec4f(w + n * .07, 1.); let uv = p.xy * vec2f(.5, -.5) + .5;
  let e = max(abs(p.x), abs(p.y)); if (e > .99 || p.z > 1.) { return 1.; }
  var s = 0.; let r = 1. / 2048.; let a = h21(fract(w.xz * 7.3)) * 6.28; let ro = mat2x2f(cos(a), sin(a), -sin(a), cos(a));
  for (var i = 0; i < 8; i++) { let t = f32(i) * 2.4; let o = ro * vec2f(cos(t), sin(t)) * sqrt((f32(i) + .5) / 8.) * 1.9; s += textureSampleCompareLevel(sm, ss, uv + o * r, p.z - .0009); }
  return mix(s / 8., 1., smoothstep(.85, .99, e));
}
fn light(al: vec3f, n: vec3f, w: vec3f, thin: f32, gloss: f32) -> vec3f {
  let v = normalize(g.eye.xyz - w); let l = g.sun.xyz; let sh = shadow(w, n);
  let nl = dot(n, l); let wrap = max(nl, 0.) + thin * .35 * max(-nl * .8 + .2, 0.);
  let back = thin * pow(max(dot(-v, l), 0.), 4.) * .7;
  let hemi = mix(al * .35 + g.fog.rgb * .12, g.amb.rgb, n.y * .5 + .5);
  let bounce = g.sunC.rgb * .045;
  var c = al * (g.sunC.rgb * (wrap + back) * sh * .62 + hemi * .82 + bounce);
  let hv = normalize(l + v); c += g.sunC.rgb * sh * gloss * pow(max(dot(n, hv), 0.), mix(12., 90., gloss)) * step(0., nl);
  c += al * g.hor.rgb * pow(1. - max(dot(n, v), 0.), 3.) * .35;
  return c;
}
`
export const TERRAIN = LIT + /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec4f }
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f) -> V { return V(g.vp * vec4f(p, 1.), p, n, c); }
@vertex fn vsS(@location(0) p: vec3f) -> @builtin(position) vec4f { return g.lvp * vec4f(p, 1.); }
@fragment fn fs(i: V) -> @location(0) vec4f {
  let w = i.w; let dist = length(w - g.eye.xyz); let m = i.c.a; var n = normalize(i.n);
  if (m > 3.) {
    let t = g.eye.w; let q = w.xz; let far = clamp(30. / dist, .05, 1.);
    let a = vn(q * .9 + t * vec2f(.5, .8)) - vn(q * .9 + vec2f(.15, 0.) + t * vec2f(.5, .8)); let b = vn(q * 2.3 - t * .7) - vn(q * 2.3 + vec2f(0., .15) - t * .7);
    n = normalize(vec3f(a * far * 1.1, 1., b * far * 1.1));
    let d = normalize(w - g.eye.xyz); var r = reflect(d, n); r.y = abs(r.y) + .02;
    let fr = .06 + .9 * pow(1. - max(dot(-d, n), 0.), 3.);
    var c = mix(g.top.rgb * .16, sky(normalize(r), true), fr); c += g.sunC.rgb * pow(max(dot(normalize(r), g.sun.xyz), 0.), 240.) * 2.5;
    return vec4f(fogged(c, w), 1.);
  }
  var c = i.c.rgb; let near = 1. - smoothstep(18., 75., dist);
  let wood = smoothstep(1.3, 1.7, m) * step(m, 3.); let trail = clamp(m, 0., 1.) * (1. - wood);
  let e = .06; let f0 = fbm(w.xz * 3.1); let fx = fbm((w.xz + vec2f(e, 0.)) * 3.1); let fz = fbm((w.xz + vec2f(0., e)) * 3.1);
  n = normalize(n + vec3f(f0 - fx, 0., f0 - fz) * (1.4 + trail * 1.6) * near * (1. - wood));
  c *= mix(1., .62 + f0 * .8, .85 * (1. - wood));
  c *= .82 + .36 * fbm(w.xz * .23);
  // Kieselsteine auf dem Trail
  let pc = floor(w.xz * 5.5); let ph = h21(pc); let pd = length(fract(w.xz * 5.5) - .5 - (vec2f(h21(pc + 3.), h21(pc + 9.)) - .5) * .5);
  c = mix(c, mix(i.c.rgb, vec3f(.3), .45) * (.55 + h21(pc + 5.) * .8), smoothstep(.2, .14, pd / (.35 + h21(pc + 7.) * .8)) * step(.86, ph) * trail * near * .85);
  if (wood > 0.) {
    let pl = w.z * 3.4; let id = floor(pl); let gap = smoothstep(.0, .07, fract(pl)) * smoothstep(1., .93, fract(pl));
    c = mix(c, c * (.62 + h21(vec2f(id, 3.)) * .6) * (.85 + .3 * vn(vec2f(w.x * 3., pl * 9.))) * mix(.25, 1., gap), wood);
  }
  let snow = smoothstep(.48, .66, min(i.c.r, i.c.b)) * (1. - trail);
  var o = light(c, n, w, snow * .3, snow * .12);
  o += g.sunC.rgb * snow * near * step(.985, h21(floor(w.xz * 34.))) * .25;
  return vec4f(fogged(o, w), 1.);
}`
export const INST = LIT + /* wgsl */`
struct A { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) m: vec2f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f, @location(6) col: vec4f }
struct V { @builtin(position) p: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) @interpolate(flat) k: vec2f }
fn place(v: A) -> vec3f {
  var w = vec3f(dot(v.a, vec4f(v.p, 1.)), dot(v.b, vec4f(v.p, 1.)), dot(v.c, vec4f(v.p, 1.)));
  if (v.col.a < 1.5) { let t = g.eye.w; let s = v.col.a * v.p.y * v.p.y; let q = w.xz * .23; let gust = .6 + .6 * sin(t * .7 + q.x + q.y);
    w.x += s * gust * (sin(t * 2.1 + q.x * 3. + w.y) * .11 + .07); w.z += s * gust * sin(t * 2.7 + q.y * 3.) * .07; }
  return w;
}
@vertex fn vsS(v: A) -> @builtin(position) vec4f { return g.lvp * vec4f(place(v), 1.); }
@vertex fn vs(v: A) -> V {
  let w = place(v);
  let x = vec3f(v.a.x, v.b.x, v.c.x); let y = vec3f(v.a.y, v.b.y, v.c.y); let z = vec3f(v.a.z, v.b.z, v.c.z);
  let n = normalize(cross(y, z) * v.n.x + cross(z, x) * v.n.y + cross(x, y) * v.n.z);
  var c = v.col.rgb;
  if (v.m.x == 1.) { c = vec3f(.13, .075, .05); } if (v.m.x == 2.) { c = vec3f(.018, .018, .022); } if (v.m.x == 3.) { c = vec3f(.12, .25, .06); }
  return V(g.vp * vec4f(w, 1.), w, n, c * v.m.y, vec2f(v.col.a, v.m.x));
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  if (i.k.x >= 2. && i.k.x < 9.) { return vec4f(fogged(i.c * i.k.x, i.w), 1.); }
  let thin = select(0., .8, i.k.x > .2 && i.k.y != 1.);
  // k.x: 10 matt, 11 lackiert, 12 Metall
  let gloss = select(0., select(.08, select(.35, .9, i.k.x > 11.5), i.k.x > 10.5), i.k.x > 9.);
  return vec4f(fogged(light(i.c, normalize(i.n), i.w, thin, gloss), i.w), 1.);
}`
export const SKY = COMMON + /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) d: vec3f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2. - 1.; return V(vec4f(q, 1., 1.), g.fwd.xyz + g.right.xyz * q.x * g.right.w + g.up.xyz * q.y * g.up.w); }
@fragment fn fs(i: V) -> @location(0) vec4f { return vec4f(sky(normalize(i.d), true), 1.); }`
export const FX = COMMON + /* wgsl */`
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) c: vec4f, @location(2) w: vec3f }
@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) p: vec4f, @location(1) c: vec4f) -> V {
  let q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[i];
  let w = p.xyz + (g.right.xyz * q.x + g.up.xyz * q.y) * p.w; return V(g.vp * vec4f(w, 1.), q, c, w);
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let r = length(i.uv); let a = smoothstep(1., .1, r) * i.c.a * (.6 + .5 * vn(i.uv * 2.2 + i.w.xz)); if (a < .004) { discard; }
  return vec4f(fogged(i.c.rgb * (g.sunC.rgb * .4 + g.amb.rgb * .6), i.w), a);
}`
export const POST = COMMON + /* wgsl */`
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var blo: texture_2d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q * 2. - 1., 0., 1.), vec2f(q.x, 1. - q.y)); }
@fragment fn down(i: V) -> @location(0) vec4f {
  let px = 1. / vec2f(textureDimensions(src)); var c = vec3f(0.);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { c += min(textureSampleLevel(src, smp, i.uv + vec2f(f32(x), f32(y)) * px * 2.5, 0.).rgb, vec3f(9.)); } }
  c /= 9.; let l = max(c.r, max(c.g, c.b)); return vec4f(c * smoothstep(.85, 2.2, l), 1.);
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let ctr = vec2f(.5, .46); let v = i.uv - ctr; let r = dot(v, v); var c = vec3f(0.); let amt = g.misc.x * smoothstep(.05, .42, r) * .075; let j = h21(i.p.xy) ;
  for (var k = 0; k < 7; k++) { let t = (f32(k) + j) / 7.; c += textureSampleLevel(src, smp, i.uv - v * t * amt, 0.).rgb; }
  c /= 7.; var b = vec3f(0.); let asp = f32(textureDimensions(src).x) / f32(textureDimensions(src).y);
  for (var k = 0; k < 18; k++) { let a = f32(k) * 2.4 + j * .5; let q = sqrt(f32(k) + .5) * .0105; b += textureSampleLevel(blo, smp, i.uv + vec2f(cos(a), sin(a) * asp) * q, 0.).rgb / (1. + f32(k) * .12); }
  c += b * .05; c *= 1. - r * .42;
  c = c * 1.02; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  c = pow(clamp(c, vec3f(0.), vec3f(1.)), vec3f(1. / 2.2)); let l = dot(c, vec3f(.3, .59, .11));
  c = mix(vec3f(l), c, 1.13); c = mix(c, c * c * (3. - 2. * c), .28);
  c += (h21(i.p.xy + g.eye.w) - .5) / 160.; return vec4f(c, 1.);
}`
