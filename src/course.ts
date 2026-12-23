import { V3, clamp, cross, hex, mix, mix3, noise, norm, rng, smooth } from './math.ts'

export const SECTION = 560, SECTIONS = 5
export const FINISH = SECTION * SECTIONS
export const LENGTH = FINISH + 620

export interface Jump { z: number; run: number; h: number; gap: number; land: number; hw: number; pow: number; wood: boolean }
export interface Bell { p: V3; got: boolean }

export interface Biome {
  name: string; a: V3; b: V3; trail: V3; rock: V3
  top: V3; hor: V3; sun: V3; fog: V3; amb: V3; el: number; az: number; dens: number
}
const B = (name: string, a: string, b: string, trail: string, rock: string, top: string, hor: string, sun: string, sunI: number, fog: string, amb: string, ambI: number, el: number, az: number, dens: number): Biome =>
  ({ name, a: hex(a), b: hex(b), trail: hex(trail), rock: hex(rock), top: hex(top), hor: hex(hor), sun: hex(sun).map(x => x * sunI) as V3, fog: hex(fog), amb: hex(amb).map(x => x * ambI) as V3, el, az, dens })
export const BIOMES: Biome[] = [
  B('Gipfelgrat',   '#dfe6f0', '#bcc8da', '#8d7c74', '#6f6c74', '#4a7fc4', '#ffc9b0', '#ffc79a', 3.6, '#e8c3bd', '#9db6e6', .85, .3, .5, .0042),
  B('Hochalm',      '#76a03a', '#b4bd4c', '#b07f50', '#8d8b84', '#2f7fd0', '#cfe8f2', '#fff0d0', 3.7, '#bcd9e6', '#a9c8ee', .8, .72, -.6, .0034),
  B('Lärchenwald',  '#8a7430', '#c07a28', '#80553a', '#7c7468', '#3f86c4', '#ffe3ae', '#ffd896', 3.9, '#eed3a0', '#a9b7d0', .75, .5, .55, .005),
  B('Heidehang',    '#8f4a70', '#74713c', '#bd7a4c', '#a0644c', '#5d6fb0', '#ffb26b', '#ff9f55', 4.2, '#eba877', '#a99bd0', .8, .26, -.4, .0046),
  B('Seetal',       '#3c6748', '#5f8447', '#83694f', '#6b6a72', '#2c2f6b', '#ff7f6a', '#ff7750', 3.8, '#b0698a', '#8c86d8', .85, .13, .14, .0044),
]
export function biomeAt(z: number): Biome {
  const s = clamp(z / SECTION, 0, SECTIONS - .001), i = Math.floor(s), t = smooth(.86, 1.06, s - i), j = Math.min(i + 1, SECTIONS - 1)
  // Der Übergang läuft über die Grenze hinaus, daher den vorherigen Abschnitt mitnehmen.
  const p = i > 0 ? smooth(.86, 1.06, s - i + 1) : 1
  const a = BIOMES[i], q = p < 1 ? lerpB(BIOMES[i - 1], a, p) : a
  return t > 0 && j !== i ? lerpB(q, BIOMES[j], t) : q
}
function lerpB(a: Biome, b: Biome, t: number): Biome {
  const o: any = { name: t < .5 ? a.name : b.name }
  for (const k of ['a', 'b', 'trail', 'rock', 'top', 'hor', 'sun', 'fog', 'amb'] as const) o[k] = mix3(a[k], b[k], t)
  for (const k of ['el', 'az', 'dens'] as const) o[k] = mix(a[k], b[k], t)
  return o
}

