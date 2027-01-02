import { execFileSync } from 'node:child_process'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, deflateRawSync, gzipSync } from 'node:zlib'

const ports = process.argv.slice(2).filter(word => !word.startsWith('--'))
const wanted = Number(ports[0] ?? 8787)
const wantedTls = Number(ports[1] ?? (wanted ? wanted + 1 : 0))
if (process.argv.includes('--with-parent')) process.stdin.on('end', () => process.exit(0)).resume()
const count = { connections: 0, requests: 0, tokens: 0, renewed: 0, signed: 0, proxied: 0, paths: {} }
const users = new Map([[1, { id: 1, name: 'Ada', email: 'ada@example.com' }], [2, { id: 2, name: 'Linus', email: 'linus@example.com' }]])
let nextUser = 3
const nonces = new Set()
const tokens = new Map()
const refreshes = new Set()
const apps = new Map(), codes = new Map(), families = new Map(), ended = new Set()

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
  for (let sent = 0; sent < bytes && !res.destroyed; sent += chunk.length)
    if (!res.write(chunk)) await new Promise(next => {
      const on = () => { res.off('drain', on); res.off('close', on); next() }
      res.once('drain', on); res.once('close', on)
    })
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
  if (url.searchParams.has('pad')) return json(res, 400, { error: 'invalid_scope', error_description: 'x'.repeat(Number(url.searchParams.get('pad'))) + secret })
  const grant = form.get('grant_type')
  if (grant === 'password' && (form.get('username') !== 'ada' || form.get('password') !== 'made-up-pass')) return json(res, 400, { error: 'invalid_grant', error_description: 'Wrong user or password' })
  if (grant === 'refresh_token') {
    if (!refreshes.delete(form.get('refresh_token'))) return json(res, 400, { error: 'invalid_grant', error_description: 'Unknown refresh token' })
    count.renewed++
  } else if (grant !== 'password' && grant !== 'client_credentials') return json(res, 400, { error: 'unsupported_grant_type' })
  const life = Number(url.searchParams.get('life') ?? 3600)
  const made = randomBytes(12).toString('hex'), more = url.searchParams.has('refresh') ? randomBytes(12).toString('hex') : ''
  if (more) refreshes.add(more)
  tokens.set(made, Date.now() + life * 1000)
  setTimeout(() => json(res, 200, { access_token: made, token_type: 'Bearer', expires_in: life, scope: form.get('scope') ?? '', ...(more ? { refresh_token: more } : {}) }), Number(url.searchParams.get('ms') ?? 0))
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

