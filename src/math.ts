export type V3 = [number, number, number]
export type Q = [number, number, number, number]
/** Affine Matrix, drei Zeilen zu je vier Zahlen. */
export type M34 = number[]

export const clamp = (x: number, a = 0, b = 1) => x < a ? a : x > b ? b : x
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const damp = (a: number, b: number, k: number, dt: number) => mix(a, b, 1 - Math.exp(-k * dt))
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
export const mad = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1))
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
/** Hex-Farbe nach linearem RGB. */
export const hex = (h: string): V3 => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)) as V3

export const qmul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
export const qaxis = (a: V3, t: number): Q => { const s = Math.sin(t / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)] }
export const qnorm = (q: Q): Q => { const l = Math.hypot(...q) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l] }
export function qmix(a: Q, b: Q, t: number): Q {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
  return qnorm([0, 1, 2, 3].map(i => mix(a[i], b[i] * s, t)) as Q)
}
export function qrot(q: Q, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]], t = mul(cross(u, v), 2)
  return add(add(v, mul(t, q[3])), cross(u, t))
}
/** Drehung aus Hoch- und Vorwärtsrichtung (lokal: y hoch, z vorn, x links). */
export function qlook(up: V3, fwd: V3): Q {
  const y = norm(up), x = norm(cross(y, fwd)), z = cross(x, y)
  const t = x[0] + y[1] + z[2]
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return qnorm([(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]) }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return qnorm([s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]) }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return qnorm([(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]) }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return qnorm([(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s])
}
export const cols = (x: V3, y: V3, z: V3, p: V3): M34 => [x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2]]
export const trs = (p: V3, q: Q, s: V3 = [1, 1, 1]): M34 => cols(mul(qrot(q, [1, 0, 0]), s[0]), mul(qrot(q, [0, 1, 0]), s[1]), mul(qrot(q, [0, 0, 1]), s[2]), p)

/** Spaltenweise 4x4 für WebGPU (Tiefe 0..1). */
export function mat4mul(a: number[], b: number[]) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o as number[]
}
export function view(eye: V3, f: V3, up: V3): number[] {
  const r = norm(cross(f, up)), u = cross(r, f)
  return [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]
}
export const persp = (tanY: number, asp: number, n: number, f: number) => [1 / (tanY * asp), 0, 0, 0, 0, 1 / tanY, 0, 0, 0, 0, f / (n - f), -1, 0, 0, n * f / (n - f), 0]
export const ortho = (s: number, n: number, f: number) => [1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, 1 / (n - f), 0, 0, 0, n / (n - f), 1]

export function rng(seed: number) {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const h2 = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
/** Wertrauschen, -1..1. */
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
  const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10)
  return mix(mix(h2(i, j), h2(i + 1, j), u), mix(h2(i, j + 1), h2(i + 1, j + 1), u), v) * 2 - 1
}