/** Eine komplette Strecke. Alles wird als Funktion von z (talwärts) beschrieben. */
export class Course {
  cx = new Float32Array(LENGTH + 4); py = new Float32Array(LENGTH + 4)
  hw = new Float32Array(LENGTH + 4); bank = new Float32Array(LENGTH + 4); roll = new Float32Array(LENGTH + 4)
  jumps: Jump[] = []; bells: Bell[] = []; private near: Jump[][] = []
  lakeY = 0
  constructor(public seed: number) {
    const R = rng(seed), n = LENGTH + 4
    const m = new Float32Array(n), g = new Float32Array(n).fill(.2)
    let z = 34, slope = 0, dir = R() < .5 ? -1 : 1
    this.hw.fill(3.2)
    const straight = (len: number, to = slope * .25) => { const a = slope; for (let i = 0; i < len && z < n; i++, z++) m[z] = mix(a, to, smooth(0, len, i)); slope = to }
    for (let i = 0; i < 34; i++) g[i] = .1 + i * .003
    let last = ''
    while (z < FINISH - 95) {
      const sec = Math.floor(z / SECTION), hard = sec / (SECTIONS - 1), left = (sec + 1) * SECTION - z
      if (left < 85) { // Tor mit zwei Bögen: breit, gerade, ruhig
        const z0 = z; straight(left + 12, 0)
        for (let i = z0; i < z; i++) { this.hw[i] = 3.2 + 4.3 * smooth(z0 + 10, z0 + 40, i) * (1 - smooth(z - 14, z, i)); g[i] = .15 }
        last = 'gate'; continue
      }
      let kind = ['kurve', 'kurve', 'sprung', 'sprung', 'wellen', 'drop'][Math.floor(R() * 6)]
      if (kind === last && kind !== 'kurve') kind = 'kurve'
      last = kind
      const z0 = z
      if (kind === 'kurve') {
        const L = Math.round(mix(62, 46, hard) + R() * 26), amp = mix(.4, .72, hard) * (.75 + R() * .4)
        const a = slope, b = dir * amp; dir = -dir
        for (let i = 0; i < L; i++, z++) { m[z] = mix(a, b, smooth(0, L, i)); g[z] = mix(.19, .25, hard) }
        slope = b
        if (R() < .7) this.bellRow(z0 + L * .35, 4, 5, R() < .5 ? -1.2 : 1.2, 1.1)
      } else if (kind === 'sprung' || kind === 'drop') {
        straight(16, slope * .15)
        const drop = kind === 'drop'
        const j: Jump = drop
          ? { z: z + 10, run: 10, h: 1.1 + R() * .5, gap: 0, land: 16, hw: 2.7, pow: 1.15, wood: true }
          : { z: z + 8, run: 7.5, h: mix(1.9, 2.8, hard) + R() * .6, gap: mix(8, 13, hard) + R() * 3, land: 15, hw: 2.6, pow: 1.75, wood: R() < .4 }
        this.jumps.push(j)
        const L = Math.round((j.z - z) + j.gap + j.land + 16)
        for (let i = 0; i < L; i++, z++) { m[z] = slope; const q = z - j.z; g[z] = q < 0 ? .17 : drop ? mix(.5, .2, smooth(0, 22, q)) : mix(.24, .2, smooth(20, 40, q)) }
      } else {
        const N = 4, W = 9, s = slope
        for (let i = 0; i < N * W; i++, z++) { m[z] = s; this.roll[z] = Math.pow(Math.sin(i / W * Math.PI), 2) * mix(.55, .8, hard); g[z] = .2 }
        this.bellRow(z0 + W / 2, 4, W, 0, 1.5)
      }
    }
    // Finale: gerade auf die große Schanze am Seeufer zu
    straight(FINISH - z, 0); while (z < n) m[z++] = 0
    for (let i = FINISH - 70; i < FINISH; i++) g[i] = .24
    const sg = g.slice(), sm = m.slice()
    for (let i = 3; i < n - 3; i++) { let a = 0, b = 0; for (let k = -3; k <= 3; k++) { a += g[i + k]; b += m[i + k] } sg[i] = a / 7; sm[i] = b / 7 }
    let x = 0, y = 640
    for (let i = 0; i < n; i++) {
      this.cx[i] = x; this.py[i] = y
      x += sm[i]; if (i < FINISH) y -= sg[i]
      this.bank[i] = i > 1 && i < n - 2 ? clamp((sm[i + 1] - sm[i - 1]) * .5 * 16, -.42, .42) : 0
    }
    this.lakeY = this.py[FINISH] - 5.5
    this.jumps.push({ z: FINISH - 2, run: 13, h: 4.4, gap: 0, land: 6, hw: 3.4, pow: 1.8, wood: true })
    for (const j of this.jumps) {
      for (let i = Math.max(0, Math.floor(j.z - j.run) - 1); i < j.z + j.gap + j.land + 2; i++) (this.near[i] ??= []).push(j)
      // Glocken auf der Flugbahn
      const c = this.samp(this.cx, j.z), t = this.py[Math.floor(j.z)] + j.h
      const up = j.pow > 1.5 ? .26 : .02, last = j.z > FINISH - 5
      for (let k = 1; k <= (last ? 5 : 3); k++) { const d = k * (last ? 5 : 4.4); this.bells.push({ p: [this.samp(this.cx, j.z + d) + (c - c), t + 1.6 + d * up - d * d * .02, j.z + d], got: false }) }
    }
  }
  private bellRow(z: number, n: number, step: number, d: number, h: number) { for (let i = 0; i < n; i++) this.rows.push([z + i * step, d, h]) }
  private rows: number[][] = []
  /** Nach dem Aufbau: Bodenglocken auf das fertige Gelände setzen. */
  finish() { for (const [z, d, h] of this.rows) { const x = this.samp(this.cx, z) + d; this.bells.push({ p: [x, this.height(x, z) + h, z], got: false }) } this.bells.sort((a, b) => a.p[2] - b.p[2]); return this }

