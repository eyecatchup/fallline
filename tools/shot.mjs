// Bilder ohne Fenster: node tools/shot.mjs ausgabeordner [breite hoehe]
import puppeteer from 'puppeteer-core'
const [out, W = 1280, H = 720] = process.argv.slice(2)
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--allow-file-access-from-files'], protocolTimeout: 300000 })
const p = await b.newPage(); await p.setViewport({ width: +W, height: +H }); p.on('console', m => console.log(m.type(), m.text())); p.on('pageerror', e => console.log('ERR', e.message))
await p.goto('file://' + process.cwd() + '/dist/index.html#test', { waitUntil: 'domcontentloaded' })
await p.waitForFunction('window.FL || document.body.dataset.s==="fail"', { timeout: 120000 })
if (!await p.evaluate('!!window.FL')) { console.log(await p.evaluate('document.getElementById("err").textContent')); process.exit(1) }
const snap = async n => { const k = await p.evaluate(async () => { FL.stream(30); FL.draw(1 / 60); await FL.gpu.idle(); const t = performance.now(); FL.draw(1e-4); const cv = document.getElementById('cv'), u = cv.toDataURL('image/jpeg', .92); let im = document.getElementById('im'); if (!im) { im = new Image(); im.id = 'im'; im.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-2'; document.body.prepend(im); cv.style.opacity = 0; document.body.style.isolation = 'isolate' } im.src = u; await im.decode(); return [u.length, Math.round(performance.now() - t)] }); console.log(n, ...k); await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 88 }) }
await p.evaluate(() => { for (let i = 0; i < 40; i++) FL.tick(1 / 60) }); await snap('menu')
await p.evaluate(() => { FL.start(20261223); FL.g.auto = true })
const go = (z, cond = '1') => p.evaluate((z, c) => { const f = new Function('r', 'return ' + c); let n = 0; while (n++ < 14000 && !FL.g.over && !(FL.g.ride.pos[2] > z && f(FL.g.ride))) FL.tick(1 / 60) }, z, cond)
const list = (process.env.SHOTS || '60;200:!r.ground&&r.airT>.5;530;760;1000:!r.ground&&r.airT>.45;1300;1560:!r.ground&&r.airT>.4;1900;2150:!r.ground&&r.airT>.5;2450;2795:!r.ground&&r.airT>.45').split(';')
for (const s of list) { const [z, c] = s.split(':'); await go(+z, c); await snap('z' + z) }
await b.close()
