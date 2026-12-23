import { V3, add, cross, mul, noise, norm, rng, sub } from './math.ts'
/** Eckpunkt: Ort, Normale, Material (0 Instanzfarbe, 1 Rinde), Verschattung. */
export const STRIDE = 8
class Mesh {
  v: number[] = []
  p(p: V3, n: V3, m = 0, ao = 1) { this.v.push(...p, ...n, m, ao) }
  tri(a: V3, b: V3, c: V3, m = 0, ao: [number, number, number] = [1, 1, 1], ref?: V3) {
    let n = norm(cross(sub(b, a), sub(c, a)))
    if (ref && n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < 0) n = mul(n, -1)
    this.p(a, n, m, ao[0]); this.p(b, n, m, ao[1]); this.p(c, n, m, ao[2])
  }
  /** Drehkörper um y aus Punkten [Radius, Höhe]. */
  lathe(pr: number[][], seg: number, m = 0, flat = false) {
    for (let i = 0; i + 1 < pr.length; i++) for (let s = 0; s < seg; s++) {
      const [r0, y0] = pr[i], [r1, y1] = pr[i + 1], P = (r: number, y: number, k: number): V3 => { const a = k / seg * 6.28318; return [Math.cos(a) * r, y, Math.sin(a) * r] }
      const N = (k: number): V3 => { const a = k / seg * 6.28318; return norm([Math.cos(a) * (y1 - y0), r0 - r1, Math.sin(a) * (y1 - y0)]) }
      const q: [V3, V3][] = [[P(r0, y0, s), N(s)], [P(r1, y1, s), N(s)], [P(r1, y1, s + 1), N(s + 1)], [P(r0, y0, s + 1), N(s + 1)]]
      for (const k of [0, 1, 2, 0, 2, 3]) this.p(q[k][0], flat ? N(s + .5) : q[k][1], m)
    }
    return this
  }
  ball(c: V3, r: V3, seg: number, rough = 0, m = 0, flat = false, aoLow = 1) {
    const P = (i: number, j: number): V3 => {
      const a = i / seg * Math.PI, b = (j % (seg * 2)) / seg * Math.PI, d: V3 = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]
      const k = 1 + rough * noise(d[0] * 2.3 + c[0] * 7 + 40 + d[1], d[2] * 2.3 + c[1] * 5 + 40)
      return [c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k, c[2] + d[2] * r[2] * k]
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < seg * 2; j++) {
      const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
      for (const t of [[0, 1, 2], [0, 2, 3]]) {
        const [a, b, e] = t.map(k => q[k]); if (Math.hypot(...cross(sub(b, a), sub(e, a))) < 1e-7) continue
        const mid = sub(mul(add(add(a, b), e), 1 / 3), c), ao = (p: V3) => aoLow + (1 - aoLow) * ((p[1] - c[1]) / r[1] * .5 + .5)
        if (flat) this.tri(a, b, e, m, [ao(a), ao(b), ao(e)], mid)
        else for (const p of [a, b, e]) { const o = sub(p, c); this.p(p, norm([o[0] / r[0] ** 2, o[1] / r[1] ** 2, o[2] / r[2] ** 2]), m, ao(p)) }
      }
    }
    return this
  }
  /** Nadelbaum: Kränze hängender Äste mit gezackter Silhouette. */
  conifer(tiers: number, w: number, base: number, arms: number, droop: number, seed: number) {
    const R = rng(seed); this.lathe([[.035, 0], [.022, .5], [.004, .96]], 6, 1)
    for (let t = 0; t < tiers; t++) {
      const f = t / tiers, y = base + (1 - base) * f, r = w * Math.pow(1 - f, .85) * (.85 + R() * .3), h = (1 - base) / tiers * 1.9, rot = R() * 6
      for (let i = 0; i < arms; i++) {
        const a0 = rot + (i - .5) / arms * 6.283, a1 = rot + i / arms * 6.283, a2 = rot + (i + .5) / arms * 6.283, k = .8 + R() * .4
        const top: V3 = [0, Math.min(1.02, y + h), 0], tip: V3 = [Math.cos(a1) * r * k, y - droop * k, Math.sin(a1) * r * k]
        const l: V3 = [Math.cos(a0) * r * .5, y + h * .22, Math.sin(a0) * r * .5], q: V3 = [Math.cos(a2) * r * .5, y + h * .22, Math.sin(a2) * r * .5]
        const out: V3 = [Math.cos(a1), .6, Math.sin(a1)]
        this.tri(top, l, tip, 0, [.55, .5, 1.15], out); this.tri(top, tip, q, 0, [.55, 1.15, .5], out)
      }
    }
    return this
  }
}
export const MESHES = ['cyl', 'taper', 'ball', 'box', 'wheel', 'spruce', 'larch', 'leaf', 'bush', 'rock', 'grass', 'flower', 'bell', 'visor'] as const
export type MeshName = typeof MESHES[number]
export function buildMeshes() {
  const o = {} as Record<MeshName, Mesh>
  o.cyl = new Mesh().lathe([[0, 0], [1, 0], [1, 1], [0, 1]], 10)
  o.taper = new Mesh().lathe([[0, 0], [1, 0], [.95, .3], [.62, 1], [0, 1]], 12)
  o.ball = new Mesh().ball([0, 0, 0], [1, 1, 1], 10)
  const box = o.box = new Mesh()
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const n: V3 = [0, 0, 0]; n[a] = s; const u: V3 = [0, 0, 0], v: V3 = [0, 0, 0]; u[(a + 1) % 3] = .5; v[(a + 2) % 3] = .5
    const c = mul(n, .5), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(c, add(mul(u, i), mul(v, j))))
    for (const k of [0, 1, 2, 0, 2, 3]) box.p(q[k], n)
  }
  // Rad um die x-Achse: Reifen, Felge, Speichen
  const wh = o.wheel = new Mesh()
  const ring = (R: number, r: number, m: number, sw: number) => {
    const S = 28, T = 8, P = (i: number, j: number): [V3, V3] => { const a = i / S * 6.28318, b = j / T * 6.28318, n: V3 = [Math.sin(b), Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a)]; return [[n[0] * r * sw, Math.cos(a) * R + n[1] * r, Math.sin(a) * R + n[2] * r], n] }
    for (let i = 0; i < S; i++) for (let j = 0; j < T; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) wh.p(...P(i + a, j + b), m, m === 2 && i % 2 ? .7 : 1)
  }
  ring(.93, .075, 2, 1); ring(.82, .035, 0, 1.2)
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, s = i % 2 ? .06 : -.06, d: V3 = [0, Math.cos(a), Math.sin(a)], t: V3 = [0, -d[2] * .012, d[1] * .012]; wh.tri(add([s, 0, 0], t), add([s, 0, 0], mul(t, -1)), mul(d, .82)) }
  wh.ball([0, 0, 0], [.13, .08, .08], 5)
  o.spruce = new Mesh().conifer(8, .24, .1, 9, .035, 3)
  o.larch = new Mesh().conifer(9, .19, .22, 7, .012, 8)
  o.leaf = new Mesh().lathe([[.035, 0], [.02, .5]], 6, 1).ball([0, .66, 0], [.27, .3, .27], 6, .3, 0, true, .45).ball([.17, .52, .06], [.18, .16, .18], 5, .3, 0, true, .45).ball([-.14, .5, -.1], [.19, .17, .19], 5, .3, 0, true, .45)
  o.bush = new Mesh().ball([0, .3, 0], [.6, .42, .6], 5, .5, 0, true, .4).ball([.45, .2, .2], [.4, .3, .4], 4, .5, 0, true, .4)
  o.rock = new Mesh().ball([0, .2, 0], [1, .7, .85], 5, .55, 0, true, .55)
  const gr = o.grass = new Mesh(), R = rng(5)
  for (let i = 0; i < 9; i++) { const a = R() * 6.28, r = R() * .35, x = Math.cos(a) * r, z = Math.sin(a) * r, w = .022 + R() * .02, h = .6 + R() * .5, b = R() * 6.28, dx = Math.cos(b), dz = Math.sin(b); const q: [V3, number][] = [[[x - dz * w, 0, z + dx * w], .45], [[x + dz * w, 0, z - dx * w], .45], [[x + dx * .25, h, z + dz * .25], 1.25]]; for (const [p, ao] of q) gr.p(p, [0, 1, 0], 0, ao) }
  const fl = o.flower = new Mesh(); fl.tri([-.02, 0, 0], [.02, 0, 0], [0, 1, 0], 3)
  for (let i = 0; i < 5; i++) { const a = i * 1.2566, b = a + .9; fl.tri([0, 1, 0], [Math.cos(a) * .28, 1.1, Math.sin(a) * .28], [Math.cos(b) * .28, 1.1, Math.sin(b) * .28], 0, [.6, 1.2, 1.2], [0, 1, 0]) }
  o.bell = new Mesh().lathe([[0, 1], [.35, .97], [.5, .8], [.58, .4], [.72, .08], [.8, 0], [.66, .03], [.4, .7]], 16).ball([0, .02, 0], [.14, .16, .14], 5).lathe([[.12, .97], [.14, 1.15], [0, 1.2]], 8)
  o.visor = new Mesh(); { const N = 8; for (let i = 0; i < N; i++) { const P = (k: number, r: number, y: number): V3 => { const a = (k / N - .5) * 2.0; return [Math.sin(a) * r, y, Math.cos(a) * r] }; for (const dy of [0, .1]) { const q = [P(i, 1, dy), P(i, 1.7, dy * .4 + .1), P(i + 1, 1.7, dy * .4 + .1), P(i + 1, 1, dy)]; o.visor.tri(q[0], q[1], q[2], 0, [1, 1, 1], [0, dy ? 1 : -1, 0]); o.visor.tri(q[0], q[2], q[3], 0, [1, 1, 1], [0, dy ? 1 : -1, 0]) } } }
  const range = {} as Record<MeshName, [number, number]>; const all: number[] = []
  for (const k of MESHES) { range[k] = [all.length / STRIDE, o[k].v.length / STRIDE]; for (const x of o[k].v) all.push(x) }
  return { data: new Float32Array(all), range }
}