function authorize(req, url, res) {
  const q = url.searchParams, app = apps.get(q.get('client_id'))
  if (!app || q.get('redirect_uri') !== app.redirect) return json(res, 400, { error: 'invalid_request', error_description: 'This callback address was not added' })
  const back = new URL(app.redirect)
  if (q.has('state')) back.searchParams.set('state', q.get('state'))
  const refuse = (error, why) => { back.searchParams.set('error', error); back.searchParams.set('error_description', why); res.writeHead(302, { location: back.href }); res.end() }
  for (const name of ['response_type', 'client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'scope'])
    if (q.getAll(name).length > 1) return refuse('invalid_request', `${name} was given twice`)
  if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !/^[\w-]{43}$/.test(q.get('code_challenge') ?? '') || (q.get('state') ?? '').length < 22) return refuse('invalid_request', 'A code with S256 and a state is wanted')
  if (q.get('answer') === 'denied') return refuse('access_denied', 'The person said no\u001b[2J\u202e\r\nReally')
  const code = randomBytes(16).toString('hex')
  codes.set(code, { client: q.get('client_id'), redirect: app.redirect, challenge: q.get('code_challenge'), until: Date.now() + Number(q.get('code_ms') ?? 30000) })
  back.searchParams.set('code', code)
  res.writeHead(302, { location: back.href })
  res.end()
}

function grant(req, url, data, res) {
  const form = new URLSearchParams(data.toString()), no = (error, why, status = 400) => json(res, status, { error, error_description: why })
  const basic = req.headers.authorization?.startsWith('Basic ') ? Buffer.from(req.headers.authorization.slice(6), 'base64').toString().split(':').map(decodeURIComponent) : null
  const [id, secret] = basic ?? [form.get('client_id'), form.get('client_secret') ?? '']
  const app = apps.get(id)
  if (!app || app.secret !== secret) return no('invalid_client', 'Unknown client', 401)
  if (url.searchParams.has('broken')) return json(res, 503, { error: 'temporarily_unavailable' })
  let family = randomBytes(8).toString('hex')
  if (form.get('grant_type') === 'authorization_code') {
    const given = codes.get(form.get('code'))
    codes.delete(form.get('code'))
    if (url.searchParams.has('blames')) return no('invalid_grant', `Not ${form.get('code')} with ${form.get('code_verifier')} of ${secret}`)
    if (!given || given.until < Date.now() || given.client !== id) return no('invalid_grant', 'This code is unknown, used or too old')
    if (form.get('redirect_uri') !== given.redirect) return no('invalid_grant', 'Another callback address')
    if (!/^[\w.~-]{43,128}$/.test(form.get('code_verifier') ?? '') || createHash('sha256').update(form.get('code_verifier')).digest('base64url') !== given.challenge) return no('invalid_grant', 'The verifier does not fit')
    count.signed++
  } else if (form.get('grant_type') === 'refresh_token') {
    const last = families.get(form.get('refresh_token'))
    if (!last || ended.has(last.family)) return no('invalid_grant', 'Sign in once more')
    if (last.used) { ended.add(last.family); return no('invalid_grant', 'This refresh token was used before') }
    last.used = true
    family = last.family
    count.renewed++
  } else return no('unsupported_grant_type', '')
  if (url.searchParams.has('torn')) return json(res, 200, { access_token: 'made-up\r\nX-Evil: 1', token_type: 'Bearer' })
  if (url.searchParams.has('wordy')) return json(res, 400, { error: 'invalid_grant', error_description: 'word \n'.repeat(400_000) })
  const life = Number(url.searchParams.get('life') ?? 3600), made = randomBytes(16).toString('hex'), more = randomBytes(16).toString('hex')
  tokens.set(made, Date.now() + (life || 3600) * 1000)
  if (!url.searchParams.has('once')) families.set(more, { family, used: false })
  json(res, 200, { access_token: made, token_type: 'Bearer', ...(life ? { expires_in: life } : {}), ...(url.searchParams.has('once') ? {} : { refresh_token: more }) }, { 'cache-control': 'no-store' })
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
    case 'releases': return res.writeHead(302, { location: `/releases/tag/${url.pathname === '/releases/latest' ? 'v99.1.0' : 'vnext'}` }).end()
    case 'graphql': case 'ws': {
      const of = (kind, name, inner = null) => ({ kind, name, ofType: inner }), tick = { name: 'tick', args: [{ name: 'times', type: of('SCALAR', 'Int'), defaultValue: '3' }], type: of('NON_NULL', null, of('SCALAR', 'Int')) }
      const types = [...['Query', 'Subscription'].map(name => ({ kind: 'OBJECT', name, fields: [tick], interfaces: [] })), { kind: 'SCALAR', name: 'Int' }]
      return json(res, 200, { data: { __schema: { queryType: { name: 'Query' }, subscriptionType: { name: 'Subscription' }, types, directives: [] } } })
    }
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
    case 'app': apps.set(url.searchParams.get('id'), { redirect: url.searchParams.get('redirect'), secret: url.searchParams.get('secret') ?? '' }); return json(res, 200, {})
    case 'authorize': return authorize(req, url, res)
    case 'grant': return grant(req, url, data, res)
    case 'leak': return json(res, q('status', 200), { given: (req.headers.authorization ?? '').replace('Bearer ', '') })
    case 'forget-refreshes': refreshes.clear(); families.clear(); return json(res, 200, {})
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

const frame = (op, data, last = true) => {
  const n = data.length, head = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10)
  head[0] = (last ? 128 : 0) | op
  if (n < 126) head[1] = n
  else if (n < 65536) { head[1] = 126; head.writeUInt16BE(n, 2) } else { head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2) }
  return Buffer.concat([head, data])
}
const goodbye = (code, why = '') => { const data = Buffer.alloc(2 + Buffer.byteLength(why)); data.writeUInt16BE(code); data.write(why, 2); return frame(8, data) }

