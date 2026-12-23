import { Biome } from './course.ts'
import { MeshName, STRIDE, buildMeshes } from './meshes.ts'
import { FX, INST, POST, SKY, TERRAIN } from './shaders.ts'
import { Batch, ChunkData, VSTRIDE, chunkIndices } from './world.ts'
import { V3, cross, mad, mat4mul, norm, ortho, persp, view } from './math.ts'

export interface Cam { eye: V3; fwd: V3; up: V3; tan: number }
interface GChunk { i: number; v: GPUBuffer; n: GPUBuffer; ranges: [MeshName, number, number][] }
const SMALL = new Set<MeshName>(['grass', 'flower'])

export class Gpu {
  chunks = new Map<number, GChunk>()
  scale = 1
  private dev!: GPUDevice; private ctx!: GPUCanvasContext; private fmt!: GPUTextureFormat
  private ubo!: GPUBuffer; private u = new Float32Array(76)
  private idx!: GPUBuffer; private nIdx = 0; private mesh!: GPUBuffer; private range!: Record<MeshName, [number, number]>
  private dyn!: GPUBuffer; private fx!: GPUBuffer
  private P: Record<string, GPURenderPipeline> = {}; private bg!: Record<string, GPUBindGroup>
  private smap!: GPUTexture; private tex: GPUTexture[] = []; private w = 0; private h = 0; private lin!: GPUSampler
  constructor(private cv: HTMLCanvasElement) {}
  async init(lost: (m: string) => void) {
    if (!navigator.gpu) throw new Error('nogpu')
    const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) throw new Error('nogpu')
    const d = this.dev = await ad.requestDevice(); d.lost.then(i => { if (i.reason !== 'destroyed') lost(i.message) }); d.onuncapturederror = e => console.error(e.error.message)
    this.ctx = this.cv.getContext('webgpu') as GPUCanvasContext; this.fmt = navigator.gpu.getPreferredCanvasFormat(); this.ctx.configure({ device: d, format: this.fmt, alphaMode: 'opaque' })
    this.ubo = d.createBuffer({ size: this.u.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    const ix = chunkIndices(); this.nIdx = ix.length; this.idx = this.buf(ix, GPUBufferUsage.INDEX)
    const m = buildMeshes(); this.mesh = this.buf(m.data, GPUBufferUsage.VERTEX); this.range = m.range
    this.dyn = d.createBuffer({ size: 64 * 1200, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); this.fx = d.createBuffer({ size: 32 * 600, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST })
    this.smap = d.createTexture({ size: [2048, 2048], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING })
    this.lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' })
    const at = (off: number[], size: number[], first = 0): GPUVertexAttribute[] => off.map((o, i) => ({ shaderLocation: first + i, offset: o * 4, format: `float32x${size[i]}` as GPUVertexFormat }))
    const tv: GPUVertexBufferLayout[] = [{ arrayStride: VSTRIDE * 4, attributes: at([0, 3, 6], [3, 3, 4]) }], ts: GPUVertexBufferLayout[] = [{ arrayStride: VSTRIDE * 4, attributes: at([0], [3]) }]
    const iv: GPUVertexBufferLayout[] = [{ arrayStride: STRIDE * 4, attributes: at([0, 3, 6], [3, 3, 2]) }, { arrayStride: 64, stepMode: 'instance', attributes: at([0, 4, 8, 12], [4, 4, 4, 4], 3) }]
    const mod = (c: string) => d.createShaderModule({ code: c }), T = mod(TERRAIN), I = mod(INST), S = mod(SKY), F = mod(FX), Q = mod(POST)
    const ds = (w = true, c: GPUCompareFunction = 'less'): GPUDepthStencilState => ({ format: 'depth32float', depthWriteEnabled: w, depthCompare: c })
    const mk = (m: GPUShaderModule, b: GPUVertexBufferLayout[], fs = 'fs', o: Partial<GPURenderPipelineDescriptor> = {}, blend?: GPUBlendState) => d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m, entryPoint: 'vs', buffers: b }, fragment: { module: m, entryPoint: fs, targets: [{ format: 'rgba16float', blend }] }, multisample: { count: 4 }, depthStencil: ds(), ...o })
    const sh = (m: GPUShaderModule, b: GPUVertexBufferLayout[]) => d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m, entryPoint: 'vsS', buffers: b }, depthStencil: { ...ds(), depthBias: 2, depthBiasSlopeScale: 1.5 } })
    const po = (fs: string, f: GPUTextureFormat) => d.createRenderPipelineAsync({ layout: 'auto', vertex: { module: Q, entryPoint: 'vs' }, fragment: { module: Q, entryPoint: fs, targets: [{ format: f }] } })
    const [ter, ins, sky, fx, tsh, ish, down, post] = await Promise.all([mk(T, tv), mk(I, iv), mk(S, [], 'fs', { depthStencil: ds(false, 'less-equal') }),
      mk(F, [{ arrayStride: 32, stepMode: 'instance', attributes: at([0, 4], [4, 4]) }], 'fs', { depthStencil: ds(false) }, { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } }),
      sh(T, ts), sh(I, iv), po('down', 'rgba16float'), po('fs', this.fmt)])
    this.P = { ter, ins, sky, fx, tsh, ish, down, post }
  }
  private buf(a: Float32Array | Uint32Array, usage: number) { const b = this.dev.createBuffer({ size: Math.max(16, a.byteLength), usage, mappedAtCreation: true }); new Uint8Array(b.getMappedRange()).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); b.unmap(); return b }
  upload(c: ChunkData) { this.drop(c.i); const p = c.inst.pack(); this.chunks.set(c.i, { i: c.i, v: this.buf(c.verts, GPUBufferUsage.VERTEX), n: this.buf(p.data, GPUBufferUsage.VERTEX), ranges: p.ranges }) }
  drop(i: number) { const c = this.chunks.get(i); if (c) { c.v.destroy(); c.n.destroy(); this.chunks.delete(i) } }
  private size() {
    const w = Math.max(16, Math.round(this.cv.clientWidth * devicePixelRatio * this.scale)), h = Math.max(16, Math.round(this.cv.clientHeight * devicePixelRatio * this.scale))
    if (w === this.w && h === this.h) return
    this.w = this.cv.width = w; this.h = this.cv.height = h; this.tex.forEach(t => t.destroy()); const d = this.dev, R = GPUTextureUsage.RENDER_ATTACHMENT
    const t = (f: GPUTextureFormat, u: number, s = 1, k = 1) => d.createTexture({ size: [Math.ceil(w / k), Math.ceil(h / k)], format: f, usage: u, sampleCount: s })
    this.tex = [t('rgba16float', R, 4), t('depth32float', R, 4), t('rgba16float', R | GPUTextureUsage.TEXTURE_BINDING), t('rgba16float', R | GPUTextureUsage.TEXTURE_BINDING, 1, 4)]
    const g = (p: string, e: (GPUBindingResource | null)[]) => d.createBindGroup({ layout: this.P[p].getBindGroupLayout(0), entries: e.flatMap((r, binding) => r ? [{ binding, resource: r }] : []) })
    const U = { buffer: this.ubo }, sm = this.smap.createView(), cs = d.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' }), hdr = this.tex[2].createView()
    this.bg = { ter: g('ter', [U, sm, cs]), ins: g('ins', [U, sm, cs]), sky: g('sky', [U]), fx: g('fx', [U]), tsh: g('tsh', [U]), ish: g('ish', [U]), down: g('down', [null, hdr, this.lin]), post: g('post', [U, hdr, this.lin, this.tex[3].createView()]) }
  }
  render(cam: Cam, focus: V3, b: Biome, t: number, speed: number, dyn: Batch, fx: Float32Array, nfx: number) {
    this.size(); const d = this.dev, asp = this.w / this.h, tx = cam.tan * asp
    const sun: V3 = [Math.sin(b.az) * Math.cos(b.el), Math.sin(b.el), Math.cos(b.az) * Math.cos(b.el)]
    const vp = mat4mul(persp(cam.tan, asp, .12, 1500), view(cam.eye, cam.fwd, cam.up))
    // Schattenkarte auf ganze Texel rasten, sonst flimmern die Kanten
    const S = 52, r = norm(cross(sun, [0, 1, 0])), u = cross(r, sun), tl = S * 2 / 2048
    let c = mad(focus, [cam.fwd[0], 0, cam.fwd[2]], 26); const cr = c[0] * r[0] + c[1] * r[1] + c[2] * r[2], cu = c[0] * u[0] + c[1] * u[1] + c[2] * u[2]
    c = mad(mad(c, r, Math.round(cr / tl) * tl - cr), u, Math.round(cu / tl) * tl - cu)
    const lvp = mat4mul(ortho(S, 1, 420), view(mad(c, sun, 220), [-sun[0], -sun[1], -sun[2]], [0, 1, 0]))
    const rt = norm(cross(cam.fwd, cam.up)), up = cross(rt, cam.fwd)
    this.u.set([...vp, ...lvp, ...cam.eye, t % 1000, ...rt, tx, ...up, cam.tan, ...cam.fwd, 0, ...sun, b.dens, ...b.sun, 0, ...b.top, 0, ...b.hor, 0, ...b.fog, 0, ...b.amb, 0, speed, 0, 0, cam.eye[1]])
    d.queue.writeBuffer(this.ubo, 0, this.u); const D = dyn.pack(); d.queue.writeBuffer(this.dyn, 0, D.data); if (nfx) d.queue.writeBuffer(this.fx, 0, fx as Float32Array<ArrayBuffer>, 0, nfx * 8)
    const e = d.createCommandEncoder(), ci = Math.floor(focus[2] / 32), cs = [...this.chunks.values()].sort((a, b) => Math.abs(a.i - ci) - Math.abs(b.i - ci))
    const draw = (p: GPURenderPassEncoder, sh: boolean) => {
      const list = cs.filter(c => sh ? c.i >= ci - 2 && c.i <= ci + 3 : c.i >= ci - 2)
      p.setPipeline(this.P[sh ? 'tsh' : 'ter']); p.setBindGroup(0, this.bg[sh ? 'tsh' : 'ter']); p.setIndexBuffer(this.idx, 'uint32')
      for (const c of list) { p.setVertexBuffer(0, c.v); p.drawIndexed(this.nIdx) }
      p.setPipeline(this.P[sh ? 'ish' : 'ins']); p.setBindGroup(0, this.bg[sh ? 'ish' : 'ins']); p.setVertexBuffer(0, this.mesh)
      const go = (b: GPUBuffer, rs: [MeshName, number, number][], small: boolean) => { p.setVertexBuffer(1, b); for (const [m, f, n] of rs) if (small || !SMALL.has(m)) p.draw(this.range[m][1], n, this.range[m][0], f) }
      if (D.data.length) go(this.dyn, D.ranges, true)
      for (const c of list) go(c.n, c.ranges, !sh && c.i <= ci + 4)
    }
    const s = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.smap.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }); draw(s, true); s.end()
    const m = e.beginRenderPass({ colorAttachments: [{ view: this.tex[0].createView(), resolveTarget: this.tex[2].createView(), loadOp: 'clear', storeOp: 'discard' }], depthStencilAttachment: { view: this.tex[1].createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } })
    draw(m, false); m.setPipeline(this.P.sky); m.setBindGroup(0, this.bg.sky); m.draw(3)
    if (nfx) { m.setPipeline(this.P.fx); m.setBindGroup(0, this.bg.fx); m.setVertexBuffer(0, this.fx); m.draw(6, nfx) } m.end()
    const q = (v: GPUTextureView, n: string) => { const p = e.beginRenderPass({ colorAttachments: [{ view: v, loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(this.P[n]); p.setBindGroup(0, this.bg[n]); p.draw(3); p.end() }
    q(this.tex[3].createView(), 'down'); q(this.ctx.getCurrentTexture().createView(), 'post')
    d.queue.submit([e.finish()]); this.vp = vp
  }
  private vp: number[] = []
  idle() { return this.dev.queue.onSubmittedWorkDone() }
  /** Weltpunkt nach Bildschirm (0..1), null hinter der Kamera. */
  project(p: V3): [number, number] | null { const m = this.vp; if (!m.length) return null; const q = [0, 1, 3].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); return q[2] < .5 ? null : [q[0] / q[2] * .5 + .5, .5 - q[1] / q[2] * .5] }
}
