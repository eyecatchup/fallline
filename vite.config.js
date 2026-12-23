import { defineConfig } from 'vite'
// Packt das Bundle in die index.html: eine einzige Datei, überall lauffähig.
const inline = {
  name: 'inline', enforce: 'post',
  generateBundle(_, b) {
    const html = b['index.html']
    for (const k of Object.keys(b)) if (b[k].type === 'chunk') {
      const code = b[k].code.replaceAll('</script', '<\\/script')
      html.source = html.source.replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
        .replace('</body>', () => `<script type="module">\n${code}\n</script>\n</body>`)
      delete b[k]
    }
  },
}
export default defineConfig({ base: './', build: { minify: false, modulePreload: false, target: 'es2022' }, plugins: [inline] })
