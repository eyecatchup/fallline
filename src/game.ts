import { BIOMES, Bell, Course, FINISH, SECTION, SECTIONS } from './course.ts'
import { Air, Input, NOINPUT, Ride } from './ride.ts'
import { Solid } from './world.ts'
import { clamp, damp, len, sub } from './math.ts'

export interface Goal { text: string; n: number; have: number; key: string }
export type Msg = { t: 'trick'; text: string; pts: number } | { t: 'bank'; pts: number } | { t: 'lost'; why: string } | { t: 'big'; a: string; b: string } | { t: 'bell'; k: number } | { t: 'snd'; s: string; v?: number } | { t: 'end' }
const GOALS: [string, number, string][] = [['Glocken läuten', 8, 'bell'], ['Salti landen', 2, 'flip'], ['Drehung ab 360°', 1, 'spin'], ['Sekunden in der Luft', 7, 'air'], ['Knapp am Hindernis vorbei', 2, 'near'], ['Whips landen', 2, 'whip'], ['Körpertricks landen', 2, 'body'], ['Punkte in einer Linie', 2500, 'line']]
const NUM = ['', '', 'Doppel-', 'Dreifach-', 'Vierfach-']

export function tricks(a: Air): [string, number, string][] {
  const o: [string, number, string][] = [], f = Math.floor((Math.abs(a.pitch) + 1.35) / 6.283), y = Math.floor((Math.abs(a.yaw) + .75) / 3.1416)
  if (f) o.push([`${NUM[Math.min(f, 4)]}${a.pitch > 0 ? 'Frontflip' : 'Backflip'}`, (a.pitch > 0 ? 600 : 500) * f * (1 + (f - 1) * .5), 'flip'])
  if (y) o.push([`${y * 180}er`, 220 * y * (1 + (y - 1) * .3), y > 1 ? 'spin' : 'half'])
  if (a.both > .25) o.push(['Steinadler', 500 + a.both * 500, 'body']); if (a.hands > .25) o.push(['Freihändig', 250 + a.hands * 350, 'body']); if (a.feet > .25) o.push(['Beine los', 220 + a.feet * 300, 'body'])
  if (a.whip > .7) o.push(['Whip', 300, 'whip']); return o
}
export class Game {
  ride: Ride; score = 0; chain = 0; count = 0; idle = 0; tubes = 3; flow = 0; time = 0; best = 0; top = 0; airTot = 0; crashes = 0; sec = 0; factor = 1; gate = ''
  goal!: Goal; goalDone = false; over = false; won = false; msgs: Msg[] = []; bells = 0; private bellRun = 0; private bellT = 0; private bi = 0; private endT = 0; private flat = 0
  constructor(public co: Course, public auto = false) { this.ride = new Ride(co); this.newGoal() }
  private newGoal() { const k = (this.co.seed * 7 + this.sec * 3) % GOALS.length, [text, n, key] = GOALS[k]; this.goal = { text, n, key, have: 0 }; this.goalDone = false }
  private hit(key: string, n = 1) { const g = this.goal; if (g.key !== key || this.goalDone) return; g.have = key === 'line' ? Math.max(g.have, n) : g.have + n; if (g.have >= g.n) { this.goalDone = true; this.tubes = Math.min(5, this.tubes + 1); this.msgs.push({ t: 'big', a: 'Auftrag erfüllt', b: 'Ein Ersatzschlauch dazu' }, { t: 'snd', s: 'gate', v: 1 }) } }
  private add(text: string, pts: number) { pts = Math.round(pts / 10) * 10; this.chain += pts; this.count++; this.idle = 0; this.msgs.push({ t: 'trick', text, pts }); this.hit('line', this.total) }
  get mult() { return 1 + Math.min(this.count, 20) * .1 + this.flow }
  get total() { return Math.round(this.chain * this.mult * this.factor / 10) * 10 }
  private bank() { if (!this.chain) return; const p = this.total; this.score += p; this.best = Math.max(this.best, p); this.msgs.push({ t: 'bank', pts: p }); this.chain = 0; this.count = 0 }
  step(dt: number, i: Input, solids: Solid[]) {
    const r = this.ride; if (this.over) return
    if (this.auto) i = this.pilot()
    r.flow = this.flow; const ev = r.step(dt, i, solids); if (!r.crashed && !r.wet) this.time += dt
    this.top = Math.max(this.top, r.speed); this.idle += dt; this.bellT += dt
    this.flow = clamp(this.flow - dt * (r.speed < 8 ? .08 : .022))
    for (const e of ev) {
      if (e.t === 'pop') this.msgs.push({ t: 'snd', s: 'pop' })
      if (e.t === 'land') {
        this.msgs.push({ t: 'snd', s: 'land', v: e.hit }); this.airTot += e.air; this.hit('air', e.air); const l = tricks(e.tricks), clean = e.hit < 8
        for (const [n, p, k] of l) { this.add(n, p); this.hit(k) } if (e.air > 1.1) this.add(`${e.air.toFixed(1).replace('.', ',')} s Luft`, e.air * 90)
        if (l.length > 1) this.add('Kombination', l.length * 200); if (l.length && clean) this.add('Saubere Landung', 100)
        this.flow = clamp(this.flow + l.length * .14 + (e.air > 1.1 ? .05 : 0))
      }
      if (e.t === 'near') { this.add('Knapp vorbei', 120); this.flow = clamp(this.flow + .05); this.hit('near') }
      if (e.t === 'crash') this.crash(e.why)
      if (e.t === 'splash') { this.add('Seesprung', 1000); this.bank(); this.msgs.push({ t: 'snd', s: 'splash' }); this.won = true }
    }
    if (r.skid > 3 && r.ground && i.slide) { this.flat += dt; if (this.flat > .5) { this.flat = 0; this.add('Drift', 80); this.flow = clamp(this.flow + .02) } } else this.flat = 0
    // Glocken einsammeln
    const bs = this.co.bells; while (this.bi < bs.length && bs[this.bi].p[2] < r.pos[2] - 4) this.bi++
    if (!r.crashed) for (let k = this.bi; k < bs.length && bs[k].p[2] < r.pos[2] + 4; k++) if (!bs[k].got && len(sub(bs[k].p, [r.pos[0], r.pos[1] + .9, r.pos[2]])) < 1.9) this.ring(bs[k])
    if (this.chain && r.ground && this.idle > 3.2) this.bank()
    const s = Math.min(SECTIONS - 1, Math.floor(r.pos[2] / SECTION)); if (s > this.sec) this.pass(s)
    if (r.crashed > 1.9 && !r.wet) { if (this.tubes <= 0) this.end(); else r.reset(r.pos[2] - 6) }
    if (Math.abs(r.d()) > 62 && !r.crashed && !r.wet) { this.msgs.push({ t: 'big', a: 'Vom Weg abgekommen', b: 'Zurück auf den Trail' }); this.chain = this.count = 0; r.reset(r.pos[2]) }
    if (r.wet) { this.endT += dt; if (this.endT > 2.6) this.end() }
  }
  private ring(b: Bell) { b.got = true; this.bells++; this.bellRun = this.bellT < 1.6 ? this.bellRun + 1 : 0; this.bellT = 0; this.flow = clamp(this.flow + .035); this.chain += 50; this.idle = 0; this.hit('bell'); this.msgs.push({ t: 'bell', k: Math.min(this.bellRun, 9) }) }
  private pass(s: number) {
    this.sec = s; const right = this.ride.d() < 0; this.bank(); this.newGoal(); this.gate = right ? 'RAST' : 'WAGNIS'
    if (right) { this.factor = 1; this.tubes = Math.min(5, this.tubes + 1) } else this.factor = 2
    this.msgs.push({ t: 'big', a: BIOMES[s].name, b: right ? 'Rast: ein Schlauch dazu' : 'Wagnis: doppelte Punkte, Stürze kosten zwei Schläuche' }, { t: 'snd', s: 'gate', v: right ? 0 : 1 })
  }
  private crash(why: string) { this.crashes++; this.tubes = Math.max(0, this.tubes - this.factor); this.chain = this.count = 0; this.flow = 0; this.msgs.push({ t: 'lost', why }, { t: 'snd', s: 'crash' }) }
  restart() { const r = this.ride; if (r.crashed && this.tubes > 0) r.reset(r.pos[2] - 6); else if (!r.crashed && !r.wet) { this.chain = this.count = 0; this.flow = damp(this.flow, 0, 3, 1); r.reset(r.pos[2]) } }
  private end() { this.over = true; this.bank(); this.msgs.push({ t: 'end' }) }
  /** Autopilot für das Menübild und die Tests. */
  private pilot(): Input {
    const r = this.ride, c = this.co, i = { ...NOINPUT }, v = r.speed, la = 6 + v * .55, tz = r.pos[2] + la, tx = c.samp(c.cx, tz) + (this.sec % 2 ? 1 : -1) * (c.samp(c.hw, tz) > 5 || (r.pos[2] % SECTION > SECTION - 40 && r.pos[2] < FINISH - 60) ? 3.5 : 0)
    let e = Math.atan2(tx - r.pos[0], la) - r.yaw; i.steer = clamp(-e * 3.2, -1, 1)
    if (r.ground) { i.pitch = v < 17 ? 1 : v > 20 ? -1 : 0; const j = c.jumps.find(j => j.z > r.pos[2] - .1); if (j) { const q = j.z - r.pos[2]; i.pop = q < v * .5 && q > v * .035 } }
    else { i.steer = 0; const h = r.pos[1] - c.height(r.pos[0] + r.vel[0], r.pos[2] + r.vel[2]) + r.vel[1] - 6.2; if (r.airT < .1) this.plan = h > .2 ? 1 + Math.floor(r.pos[2]) % 4 : 0; if (this.plan === 1 && Math.abs(r.air.pitch) < 5.3) i.pitch = -1; if (this.plan === 2 && r.airT > .2 && r.airT < .75) i.hands = true; if (this.plan === 3 && r.airT > .2 && r.airT < .75) i.hands = i.feet = true; if (this.plan === 4 && r.airT > .15 && r.airT < .65) { i.slide = true; i.steer = 1 } }
    return i
  }
  private plan = 0
}
export const gates = (co: Course) => Array.from({ length: SECTIONS - 1 }, (_, k) => { const z = (k + 1) * SECTION, c = co.samp(co.cx, z); return [1, -1].map(s => ({ left: s > 0, p: [c + s * 3.5, co.height(c + s * 3.5, z) + 5.2, z] as [number, number, number] })) }).flat()
export { FINISH }
