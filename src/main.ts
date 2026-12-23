import { Sound } from './audio.ts'
import { BIOMES, Course, FINISH, SECTION, SECTIONS, biomeAt } from './course.ts'
import { Game, gates, tricks } from './game.ts'
import { Cam, Gpu } from './gpu.ts'
import { V3, add, clamp, damp, hex, mad, mix, mix3, norm, qaxis, qrot, smooth, sub, trs } from './math.ts'
import { Input } from './ride.ts'
import { Rider } from './rider.ts'
import { Batch, CHUNK, ChunkData, LAST_CHUNK, Solid, buildChunk } from './world.ts'

const $ = (id: string) => document.getElementById(id)!
const gpu = new Gpu($('cv') as HTMLCanvasElement), snd = new Sound(), rider = new Rider(), dyn = new Batch()
const now = new Date(), DAY = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate()
let co!: Course, game!: Game, data = new Map<number, ChunkData>(), state: 'menu' | 'run' | 'pause' | 'end' = 'menu', T = 0, seed = DAY, marks: ReturnType<typeof gates> = []
const cam: Cam = { eye: [0, 0, 0], fwd: [0, 0, 1], up: [0, 1, 0], tan: .6 }; let dir: V3 = [0, 0, 1], shake = 0, slow = 1, focusY = 0, fresh = true
const store = { get: (k: string) => { try { return localStorage.getItem('falllinie.' + k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem('falllinie.' + k, v) } catch { /* ohne Speicher geht es auch */ } } }

// ---------- Eingabe
const keys = new Set<string>(), touch = { x: 0, y: 0, pop: false, slide: false, hands: false, feet: false }
function input(): Input {
  const k = (...n: string[]) => n.some(x => keys.has(x)), i: Input = { steer: +k('ArrowRight', 'KeyD') - +k('ArrowLeft', 'KeyA') + touch.x, pitch: +k('ArrowUp', 'KeyW') - +k('ArrowDown', 'KeyS') + touch.y, pop: k('Space') || touch.pop, slide: k('ShiftLeft', 'ShiftRight') || touch.slide, hands: k('KeyQ', 'KeyJ') || touch.hands, feet: k('KeyE', 'KeyK') || touch.feet }
  try { const p = navigator.getGamepads?.().find(p => p?.connected); if (p) { const z = (v: number) => Math.abs(v) < .16 ? 0 : v; i.steer += z(p.axes[0]); i.pitch += z(-p.axes[1]) + p.buttons[7].value - p.buttons[6].value; i.pop ||= p.buttons[0].pressed; i.slide ||= p.buttons[1].pressed || p.buttons[5].pressed; i.hands ||= p.buttons[2].pressed; i.feet ||= p.buttons[3].pressed } } catch { /* Gamepad gesperrt */ }
  i.steer = clamp(i.steer, -1, 1); i.pitch = clamp(i.pitch, -1, 1); return i
}
addEventListener('keydown', e => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && state === 'run') e.preventDefault()
  if (e.repeat) return; keys.add(e.code)
  if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'run') pause(true); else if (state === 'pause') pause(false) }
  if (e.code === 'KeyR' && state === 'run') game.restart(); if (e.code === 'KeyM') sound()
})
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (state === 'run' && !test) pause(true) })
{ const st = $('stick'), nub = $('nub'); let id = -1
  const mv = (e: PointerEvent) => { const b = st.getBoundingClientRect(), R = b.width / 2; let x = (e.clientX - b.left - R) / R, y = (e.clientY - b.top - R) / R; const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l; touch.x = Math.abs(x) < .15 ? 0 : x; touch.y = Math.abs(y) < .3 ? 0 : -y; nub.style.transform = `translate(${x * R * .6}px,${y * R * .6}px)` }
  st.addEventListener('pointerdown', e => { id = e.pointerId; st.setPointerCapture(id); mv(e) }); st.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e) })
  for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { id = -1; touch.x = touch.y = 0; nub.style.transform = '' })
  for (const b of document.querySelectorAll<HTMLElement>('[data-t]')) { const k = b.dataset.t as 'pop'; b.addEventListener('pointerdown', e => { e.preventDefault(); touch[k] = true }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => touch[k] = false) } }

