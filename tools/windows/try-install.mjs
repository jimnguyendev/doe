#!/usr/bin/env node
// Runs install.ps1 against a release that this script serves from build/, once as it is and once with a wrong sum.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim()
const name = `doe-${version}-windows-x86_64.zip`, zip = readFileSync(join(root, 'build', name))
const right = createHash('sha256').update(zip).digest('hex')
let sum = right

const server = http.createServer((req, res) => {
  const files = { [`/releases/tag/v${version}`]: '', [`/releases/download/v${version}/${name}`]: zip, [`/releases/download/v${version}/SHA256SUMS`]: `${sum}  ${name}\n` }
  if (req.url === '/releases/latest') return res.writeHead(302, { location: `/releases/tag/v${version}` }).end()
  const body = files[req.url]
  res.writeHead(body === undefined ? 404 : 200, { 'content-type': 'application/octet-stream' }).end(req.method === 'HEAD' ? undefined : body)
})
await new Promise(done => server.listen(0, '127.0.0.1', done))

const work = mkdtempSync(join(tmpdir(), 'doe-install-')), to = join(work, 'programs'), script = join(work, 'install.ps1')
const given = readFileSync(join(root, 'install.ps1'), 'utf8')
const here = given.replace('https://github.com/jimnguyendev/doe\'', `http://127.0.0.1:${server.address().port}'`)
if (here === given) throw new Error('install.ps1 no longer names the repository where this expects it')
writeFileSync(script, here)
const run = (args, more = {}) => new Promise(done => spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { stdio: 'inherit', env: { ...process.env, ...more } }).on('exit', done))
const powershell = (...args) => run(args, { DOE_PREFIX: to })
const check = (what, good) => { console.log(`${good ? 'ok' : 'FAILED'}: ${what}`); if (!good) process.exitCode = 1 }

sum = '0'.repeat(64)
check('a wrong sum is refused', await powershell('-Command', `Get-Content -Raw '${script}' | Invoke-Expression`) !== 0 && !existsSync(to))
sum = right
check('a release is installed', await powershell('-Command', `Get-Content -Raw '${script}' | Invoke-Expression`) === 0 && existsSync(join(to, 'bin/doe.exe')))
check('the installed one does not install over itself', await powershell('-File', join(to, 'install.ps1')) !== 0 && existsSync(join(to, 'bin/doe.exe')))
check('it goes away again, also when nobody says where it is', await run(['-File', join(to, 'install.ps1'), '-Uninstall']) === 0 && !existsSync(to))
server.close()
rmSync(work, { recursive: true, force: true })
