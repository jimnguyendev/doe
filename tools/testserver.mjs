import { execFileSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, deflateRawSync, gzipSync } from 'node:zlib'

const ports = process.argv.slice(2).filter(word => !word.startsWith('--'))
const wanted = Number(ports[0] ?? 8787)
const wantedTls = Number(ports[1] ?? (wanted ? wanted + 1 : 0))
if (process.argv.includes('--with-parent')) process.stdin.on('end', () => process.exit(0)).resume()
const count = { connections: 0, requests: 0, tokens: 0, proxied: 0, paths: {} }
const users = new Map([[1, { id: 1, name: 'Ada', email: 'ada@example.com' }], [2, { id: 2, name: 'Linus', email: 'linus@example.com' }]])
let nextUser = 3
const nonces = new Set()
const tokens = new Map()

const md5 = text => createHash('md5').update(text).digest('hex')
const sha256 = data => createHash('sha256').update(data).digest('hex')
const json = (res, status, value, headers = {}) => {
  const text = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text), ...headers })
  res.end(text)
}
const body = async req => {
  const parts = []
  for await (const part of req) parts.push(part)
  return Buffer.concat(parts)
}
const echo = (req, url, data) => ({
  method: req.method, url: req.url, path: url.pathname, query: [...url.searchParams], headers: req.headers,
  http: req.httpVersion, body: data.length > 1 << 20 ? '' : data.toString(), size: data.length, sha256: sha256(data),
  cert: req.socket.getPeerCertificate?.()?.subject?.CN ?? '',
})
const fields = line => Object.fromEntries([...line.matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]+))/g)].map(m => [m[1], m[2] ?? m[3]]))
const repeat = async (res, chunk, bytes) => {
  for (let sent = 0; sent < bytes; sent += chunk.length)
    if (!res.write(chunk)) await new Promise(next => { res.once('drain', next); res.once('close', next) })
}

function digest(req, url, res) {
  const given = fields(req.headers.authorization ?? '')
  const a1 = md5('ada:Doe:made-up-pass'), a2 = md5(`${req.method}:${given.uri}`)
  const right = md5([a1, given.nonce, given.nc, given.cnonce, given.qop, a2].join(':'))
  if (nonces.has(given.nonce) && given.uri === req.url && given.response === right) return json(res, 200, { user: given.username })
  const nonce = randomBytes(8).toString('hex')
  nonces.add(nonce)
  json(res, 401, { error: 'digest wanted' }, { 'www-authenticate': `Digest realm="Doe", qop="auth", nonce="${nonce}"` })
}

function ntlm(req, res) {
  const message = Buffer.from((req.headers.authorization ?? '').replace('NTLM ', ''), 'base64')
  if (message.length < 12) return json(res, 401, {}, { 'www-authenticate': 'NTLM', connection: 'keep-alive' })
  if (message.readUInt32LE(8) === 1) {
    // Windows answers only a server that names itself and takes keys of 128 bits.
    const name = Buffer.from('DOE', 'utf16le')
    const known = Buffer.concat([...[2, 1].flatMap(kind => [Buffer.from([kind, 0, name.length, 0]), name]), Buffer.alloc(4)])
    const two = Buffer.concat([Buffer.alloc(48), name, known])
    two.write('NTLMSSP\0', 0, 'latin1'); two.writeUInt32LE(2, 8)
    two.writeUInt16LE(name.length, 12); two.writeUInt16LE(name.length, 14); two.writeUInt32LE(48, 16)
    two.writeUInt32LE(0xa08a8205, 20); randomBytes(8).copy(two, 24)
    two.writeUInt16LE(known.length, 40); two.writeUInt16LE(known.length, 42); two.writeUInt32LE(48 + name.length, 44)
    return json(res, 401, {}, { 'www-authenticate': `NTLM ${two.toString('base64')}` })
  }
  const at = message.readUInt32LE(40)
  const raw = message.subarray(at, at + message.readUInt16LE(36))
  json(res, 200, { user: message.readUInt32LE(60) & 1 ? raw.toString('utf16le') : raw.toString('latin1') })
}

function sigv4(req, url, data, res) {
  const given = fields(req.headers.authorization ?? '')
  const [key, day, area, service] = (given.Credential ?? '').split('/')
  const names = (given.SignedHeaders ?? '').split(';')
  const code = text => encodeURIComponent(text).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  const query = [...url.searchParams].map(([k, v]) => `${code(k)}=${code(v)}`).sort().join('&')
  const hash = req.headers['x-amz-content-sha256'] ?? sha256(data)
  const canonical = [req.method, url.pathname, query, ...names.map(n => `${n}:${(req.headers[n] ?? '').trim()}`), '', names.join(';'), hash].join('\n')
  const scope = `${day}/${area}/${service}/aws4_request`
  const text = ['AWS4-HMAC-SHA256', req.headers['x-amz-date'], scope, sha256(canonical)].join('\n')
  const mac = (k, s) => createHmac('sha256', k).update(s).digest()
  const signature = mac(mac(mac(mac(mac('AWS4made-up-secret', day), area), service), 'aws4_request'), text).toString('hex')
  const good = key === 'AKMADEUP' && given.Signature === signature && (hash === 'UNSIGNED-PAYLOAD' || hash === sha256(data))
  json(res, good ? 200 : 403, { good, scope, signed: names, session: req.headers['x-amz-security-token'] ?? '' })
}