// ---------- Welt laden und nachladen
function load(s: number, auto: boolean) {
  seed = s; co = new Course(s).finish(); for (const k of [...gpu.chunks.keys()]) gpu.drop(k); data.clear(); game = new Game(co, auto); marks = gates(co); rider.clear(); fresh = true; parts = 0
  if (auto) game.ride.reset(SECTION * 2 + 60, 14), game.sec = 2
  stream(4)
}
const AHEAD = 14
function stream(n: number) {
  const c = Math.floor(game.ride.pos[2] / CHUNK); for (const k of [...data.keys()]) if (k < c - 2 || k > c + AHEAD + 2) { data.delete(k); gpu.drop(k) }
  for (let k = 0; k <= AHEAD && n > 0; k++) for (const i of k && k < 3 ? [c + k, c - k] : [c + k]) if (i >= 0 && i <= LAST_CHUNK && !data.has(i)) { const d = buildChunk(co, i); data.set(i, d); gpu.upload(d); n-- }
}
const solids = (): Solid[] => { const c = Math.floor(game.ride.pos[2] / CHUNK), o: Solid[] = []; for (const i of [c - 1, c, c + 1]) { const d = data.get(i); if (d) o.push(...d.solids) } return o }

// ---------- Partikel
const PMAX = 500, px = new Float32Array(PMAX * 8), ps: { p: V3; v: V3; s: number; g: number; l: number; m: number; c: V3; a: number; w: number }[] = []; let parts = 0, dustT = 0
const puff = (p: V3, v: V3, s: number, g: number, l: number, c: V3, a: number, w = 0) => { if (ps.length < PMAX) ps.push({ p, v, s, g, l, m: l, c, a, w }) }
const rnd = (k = 1) => (Math.random() - .5) * 2 * k
function particles(dt: number) {
  const r = game.ride, b = biomeAt(r.pos[2]), v = r.speed
  if (r.ground && !r.crashed && !r.wet && v > 4) { dustT += dt * (v * 1.1 + r.skid * 16 + r.brake * 14); while (dustT > 1) { dustT--; const q = qrot(r.show, [rnd(.08), .08, -.6]); puff(add(r.pos, q), [r.vel[0] * .25 + rnd(.8), .7 + Math.random() * 1.1, r.vel[2] * .25 + rnd(.8)], .13 + Math.random() * .15, 1.2 + r.skid * .12, .5 + Math.random() * .6, mix3(b.trail, [.8, .75, .7], .3), .28); if (Math.random() < .4) puff(add(r.pos, q), [r.vel[0] * .4 + rnd(1.5), 2 + Math.random() * 2.5, r.vel[2] * .4 + rnd(1.5)], .02 + Math.random() * .025, 0, .6, mix3(b.trail, [0, 0, 0], .4), 1, 9) } }
  // Schnee, Pollen, Laub, Glühwürmchen: Kleinteile in der Luft
  if (Math.random() < dt * 34) { const f = mad(mad(cam.eye, cam.fwd, 8 + Math.random() * 22), [cam.fwd[2], 0, -cam.fwd[0]], rnd(13)), s = game.sec, c = [hex('#ffffff'), hex('#fff6c8'), hex('#f0a020'), hex('#e59ad0'), hex('#ffd45a')][s]; puff([f[0], f[1] + rnd(4), f[2]], [rnd(1), s === 4 ? .3 : -.5, rnd(1)], s === 2 ? .06 : .032, 0, 3.5, s === 4 ? [c[0] * 9, c[1] * 9, c[2] * 9] : c, .85, .1) }
  for (let k = ps.length - 1; k >= 0; k--) { const p = ps[k]; p.l -= dt; if (p.l <= 0) { ps[k] = ps[ps.length - 1]; ps.pop(); continue } p.v = [p.v[0] * (1 - dt), p.v[1] - p.w * dt, p.v[2] * (1 - dt)]; p.p = mad(p.p, p.v, dt); p.s += p.g * dt }
  ps.sort((a, c) => c.p[2] - a.p[2]); parts = ps.length; ps.forEach((p, k) => px.set([...p.p, p.s, ...p.c, p.a * Math.min(1, p.l / p.m * 2, (p.m - p.l) * 12)], k * 8))
}

