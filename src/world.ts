import { BIOMES, Course, FINISH, LENGTH, SECTION, SECTIONS, biomeAt } from './course.ts'
import { M34, V3, cols, hex, mix, mix3, noise, norm, qaxis, rng, smooth, trs } from './math.ts'
import { MESHES, MeshName } from './meshes.ts'

export const CHUNK = 32
const STEP = .5, ROWS = CHUNK / STEP + 1
const XS: number[] = [0]
{ let x = 0, s = .42; while (x < 330) { x += s; if (x > 7) s *= 1.16; XS.push(x) } const neg = XS.slice(1).reverse().map(v => -v); XS.unshift(...neg) }
export const COLS = XS.length
export const VSTRIDE = 10
export function chunkIndices() {
  const o: number[] = []
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) { const a = r * COLS + c; o.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1) }
  return new Uint32Array(o)
}
export class Batch {
  lists = Object.fromEntries(MESHES.map(m => [m, []])) as unknown as Record<MeshName, number[]>
  /** a: 0..1 Windbewegung, ab 2 selbstleuchtend. */
  put(m: MeshName, t: M34, c: V3, a = 0) { this.lists[m].push(...t, c[0], c[1], c[2], a) }
  clear() { for (const m of MESHES) this.lists[m].length = 0 }
  pack() {
    const ranges: [MeshName, number, number][] = []; const all: number[] = []
    for (const m of MESHES) { const l = this.lists[m]; if (l.length) { ranges.push([m, all.length / 16, l.length / 16]); for (const v of l) all.push(v) } }
    return { data: new Float32Array(all), ranges }
  }
}
export interface Solid { x: number; z: number; r: number; top: number; seen?: boolean }
export interface ChunkData { i: number; verts: Float32Array; inst: Batch; solids: Solid[] }

const C = { spruce: [hex('#2f5a3a'), hex('#3f6d3c')], larch: [hex('#e09a22'), hex('#c96f1c'), hex('#e8b93a')], leaf: [hex('#4d7a3a'), hex('#7d8f36'), hex('#b8632c')], wood: hex('#8a5a34'), pale: hex('#c79a63'), roof: hex('#4d3a34'), red: hex('#d8342c'), white: hex('#f4efe4'), yellow: hex('#ffc400'), lamp: hex('#ffb347'), blue: hex('#1f8fa8') }
const FL = ['#f4f0ff', '#ffd23a', '#e8558a', '#6d6be0'].map(hex)