function token(req, url, data, res) {
  count.tokens++
  const form = new URLSearchParams(data.toString())
  const basic = req.headers.authorization?.startsWith('Basic ') ? Buffer.from(req.headers.authorization.slice(6), 'base64').toString().split(':').map(decodeURIComponent) : null
  const [id, secret] = basic && !url.searchParams.has('body_only') ? basic : [form.get('client_id'), form.get('client_secret')]
  if (id !== 'doe' || secret !== 'made-up:secret') return json(res, 401, { error: 'invalid_client', error_description: 'Unknown client' })
  const grant = form.get('grant_type')
  if (grant === 'password' && (form.get('username') !== 'ada' || form.get('password') !== 'made-up-pass')) return json(res, 400, { error: 'invalid_grant', error_description: 'Wrong user or password' })
  if (grant !== 'password' && grant !== 'client_credentials') return json(res, 400, { error: 'unsupported_grant_type' })
  const life = Number(url.searchParams.get('life') ?? 3600)
  const made = randomBytes(12).toString('hex')
  tokens.set(made, Date.now() + life * 1000)
  setTimeout(() => json(res, 200, { access_token: made, token_type: 'Bearer', expires_in: life, scope: form.get('scope') ?? '' }), Number(url.searchParams.get('ms') ?? 0))
}

function parts(req, data) {
  const edge = Buffer.from(`--${/boundary=(.+)$/.exec(req.headers['content-type'] ?? '')?.[1]}`)
  const found = []
  for (let at = data.indexOf(edge); at >= 0;) {
    const next = data.indexOf(edge, at + edge.length)
    if (next < 0) break
    const part = data.subarray(at + edge.length + 2, next - 2), split = part.indexOf('\r\n\r\n')
    const head = part.subarray(0, split).toString(), value = part.subarray(split + 4)
    found.push({
      name: /[; ]name="([^"]*)"/.exec(head)?.[1], filename: /filename="([^"]*)"/.exec(head)?.[1] ?? '',
      mime: /content-type: (.+)/i.exec(head)?.[1] ?? '', size: value.length, sha256: sha256(value), text: value.length < 1000 ? value.toString() : '',
    })
    at = next
  }
  return found
}

function usersRoute(req, id, data, res) {
  const one = users.get(Number(id))
  if (id && !one) return json(res, 404, { error: `No user ${id}` })
  if (req.method === 'GET') return json(res, 200, one ?? [...users.values()])
  if (req.method === 'DELETE' && one) { users.delete(one.id); res.writeHead(204); return res.end() }
  let given
  try { given = JSON.parse(data.toString()) } catch { return json(res, 400, { error: 'The body is not JSON' }) }
  if (req.method === 'POST' && !id) {
    const made = { ...given, id: nextUser++ }
    users.set(made.id, made)
    return json(res, 201, made, { location: `/users/${made.id}` })
  }
  if ((req.method === 'PUT' || req.method === 'PATCH') && one) {
    const now = { ...(req.method === 'PATCH' ? one : {}), ...given, id: one.id }
    users.set(one.id, now)
    return json(res, 200, now)
  }
  json(res, 405, { error: 'Method not allowed' })
}