// ---------- Kamera
function camera(dt: number) {
  const r = game.ride, v = r.speed, spot = rider.spot && r.crashed ? rider.spot : r.pos
  if (!r.crashed && v > 1.5) { const hd = norm([r.vel[0], clamp(r.vel[1], -14, r.ground ? 8 : 3) * .55, r.vel[2]]); const f: V3 = [Math.sin(r.yaw), hd[1], Math.cos(r.yaw)]; const w = norm(r.ground ? mix3(hd, f, .5) : hd); dir = fresh ? w : norm(mix3(dir, w, 1 - Math.exp(-(r.ground ? 5 : 2.6) * dt))) }
  focusY = fresh ? spot[1] : damp(focusY, spot[1], r.ground ? 22 : 30, dt); const c: V3 = [spot[0], focusY, spot[2]]
  const dist = mix(3.7, 5.0, smooth(6, 26, v)) + (r.ground ? 0 : .7), fl = norm([dir[0], 0, dir[2]])
  let eye = add(mad(c, dir, -dist), [0, 1.55 + (r.ground ? 0 : .25), 0])
  if (state === 'menu') { const a = Math.sin(T * .09) * 1.1 + 2.6, s = [fl[0] * Math.cos(a) - fl[2] * Math.sin(a), 0, fl[0] * Math.sin(a) + fl[2] * Math.cos(a)] as V3; eye = add(mad(c, s, 5.4), [0, 1.3, 0]) }
  if (game.over || r.wet) eye = add(c, [Math.sin(T * .2) * 2 - fl[0] * 7, 2.4, -7.5])
  eye[1] = Math.max(eye[1], co.height(eye[0], eye[2]) + .75); shake = damp(shake, 0, 7, dt)
  const jit = shake * .16 + (r.ground ? smooth(15, 28, v) * .012 : 0); eye = add(eye, [rnd(jit), rnd(jit), rnd(jit)])
  const k = fresh || state === 'run' ? 1 : 1 - Math.exp(-6 * dt); cam.eye = mix3(cam.eye, eye, k)
  const look = state === 'menu' ? add(c, [0, .95, 0]) : add(mad(c, fl, 2.2), [0, 1.05, 0]); cam.fwd = norm(sub(look, cam.eye))
  if (state === 'menu') { const s: V3 = norm([cam.fwd[2], 0, -cam.fwd[0]]); if (innerWidth > 800) cam.fwd = norm(mad(cam.fwd, s, .3)) }
  const ro = r.ground && state === 'run' ? r.lean * .13 : 0, s: V3 = [cam.fwd[2], 0, -cam.fwd[0]]; cam.up = norm([-s[0] * ro, 1, -s[2] * ro])
  const nar = innerWidth < innerHeight ? 1.45 : 1; cam.tan = damp(fresh ? .55 : cam.tan, mix(.5, .72, smooth(5, 27, v)) * nar * (state === 'menu' ? .85 : 1), 3, dt || 1); fresh = false
}
const GOLD = hex('#f0b030')
function draw(dt: number) {
  dyn.clear(); rider.draw(dyn, game.ride, dt); const z = game.ride.pos[2]
  for (const b of co.bells) if (!b.got && b.p[2] > z - 8 && b.p[2] < z + 130) { const w = Math.sin(T * 3 + b.p[2]) * .3, p = add(b.p, [0, Math.sin(T * 2 + b.p[2] * .7) * .1 - .2, 0]); dyn.put('bell', trs(p, qaxis([0, 0, 1], w), [.34, .4, .34]), GOLD, 12); dyn.put('cyl', trs(add(p, [0, .44, 0]), qaxis([0, 0, 1], w), [.12, .07, .12]), hex('#d8342c'), 10) }
  gpu.render(cam, game.ride.pos, biomeAt(z), T, state === 'run' ? smooth(12, 30, game.ride.speed) : 0, dyn, px, parts)
}