export function buildChunk(co: Course, i: number): ChunkData {
  const z0 = i * CHUNK, verts = new Float32Array(ROWS * COLS * VSTRIDE); let k = 0
  for (let r = 0; r < ROWS; r++) {
    const z = z0 + r * STEP, c = co.samp(co.cx, z), w = co.samp(co.hw, z), bio = biomeAt(z)
    for (let q = 0; q < COLS; q++) {
      const d = XS[q], x = c + d, y = co.height(x, z), n = co.normal(x, z, Math.abs(d) > 20 ? 1.2 : .35), a = Math.abs(d) - w
      let mat = 0, col: V3
      if (co.water(x, z)) { mat = 4; col = [.02, .06, .1] }
      else if (co.onWood(d, z)) { mat = 2; col = C.pale }
      else {
        const t = smooth(-.3, .3, noise(x * .05, z * .05) + noise(x * .3, z * .3) * .4)
        col = mix3(bio.a, bio.b, t)
        const steep = smooth(.86, .68, n[1] + noise(x * .25, z * .25) * .07); col = mix3(col, bio.rock, steep)
        const e = noise(x * .7, z * .7) * .7, tr = 1 - smooth(-.5, .7, a + e)
        col = mix3(col, bio.trail, tr); mat = tr
        if (z > FINISH - 1) col = mix3(col, hex('#cbb48c'), .7)
      }
      verts.set([x, y, z, n[0], n[1], n[2], col[0], col[1], col[2], mat], k); k += VSTRIDE
    }
  }
  const inst = new Batch(), solids: Solid[] = [], R = rng(co.seed * 31 + i * 977 + 7)
  const sec = Math.min(SECTIONS - 1, Math.floor((z0 + 16) / SECTION))
  const spot = (min: number, max: number, pw = 1.6) => { const z = z0 + R() * CHUNK, w = co.samp(co.hw, z), d = (w + min + Math.pow(R(), pw) * max) * (R() < .5 ? -1 : 1), x = co.samp(co.cx, z) + d; return { x, z, d, y: co.height(x, z) } }
  const up = (p: { x: number; y: number; z: number }, s: V3, dy = 0) => trs([p.x, p.y + dy, p.z], qaxis([0, 1, 0], R() * 6.28), s)
  const vary = (c: V3, v = .25): V3 => { const f = 1 - v / 2 + R() * v; return [c[0] * f, c[1] * f, c[2] * (f + (R() - .5) * v * .4)] }
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)]
  const wet = (p: { x: number; z: number }) => p.z > FINISH - 6
  const trees = [16, 20, 88, 34, 60][sec]
  for (let t = 0; t < trees; t++) {
    const p = spot(3.2, sec === 2 ? 95 : 120, 1.35); if (wet(p)) continue
    let m: MeshName = 'spruce', c = pick(C.spruce), h = 7 + R() * 9
    if (sec === 0) { h = 2 + R() * 3.5; c = mix3(c, [.8, .85, .95], .35) }
    if (sec === 2 && R() < .8) { m = 'larch'; c = pick(C.larch); h += 3 }
    if ((sec === 3 && R() < .75) || (sec === 4 && R() < .5)) { m = 'leaf'; c = pick(C.leaf); h = 5 + R() * 5 }
    inst.put(m, up(p, [h * (.9 + R() * .3), h, h * (.9 + R() * .3)], -.2), vary(c), .5)
    if (Math.abs(p.d) < 45) solids.push({ x: p.x, z: p.z, r: .22 + h * .02, top: p.y + h * .8 })
  }
  for (let t = 0; t < [34, 9, 7, 24, 7][sec]; t++) {
    const p = spot(1.6, 70, 1.8), s = .3 + R() * R() * 2.4; if (wet(p)) continue
    inst.put('rock', up(p, [s, s * (.7 + R() * .7), s], -.15 * s), vary(mix3(BIOMES[sec].rock, [.5, .5, .5], .15)))
    if (s > .7) solids.push({ x: p.x, z: p.z, r: s * .75, top: p.y + s * .7 })
  }
  for (let t = 0; t < [0, 12, 34, 110, 40][sec]; t++) { const p = spot(.8, 45, 1.7), s = .5 + R() * .9; if (!wet(p)) inst.put('bush', up(p, [s, s, s], -.05), vary(sec === 3 ? pick([hex('#a8487e'), hex('#8a3f78'), hex('#7d7a3e')]) : sec === 2 ? hex('#a0692a') : hex('#4f7a34'), .4), .3) }
  const bio = BIOMES[sec]
  for (let t = 0; t < [90, 1900, 1300, 1300, 1700][sec]; t++) {
    const p = spot(-.1, 24, 1.5), s = .3 + R() * .5; if (wet(p) || co.normal(p.x, p.z)[1] < .8) continue
    const c = sec === 0 ? hex('#a08c62') : mix3(mix3(bio.a, bio.b, R()), [.5, .55, .12], .22)
    inst.put('grass', up(p, [1, s, 1], -.02), vary(c, .4), 1)
  }
  if (sec === 1 || sec === 4) for (let t = 0; t < 170; t++) { const p = spot(.2, 26, 1.4), s = .3 + R() * .35; if (!wet(p)) inst.put('flower', up(p, [s, s, s]), pick(FL), 1) }
  // Markierungsstangen am Wegrand (im Tal mit Laternen)
  for (let z = Math.ceil(z0 / 16) * 16; z < z0 + CHUNK; z += 16) {
    if (z > FINISH - 16) break
    const s = (z / 16) % 2 ? 1 : -1, x = co.samp(co.cx, z) + s * (co.samp(co.hw, z) + 1.1), y = co.height(x, z), q = qaxis([0, 0, 1], (R() - .5) * .16)
    inst.put('cyl', trs([x, y - .1, z], q, [.05, 1.5, .05]), C.wood)
    inst.put('cyl', trs([x, y + 1.05, z], q, [.058, .12, .058]), C.white); inst.put('cyl', trs([x, y + 1.17, z], q, [.058, .12, .058]), C.red); inst.put('cyl', trs([x, y + 1.29, z], q, [.058, .12, .058]), C.white)
    if (sec === 4) inst.put('ball', trs([x, y + 1.62, z], q, [.16, .2, .16]), C.lamp, 5)
  }
  for (const j of co.jumps) if (j.z >= z0 && j.z < z0 + CHUNK) for (const s of [-1, 1]) {
    // Fahnen an der Absprungkante, Bretterwangen an Holzschanzen
    const x = co.samp(co.cx, j.z) + s * (j.hw + .55), y = co.samp(co.py, j.z)
    inst.put('cyl', trs([x, y - .3, j.z], [0, 0, 0, 1], [.04, j.h + 2.6, .04]), C.white)
    for (let f = 0; f < 4; f++) inst.put('box', trs([x + (f + .5) * .22 * s, y + j.h + 2.05 + Math.sin(f) * .03, j.z], qaxis([0, 1, 0], .25 * Math.sin(f * 1.4)), [.23, .5, .02]), f % 2 ? C.white : C.red)
    if (j.wood) for (let q = 0; q < 6; q++) { const zz = j.z - (q + .02) * j.run / 6, h = j.h * Math.pow(1 - q / 6, j.pow); inst.put('box', trs([x - s * .3, y + (zz < j.z ? .17 * (j.z - zz) : 0) + h / 2 - .4, zz], [0, 0, 0, 1], [.14, h + .8, .14]), C.wood) }
  }
  for (let s = 1; s < SECTIONS; s++) { const gz = s * SECTION; if (gz >= z0 && gz < z0 + CHUNK) gate(co, inst, solids, gz) }
  if (i === 0) hut(co, inst, solids, 8, -13)
  return { i, verts, inst, solids }
}
function gate(co: Course, inst: Batch, solids: Solid[], z: number) {
  const c = co.samp(co.cx, z), I: [number, number, number, number] = [0, 0, 0, 1]
  for (const s of [-1, 1]) { // s = 1: links (x zeigt nach links)
    const col = s > 0 ? C.red : C.blue, x = c + s * 3.5
    for (const e of [-3.1, 3.1]) {
      const px = x + e, y = co.height(px, z); inst.put('box', trs([px, y + 2.1, z], I, [.28, 4.6, .28]), C.wood); solids.push({ x: px, z, r: .18, top: y + 4.4 })
      inst.put('box', trs([px, y + 4.5, z], I, [.42, .18, .42]), C.roof)
    }
    const y = co.height(x, z)
    inst.put('box', trs([x, y + 4.15, z], I, [6.4, .24, .24]), C.wood)
    for (let k = 0; k < 9; k++) inst.put('box', trs([x + (k - 4) * .66, y + 3.55 + Math.abs(k - 4) * .06, z], qaxis([1, 0, 0], .12), [.6, .95 - Math.abs(k - 4) * .06, .05]), k % 2 ? C.white : col)
  }
  hut(co, inst, solids, z + 7, 17)
}
function hut(co: Course, inst: Batch, solids: Solid[], z: number, d: number) {
  const x = co.samp(co.cx, z) + d, y = co.height(x, z) + .3, I: [number, number, number, number] = [0, 0, 0, 1]
  inst.put('box', trs([x, y - .8, z], I, [7.4, 2.4, 6.2]), hex('#9a958c'))
  for (let k = 0; k < 7; k++) inst.put('box', trs([x, y + .6 + k * .36, z], I, [7.1 + (k % 2) * .16, .33, 5.9 + (k % 2) * .16]), k % 2 ? C.wood : [C.wood[0] * .75, C.wood[1] * .75, C.wood[2] * .75])
  for (let k = 0; k < 5; k++) inst.put('box', trs([x, y + 3.1 + k * .36, z], I, [7, .36, 5.6 - k * 1.1]), C.wood)
  for (const s of [-1, 1]) inst.put('box', trs([x, y + 3.95, z + s * 1.75], qaxis([1, 0, 0], s * .58), [8.6, .2, 4.7]), C.roof)
  inst.put('box', trs([x + 2, y + 4.7, z + .9], I, [.7, 1.7, .7]), hex('#9a958c'))
  const sx = -Math.sign(d) * 3.62
  for (const k of [-1.7, 1.7]) { inst.put('box', trs([x + sx, y + 1.7, z + k], I, [.1, .9, .9]), C.lamp, 3); for (const e of [-.62, .62]) inst.put('box', trs([x + sx, y + 1.7, z + k + e], I, [.14, .95, .3]), C.red) }
  inst.put('box', trs([x + sx, y + 1.25, z], I, [.12, 1.9, 1]), C.roof)
  for (const k of [-1.7, 1.7]) { inst.put('box', trs([x + k, y + 1.7, z - 3.05], I, [.9, .9, .1]), C.lamp, 3); for (const e of [-.62, .62]) inst.put('box', trs([x + k + e, y + 1.7, z - 3.05], I, [.3, .95, .14]), C.red) }
  for (const a of [-2, 0, 2]) solids.push({ x: x + a, z, r: 3, top: y + 4 })
}
export const LAST_CHUNK = Math.floor((LENGTH - 8) / CHUNK) - 1
export { cols, norm, mix }