async function answer(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const [, first, second] = url.pathname.split('/')
  if (first !== 'stats') {
    count.requests++
    count.paths[url.pathname] = (count.paths[url.pathname] ?? 0) + 1
  }
  if (/^https?:/.test(req.url)) count.proxied++
  const q = (name, otherwise) => Number(url.searchParams.get(name) ?? otherwise)
  const data = await body(req)
  const wait = ms => new Promise(next => setTimeout(next, ms))
  switch (first) {
    case 'stats': return json(res, 200, count)
    case 'status': return json(res, Number(second), { status: Number(second) })
    case 'delay': await wait(Number(second)); return json(res, 200, { waited: Number(second) })
    case 'redirect': res.writeHead(302, { location: Number(second) > 1 ? `/redirect/${second - 1}` : '/echo' }); return res.end('on the way')
    case 'redirect-to': res.writeHead(q('code', 302), { location: url.searchParams.get('url') }); return res.end()
    case 'basic': {
      const good = req.headers.authorization === `Basic ${Buffer.from('ada:made-up-pass').toString('base64')}`
      return json(res, good ? 200 : 401, { good }, good ? {} : { 'www-authenticate': 'Basic realm="Doe"' })
    }
    case 'digest': return digest(req, url, res)
    case 'ntlm': return ntlm(req, res)
    case 'sigv4': return sigv4(req, url, data, res)
    case 'bearer': {
      const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      const good = given === 'made-up-token' || (tokens.get(given) ?? 0) > Date.now()
      return json(res, good ? 200 : 401, { good }, good ? {} : { 'www-authenticate': 'Bearer' })
    }
    case 'token': return token(req, url, data, res)
    case 'forget-tokens': tokens.clear(); return json(res, 200, {})
    case 'gzip': case 'br': case 'deflate': {
      const text = JSON.stringify({ packed: first, filler: 'doe '.repeat(q('words', 2000)) })
      const packed = { gzip: gzipSync, br: brotliCompressSync, deflate: deflateRawSync }[first](text)
      const sent = url.searchParams.has('cut') ? packed.subarray(0, packed.length >> 1) : url.searchParams.has('broken') ? Buffer.from('not packed at all') : packed
      res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': first, 'content-length': sent.length })
      return res.end(sent)
    }
    case 'big': {
      const row = i => `{"id":${i},"name":"user ${i}","email":"user${i}@example.com","score":${i}.125,"active":true,"tags":["a","b"]}`
      const block = Buffer.from(Array.from({ length: 1000 }, (_, i) => row(i)).join(',\n') + ',\n')
      res.writeHead(200, { 'content-type': 'application/json' })
      res.write('[\n')
      await repeat(res, block, q('mb', 50) * 1048576)
      return res.end(row(0) + '\n]\n')
    }
    case 'html': {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.write('<!doctype html><title>Big</title><body>\n')
      await repeat(res, Buffer.from('<p class="row">A <b>row</b> of text &amp; more</p>\n'.repeat(1000)), q('mb', 5) * 1048576)
      return res.end('</body>\n')
    }
    case 'sse': {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      for (let i = 1; i <= q('n', 5) && !res.destroyed; i++) { res.write(`id: ${i}\ndata: {"tick":${i}}\n\n`); await wait(q('ms', 200)) }
      return res.end()
    }
    case 'stream': {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' })
      for (let i = 1; i <= q('n', 20) && !res.destroyed; i++) { res.write(`{"line":${i}}\n`); await wait(q('ms', 50)) }
      return res.end()
    }
    case 'cookies':
      if (second === 'set') {
        res.writeHead(200, { 'set-cookie': [...url.searchParams].map(([k, v]) => `${k}=${v}; Path=/${v ? '' : '; Max-Age=0'}`) })
        return res.end('{}')
      }
      return json(res, 200, { cookies: Object.fromEntries((req.headers.cookie ?? '').split('; ').filter(Boolean).map(c => c.split(/=(.*)/s))) })
    case 'upload': return json(res, 200, { type: req.headers['content-type'], parts: parts(req, data) })
    case 'drop': return req.socket.destroy()
    case 'drop-midway': {
      res.writeHead(200, { 'content-type': 'text/plain', 'content-length': 1000 })
      res.write('half of it')
      return setTimeout(() => req.socket.destroy(), 50)
    }
    case 'users': return usersRoute(req, second, data, res)
    default: return json(res, 200, echo(req, url, data))
  }
}

const folder = mkdtempSync(join(tmpdir(), 'doe-testserver-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0))
const [keyFile, certFile, settings] = ['key.pem', 'cert.pem', 'openssl.cnf'].map(name => join(folder, name))
writeFileSync(settings, '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n')
const windows = process.platform === 'win32', openssl = windows ? 'openssl' : '/usr/bin/openssl'
execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', keyFile, '-out', certFile, '-config', settings], { stdio: 'ignore' })
// The TLS of Windows reads a client certificate from a P12 file alone.
const clientFile = windows ? join(folder, 'client.p12') : certFile
if (windows) execFileSync(openssl, ['pkcs12', '-export', '-inkey', keyFile, '-in', certFile, '-passout', 'pass:', '-out', clientFile], { stdio: 'ignore' })

const safe = (req, res) => answer(req, res).catch(error => { if (!res.headersSent) json(res, 500, { error: String(error) }); else res.destroy() })
const plain = http.createServer({ maxHeaderSize: 1 << 20 }, safe)
plain.on('connection', () => count.connections++)
plain.on('connect', (req, socket, head) => {
  count.proxied++
  const [host, port] = req.url.split(':')
  const far = net.connect({ port, host, family: 4 }, () => { socket.write('HTTP/1.1 200 Connection established\r\n\r\n'); far.write(head); far.pipe(socket).pipe(far) })
  far.on('error', () => socket.destroy())
  socket.on('error', () => far.destroy())
})
const secure = http2.createSecureServer({ key: readFileSync(keyFile), cert: readFileSync(certFile), allowHTTP1: true, requestCert: true, rejectUnauthorized: false }, safe)
secure.on('secureConnection', () => count.connections++)
secure.on('sessionError', () => {})

plain.listen(wanted, '127.0.0.1', () => secure.listen(wantedTls, '127.0.0.1', () => {
  console.log(JSON.stringify({ http: plain.address().port, https: secure.address().port, cert: clientFile, key: keyFile }))
}))
