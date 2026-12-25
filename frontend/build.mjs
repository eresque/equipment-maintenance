import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

const { metafile } = await build({
  entryPoints: { app: 'src/main.tsx' },
  outdir: 'dist',
  entryNames: 'assets/[name]-[hash]',
  assetNames: 'assets/[name]-[hash]',
  loader: { '.woff': 'file', '.woff2': 'file' },
  metafile: true,
  bundle: true,
  minify: true,
})
const entry = Object.keys(metafile.outputs).find((key) => metafile.outputs[key].entryPoint)
const css = metafile.outputs[entry].cssBundle
const url = (file) => file.replace(/^dist\//, '/')
const html = await readFile('index.html', 'utf8')
await writeFile('dist/index.html', html.replace('{{js}}', url(entry)).replace('{{css}}', url(css)))
