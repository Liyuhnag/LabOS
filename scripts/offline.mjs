// A single-file build lets a learner launch the simulator from disk without a server.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const read = (file) => readFileSync(join('dist', file), 'utf8')
const data = (file, mime) => 'data:' + mime + ';base64,' + readFileSync(join('dist', file)).toString('base64')
const logo = data('logo.svg', 'image/svg+xml')
const licenses = ['@fontsource-variable/jetbrains-mono', 'lucide-react', 'react', 'react-dom', 'scheduler']
  .map((name) => name + '\n' + readFileSync(join('node_modules', name, 'LICENSE'), 'utf8'))
  .join('\n')
writeFileSync('dist/NOTICE.txt', licenses)
const html = read('index.html')
  .replace(
    /<script [^>]*src="([^"]+)"[^>]*><\/script>/,
    (_, file) => '<script type="module">' + read(file).replaceAll('</script', '<\\/script') + '</script>',
  )
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, file) => {
    const css = read(file)
      .replace(/\.\.\/(ridge|datacenter|linux|kube)\.png/g, (_, name) => data(name + '.png', 'image/png'))
      .replace(/\.\/(jetbrains-[\w.-]+\.woff2)/g, (_, font) => data('assets/' + font, 'font/woff2'))
    return '<style>' + css + '</style>'
  })
  .replaceAll('./logo.svg', logo)
if (html.includes('src="./') || html.includes('href="./') || /url\(\.\.?\//.test(html)) {
  throw new Error('Offline bundle still references external files')
}
const standalone = html + '\n<!--\n' + licenses.replaceAll('-->', '-- >') + '\n-->'
// Preserve the original offline entry for learners' existing bookmarks.
writeFileSync('dist/LabOS.html', standalone)
writeFileSync(
  'dist/KubeLab.html',
  standalone.replace('<div id="root"', '<div data-default="workbench" id="root"'),
)
writeFileSync(
  'dist/LinuxLab.html',
  standalone.replace('<div id="root"', '<div data-default="linux" id="root"'),
)