// ---------- Anzeige
const fmt = (n: number) => Math.round(n).toLocaleString('de-DE'), clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; let bigT = 0, ui = ''
const set = (id: string, s: string) => { const e = $(id); if (e.textContent !== s) e.textContent = s }
function big(a: string, b: string, t = 2.6) { set('biga', a); set('bigb', b); $('big').classList.add('on'); bigT = t }
function pull() {
  for (const m of game.msgs.splice(0)) {
    if (state === 'menu') continue
    if (m.t === 'bell') snd.bell(m.k)
    if (m.t === 'snd') { if (m.s === 'crash') { snd.crash(); shake = 2; rider.crash(game.ride); keys.has('') } if (m.s === 'land') { snd.land(m.v!); shake = Math.min(1.2, m.v! * .07); const b = biomeAt(game.ride.pos[2]); for (let k = 0; k < m.v! * 1.5; k++) puff(add(game.ride.pos, [rnd(.3), .1, rnd(.4)]), [rnd(3) + game.ride.vel[0] * .5, Math.random() * 1.8, rnd(2) + game.ride.vel[2] * .5], .2, 1.6, .8, mix3(b.trail, [.8, .75, .7], .3), .3) } if (m.s === 'pop') snd.pop(); if (m.s === 'gate') snd.gate(!!m.v); if (m.s === 'splash') { snd.splash(); shake = 1; for (let k = 0; k < 170; k++) { const a = Math.random() * 6.28, q = Math.random() * 5; puff(add(game.ride.pos, [rnd(.5), .1, rnd(.5)]), [Math.cos(a) * q, 3 + Math.random() * 9, Math.sin(a) * q + 3], .06 + Math.random() * .2, .25, 1.2 + Math.random(), [.85, .92, 1], .7, 9) } } }
    if (m.t === 'trick') { const e = document.createElement('li'), s = document.createElement('b'); e.textContent = m.text + ' '; s.textContent = fmt(m.pts); e.append(s); const l = $('list'); l.append(e); while (l.children.length > 5) l.firstChild!.remove() }
    if (m.t === 'bank') { snd.bank(game.sec); $('list').textContent = ''; $('score').animate?.([{ transform: 'scale(1.18)' }, { transform: 'none' }], 260) }
    if (m.t === 'lost') { $('list').textContent = ''; big(m.why, game.tubes ? 'Linie verloren, weiter geht’s' : 'Kein Schlauch mehr', 1.8) }
    if (m.t === 'big') big(m.a, m.b)
    if (m.t === 'end') finish()
  }
}
function hud(dt: number) {
  const r = game.ride; set('score', fmt(game.score)); set('kmh', String(Math.round(r.speed * 3.6))); set('clock', clock(game.time)); set('alt', `${Math.round(r.pos[1] + 1200)} m`)
  $('line').classList.toggle('on', game.chain > 0); if (game.chain) { set('chain', fmt(game.total)); set('mult', `× ${(game.mult * game.factor).toFixed(1).replace('.', ',')}`); $('fuse').style.transform = `scaleX(${clamp(1 - game.idle / 3.2)})` }
  $('flow').style.transform = `scaleX(${game.flow})`; $('me').style.top = `${clamp(r.pos[2] / FINISH) * 100}%`
  const live = r.ground || r.crashed ? '' : tricks(r.air).map(t => t[0]).join(' + '); set('live', live)
  const g = game.goal, s = `${game.tubes}|${game.goalDone}|${Math.floor(g.have)}|${game.sec}|${game.factor}`
  if (s !== ui) { ui = s; $('tubes').innerHTML = Array.from({ length: Math.max(3, game.tubes) }, (_, k) => `<i class="${k < game.tubes ? '' : 'off'}"></i>`).join(''); $('tubes').setAttribute('aria-label', `${game.tubes} Schläuche`); set('goal', game.goalDone ? 'Auftrag erfüllt' : `${g.text} ${fmt(Math.min(g.n, Math.floor(g.have)))}/${fmt(g.n)}`); $('goal').classList.toggle('done', game.goalDone); set('mode', game.factor > 1 ? 'Wagnis ×2' : BIOMES[game.sec].name) }
  if (bigT > 0 && (bigT -= dt) <= 0) $('big').classList.remove('on')
  const near = marks.filter(m => m.p[2] > r.pos[2] && m.p[2] < r.pos[2] + 110); for (const [id, L] of [['gl', true], ['gr', false]] as const) { const m = near.find(m => m.left === L), p = m && gpu.project(m.p), e = $(id); e.hidden = !p; if (p) { const w = innerWidth, d = m!.p[2] - r.pos[2]; e.style.left = `${clamp(p[0] * w, 90, w - 90)}px`; e.style.top = `${clamp(p[1], .1, .8) * 100}%`; e.style.opacity = String(smooth(5, 14, d)) } }
}
function show(s: typeof state) { state = s; document.body.dataset.s = s; if (s !== 'run') keys.clear() }
function sound() { snd.mute(snd.on); $('snd').textContent = snd.on ? 'Ton aus' : 'Ton an' }
function start(s: number) { snd.start(); snd.pause(false); load(s, false); $('list').textContent = ''; ui = ''; show('run'); acc = 0; big('Gipfelgrat', innerWidth < 800 ? 'Stick nach oben zum Treten' : 'Pfeil hoch treten, Leertaste halten und loslassen zum Springen', 5); (document.activeElement as HTMLElement)?.blur() }
function pause(p: boolean) { show(p ? 'pause' : 'run'); snd.pause(p) }
function menu() { snd.pause(false); load(seed, true); show('menu'); bestLine() }
function bestLine() { const b = store.get('best.' + DAY); set('best', b ? `Deine Bestleistung heute: ${fmt(+b)} Punkte` : 'Heute noch nicht gefahren') }
function finish() {
  show('end'); const g = game, old = +(store.get('best.' + seed) ?? 0), rec = g.score > old; if (rec) store.set('best.' + seed, String(g.score))
  set('et', g.won ? 'Unten angekommen' : 'Schläuche alle'); set('es', fmt(g.score)); set('en', rec ? (old ? `Neue Bestleistung, vorher ${fmt(old)}` : 'Erste Wertung auf dieser Strecke') : `Bestleistung ${fmt(old)}`)
  $('stats').innerHTML = [['Fahrzeit', clock(g.time)], ['Beste Linie', fmt(g.best)], ['Spitze', `${Math.round(g.top * 3.6)} km/h`], ['In der Luft', `${g.airTot.toFixed(1).replace('.', ',')} s`], ['Glocken', String(g.bells)], ['Stürze', String(g.crashes)], ['Strecke', String(seed)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')
}
const code = () => { const s = ($('seed') as HTMLInputElement).value.trim(); if (!s) return 0; if (/^\d{1,9}$/.test(s)) return +s; let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return Math.abs(h) % 1e9 }
$('go').onclick = () => start(DAY); $('rand').onclick = () => start(1 + Math.floor(Math.random() * 999999)); $('own').onsubmit = e => { e.preventDefault(); const s = code(); s ? start(s) : $('seed').focus() }
$('again').onclick = $('again2').onclick = () => start(seed); $('cont').onclick = () => pause(false); $('home').onclick = $('home2').onclick = menu; $('snd').onclick = sound; $('pz').onclick = () => pause(true)

// ---------- Schleife
const H = 1 / 120; let acc = 0, lastT = 0, slowF = 0, frames = 0
function tick(dt: number) {
  const r = game.ride; slow = damp(slow, r.crashed && r.crashed < .5 && state === 'run' ? .35 : 1, 9, dt); const d = dt * slow; T += dt
  if (state === 'run' || state === 'menu' || state === 'end') { acc += state === 'end' ? 0 : d; const i = input(), so = solids(); while (acc >= H) { acc -= H; const was = r.crashed; game.step(H, i, so); if (was && !r.crashed) { rider.clear(); fresh = true } if (state === 'menu' && (game.over || r.crashed > 1 || r.wet)) { load(seed, true); break } } }
  pull(); particles(d); camera(d); snd.tick(dt, r.speed, r.ground, r.skid, r.pedal, game.flow, state === 'run', smooth(3, 4.5, r.pos[2] / SECTION)); hud(dt); stream(1)
}
function loop(t: number) {
  requestAnimationFrame(loop); const raw = (t - lastT) / 1000; lastT = t; if (state === 'pause') return; const dt = Math.min(raw, .05); tick(dt); draw(dt * slow)
  // Bildgröße an die Leistung anpassen
  if (raw < .2) { slowF = damp(slowF || raw, raw, 2, raw); if (++frames > 90) { if (slowF > .0225 && gpu.scale > .45) { gpu.scale *= .85; frames = 0 } else if (slowF < .0125 && gpu.scale < 1) { gpu.scale = Math.min(1, gpu.scale * 1.12); frames = -400 } } }
}
const test = location.hash === '#test'
const fail = (m: string) => { set('err', m); document.body.dataset.s = 'fail' }
gpu.init(m => fail('Die Grafikkarte wurde getrennt. Bitte die Seite neu laden. ' + m)).then(() => {
  if (devicePixelRatio > 1.6) gpu.scale = .75
  if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch'); bestLine(); load(DAY, true); show('menu')
  if (test) Object.assign(window, { FL: { get g() { return game }, tick, draw, start, load, show, stream, gpu, keys, get st() { return state } } }); else requestAnimationFrame(t => { lastT = t; loop(t) })
}).catch(e => { console.error(e); fail(e.message === 'nogpu' ? 'Dieser Browser bietet hier kein WebGPU an. Falllinie läuft in aktuellem Chrome und Edge sowie in Safari ab Version 26.' : 'Der Start ist fehlgeschlagen: ' + e.message) })