function readFrames(socket, first, take) {
  let parts = [first], have = first.length
  const more = () => {
    for (;;) {
      if (parts.length > 1 && (parts[0].length < 14 || have >= wantedBytes)) parts = [Buffer.concat(parts)]
      const b = parts[0]
      if (b.length < 2) return
      const short = b[1] & 127, at = short < 126 ? 2 : short === 126 ? 4 : 10
      if (b.length < at + 4) return
      const n = short < 126 ? short : short === 126 ? b.readUInt16BE(2) : Number(b.readBigUInt64BE(2))
      wantedBytes = at + 4 + n
      if (b.length < wantedBytes) return
      if (!(b[1] & 128)) return socket.end(goodbye(1002, 'not masked'))
      const mask = b.subarray(at, at + 4), data = Buffer.from(b.subarray(at + 4, wantedBytes))
      for (let i = 0; i < n; i++) data[i] ^= mask[i & 3]
      parts = [b.subarray(wantedBytes)]; have -= wantedBytes; wantedBytes = 0
      take(b[0] & 15, data)
    }
  }
  let wantedBytes = 0
  socket.on('data', b => { parts.push(b); have += b.length; more() })
  more()
}

function websocket(req, socket, head) {
  const url = new URL(req.url, 'http://localhost'), what = url.pathname.split('/')[2], q = name => url.searchParams.get(name)
  count.paths[url.pathname] = (count.paths[url.pathname] ?? 0) + 1
  socket.on('error', () => {})
  if (what === 'silent') return
  if (what === 'garbage') return socket.end('SSH-2.0-OpenSSH_9.9\r\n')
  if (what === 'half-head') return socket.end('HTTP/1.1 101 Switching')
  if (what === 'hang-up') return socket.destroy()
  if (what === 'refuse') {
    const words = 'no such socket here. '.repeat(Number(q('n') ?? 1))
    const more = (q('to') ? `Location: ${q('to')}\r\n` : '') + (q('cookie') ? `Set-Cookie: ${q('cookie')}\r\n` : '')
    if (q('chunked')) socket.write(`HTTP/1.1 ${q('code')} No\r\n${more}Content-Type: text/plain\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n${words.slice(0, 5)}\r\n${(words.length - 5).toString(16)}\r\n${words.slice(5)}\r\n0\r\n\r\n`)
    else socket.write(`HTTP/1.1 ${q('code')} No\r\n${more}Content-Type: text/plain\r\nContent-Length: ${words.length}\r\n\r\n${words}`)
    return
  }
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  const offer = req.headers['sec-websocket-protocol']?.split(/, */) ?? []
  const lines = ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${what === 'bad-accept' ? 'bWFkZSB1cA==' : accept}`]
  if (offer.length || q('protocol')) lines.push(`Sec-WebSocket-Protocol: ${q('protocol') ?? offer.at(-1)}`)
  if (q('cookie')) lines.push(`Set-Cookie: ${q('cookie')}`)
  if (what === 'extension') lines.push('Sec-WebSocket-Extensions: permessage-deflate')
  const hello = Buffer.from((q('early') ? 'HTTP/1.1 103 Early Hints\r\nLink: </a>\r\n\r\n' : '') + lines.join('\r\n') + '\r\n\r\n')
  const text = words => frame(1, Buffer.from(words))
  if (what === 'raw') socket.write(Buffer.concat([hello, Buffer.from(q('hex'), 'hex')]))
  else if (what === 'slowly') { const all = Buffer.concat([hello, Buffer.from(q('hex'), 'hex')]); let at = 0; const t = setInterval(() => { if (at < all.length && !socket.destroyed) socket.write(all.subarray(at, ++at)); else clearInterval(t) }, 1) }
  else if (what === 'about') socket.write(Buffer.concat([hello, text(JSON.stringify({ url: req.url, headers: req.headers, cert: socket.getPeerCertificate?.()?.subject?.CN ?? '' }))]))
  else socket.write(hello)
  if (what === 'drop') return setTimeout(() => socket.destroy(), 30)
  if (what === 'bye') socket.write(goodbye(Number(q('code')), q('why') ?? ''))
  if (what === 'ping') for (let i = 0; i < 3; i++) socket.write(frame(9, Buffer.from(`ping ${i}`)))
  if (what === 'flood') { const block = frame(2, Buffer.alloc(Number(q('size') ?? 1 << 20), 7)); repeat(socket, block, block.length * Number(q('n'))).then(() => socket.write(text('done'))) }
  readFrames(socket, head, (op, data) => {
    if (op === 8 && what === 'no-goodbye') return
    if (op === 8) { count.closes = [...(count.closes ?? []), { code: data.length ? data.readUInt16BE(0) : 0, why: data.subarray(2).toString() }]; return socket.end(frame(8, data)) }
    if (op === 10) return socket.write(text(`pong ${data}`))
    if (op === 9) return socket.write(frame(10, data))
    if (what === 'graphql') {
      const said = JSON.parse(data), tell = words => socket.write(text(JSON.stringify(words)))
      if (said.type === 'connection_init') { tell({ type: 'ping' }); return tell({ type: 'connection_ack' }) }
      if (said.type !== 'subscribe') return
      const { id, payload } = said
      if (payload.query.includes('nothing')) return tell({ id, type: 'error', payload: [{ message: 'no such field' }] })
      if (payload.query.includes('quiet')) { const beat = setInterval(() => tell({ type: 'ping' }), 50); return socket.on('close', () => clearInterval(beat)) }
      for (let i = 1; i <= payload.variables.times; i++) tell({ id, type: 'next', payload: { data: { tick: i } } })
      return tell({ id, type: 'complete' })
    }
    if (what === 'pieces') {
      const third = Math.ceil(data.length / 3)
      socket.write(Buffer.concat([frame(op, data.subarray(0, third), false), frame(9, Buffer.from('between')), frame(0, data.subarray(third, 2 * third), false), frame(0, data.subarray(2 * third))]))
    } else if (what === 'sum') socket.write(text(JSON.stringify({ op, size: data.length, sha256: sha256(data) })))
    else socket.write(frame(op, data))
  })
}

const varint = n => n < 128 ? [n] : [n & 127 | 128, ...varint(n >> 7)]
const field = (n, value) => typeof value === 'number' ? Buffer.from([...varint(n << 3), ...varint(value)]) : (value = Buffer.from(value), Buffer.concat([Buffer.from([...varint(n << 3 | 2), ...varint(value.length)]), value]))
const proto = (...all) => Buffer.concat(all.map(([n, value]) => field(n, value)))
const noteField = (name, number, type) => [2, proto([1, name], [3, number], [4, 1], [5, type])]
const method = (name, ...streams) => [2, proto([1, name], [2, '.shop.Note'], [3, '.shop.Note'], ...streams.map(n => [n, 1]))]
const ECHO = proto([1, 'shop/echo.proto'], [2, 'shop'], [4, proto([1, 'Note'], noteField('text', 1, 9), noteField('stars', 2, 5))], [6, proto([1, 'Echo'], method('Unary'), method('ClientStream', 5), method('Both', 5, 6), method('Fail'), method('Never', 6))], [12, 'proto3'])

const message = (data, packed = 0) => { const head = Buffer.alloc(5); head[0] = packed; head.writeUInt32BE(data.length, 1); return Buffer.concat([head, data]) }

async function grpc(stream, headers) {
  const url = new URL(headers[':path'], 'http://localhost'), method = url.pathname.split('/').at(-1)
  count.paths[url.pathname] = (count.paths[url.pathname] ?? 0) + 1
  stream.on('error', () => {})
  stream.removeAllListeners('wantTrailers') // the secure server has already put its own there
  const begin = (more = {}) => stream.respond({ ':status': 200, 'content-type': 'application/grpc', ...more }, { waitForTrailers: true })
  const trailers = more => { stream.once('wantTrailers', () => stream.sendTrailers(more)); stream.end() }
  const good = { 'grpc-status': '0' }
  const messages = async function* () {
    let parts = [], have = 0, wanted = 5
    for await (const part of stream) {
      parts.push(part); have += part.length
      while (have >= wanted) {
        const all = Buffer.concat(parts), n = 5 + all.readUInt32BE(1)
        if (have >= n) { yield all.subarray(5, n); parts = [all.subarray(n)]; have -= n; wanted = 5 } else { parts = [all]; wanted = n }
      }
    }
  }
  switch (method) {
    case 'ServerReflectionInfo': if (headers['x-older'] && url.pathname.includes('.v1.')) return stream.respond({ ':status': 200, 'content-type': 'application/grpc', 'grpc-status': '12' }, { endStream: true }); begin(); for await (const m of messages()) stream.write(message(m[0] === 58 ? field(6, field(1, field(1, 'shop.Echo'))) : field(4, field(1, ECHO)))); return trailers(good)
    case 'Unary': begin(); for await (const m of messages()) stream.write(message(m)); return trailers(good)
    case 'About': begin(); stream.write(message(Buffer.from(JSON.stringify(headers)))); return trailers({ ...good, 'x-after': 'seen' })
    case 'ServerStream': {
      const given = messages(), n = Number((await given.next()).value)
      begin()
      for (let i = 1; i <= n && !stream.destroyed; i++) { stream.write(message(Buffer.from(`tick ${i}`))); await new Promise(next => setTimeout(next, 10)) }
      return trailers(good)
    }
    case 'ClientStream': {
      let n = 0, size = 0
      for await (const m of messages()) { n++; size += m.length }
      begin(); stream.write(message(Buffer.from(`${n} messages, ${size} bytes`)))
      return trailers(good)
    }
    case 'Both': begin(); for await (const m of messages()) stream.write(message(m)); return trailers(good)
    case 'Fail': begin(); return trailers({ 'grpc-status': '5', 'grpc-message': 'no user %22Ng%E1%BB%8Dc%22%0Ahere, made-up-secret' })
    case 'Refuse': stream.respond({ ':status': 200, 'content-type': 'application/grpc', 'grpc-status': headers['x-status'] ?? '7', 'grpc-message': 'not for you' }, { endStream: true }); return
    case 'Early': begin(); return trailers({ 'grpc-status': '3', 'grpc-message': 'enough' })
    case 'Break': begin(); stream.write(message(Buffer.from('half'))); return setTimeout(() => stream.session?.destroy(), 30)
    case 'Reset': begin(); stream.write(message(Buffer.from('half'))); return setTimeout(() => stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR), 30)
    case 'NoStatus': stream.respond({ ':status': 200, 'content-type': 'application/grpc' }); return stream.end(message(Buffer.from('one')))
    case 'Cut': begin(); stream.write(message(Buffer.from('whole message')).subarray(0, 9)); return trailers(good)
    case 'Zip': begin({ 'grpc-encoding': 'gzip' }); stream.write(message(gzipSync(Buffer.from('packed '.repeat(1000))), 1)); stream.write(message(Buffer.from('plain'))); return trailers(good)
    case 'BadZip': begin({ 'grpc-encoding': 'gzip' }); stream.write(message(Buffer.from('not gzip'), 1)); return trailers(good)
    case 'Snappy': begin({ 'grpc-encoding': 'snappy' }); stream.write(message(Buffer.from('????'), 1)); return trailers(good)
    case 'TooBig': begin(); stream.write(Buffer.from([0, 5, 0, 0, 0])); return
    case 'Html': stream.respond({ ':status': 502, 'content-type': 'text/html' }); return stream.end('<h1>Bad gateway</h1>'.repeat(2000))
    case 'Never': return
    case 'Slow': begin(); await new Promise(next => setTimeout(next, 600)); stream.write(message(Buffer.from('late'))); return trailers(good)
    case 'Flood': begin(); await repeat(stream, message(Buffer.alloc(1 << 20, 7)), Number(headers['x-mb']) << 20); return trailers(good)
    default: stream.respond({ ':status': 200, 'content-type': 'application/grpc', 'grpc-status': '12' }, { endStream: true })
  }
}
const isGrpc = headers => headers['content-type']?.startsWith('application/grpc')

const folder = mkdtempSync(join(tmpdir(), 'doe-testserver-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0))
const [keyFile, certFile, settings] = ['key.pem', 'cert.pem', 'openssl.cnf'].map(name => join(folder, name))
writeFileSync(settings, '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\n')
const openssl = process.platform === 'win32' ? 'openssl' : '/usr/bin/openssl'
execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', keyFile, '-out', certFile, '-config', settings], { stdio: 'ignore' })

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
const secure = http2.createSecureServer({ key: readFileSync(keyFile), cert: readFileSync(certFile), allowHTTP1: true, requestCert: true, rejectUnauthorized: false }, (req, res) => (req.stream && isGrpc(req.headers) ? grpc(req.stream, req.headers) : safe(req, res)))
secure.on('secureConnection', () => count.connections++)
secure.on('sessionError', () => {})
plain.on('upgrade', websocket)
secure.on('upgrade', websocket)
const clear = http2.createServer()
clear.on('stream', (stream, headers) => grpc(stream, headers).catch(() => stream.destroy()))
clear.on('sessionError', () => {})
const old = https.createServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, safe)

const ready = [[plain, wanted], [secure, wantedTls], [clear, 0], [old, 0]].map(([server, port]) => new Promise(next => server.listen(port, '127.0.0.1', next)))
await Promise.all(ready)
console.log(JSON.stringify({ http: plain.address().port, https: secure.address().port, grpc: clear.address().port, old: old.address().port, cert: certFile, key: keyFile }))
