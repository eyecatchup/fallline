/** Alle Klänge werden im Browser erzeugt, es gibt keine Sounddateien. */
export class Sound {
  on = true; private a?: AudioContext; private out!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private tire!: GainNode; private tireF!: BiquadFilterNode; private nb!: AudioBuffer; private click = 0; private beat = 0; private step = 0
  start() {
    if (this.a) { this.a.resume(); return }
    try {
      const a = this.a = new AudioContext(); this.out = a.createGain(); this.out.gain.value = this.on ? .7 : 0; const c = a.createDynamicsCompressor(); this.out.connect(c); c.connect(a.destination)
      this.nb = a.createBuffer(1, a.sampleRate * 2, a.sampleRate); const d = this.nb.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = l * .6 + (Math.random() * 2 - 1) * .4; d[i] = l * 1.6 }
      const loop = (type: BiquadFilterType, f: number): [GainNode, BiquadFilterNode] => { const s = a.createBufferSource(), g = a.createGain(), b = a.createBiquadFilter(); s.buffer = this.nb; s.loop = true; b.type = type; b.frequency.value = f; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(this.out); s.start(); return [g, b] }
      ;[this.wind, this.windF] = loop('bandpass', 500); [this.tire, this.tireF] = loop('lowpass', 300)
    } catch { this.a = undefined }
  }
  mute(m: boolean) { this.on = !m; if (this.a) this.out.gain.setTargetAtTime(m ? 0 : .7, this.a.currentTime, .05) }
  pause(p: boolean) { if (this.a) p ? this.a.suspend() : this.a.resume() }
  private tone(f: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0, slide = 0) {
    const a = this.a; if (!a) return; const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + .02)
  }
  private burst(f: number, dur: number, vol: number, type: BiquadFilterType = 'lowpass') {
    const a = this.a; if (!a) return; const s = a.createBufferSource(), b = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime; s.buffer = this.nb; b.type = type; b.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(b); b.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + dur)
  }
  private scale = [0, 2, 4, 7, 9]
  note(k: number) { return 293.66 * Math.pow(2, (this.scale[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5)) / 12) }
  bell(k: number) { const f = this.note(5 + k); for (const [m, v, d] of [[1, .16, 1.1], [2.01, .07, .8], [2.76, .05, .5], [5.4, .025, .25]]) this.tone(f * m, d, v) }
  land(v: number) { this.burst(190, .25, Math.min(1.2, .3 + v * .08)); this.tone(95, .18, Math.min(.5, v * .04), 'sine', 0, 42) }
  pop() { this.burst(900, .09, .2, 'bandpass') }
  crash() { this.burst(400, .6, 1.1); this.burst(2600, .25, .4, 'bandpass'); this.tone(150, .5, .3, 'triangle', 0, 40) }
  splash() { this.burst(1400, 1.6, 1); this.burst(300, .7, 1) }
  bank(n: number) { for (let i = 0; i < Math.min(6, 2 + n); i++) this.tone(this.note(5 + i * 2), .3, .09, 'triangle', i * .06) }
  gate(up: boolean) { [0, 2, 4].forEach((k, i) => this.tone(this.note(up ? k + 5 : 9 - k), .5, .12, 'triangle', i * .09)) }
  tick(dt: number, v: number, ground: boolean, skid: number, pedal: boolean, flow: number, play: boolean, night: number) {
    const a = this.a; if (!a) return; const t = a.currentTime, s = Math.min(v / 26, 1.2)
    this.wind.gain.setTargetAtTime(play ? s * s * (ground ? .32 : .55) : .05, t, .1); this.windF.frequency.setTargetAtTime(350 + s * 900, t, .1)
    this.tire.gain.setTargetAtTime(play && ground ? .12 + s * .55 + Math.min(skid * .12, .5) : 0, t, .03); this.tireF.frequency.setTargetAtTime(180 + s * 500 + skid * 220, t, .05)
    if (play && !pedal && v > 2) { this.click += dt * v * 2.4; if (this.click > 1) { this.click = 0; this.burst(4200, .012, .07, 'bandpass') } }
    // Musik: gezupfte Linie, dichter und höher mit steigendem Flow
    this.beat += dt * (play ? 1 + flow * .12 : .6); if (this.beat > .21) { this.beat = 0; const k = this.step++, bar = [0, 3, 1, 2][(k >> 4) % 4]
      if (k % 16 === 0) { this.tone(this.note(bar - 5) / 2, 2.8, .1, 'triangle'); this.tone(this.note(bar) / 2, 3, .035, 'sawtooth') }
      const pat = [0, -1, 4, 2, -1, 5, -1, 2, 0, -1, 4, -1, 7, 5, -1, 2][k % 16]; if (pat >= 0 && (k % 4 === 0 || Math.random() < .35 + flow * .6)) this.tone(this.note(bar + pat - (night > .5 ? 5 : 0)), .45, .035 + flow * .03, 'triangle')
      if (flow > .35 && k % 8 === 0) this.tone(110, .16, .22, 'sine', 0, 45); if (flow > .6 && k % 2 === 1) this.burst(7000, .03, .05, 'highpass')
    }
  }
}