  samp(a: Float32Array, z: number) {
    z = clamp(z, 1, LENGTH); const i = Math.round(z), t = z - i + .5
    return a[i - 1] * .5 * (1 - t) * (1 - t) + a[i] * (.5 + t - t * t) + a[i + 1] * .5 * t * t
  }
  /** Aufbau einer Schanze über dem Trail, quer mit weicher Kante. */
  private jump(d: number, z: number): number {
    const l = this.near[Math.floor(z)]; if (!l) return 0
    let h = 0
    for (const j of l) {
      const side = 1 - smooth(j.hw, j.hw + (j.wood ? .35 : 1.6), Math.abs(d)); if (side <= 0) continue
      const q = z - j.z; let v = 0
      if (q <= 0) v = q > -j.run ? j.h * Math.pow(1 + q / j.run, j.pow) : 0
      else {
        const deck = j.gap > 0 ? j.h - .55 : 0, lip = 1 - clamp(q / .45)
        v = q < j.gap ? mix(deck, j.h, lip) : deck * (1 - smooth(0, j.land, q - j.gap)); if (j.gap === 0) v = j.h * lip
      }
      h = Math.max(h, v * side)
    }
    return h
  }
  onWood(d: number, z: number) { const l = this.near[Math.floor(z)]; return !!l && l.some(j => j.wood && Math.abs(d) < j.hw + .2 && z > j.z - j.run && z < j.z + .3) }
  height(x: number, z: number): number {
    const c = this.samp(this.cx, z), d = x - c, w = this.samp(this.hw, z), a = Math.max(0, Math.abs(d) - w)
    let y = this.samp(this.py, z)
    if (a < 6) {
      const b = this.samp(this.bank, z)
      // Steilkurve: Außenseite steigt an, innen bleibt flach
      const out = -Math.sign(b) * d, k = Math.abs(b)
      if (out > 0) y += k * Math.min(out, w + 1.5) * smooth(0, w, out) * 1.25 * (1 - smooth(1.5, 6, a))
      y += (this.samp(this.roll, z) + this.jump(d, z)) * (1 - smooth(.5, 4, a)) + (1 - smooth(0, 3, a)) * noise(x * 1.1, z * 1.1) * .035
    }
    const o = smooth(0, 13, a)
    const side = noise(z * .004 + 9, 3.3) * 1.6, tilt = clamp(side * 1.4, -1, 1) * Math.sign(d)
    const far = Math.min(a, 150)
    y += o * (noise(x * .06, z * .06) * 1.7 + noise(x * .19 + 5, z * .19) * .45 + noise(x * .019, z * .019) * Math.min(12, a * .22))
    y += tilt * far * .3 * o + Math.max(0, a - 45) * .16
    if (z > FINISH - 1) {
      const t = smooth(FINISH - .6, FINISH + 7, z) * (1 - smooth(150, 240, a)); y = mix(y, this.lakeY, t)
    }
    return y
  }
  normal(x: number, z: number, e = .3): V3 {
    const h = this.height(x, z)
    return norm([h - this.height(x + e, z), e, h - this.height(x, z + e)])
  }
  water(x: number, z: number) { return z > FINISH + 6.5 && Math.abs(x - this.samp(this.cx, z)) < 152 }
}
export { cross }
