import { Ride } from './ride.ts'
import { Batch } from './world.ts'
import { Q, V3, add, clamp, cols, cross, damp, dot, hex, len, mad, mix, mix3, mul, norm, qaxis, qlook, qmul, qrot, sub, trs } from './math.ts'

const C = { frame: hex('#ffc400'), dark: hex('#1b1d24'), metal: hex('#b9bec8'), jersey: hex('#156b7a'), stripe: hex('#f3ead8'), pants: hex('#2a2f45'), pad: hex('#12141a'), skin: hex('#d99a73'), helmet: hex('#f3ead8'), horn: hex('#6b4a34'), scarf: hex('#e2402f'), glove: hex('#e2402f'), shoe: hex('#ece6da'), glass: hex('#ff8a2a') }
const PEN = 10, LACK = 11, MET = 12
/** Rad und Rider aus Knochen und Drehkörpern, jedes Bild neu gestellt. */
export class Rider {
  private scarf: V3[] = []; private old: V3[] = []; private t = 0; private roll = 0
  private body?: { p: V3; v: V3; q: Q; w: V3 }[]
  crash(r: Ride) {
    const v = r.vel, R = () => (Math.random() - .5)
    this.body = [{ p: r.pos, v: [v[0] * .55 + R() * 3, Math.abs(v[1]) * .3 + 3, v[2] * .55], q: r.show, w: [R() * 8, R() * 6, 5] }, { p: add(r.pos, [0, .4, 0]), v: [v[0] * .75 + R() * 2, 4.5, v[2] * .8], q: r.show, w: [6 + R() * 5, R() * 4, R() * 6] }]
  }
  get spot(): V3 | null { return this.body ? this.body[1].p : null }
  clear() { this.body = undefined; this.scarf = [] }
  draw(b: Batch, r: Ride, dt: number) {
    this.t += dt; let bp = r.pos, bq = r.show, rp = bp, rq = bq; const rag = this.body
    if (rag) {
      rag.forEach((o, k) => { o.v = [o.v[0], o.v[1] - 12.5 * dt, o.v[2]]; o.p = mad(o.p, o.v, dt); const w = len(o.w); if (w > .01) o.q = qmul(qaxis(mul(o.w, 1 / w), w * dt), o.q)
        const c = add(o.p, qrot(o.q, [0, .7, 0])), h = r.co.height(c[0], c[2]) + (k ? .28 : .34); if (c[1] < h) { o.p = add(o.p, [0, h - c[1], 0]); if (o.v[1] < 0) o.v[1] *= -.35; const f = Math.exp(-3 * dt * 6 * .4); o.v = [o.v[0] * f, o.v[1], o.v[2] * f]; o.w = mul(o.w, f) } })
      bp = rag[0].p; bq = rag[0].q; rp = rag[1].p; rq = rag[1].q
    }
    const sq = r.squash * .22, low = r.crouch * .24 + sq, tuck = r.ground ? clamp((r.speed - 14) / 12) * .1 : .06
    // Whip: das Rad schwenkt unter dem Fahrer weg
    const W = r.whip; if (!rag) bq = qmul(bq, qmul(qaxis([0, 0, 1], W * .55), qaxis([0, 1, 0], W)))
    const sup = r.hands * r.feet
    if (!rag) bp = add(bp, qrot(rq, [W * -.1, sup * .1, sup * .35]))
    const B = (p: V3) => add(bp, qrot(bq, p)), M = (p: V3) => add(rp, qrot(rq, p))
    const bone = (a: V3, c: V3, r0: number, col: V3, k = PEN, m: 'cyl' | 'taper' = 'cyl', rz = r0, ref: V3 = [0, 0, 1]) => { const y = sub(c, a), x0 = cross(y, ref), x = norm(len(x0) < 1e-4 ? cross(y, [1, 0, 0]) : x0), z = norm(cross(x, y)); b.put(m, cols(mul(x, r0), y, mul(z, rz), a), col, k) }
    const ball = (p: V3, s: number | V3, col: V3, k = PEN, q: Q = rq) => b.put('ball', trs(p, q, typeof s === 'number' ? [s, s, s] : s), col, k)
    // ---- Rad
    const st = clamp(r.steer * (r.ground ? .3 : .12), -.4, .4) * (1 - r.hands), fork = .05 * r.squash
    const rear: V3 = [0, .36, -.56], bb: V3 = [0, .37, -.1], seat: V3 = [0, .74, -.29], hb: V3 = [0, .76 - fork, .4], ht: V3 = [0, .92 - fork, .35], shock: V3 = [0, .6, -.2]
    const HQ = qaxis(norm([0, .93, -.34]), -st), H = (p: V3) => B(add(ht, qrot(HQ, sub(p, ht)))), hbq = qmul(bq, HQ)
    const front: V3 = [0, .36, .68]
    b.put('wheel', trs(B(rear), qmul(bq, qaxis([1, 0, 0], r.wheel)), [.36, .36, .36]), C.metal, MET); b.put('wheel', trs(H(front), qmul(hbq, qaxis([1, 0, 0], r.wheel)), [.36, .36, .36]), C.metal, MET)
    bone(B(bb), B(hb), .04, C.frame, LACK); bone(B([0, .71, -.27]), B(ht), .031, C.frame, LACK); bone(B(bb), B(seat), .028, C.frame, LACK); bone(B(hb), B(ht), .038, C.frame, LACK); bone(B(shock), B([0, .66, .03]), .03, C.glove, LACK)
    for (const s of [-1, 1]) { bone(B([s * .05, .38, -.12]), B([s * .075, .36, -.56]), .019, C.dark, LACK); bone(B([s * .04, .66, -.24]), B([s * .075, .36, -.56]), .015, C.dark, LACK); bone(H([s * .068, .36, .68]), H([s * .066, .68 - fork, .46]), .026, C.dark, LACK); bone(H([s * .066, .6 - fork, .49]), H([s * .06, .86 - fork, .385]), .021, C.metal, MET); bone(H([0, 1.0, .33]), H([s * .39, 1.03, .27]), .015, C.dark, LACK); bone(H([s * .27, 1.022, .285]), H([s * .4, 1.032, .268]), .024, C.glove) }
    bone(H([-.07, .84 - fork, .39]), H([.07, .84 - fork, .39]), .024, C.dark, LACK); bone(H(ht), H([0, 1.0, .33]), .024, C.dark, LACK)
    bone(B(seat), B([0, .84, -.33]), .017, C.metal, MET); b.put('ball', trs(B([0, .87, -.34]), bq, [.06, .035, .15]), C.dark, PEN)
    bone(B([-.07, .37, -.1]), B([-.055, .37, -.1]), .1, C.metal, MET); b.put('box', trs(H([0, .93, .42]), hbq, [.17, .15, .015]), C.stripe, PEN)
    if (!rag) this.roll = damp(this.roll, r.pedal ? r.crank % 6.28318 : Math.round(r.crank / 3.14159) * 3.14159 % 6.28318, r.pedal ? 40 : 6, dt)
    const ca = r.pedal ? r.crank : this.roll, foot: V3[] = []
    for (const s of [-1, 1]) { const a = ca + (s > 0 ? Math.PI : 0), e: V3 = [s * .1, .37 + Math.sin(a) * -.165, -.1 + Math.cos(a) * .165]; bone(B([s * .08, .37, -.1]), B(e), .015, C.dark, LACK); b.put('box', trs(B(add(e, [s * .06, 0, 0])), bq, [.11, .025, .1]), C.frame, LACK); foot.push(add(e, [s * .06, .055, -.01])) }
    // ---- Rider
    const lx = -r.lean * .12 - r.steer * .05, bob = r.pedal ? Math.sin(r.crank * 2) * .015 : 0
    let hip: V3 = [lx, 1.05 - low * .9 - tuck * .4 + bob, -.36 - low * .25 - r.brake * .1], chest: V3 = [lx * .4, 1.4 - low * .75 - tuck, .03 - r.brake * .06]
    if (rag) { hip = [0, .75, 0]; chest = [.05, 1.2, .1] }
    hip = mix3(hip, [0, 1.42, -.72], sup); chest = mix3(chest, [0, 1.5, -.14], sup)
    if (r.hands > 0 && !sup) chest = mix3(chest, [0, 1.56, -.12], r.hands * (1 - r.feet))
    const P = M(hip), T = M(chest), spine = norm(sub(T, P)), left = qrot(rq, [1, 0, 0]), fw = cross(left, spine)
    const torso = qlook(spine, fw); ball(P, [.165, .15, .15], C.pants, PEN, torso); bone(mad(P, spine, .02), T, .165, C.jersey, PEN, 'cyl', .115, fw)
    ball(mad(T, spine, -.03), [.2, .2, .15], C.jersey, PEN, torso); b.put('cyl', trs(mad(P, spine, len(sub(T, P)) * .48), torso, [.17, .07, .12]), C.stripe, PEN); b.put('cyl', trs(mad(P, spine, len(sub(T, P)) * .68), torso, [.171, .035, .121]), C.scarf, PEN)
    const limb = (a: V3, c: V3, l1: number, l2: number, pole: V3) => { let d = sub(c, a), D = len(d); const m = l1 + l2 - .005; if (D > m) { c = mad(a, d, m / D); d = sub(c, a); D = m } const u = mul(d, 1 / (D || 1)), x = (l1 * l1 - l2 * l2 + D * D) / (2 * D || 1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), p = norm(sub(pole, mul(u, dot(pole, u)))); return [mad(mad(a, u, x), p, h), c] }
    for (const s of [-1, 1]) {
      const k = s > 0 ? 1 : 0, wob = Math.sin(this.t * 9 + s) * .12
      // Bein
      let ft = B(foot[k]); const free = M([s * .62, .82 + sup * .5, -.1 - sup * 1.35]); if (rag) ft = M([s * .25 + wob, 0, -.1 + s * .2]); else ft = mix3(ft, free, r.feet)
      const h = mad(P, left, s * .095), [kn, an] = limb(h, add(ft, qrot(rq, [0, .07, -.03])), .44, .45, qrot(rq, [s * .35, .1, 1]))
      bone(h, kn, .092, C.pants, PEN, 'taper'); ball(kn, [.066, .08, .07], C.pad); bone(kn, an, .063, C.pants, PEN, 'taper'); bone(mix3(kn, an, .78), an, .042, C.stripe)
      b.put('ball', trs(add(an, qrot(rq, [0, -.05, .06])), rq, [.052, .055, .14]), C.shoe, PEN)
      // Arm
      let hd = H([s * .335, 1.045, .275]); if (rag) hd = M([s * .55, 1.35 + wob, .2]); else hd = mix3(hd, sup > .3 ? H([s * .335, 1.045, .275]) : M([s * .74, 1.82, -.02]), sup > .3 ? 0 : r.hands)
      const sh = add(mad(T, left, s * .185), mul(spine, .04)); const [el, wr] = limb(sh, hd, .3, .29, qrot(rq, [s * 1, .25, -.45]))
      ball(sh, .082, C.jersey); bone(sh, el, .07, C.jersey, PEN, 'taper'); ball(el, .052, C.pad); bone(el, wr, .046, C.skin, PEN, 'taper'); ball(wr, [.045, .045, .06], C.glove)
    }
    // Kopf bleibt im Blick nach vorn
    const nk = mad(T, spine, .16), look = qmix2(torso, qmul(rq, qaxis([1, 0, 0], .12)), rag ? .3 : .85), hq = qmul(look, qaxis([0, 1, 0], -r.steer * .3)), hp = add(nk, qrot(hq, [0, .13, .04])), L = (p: V3) => add(hp, qrot(hq, p))
    bone(T, nk, .055, C.skin); ball(L([0, .02, -.01]), [.128, .138, .155], C.helmet, LACK, hq); ball(L([0, -.085, .075]), [.085, .06, .105], C.helmet, LACK, hq); ball(L([0, .0, .085]), [.1, .055, .085], C.glass, MET, hq); ball(L([0, .05, -.03]), [.045, .118, .155], C.scarf, LACK, hq)
    b.put('visor', trs(L([0, .075, .01]), hq, [.125, .16, .135]), C.jersey, LACK)
    for (const s of [-1, 1]) { let a: V3 = [s * .06, .12, .0]; for (let k = 0; k < 6; k++) { const an = .5 + k * .36, e: V3 = add(a, [s * .017, Math.cos(an) * .07, -Math.sin(an) * .07]), rr = .031 * (1 - k * .14); bone(L(a), L(e), rr, C.horn, PEN); ball(L(e), rr * 1.12, k % 2 ? C.horn : mul(C.horn, 1.5)); a = e } }
    // Schal: kleine Seilsimulation im Fahrtwind
    const an = add(nk, qrot(torso, [0, 0, -.09])); b.put('ball', trs(add(nk, mul(spine, -.02)), torso, [.1, .055, .105]), C.scarf, PEN)
    if (!this.scarf.length || len(sub(this.scarf[0], an)) > 3) { this.scarf = Array.from({ length: 9 }, (_, k) => add(an, [0, 0, -k * .1])); this.old = this.scarf.map(p => [...p]) }
    const h = Math.min(dt, .033), air = rag ? [0, 0, 0] as V3 : mul(r.vel, -1)
    if (h > 0) { for (let k = 1; k < 9; k++) { const p = this.scarf[k], o = this.old[k], gust = Math.sin(this.t * 13 - k * .9) * len(air) * .75; const ve = mul(sub(p, o), .9); this.old[k] = p; this.scarf[k] = add(add(p, ve), mul(add(mul(air, 1.6), add(mul(left, gust), [0, gust * .5 - 8, 0])), h * h)) }
      this.scarf[0] = an; for (let it = 0; it < 6; it++) for (let k = 1; k < 9; k++) { const d = sub(this.scarf[k], this.scarf[k - 1]), l = len(d) || 1, e = (l - .1) / l; if (k === 1) this.scarf[k] = mad(this.scarf[k], d, -e); else { this.scarf[k] = mad(this.scarf[k], d, -e / 2); this.scarf[k - 1] = mad(this.scarf[k - 1], d, e / 2) } } }
    for (let k = 1; k < 9; k++) bone(this.scarf[k - 1], this.scarf[k], .055 + k * .003, k > 6 ? C.stripe : C.scarf, PEN, 'cyl', .012, [0, 1, 0])
  }
}
const qmix2 = (a: Q, b: Q, t: number): Q => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((v, i) => mix(v, b[i] * s, t)), l = Math.hypot(...q); return q.map(v => v / l) as Q }
