import { Course, FINISH, LENGTH } from './course.ts'
import { Q, V3, add, clamp, cross, damp, dot, len, mad, mix, mul, norm, qaxis, qlook, qmix, qmul, qnorm, qrot, smooth, sub } from './math.ts'
import { Solid } from './world.ts'

export interface Input { steer: number; pitch: number; pop: boolean; slide: boolean; hands: boolean; feet: boolean }
export const NOINPUT: Input = { steer: 0, pitch: 0, pop: false, slide: false, hands: false, feet: false }
export type Ev = { t: 'land'; hit: number; air: number; tricks: Air } | { t: 'takeoff' } | { t: 'crash'; why: string } | { t: 'splash' } | { t: 'near' } | { t: 'pop' }
export interface Air { pitch: number; yaw: number; hands: number; feet: number; both: number; whip: number }
const air0 = (): Air => ({ pitch: 0, yaw: 0, hands: 0, feet: 0, both: 0, whip: 0 })
const G = 12.5

/** Fahrphysik: ein Massepunkt auf dem Gelände, freie Drehung in der Luft. */
export class Ride {
  pos: V3 = [0, 0, 0]; vel: V3 = [0, 0, 0]; yaw = 0; q: Q = [0, 0, 0, 1]; show: Q = [0, 0, 0, 1]
  ground = true; airT = 0; air = air0(); crouch = 0; charge = 0; lean = 0; steer = 0; wheel = 0; crank = 0; pedal = false; slideK = 0; brake = 0
  whip = 0; hands = 0; feet = 0; squash = 0; crashed = 0; wet = false; flow = 0; skid = 0
  n: V3 = [0, 1, 0]
  private wp = 0; private wy = 0; private armP = false; private armY = false; private was = false; private coyote = 0
  constructor(public co: Course) { this.reset(6) }
  get speed() { return len(this.vel) }
  d() { return this.pos[0] - this.co.samp(this.co.cx, this.pos[2]) }
  reset(z: number, v = 7) {
    const c = this.co; z = clamp(z, 4, FINISH - 45); const m = c.samp(c.cx, z + 1) - c.samp(c.cx, z), x = c.samp(c.cx, z) + (c.samp(c.hw, z) > 4 ? 3.5 * (this.pos[0] < c.samp(c.cx, z) ? -1 : 1) : 0)
    this.pos = [x, c.height(x, z), z]; this.yaw = Math.atan2(m, 1); this.vel = [Math.sin(this.yaw) * v, 0, Math.cos(this.yaw) * v]
    this.ground = true; this.crashed = 0; this.wet = false; this.airT = 0; this.charge = this.crouch = this.whip = this.hands = this.feet = 0; this.air = air0(); this.pose(); this.show = this.q
  }
  private pose() {
    const c = this.co, f: V3 = [Math.sin(this.yaw), 0, Math.cos(this.yaw)], [x, , z] = this.pos
    const a = c.height(x + f[0] * .6, z + f[2] * .6), b = c.height(x - f[0] * .55, z - f[2] * .55), l = c.height(x + f[2] * .4, z - f[0] * .4), r = c.height(x - f[2] * .4, z + f[0] * .4)
    const fw = norm([f[0] * 1.15, a - b, f[2] * 1.15]), le = norm([f[2] * .8, l - r, -f[0] * .8]); this.n = norm(cross(fw, le))
    this.q = qmul(qlook(this.n, fw), qaxis([0, 0, 1], this.lean)); return fw
  }
  step(dt: number, i: Input, solids: Solid[]): Ev[] {
    const ev: Ev[] = [], c = this.co
    if (this.crashed || this.wet) { this.crashed += dt; return ev }
    this.steer = damp(this.steer, i.steer, 9, dt); const v = this.speed; this.brake = 0
    if (this.ground) {
      const fw = this.pose(), n = this.n; let vf = dot(this.vel, fw); const side = norm(cross(n, fw)); let vs = dot(this.vel, side)
      this.slideK = damp(this.slideK, i.slide ? 1 : 0, 8, dt)
      const rate = this.steer * mix(2.3, 1.15, smooth(5, 26, v)) * smooth(0, 3, v) * (1 + this.slideK * .75)
      this.yaw -= rate * dt
      const off = smooth(.4, 2, Math.abs(this.d()) - c.samp(c.hw, this.pos[2]))
      const grip = mix(mix(9, 4.5, off), 1.7, this.slideK), lost = vs * (1 - Math.exp(-grip * dt)); vs -= lost
      vf += Math.abs(lost) * (this.slideK > .3 ? .25 : .6) * Math.sign(vf || 1); this.skid = Math.abs(vs)
      this.pedal = i.pitch > .2 && v < 21
      let a = -G * fw[1] * 1.0 - vf * Math.abs(vf) * .0068 - .25 - off * vf * .16
      if (this.pedal) a += mix(5.5, .8, smooth(4, 20, v)) + this.flow * 1.4
      if (i.pitch < -.2) { a -= 9 * Math.sign(vf) * smooth(0, 1, Math.abs(vf)); this.brake = 1 }
      if (this.crouch > .3) a += .7
      vf = Math.max(vf + a * dt, -1); this.vel = add(mul(fw, vf), mul(side, vs))
      this.lean = damp(this.lean, clamp(rate * v * .062, -.75, .75), 8, dt)
      if (i.pop) this.charge = Math.min(1, this.charge + dt * 2.6)
      this.crouch = damp(this.crouch, i.pop ? 1 : 0, 14, dt); this.coyote = .12
    } else {
      this.airT += dt; this.coyote -= dt; this.vel[1] -= G * dt; this.vel = mul(this.vel, 1 - .004 * dt * v)
      this.pedal = false; this.skid = 0
      if (Math.abs(i.pitch) < .2) this.armP = true; if (Math.abs(i.steer) < .2) this.armY = true
      const P = this.armP ? i.pitch : 0, Y = this.armY && !i.slide ? -i.steer : 0
      this.wp = damp(this.wp, P * 6.3, P ? 9 : 5, dt); this.wy = damp(this.wy, Y * 5.6, Y ? 8 : 5, dt)
      if (this.armP || this.airT > .25) this.air.pitch += this.wp * dt; this.air.yaw += this.wy * dt
      this.q = qnorm(qmul(this.q, qmul(qaxis([0, 1, 0], this.wy * dt), qaxis([1, 0, 0], this.wp * dt))))
      // Landehilfe: ohne Eingabe sanft in Flugrichtung ausrichten
      if (!P && !Y) {
        const up = qrot(this.q, [0, 1, 0]), f = qrot(this.q, [0, 0, 1]), hv = norm([this.vel[0], 0, this.vel[2]])
        const sw = dot(norm([f[0], 0, f[2]]), hv) < -.3 ? -1 : 1; let ahead = 0; for (const t of [.15, .3, .5]) { const p = mad(this.pos, this.vel, t); if (p[1] < c.height(p[0], p[2]) + 1) { ahead = 1; break } }
        if (up[1] > .25) { const slope = ahead ? c.normal(this.pos[0] + this.vel[0] * .2, this.pos[2] + this.vel[2] * .2, .8) : norm([-this.vel[0] * .012, 1, clamp(-this.vel[1] / (len([this.vel[0], 0, this.vel[2]]) + 4), -.2, .55)])
          const t = mul(hv, sw); this.q = qmix(this.q, qlook(slope, sub(t, mul(slope, dot(t, slope)))), 1 - Math.exp(-(ahead ? 6.5 : 2.2) * dt)) }
      }
      this.lean = damp(this.lean, 0, 5, dt); this.crouch = damp(this.crouch, .25, 6, dt); this.charge = 0
      this.whip = damp(this.whip, i.slide ? -i.steer * 1.15 : 0, 7, dt); this.air.whip = Math.max(this.air.whip, Math.abs(this.whip))
      this.hands = damp(this.hands, i.hands ? 1 : 0, 9, dt); this.feet = damp(this.feet, i.feet ? 1 : 0, 9, dt)
      if (this.hands > .7 && this.feet > .7) this.air.both += dt; else if (this.hands > .7) this.air.hands += dt; else if (this.feet > .7) this.air.feet += dt
    }
    if (this.was && !i.pop && this.charge > .05 && this.ground) { this.vel = mad(this.vel, norm(add(this.n, [0, .6, 0])), 1.8 + this.charge * 3.6); this.charge = 0; this.ground = false; this.takeoff(ev); ev.push({ t: 'pop' }); this.pos[1] += .06 }
    this.was = i.pop
    if (this.ground) { this.vel[1] -= G * .5 * dt }
    this.pos = mad(this.pos, this.vel, dt)
    if (this.pos[2] < 2) { this.pos[2] = 2; this.vel[2] = Math.max(0, this.vel[2]) } if (this.pos[2] > LENGTH - 40) this.vel = [0, 0, 0]
    const h = c.height(this.pos[0], this.pos[2])
    if (c.water(this.pos[0], this.pos[2]) && this.pos[1] < h + .1) { this.wet = true; ev.push({ t: 'splash' }); if (!this.ground) ev.push({ t: 'land', hit: 0, air: this.airT, tricks: this.air }); return ev }
    if (this.ground) {
      const gap = this.pos[1] - h
      if (gap > .16 || (gap > .02 && this.vel[1] > 0 && gap > .07)) { this.ground = false; this.takeoff(ev) } else this.pos[1] = h
    } else if (this.pos[1] <= h) this.land(h, ev)
    const s = v * dt / .36; this.wheel = (this.wheel + (this.brake && this.ground ? s * .15 : s)) % 6.28318; if (this.pedal) this.crank += dt * mix(6, 11, smooth(3, 18, v))
    this.squash = damp(this.squash, 0, 7, dt)
    this.show = qmix(this.show, this.q, 1 - Math.exp(-(this.ground ? 16 : 40) * dt))
    if (this.ground) { this.whip = damp(this.whip, 0, 10, dt); this.hands = damp(this.hands, 0, 12, dt); this.feet = damp(this.feet, 0, 12, dt) }
    for (const o of solids) {
      const dx = this.pos[0] - o.x, dz = this.pos[2] - o.z, r2 = dx * dx + dz * dz; if (this.pos[1] > o.top) continue
      if (r2 < (o.r + .28) ** 2) { if (v > 5) { ev.push({ t: 'crash', why: 'Hindernis' }); this.crashed = 1e-3 } else { const l = Math.sqrt(r2) || 1; this.pos[0] = o.x + dx / l * (o.r + .3); this.pos[2] = o.z + dz / l * (o.r + .3); this.vel = mul(this.vel, .3) } return ev }
      if (!o.seen && v > 13 && r2 < (o.r + 1.15) ** 2) { o.seen = true; ev.push({ t: 'near' }) }
    }
    return ev
  }
  private takeoff(ev: Ev[]) { this.airT = 0; this.air = air0(); this.wp = this.wy = 0; this.armP = this.armY = false; ev.push({ t: 'takeoff' }) }
  private land(h: number, ev: Ev[]) {
    const c = this.co, n = c.normal(this.pos[0], this.pos[2], .5), up = qrot(this.q, [0, 1, 0]), f = qrot(this.q, [0, 0, 1])
    this.pos[1] = h; const vn = -dot(this.vel, n), hf = norm([f[0], 0, f[2]]), hv = norm([this.vel[0], 0, this.vel[2]]), al = dot(hf, hv)
    const big = this.airT > .35
    if (big) {
      let why = ''
      if (dot(up, n) < .5) why = 'Falsch herum gelandet'; else if (Math.abs(al) < .5) why = 'Quer gelandet'
      else if (vn > 19) why = 'Zu hart aufgeschlagen'; else if (this.hands > .6 || this.feet > .6) why = 'Trick nicht beendet'; else if (Math.abs(this.whip) > .75) why = 'Lenker verdreht'
      if (why) { this.crashed = 1e-3; ev.push({ t: 'crash', why }); return }
    }
    const spd = this.speed; this.vel = mad(this.vel, n, vn); const now = this.speed; if (now > 1) this.vel = mul(this.vel, mix(now, spd, .35) / now)
    if (len([this.vel[0], 0, this.vel[2]]) > 1.5) this.yaw = Math.atan2(this.vel[0], this.vel[2]); this.squash = clamp(vn / 11); this.lean = 0; this.ground = true; this.pose()
    if (al < 0) this.show = qnorm(qmul(this.q, qaxis([0, 1, 0], 2.9)))
    if (big) ev.push({ t: 'land', hit: vn, air: this.airT, tricks: this.air })
  }
}
