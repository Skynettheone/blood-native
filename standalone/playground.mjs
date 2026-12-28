import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync, readFileSync, copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { openProject } from '../packages/blood-native/tools/project.mjs'
import { serveWeb } from '../packages/blood-native/tools/web.mjs'

const counter = fileURLToPath(new URL('../examples/counter/src/', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'plasma-'))
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }))
const src = join(scratch, 'src')
mkdirSync(src)
writeFileSync(join(scratch, 'package.json'), '{"name":"playground"}')
for (const file of ['main.blood', 'package.blood']) copyFileSync(join(counter, file), join(src, file))
const preview = await serveWeb(openProject(scratch), 0, console.log)
const template = readFileSync(new URL('playground.html', import.meta.url), 'utf8')
const server = createServer(async (req, res) => {
  const host = '127.0.0.1:' + server.address().port
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  const finish = (status, message = '') => { res.writeHead(status); res.end(message) }
  if (req.headers.host !== host) return finish(403)
  if (req.method === 'GET' && req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return finish(200, template.replace('%PORT%', String(preview.address().port)))
  }
  if (req.url !== '/source') return finish(404)
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  const file = join(src, 'main.blood')
  if (req.method === 'GET') return finish(200, readFileSync(file))
  if (req.method !== 'POST' || req.headers.origin !== 'http://' + host || req.headers['x-plasma'] !== 'edit') return finish(403)
  try {
    const chunks = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 65536) return finish(413, 'Keep the file under 64 KiB.')
      chunks.push(chunk)
    }
    writeFileSync(file, Buffer.concat(chunks))
    finish(200, 'Sent to compiler')
  } catch {
    finish(500, 'Could not update preview')
  }
})
server.listen(0, '127.0.0.1', () => console.log('Open http://127.0.0.1:' + server.address().port))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0))
