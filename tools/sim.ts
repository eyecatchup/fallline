// Fährt viele Strecken ohne Grafik ab: npm run sim
import { Course, FINISH } from '../src/course.ts'
import { Game } from '../src/game.ts'
import { buildChunk, CHUNK } from '../src/world.ts'
{ const c = new Course(3).finish(), t = performance.now(); for (let i = 0; i < 40; i++) buildChunk(c, i * 2); console.log('ms je Geländestück', ((performance.now() - t) / 40).toFixed(1)) }
for (let s = 1; s <= 8; s++) {
  const co = new Course(s).finish(), g = new Game(co, true), so = new Map<number, any>(); let t = 0; const why: string[] = [], tr: Record<string, number> = {}
  while (!g.over && t < 400) { const c = Math.floor(g.ride.pos[2] / CHUNK), l = [c - 1, c, c + 1].filter(i => i >= 0 && i < 105).flatMap(i => { if (!so.has(i)) so.set(i, buildChunk(co, i).solids); return so.get(i) }); g.step(1 / 120, {} as any, l); t += 1 / 120
    for (const m of g.msgs.splice(0)) { if (m.t === 'lost') why.push(m.why + '@' + Math.round(g.ride.pos[2])); if (m.t === 'trick') { const k = m.text.replace(/[\d,]+ s/, ''); tr[k] = (tr[k] ?? 0) + 1 } } }
  console.log(s, g.won ? 'ziel' : 'aus', 't', g.time.toFixed(0), 'v', (g.top * 3.6).toFixed(0), 'pkt', g.score, 'luft', g.airTot.toFixed(1), 'glocken', g.bells + '/' + co.bells.length, 'sprünge', co.jumps.length, why.join(' '), JSON.stringify(tr))
}
