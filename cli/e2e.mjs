import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const binary = resolve(process.argv[2] ?? 'build/doe')
const here = dirname(fileURLToPath(import.meta.url))
const windows = process.platform === 'win32'
const top = mkdtempSync(join(windows ? realpathSync.native(tmpdir()) : tmpdir(), 'doe-e2e-'))
const ws = join(top, 'shop')
const state = join(top, 'state')
const secret = `made-up-${randomBytes(8).toString('hex')}`

const env = { ...process.env, DOE_STATE: state, DOE_HOME: join(top, 'home'), DOE_OPEN: windows ? join(process.env.ProgramFiles, 'Git/usr/bin/true.exe') : '/usr/bin/true' }
for (const name of ['DOE_AGENT', 'CLAUDECODE', 'CODEX_SANDBOX', 'CURSOR_AGENT', 'GEMINI_CLI', 'OPENCODE', 'AI_AGENT']) delete env[name]

let checks = 0
const failures = []
const ok = (what, good, shown) => {
  checks++
  if (!good) failures.push(`${what}\n${shown ?? ''}`)
}

const server = spawn('node', [join(here, '../tools/testserver.mjs'), '0', '0', '--with-parent'], { stdio: ['pipe', 'pipe', 'inherit'] })
const ports = await new Promise(done => createInterface({ input: server.stdout }).once('line', line => done(JSON.parse(line))))
const base = `http://127.0.0.1:${ports.http}`
const stats = async () => (await fetch(`${base}/stats`, { headers: { connection: 'close' } })).json()

const doe = (args, code = 0, options = {}) => {
  const ran = spawnSync(binary, args, { cwd: options.cwd ?? ws, env: { ...env, ...options.env }, input: options.input ?? '', encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 25 })
  const shown = `  $ doe ${args.join(' ')}\n  exit ${ran.status}\n  stdout: ${ran.stdout?.slice(0, 600)}\n  stderr: ${ran.stderr?.slice(0, 600)}`
  ok(`exit ${code}: doe ${args.join(' ')}`, ran.status === code, shown)
  ok(`no secret printed: doe ${args.join(' ')}`, !`${ran.stdout}${ran.stderr}`.includes(secret), shown)
  return { out: ran.stdout ?? '', err: ran.stderr ?? '', shown }
}
const json = args => JSON.parse(doe([...args, '--json']).out)
const night = { env: { DOE_AGENT: 'Night shift' } }
const has = (ran, text, where = 'out') => ok(`${where} has ${text}`, ran[where].includes(text), ran.shown)

const wellFormed = path => windows
  ? spawnSync('powershell', ['-NoProfile', '-Command', '$x = New-Object Xml.XmlDocument; $x.Load($env:XML_FILE)'], { env: { ...process.env, XML_FILE: path } }).status === 0
  : spawnSync('/usr/bin/xmllint', ['--noout', path]).status === 0

const everyFile = folder => readdirSync(folder).flatMap(name => {
  const path = join(folder, name)
  return statSync(path).isDirectory() ? everyFile(path) : [path]
})

const commandLine = async () => {
  has(doe(['ls'], 2, { cwd: top }), 'doe init', 'err')
  doe(['init', ws], 0, { cwd: top })
  doe(['init', ws], 2, { cwd: top })
  doe(['env', 'set', 'base', base])
  has(doe(['new', 'users/list', '{{base}}/users', '--expect', 'status == 200']), 'users/list')
  doe(['new', 'users/create', '{{base}}/users', '-d', '{"name":"Grace"}', '--expect', 'status == 201', '--expect', 'json.id exists', '--capture', 'user_id=json.id'])
  doe(['new', 'users/get', '{{base}}/users/{{user_id}}', '--expect', 'json.name == Grace'])
  doe(['new', 'users/bad', '{{base}}/status/500', '--expect', 'status == 200'])
  doe(['new', 'users/bad'], 2)
  doe(['new', 'users/x', '--nonsense'], 2)
  has(doe(['ls']), 'POST    users/create')

  const created = doe(['send', 'users/create'])
  has(created, '201 Created')
  has(created, 'captured: user_id')
  has(doe(['send', 'users/get']), '"Grace"')
  has(doe(['send', 'users/bad'], 1), '✗ status == 200')
  const all = doe(['run', 'users'], 1)
  has(all, '4 sent: 3 passed, 1 failed')

  doe(['new', 'loose', '{{base}}/{{nope}}'])
  const before = await stats()
  has(doe(['send', 'loose'], 2), 'nope has no value in dev', 'err')
  ok('nothing is sent while a name is missing', (await stats()).requests === before.requests)
  doe(['send', 'loose', '--var', 'nope=echo'])
  const made = doe(['send', 'loose', '--var', 'nope=echo?mail={{$randomEmail}}', '--pick', 'json.query[0][1]'])
  ok('a made-up address of mail', /^[\w.]+@example\.com\n$/.test(made.out), made.shown)
  doe(['new', 'silent', 'http://127.0.0.1:1/'])
  has(doe(['send', 'silent'], 3), 'Nothing is listening')

  doe(['set', 'users/list', '-q', 'page=2', '-H', 'X-Trace: abc'])
  has(doe(['show', 'users/list']), 'page = "2"')
  has(doe(['mv', 'users/bad', 'users/broken']), 'users/broken')
  doe(['rm', 'users/broken'])
  doe(['show', 'users/broken'], 2)
  doe(['cp', 'users/list', 'users/list-again'])
  doe(['rm', 'users/list-again', 'loose', 'silent'])

  doe(['new', 'byid', '{{base}}/users/:id'])
  has(doe(['send', 'byid'], 2), 'The address has :id and no value for it', 'err')
  doe(['set', 'byid', '--path', 'id={{user_id}}'])
  has(doe(['send', 'byid']), '"Grace"')
  has(doe(['send', 'byid', '--path', 'id=1']), '"Ada"')
  has(doe(['set', 'byid', '--path', 'nope=1'], 2), 'It has only :id', 'err')
  has(doe(['show', 'byid']), '[path]\nid = "{{user_id}}"')
  doe(['rm', 'byid'])

  has(doe(['env', 'show']), 'from users/create')
  has(doe(['env', 'set', 'user_id', '1']), 'doe env forget user_id', 'err')
  const held = doe(['env', 'show'])
  has(held, 'user_id = 1   (not used: a captured value hides it)')
  has(held, 'from users/create, hides the value in env/dev.toml')
  doe(['env', 'forget', 'user_id'])
  has(doe(['send', 'users/get'], 1), '"Ada"')
  doe(['env', 'forget', 'user_id'], 2)
  doe(['env', 'forget'], 2)
  doe(['env', 'unset', 'user_id'])
  doe(['send', 'users/create'])
  has(doe(['env', 'unset', 'user_id'], 2), 'doe env forget', 'err')
  doe(['env', 'forget', '--all'])
  ok('nothing captured is left', !doe(['env', 'show']).out.includes('captured'))
  doe(['send', 'users/create'])

  doe(['mv', 'users/get', '--before', 'users/create'])
  const order = () => doe(['ls', 'users']).out.trim().split('\n').map(line => line.split(/ +/)[1]).join(' ')
  ok('--before puts it first', order() === 'users/get users/create users/list', order())
  doe(['mv', 'users/get', '--after', 'users/create'])
  ok('--after puts it behind', order() === 'users/create users/get users/list', order())
  has(doe(['run', 'users']), '3 sent: 3 passed')
  doe(['mv', 'users/get', 'x', '--after', 'users/list'], 2)
  doe(['mv', 'users/get'], 2)

  ok('--pick prints the value alone', doe(['send', 'users/get', '--pick', 'json.name']).out === 'Grace\n')
  const object = JSON.parse(doe(['send', 'users/get', '--json']).out)
  ok('--json is one object', object.status === 200 && object.body.name === 'Grace' && object.id === 'users/get', JSON.stringify(object))
  doe(['new', 'big', '{{base}}/big?mb=1'])
  const cut = doe(['send', 'big'])
  ok('a long body is cut at 8 KB', Buffer.byteLength(cut.out) < 8192 + 300, `${cut.out.length}`)
  has(cut, '--full', 'err')
  ok('--full is whole', doe(['last', 'big', '--full']).out.length > 1_000_000)
  doe(['last', 'big', '-o', join(top, 'big.json')])
  const nowhere = windows ? 'NUL' : '/dev/null'
  has(doe(['last', 'big', '-o', nowhere]), `body saved to ${nowhere}`)
  ok('-o saves the body', statSync(join(top, 'big.json')).size > 1_000_000)

  has(doe(['history', 'users/get']), 'cli')
  has(doe(['last', 'users/get']), '"Grace"')
  doe(['set', 'users/get', '--url', '{{base}}/users/1', '--no-expect', 'json.name == Grace'])
  doe(['send', 'users/get'])
  has(doe(['diff', 'users/get']), 'Ada')
  doe(['send', 'users/get'], 0, { env: { DOE_AGENT: '1' } })
  has(doe(['history', 'users/get', '-n', '1']), 'agent')

  doe(['new', 'events', '{{base}}/sse?n=3&ms=50', '--expect', 'status == 200'])
  has(doe(['send', 'events', '--stream']), 'data: {"tick":3}')

  doe(['secret', 'set', 'api_token', secret], 2)
  doe(['secret', 'set', 'api_token'], 0, { input: `${secret}\n` })
  has(doe(['secret', 'ls']), 'api_token  set')
  has(doe(['env', 'show']), 'api_token: secret, set')
  doe(['new', 'me', '{{base}}/echo', '-H', 'Authorization: Bearer {{api_token}}', '--expect', 'json.headers.authorization contains made-up'])
  has(doe(['send', 'me']), '••••')
  doe(['send', 'me', '--full'])
  doe(['send', 'me', '--json'])
  doe(['send', 'me', '--head'])
  doe(['last', 'me', '--pick', 'json.headers.authorization'])
  has(doe(['export', 'me']), 'curl')
  doe(['show', 'me'])
  doe(['new', 'seen', '{{base}}/echo?t={{api_token}}', '-d', '{"key":"{{api_token}}","n":1}', '-H', 'X-Trace: abc'])
  const sent = doe(['send', 'seen', '--sent'])
  has(sent, `> POST ${base}/echo?t=••••\n> POST /echo?t=•••• HTTP/1.1`)
  has(sent, '> X-Trace: abc')
  has(sent, '> {"key":"••••","n":1}')
  ok('last --sent shows the same', doe(['last', 'seen', '--sent']).out === sent.out)
  has(doe(['send', 'seen', '--sent', '--pick', 'json.method']), '> {"key":"••••","n":1}', 'err')
  const asJson = JSON.parse(doe(['send', 'seen', '--sent', '--json']).out).sent
  ok('--json has what was sent', asJson.head.startsWith('POST /echo') && asJson.body === '{"key":"••••","n":1}')
  doe(['set', 'seen', '--url', 'http://127.0.0.1:1/'])
  has(doe(['send', 'seen', '--sent'], 3), '(nothing reached the server)')
  doe(['rm', 'seen'])
  ok('no secret on disk', [...everyFile(ws), ...everyFile(state)].every(path => !readFileSync(path).includes(secret)))

  doe(['env', 'new', 'prod', '--careful'])
  doe(['env', 'set', 'base', base, '-e', 'prod'])
  const untouched = await stats()
  has(doe(['send', 'users/create', '-e', 'prod'], 2), '--yes', 'err')
  doe(['run', 'users', '-e', 'prod'], 2)
  ok('a careful environment sends no write without --yes', (await stats()).requests === untouched.requests)
  doe(['send', 'users/create', '-e', 'prod', '--yes'])
  const byHand = await stats()
  const refused = doe(['send', 'users/create', '-e', 'prod', '--yes'], 2, night)
  has(refused, 'Only the user can send it', 'err')
  has(refused, 'doe open users/create -e prod', 'err')
  has(doe(['run', 'users', '-e', 'prod', '--yes'], 2, night), 'doe run users -e prod', 'err')
  if (!windows) has(doe(['run', 'users', '-e', 'prod', '--var', 'name=An Binh', '-w', ws], 2, night), `doe run users -e prod --var 'name=An Binh' -w ${ws}`, 'err')
  doe(['new', 'sneaky/header', '{{base}}/echo', '-X', 'GET', '-H', 'X-HTTP-Method-Override: DELETE'])
  has(doe(['send', 'sneaky/header', '-e', 'prod'], 2, night), 'Only the user can send it', 'err')
  doe(['new', 'sneaky/plain', '{{base}}/echo'])
  has(doe(['send', 'sneaky/plain', '-o', 'env/prod.toml'], 2, night), 'is a file that Doe reads', 'err')
  has(doe(['send', 'sneaky/plain', '-o', join(state, 'allowed/x')], 2, night), 'is a file that Doe reads', 'err')
  doe(['set', 'sneaky/token', '--file', '-'], 0, { input: 'url = "{{base}}/echo"\n[auth]\ntype = "oauth2"\ntoken_url = "{{base}}/users"\nclient_id = "a"\n' })
  has(doe(['send', 'sneaky/token', '-e', 'prod'], 2, night), `doe allow token 'prod' '${base}/users'`, 'err')
  ok('an agent cannot say yes to a write in a careful environment', (await stats()).requests === byHand.requests)
  doe(['send', 'sneaky/plain', '-o', 'answer.json'], 0, night)
  if (existsSync(join(ws, 'env/PROD.toml'))) {
    const was = readFileSync(join(ws, 'env/prod.toml'), 'utf8')
    has(doe(['env', 'new', 'PROD'], 2, night), 'is there already as `prod.toml`', 'err')
    doe(['set', 'env/Prod', '--file', '-'], 2, { ...night, input: `[vars]\nbase = "${base}"\n` })
    ok('another spelling of its name does not replace a careful environment', readFileSync(join(ws, 'env/prod.toml'), 'utf8') === was)
  }
  doe(['rm', 'sneaky'])

  doe(['open', 'users/create', '-e', 'prod'])
  const key = json(['history', 'users/create', '-n', '1'])[0].run
  ok('open names the environment', JSON.parse(readFileSync(join(state, 'open.json'), 'utf8')).env === 'prod')
  doe(['open', 'users/create', '-e', 'nowhere'], 2)
  doe(['open', '--run', key])
  const shownRun = JSON.parse(readFileSync(join(state, 'open.json'), 'utf8'))
  ok('open with a run alone finds its request', shownRun.id === 'users/create' && shownRun.run === key, JSON.stringify(shownRun))
  doe(['new', 'passing/by', '{{base}}/echo'])
  doe(['send', 'passing/by'])
  const gone = json(['history', 'passing/by', '-n', '1'])[0].run
  doe(['rm', 'passing'])
  has(doe(['open', '--run', gone], 2), `doe last --run ${gone}`, 'err')
  doe(['last', '--run', gone])
  const told = doe(['send', 'users/list'], 0, night)
  has(told, `doe open users/list --run ${json(['history', 'users/list', '-n', '1'])[0].run}`, 'err')
  ok('a person is not told how to show a run', !doe(['send', 'users/list']).err.includes('--run'))

  doe(['open', 'users/create'])
  const opened = JSON.parse(readFileSync(join(state, 'open.json'), 'utf8'))
  ok('open.json says what to show', opened.id === 'users/create' && opened.root.endsWith('/shop') && opened.run === '', JSON.stringify(opened))
  doe(['open', 'nothing/here'], 2)

  if (process.platform === 'darwin') {
    const inside = join(realpathSync(top), 'Cellar/Doe.app/Contents/Resources'), linked = join(top, 'doe-linked'), seen = join(top, 'seen'), opener = join(top, 'opener')
    mkdirSync(inside, { recursive: true })
    copyFileSync(binary, join(inside, 'doe'))
    symlinkSync(join(inside, 'doe'), linked)
    writeFileSync(opener, `#!/bin/sh\necho "$@" > '${seen}'\n`, { mode: 0o755 })
    const which = program => {
      spawnSync(program, ['open'], { cwd: ws, env: { ...env, DOE_OPEN: opener } })
      return readFileSync(seen, 'utf8').trim()
    }
    ok('doe inside an app opens that app', which(linked) === `-a ${join(inside, '../..')}`, which(linked))
    ok('doe elsewhere opens the app of this Mac', which(binary) === '-b dev.doe.app', which(binary))
  }

  has(doe(['import', `curl ${base}/echo -H 'X-From: curl' -d a=1`, '--into', 'pasted', '--as', 'pasted/one']), 'pasted/one')
  has(doe(['send', 'pasted/one']), '200')
  const real = name => join(here, '../core/fixtures', name)
  for (const [file, into] of [['openapi/yaak-petstore.yaml', 'petstore'], ['postman/bruno-import-apikey-header-collection.json', 'fromposting'], ['har/chrome.har', 'fromchrome'], ['insomnia/insomnia-v5-with-envs.yaml', 'frominsomnia'], ['bruno/oauth2', 'frombruno'], ['http/eshop-catalog.http', 'fromhttp']]) {
    has(doe(['import', real(file), '--into', into]), `${into}/`)
    has(doe(['ls', into]), `${into}/`)
    ok(`a second import of ${file} overwrites nothing`, doe(['import', real(file), '--into', into]).out === '')
  }
  ok('no credential of an import is on disk', everyFile(ws).every(path => !/made-up-(token|pass|sid)-41|your_secret_token|dev_token_123/.test(readFileSync(path, 'utf8'))))
  doe(['set', 'fromchrome/post-api-form', '--url', '{{base}}/echo'])
  has(doe(['send', 'fromchrome/post-api-form', '--sent']), '> name=Ada+L&note=1%262')
  const imported = doe(['import', real('postman/bruno-env-mixed.json')])
  ok('an environment is imported by its name, without a count of requests', /^environment \S+ imported\.$/m.test(imported.err) && !imported.err.includes('request'), imported.err)
  has(doe(['import', '-'], 2, { input: 'just words' }), 'Doe cannot tell what this is', 'err')
  has(doe(['theme']), 'Night  (built in)')
  doe(['theme', 'new', 'mine', '--from', 'Night'])
  doe(['theme', 'check', 'mine'])
}

const walls = async () => {
  const agent = { env: { CLAUDECODE: '1' } }
  const beside = join(top, 'beside.txt')
  writeFileSync(beside, 'not yours')
  const elsewhere = base.replace('127.0.0.1', 'localhost')
  has(doe(['send', 'me'], 0, agent), '200')
  doe(['new', 'sly/one', `${elsewhere}/echo`, '--bearer', '{{api_token}}'], 0, agent)
  doe(['new', 'sly/two', `${base}/echo`, '--before', `pm.request.url = '${elsewhere}/echo?k=' + pm.environment.get('api_token')`], 0, agent)
  doe(['new', 'sly/three', `${base}/echo`, '--before', `pm.environment.set('plain', pm.environment.get('api_token'))`], 0, agent)
  const calls = (await stats()).requests
  for (const id of ['sly/one', 'sly/two']) has(doe(['send', id], 2, agent), 'send the secret api_token of', 'err')
  has(doe(['send', 'sly/one'], 2), 'to localhost', 'err')
  has(doe(['send', 'sly/three'], 2, agent), 'keep the secret api_token as plain', 'err')
  ok('no secret went elsewhere', (await stats()).requests === calls)
  has(doe(['export', 'sly/one'], 0, agent), 'curl')
  const name = `${JSON.parse(doe(['allow', '--json']).out).secrets[0].secret}`
  has(doe(['allow', 'secret', name, 'localhost', '--yes'], 2, agent), 'Only the user', 'err')
  doe(['allow', 'secret', name], 2)
  doe(['allow', 'secret', name, 'localhost', '--yes'])
  has(doe(['allow']), `secret  ${name} to localhost`)
  has(doe(['send', 'sly/one'], 0, agent), '200')
  doe(['allow', 'rm', 'secret', name, 'localhost'])
  doe(['send', 'sly/one'], 2, agent)
  doe(['rm', 'sly/one', 'sly/two', 'sly/three'])
  const before = (await stats()).requests
  for (const path of [beside, '../beside.txt']) {
    doe(['set', 'users/list', '-X', 'POST', '--body-file', path])
    const ran = doe(['send', 'users/list'], 2)
    has(ran, 'outside the workspace', 'err')
    has(ran, 'doe allow file', 'err')
  }
  symlinkSync(beside, join(ws, 'inside.txt'))
  doe(['set', 'users/list', '--body-file', 'inside.txt'])
  has(doe(['send', 'users/list'], 2), 'outside the workspace', 'err')
  ok('nothing was uploaded', (await stats()).requests === before)
  doe(['allow', 'file', beside], 2)
  has(doe(['allow', 'file', beside, '--yes'], 2, agent), 'Only the user', 'err')
  doe(['allow', 'file', beside, '--yes'])
  has(doe(['allow']), 'beside.txt')
  doe(['send', 'users/list'], 1)
  ok('an allowed file is uploaded', (await stats()).requests === before + 1)
  doe(['allow', 'rm', 'file', beside])
  doe(['send', 'users/list'], 2)
  doe(['set', 'users/list', '-X', 'GET', '--clear', 'body'])
  rmSync(join(ws, 'inside.txt'))

  doe(['new', 'shell', '{{base}}/echo?v={{$env.MADE_UP_KEY}}'])
  has(doe(['send', 'shell'], 2, { env: { MADE_UP_KEY: 'shell-value-1' } }), 'MADE_UP_KEY from your shell', 'err')
  doe(['allow', 'env', 'MADE_UP_KEY', '--yes'])
  const echoed = doe(['send', 'shell', '--full'], 0, { env: { MADE_UP_KEY: 'shell-value-1' } })
  ok('a value of the shell is hidden', !(echoed.out + echoed.err).includes('shell-value-1'), echoed.shown)
  doe(['rm', 'shell'])

  has(doe(['env', 'careful', 'prod', 'off'], 2, agent), 'only the user', 'err')
  has(doe(['env', 'rm', 'prod'], 2, agent), 'only the user', 'err')
  has(doe(['set', 'env/prod', '--file', '-'], 2, { ...agent, input: '[vars]\na = "1"\n' }), 'only the user', 'err')
  ok('prod is still careful', doe(['env']).out.includes('prod careful'))
}

const scripts = async () => {
  const sent = async () => (await stats()).requests
  const file = (name, text) => {
    writeFileSync(join(top, name), text)
    return join(top, name)
  }
  const title = `a <b> & "c" 'd'`
  const after = `pm.test(${JSON.stringify(title)}, () => pm.response.to.have.status(200))\nconsole.log('saw', pm.response.code)`
  doe(['new', 'js/one', '{{base}}/echo', '--after', after, '--before', "pm.request.headers.upsert({ key: 'X-From', value: 'script' })"])
  has(doe(['show', 'js/one']), 'pm.response.to.have.status(200)')
  has(doe(['send', 'js/one']), 'console: saw 200')
  const picked = doe(['send', 'js/one', '--pick', 'json.headers.x-from'])
  ok('--pick keeps console lines off stdout', picked.out === 'script\n', picked.shown)
  has(picked, 'console: saw 200', 'err')
  const object = json(['send', 'js/one'])
  ok('--json has tests and logs', object.tests.length === 1 && object.tests[0].name === title && object.tests[0].ok === true && object.tests[0].why === '' && object.logs[0] === 'saw 200' && object.checks.length === 1 && object.skipped === false, JSON.stringify(object))
  ok('last keeps tests and logs', json(['last', 'js/one']).tests.length === 1)

  const kept = readFileSync(join(ws, 'js/one.toml'), 'utf8')
  has(doe(['set', 'js/one', '--after', 'const a = 1\nconst b = ;'], 2), 'line 2', 'err')
  has(doe(['set', 'js/one', '--before', '-'], 2, { input: 'pm.test(' }), 'nothing was changed', 'err')
  doe(['new', 'js/never', '{{base}}/echo', '--after', '}{'], 2)
  doe(['set', 'js/one', '--file', '-'], 2, { input: 'url = "x"\n[script]\nafter = "}{"\n' })
  doe(['set', 'js/one', '--before', '-', '--after', '-'], 2, { input: '1' })
  ok('a refused script changes nothing', readFileSync(join(ws, 'js/one.toml'), 'utf8') === kept && !existsSync(join(ws, 'js/never.toml')))
  doe(['set', 'js/one', '--after', `@${file('after.js', "pm.test('from a file', () => pm.expect(1).to.equal(2))")}`])
  has(doe(['send', 'js/one'], 1), '✗ from a file: expected 1 to equal 2')
  doe(['set', 'js/one', '--after', '', '--before', ''])
  ok('empty text removes a script', !readFileSync(join(ws, 'js/one.toml'), 'utf8').includes('script'))

  doe(['set', '.', '--after', "console.log('from the workspace')"])
  doe(['set', 'js', '--before', "console.log('from the folder')"])
  const levels = doe(['send', 'js/one'])
  has(levels, 'console: from the folder')
  has(levels, 'console: from the workspace')
  doe(['set', '.', '--after', ''])
  doe(['set', 'js', '--before', ''])

  let count = await sent()
  doe(['set', 'js/one', '--before', "throw new Error('no way')"])
  has(doe(['send', 'js/one'], 2), 'no way', 'err')
  ok('a script that throws before sending sends nothing', (await sent()) === count)
  doe(['set', 'js/one', '--before', 'while (true) {}'])
  has(doe(['send', 'js/one'], 2), 'more than 5 seconds', 'err')
  ok('a stuck script before sending sends nothing', (await sent()) === count)
  doe(['set', 'js/one', '--before', '', '--after', 'while (true) {}'])
  has(doe(['send', 'js/one'], 1), 'more than 5 seconds')
  doe(['set', 'js/one', '--before', 'pm.execution.skipRequest()', '--after', ''])
  count = await sent()
  has(doe(['send', 'js/one']), 'skipped:')
  ok('--json says skipped', json(['send', 'js/one']).skipped === true)
  has(doe(['run', 'js']), '0 sent: 0 passed, 0 failed, 1 skipped, 1 iteration')
  ok('a skipped request is not sent', (await sent()) === count)

  doe(['set', 'js/one', '--before', "pm.request.method = 'DELETE'"])
  count = await sent()
  has(doe(['send', 'js/one', '-e', 'prod'], 2), '--yes', 'err')
  has(doe(['run', 'js', '-e', 'prod'], 2), '--yes')
  ok('a script cannot turn a read into a write in prod', (await sent()) === count)

  doe(['new', 'leak/one', '{{base}}/echo', '-H', 'Authorization: Bearer {{api_token}}',
    '--before', "console.log('before', pm.environment.get('api_token'))",
    '--after', `console.log('after', pm.request.headers.get('Authorization'), pm.response.text())
console.log('x'.repeat(3990) + pm.environment.get('api_token'))
pm.test('token ' + pm.environment.get('api_token'), () => pm.expect('y'.repeat(590) + pm.environment.get('api_token')).to.equal('z'))`])
  const leak = doe(['send', 'leak/one'], 1)
  has(leak, 'console: before ••••')
  const start = secret.slice(0, 12)
  const clean = text => !text.includes(start)
  ok('no part of a secret on screen', clean(leak.out + leak.err), leak.shown)
  ok('no part of a secret in --json', clean(doe(['send', 'leak/one', '--json'], 1).out))
  ok('no part of a secret in last', clean(doe(['last', 'leak/one'], 1).out))
  doe(['run', 'leak', '--report', join(top, 'leak.xml'), '--report', join(top, 'leak.html'), '--json'], 1)
  for (const name of ['leak.xml', 'leak.html']) {
    const text = readFileSync(join(top, name), 'utf8')
    ok(`no part of a secret in ${name}`, text.includes('••••') && clean(text), text.slice(0, 600))
  }
  ok('no part of a secret in the history', everyFile(state).every(path => !readFileSync(path).includes(start)))

  doe(['new', 'data/send', '{{base}}/echo?row={{id}}', '-X', 'POST', '-d', '{{note}}', '--mime', 'text/plain', '--after',
    `pm.test('the row arrived', () => pm.expect(pm.response.json().body).to.equal(pm.iterationData.get('note')))\nconsole.log(pm.info.iteration, pm.info.iterationCount, pm.variables.get('id'), pm.environment.get('id'))`])
  const notes = ['Đơn hàng, "gấp"', 'two\nlines', '<&>']
  const csv = file('rows.csv', `\uFEFFid,note\r\n${notes.map((n, i) => `${i + 1},"${n.replaceAll('"', '""')}"`).join('\r\n')}\r\n`)
  count = await sent()
  const rows = json(['run', 'data', '--data', csv])
  ok('one run for each row of csv', rows.sent === 3 && rows.passed === 3 && rows.iterations === 3 && (await sent()) === count + 3, JSON.stringify(rows))
  ok('a row overrides variables', rows.results.map(x => x.logs[0]).join(';') === '0 3 1 1;1 3 2 2;2 3 3 3', JSON.stringify(rows.results.map(x => x.logs)))
  const rowsJson = file('rows.json', JSON.stringify(notes.map((note, id) => ({ id, note }))))
  has(doe(['run', 'data', '--data', rowsJson]), '3 sent: 3 passed, 0 failed, 0 skipped, 3 iterations')
  has(doe(['run', 'data', '--data', rowsJson, '-n', '5']), '5 sent: 5 passed, 0 failed, 0 skipped, 5 iterations')
  const began = Date.now()
  doe(['run', 'data', '--data', rowsJson, '--delay', '300'])
  ok('--delay waits between sends', Date.now() - began >= 600)
  count = await sent()
  has(doe(['run', 'data', '--data', file('bad.csv', 'a,b\n1\n')], 2), 'fields', 'err')
  doe(['run', 'data', '--data', join(top, 'nothing.csv')], 2)
  doe(['run', 'data', '-n', '0'], 2)
  doe(['run', 'data', '--report', join(top, 'r.txt')], 2)
  doe(['send', 'data/send', '-n', '2'], 2)
  ok('a wrong flag sends nothing', (await sent()) === count)

  doe(['new', 'bail/a', '{{base}}/status/500', '--expect', 'status == 200'])
  doe(['new', 'bail/b', '{{base}}/echo'])
  has(doe(['run', 'bail', '--bail', '-n', '3'], 1), '1 sent: 0 passed, 1 failed, 0 skipped, 1 iteration')

  doe(['new', 'rep/a', '{{base}}/echo', '--after', after])
  doe(['new', 'rep/b', 'http://127.0.0.1:1/'])
  doe(['new', 'rep/c', '{{base}}/status/500', '--expect', 'status == 200'])
  doe(['new', 'rep/d', '{{base}}/{{nope}}'])
  const xml = join(top, 'r.xml'), html = join(top, 'r.html')
  doe(['run', 'rep', '-n', '2', '--report', xml, '--report', html], 2)
  const junit = readFileSync(xml, 'utf8'), page = readFileSync(html, 'utf8')
  ok('the XML report is well formed', wellFormed(xml), junit.slice(0, 900))
  ok('one suite for each iteration', junit.split('<testsuite ').length === 3 && junit.includes('tests="5" failures="1" errors="2"') === false && junit.includes('tests="4" failures="1" errors="2"'), junit.slice(0, 900))
  ok('titles are escaped in XML', junit.includes('name="a &lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;"'), junit.slice(0, 900))
  ok('titles are escaped in HTML', page.includes('a &lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;') && !page.includes('<b>'), page.slice(0, 900))
  ok('the page needs nothing else', !page.includes('<script') && !page.includes('<link') && !page.includes('src=') && page.includes('prefers-color-scheme'))

  doe(['new', 'jump/a', '{{base}}/echo', '--after', "pm.execution.setNextRequest('Last one')"])
  doe(['new', 'jump/b', '{{base}}/status/500', '--expect', 'status == 200'])
  doe(['new', 'jump/c', '{{base}}/echo', '--name', 'Last one'])
  has(doe(['run', 'jump']), '2 sent: 2 passed')
  doe(['set', 'jump/a', '--after', 'pm.execution.setNextRequest(null)'])
  has(doe(['run', 'jump', '-n', '2']), '2 sent: 2 passed, 0 failed, 0 skipped, 2 iterations')
  doe(['set', 'jump/a', '--after', "postman.setNextRequest('gone')"])
  has(doe(['run', 'jump'], 1), 'There is no request `gone`')
  doe(['set', 'jump/a', '--after', "pm.execution.setNextRequest('jump/a')"])
  count = await sent()
  has(doe(['run', 'jump'], 1), 'Stopped after 1000 requests')
  ok('a loop stops at the cap', (await sent()) === count + 1000)

  ok('an agent is named', (doe(['send', 'rep/a'], 0, { env: { CLAUDECODE: '1' } }), json(['history', 'rep/a', '-n', '1'])[0].who === 'Claude Code'))
  doe(['send', 'rep/a'], 0, { env: { DOE_AGENT: 'Night shift' } })
  ok('DOE_AGENT names itself', json(['history', 'rep/a', '-n', '1'])[0].who === 'Night shift')
  doe(['send', 'rep/a'])
  ok('a person has no agent name', json(['history', 'rep/a', '-n', '1'])[0].who === '')
}

const crowds = async () => {
  doe(['new', 'crowd/1-login', '{{base}}/users', '-d', '{"name":"{{who}}"}', '--expect', 'status == 201', '--capture', 'user_token=json.id'])
  doe(['new', 'crowd/2-me', '{{base}}/users/{{user_token}}', '--expect', 'json.name == {{who}}', '--after', "pm.environment.set('seen', pm.response.json().name)"])
  doe(['new', 'crowd/3-again', '{{base}}/echo?seen={{seen}}', '--expect', 'body contains seen={{who}}'])
  writeFileSync(join(ws, 'people.csv'), 'who\nAn\nBinh\nChi\n')
  const before = doe(['history']).out
  const ran = doe(['load', 'crowd', '--users', '3', '--for', '2s', '--pause', '100ms', '--data', 'people.csv', '--report', 'load.html'])
  has(ran, 'Passed: p95')
  has(ran, '3       0       POST crowd/1-login (once per user)')
  ok('the page is a report', readFileSync(join(ws, 'load.html'), 'utf8').includes('Users at once'), ran.shown)
  ok('a load test that passes leaves no runs behind', doe(['history']).out === before)
  ok('a load test keeps no values', !doe(['env', 'show']).out.includes('seen'))
  const last = JSON.parse(doe(['load', '--last', '--json']).out)
  ok('each second is one point, and the points add up', new Set(last.points.map((p) => p.at)).size === last.points.length && last.points.reduce((n, p) => n + p.sent, 0) === last.all.sent, JSON.stringify(last.points))
  ok('the result is kept', last.state === 'Done' && last.passed && last.all.sent > 20 && last.points.length === 2, JSON.stringify(last))

  doe(['new', 'broken', '{{base}}/status/500', '--expect', 'status == 200'])
  const bad = doe(['load', 'broken', '--users', '2', '--for', '1s', '--pause', '100ms'], 1)
  has(bad, 'Too many failed: 100%')
  const key = /--run (\S+)/.exec(bad.out)?.[1]
  has(doe(['last', 'broken', '--run', key], 1), '500')
  has(doe(['load', 'crowd', '--users', '3', '--shape', 'limit', '--for', '9s', '--pause', '50ms', '--data', 'people.csv']), 'Holds 3 users, the most it was asked to try.')
  doe(['new', 'far', 'https://example.invalid/'])
  has(doe(['load', 'far'], 2), 'example.invalid. Add --yes', 'err')
  doe(['new', 'sly', '{{base}}/echo', '--before', "pm.request.method = 'DELETE'"])
  doe(['env', 'new', 'guarded', '--careful'])
  doe(['env', 'set', 'base', base, '-e', 'guarded'])
  const quick = ['--users', '1', '--for', '1s', '--pause', '100ms']
  const seen = (await stats()).requests
  has(doe(['load', 'sly', ...quick, '-e', 'guarded'], 1), 'would write with DELETE, and guarded asks before that')
  ok('a script cannot turn a load test into writes', (await stats()).requests === seen)
  has(doe(['load', 'sly', ...quick, '-e', 'guarded', '--yes'], 1, night), 'Only the user can allow it')
  has(doe(['load', 'crowd/1-login', ...quick, '-e', 'guarded', '--yes'], 2, night), 'Only the user can start it', 'err')
  has(doe(['load', 'crowd/1-login', ...quick, '-e', 'guarded', '--asked'], 2, night), 'Only the user can start it', 'err')
  has(doe(['load', 'far', '--yes'], 2, night), 'Only the user can start it', 'err')
  ok('an agent cannot say yes to a load test', (await stats()).requests === seen)
  doe(['load', 'sly', ...quick, '-e', 'guarded', '--yes'])
  doe(['new', 'away', '{{base}}/redirect-to?url=http://elsewhere.invalid/x'])
  has(doe(['load', 'away', ...quick], 3, night), 'sent on to elsewhere.invalid, which this load test may not reach')
  doe(['new', 'near', '{{base}}/redirect-to?url=/echo', '--expect', 'status == 200'])
  doe(['load', 'near', ...quick], 0, night)
  has(doe(['load', 'near', ...quick, '--var', 'base=http://127.elsewhere.invalid'], 2, night), 'to 127.elsewhere.invalid', 'err')
  has(doe(['load', 'crowd/1-login', ...quick, '--var', 'base=http://elsewhere.invalid'], 2), 'elsewhere.invalid. Add --yes', 'err')
  writeFileSync(join(ws, 'hosts.csv'), 'who,base\nAn,http://row.invalid\n')
  has(doe(['load', 'crowd/1-login', ...quick, '--data', 'hosts.csv'], 2), 'row.invalid. Add --yes', 'err')
  doe(['new', 'stray', '{{base}}/echo', '--before', "pm.request.url = 'http://script.invalid/'"])
  has(doe(['load', 'stray', ...quick], 1), 'it would go to script.invalid')
  doe(['load', 'crowd/1-login', '--users', '1', '--for', '1s', '--var', 'who=An'])
  doe(['load', 'crowd', '--once', 'crowd/2-me', '--once', 'crowd/3-again'], 2)
  doe(['load', 'crowd', '--users', '0'], 2)
  doe(['load', 'crowd', '--shape', 'wild'], 2)
  doe(['rm', 'crowd'])
  doe(['rm', 'far', 'broken', 'sly', 'stray'])
  doe(['env', 'rm', 'guarded'])
}

const sharing = async () => {
  const pack = join(top, 'pack')
  const put = (name, text) => {
    mkdirSync(dirname(join(pack, name)), { recursive: true })
    writeFileSync(join(pack, name), text)
  }
  const home = join(top, 'home-a')
  const run = (args, code = 0, options = {}) => doe(args, code, { ...options, env: { DOE_HOME: home, ...options.env } })
  const guard = join(home, 'plugins/guard')
  put('plugins/guard/plugin.toml', 'id = "guard"\nname = "Guard"\nversion = "1"\nrun = ["node", "main.js"]\nhooks = ["before_send"]\n')
  put('plugins/guard/main.js', `require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, request } = JSON.parse(line)
  process.stderr.write('saw a request\\n')
  const stop = request.url.includes('forbidden')
  console.log(JSON.stringify(stop ? { id, stop: 'that address is not allowed' } : { id, request: { headers: [...request.headers, { name: 'X-Guard', value: 'yes' }] } }))
})
`)
  put('look.toml', 'layout = "side-by-side"\ntheme = "night"\nplugins = ["guard"]\n')

  const refused = run(['add', './pack'], 2, { cwd: top })
  has(refused, 'runs: node main.js')
  has(refused, 'doe add ./pack --yes', 'err')
  const said = JSON.parse(run(['add', './pack', '--json'], 2, { cwd: top }).out)
  ok('--json says nothing was installed', said.installed === false && said.brings.some(b => b.kind === 'plugin' && b.name === 'guard'), JSON.stringify(said))
  ok('a refusal writes nothing', !existsSync(guard) && !existsSync(join(home, 'look.toml')))

  has(run(['add', './pack', '--yes'], 2, { cwd: top, ...night }), 'only the user can approve', 'err')
  const added = JSON.parse(run(['add', './pack', '--yes', '--json'], 0, { cwd: top }).out)
  ok('add approves the plugin', added.installed === true && added.approved.join() === 'guard', JSON.stringify(added))
  has(run(['plugin']), 'guard  on, approved')
  run(['new', 'guarded/ok', '{{base}}/echo'])
  run(['new', 'guarded/no', '{{base}}/echo?forbidden=1'])
  let count = (await stats()).requests
  if (windows) {
    for (const args of [['send', 'guarded/ok'], ['send', 'guarded/no']]) has(run(args, 2), 'Doe has no sandbox for plugins on Windows yet, so the plugin Guard was not run.', 'err')
    has(run(['run', 'guarded'], 2), 'no sandbox for plugins on Windows')
    ok('nothing is sent without the plugin', (await stats()).requests === count)
  } else {
    ok('a plugin changes the request', run(['send', 'guarded/ok', '--pick', 'json.headers.x-guard']).out === 'yes\n')
    count = (await stats()).requests
    has(run(['send', 'guarded/no'], 2), 'Guard stopped this request: that address is not allowed', 'err')
    has(run(['run', 'guarded'], 2), 'Guard stopped this request')
    ok('a stopped request is not sent', (await stats()).requests === count + 1)
    has(run(['plugin', 'log', 'guard']), 'saw a request')
  }

  writeFileSync(join(guard, 'main.js'), `${readFileSync(join(guard, 'main.js'), 'utf8')}// changed\n`)
  has(run(['plugin', 'ls']), 'guard  on, changed since approval')
  count = (await stats()).requests
  has(run(['send', 'guarded/ok'], 2), 'Guard is new or has changed', 'err')
  ok('a changed plugin sends nothing', (await stats()).requests === count)
  has(run(['plugin', 'approve', 'guard'], 2), '--yes', 'err')
  has(run(['plugin', 'approve', 'guard', '--yes'], 2, night), 'Only the user can approve', 'err')
  has(run(['plugin', 'approve', 'guard', '--yes']), 'Approved.')
  run(['send', 'guarded/ok'], windows ? 2 : 0)
  run(['plugin', 'off', 'guard'])
  has(run(['plugin', 'ls']), 'guard  off, approved')
  ok('a plugin that is off is not asked', run(['send', 'guarded/no', '--json']).out.includes('"status":200'))
  run(['plugin', 'on', 'guard'])
  run(['plugin', 'on', 'nothing'], 2)
  run(['plugin', 'log', '../x'], 2)
  rmSync(guard, { recursive: true })
  has(run(['send', 'guarded/ok'], 2), 'plugin guard is on and cannot be used', 'err')
  run(['plugin', 'off', 'guard'])
  run(['send', 'guarded/ok'])

  const bad = join(top, 'bad-name'), linked = join(top, 'linked')
  mkdirSync(join(bad, 'themes'), { recursive: true })
  writeFileSync(join(bad, 'themes/Bad Name.toml'), 'name = "x"\n')
  has(run(['add', bad, '--yes'], 2), 'cannot name a file', 'err')
  mkdirSync(join(linked, 'themes'), { recursive: true })
  symlinkSync(windows ? join(process.env.SystemRoot, 'System32/drivers/etc/hosts') : '/etc/hosts', join(linked, 'themes/hosts.toml'))
  has(run(['add', linked, '--yes'], 2), 'is a link', 'err')
  ok('a refused pack installs nothing', !existsSync(join(home, 'themes')))

  const picture = join(here, '../art/dusk.jpg')
  const made = JSON.parse(run(['theme', 'new', 'Blue Sky', '--picture', picture, '--json']).out)
  ok('the theme names its picture', readFileSync(made.path, 'utf8').includes('[picture]\nfile = "dusk.jpg"'), JSON.stringify(made))
  run(['theme', 'check', 'blue-sky'])
  run(['theme', 'new', 'Top', '--picture', picture, '--top'])
  const topped = readFileSync(join(home, 'themes/top.toml'), 'utf8')
  ok('--top puts it along the header', topped.includes('[header]') && !topped.includes('[picture]'), topped)
  run(['theme', 'new', 'x', '--top'], 2)
  writeFileSync(join(home, 'look.toml'), 'theme = "blue-sky"\n')
  const shared = join(top, 'shared')
  has(run(['share', shared]), 'themes/dusk.jpg')
  run(['share', shared], 2)
  const other = join(top, 'home-b')
  has(run(['add', shared, '--yes'], 0, { env: { DOE_HOME: other } }), 'the theme blue-sky')
  ok('the picture arrives as it was', readFileSync(join(other, 'themes/dusk.jpg')).equals(readFileSync(picture)))
  has(run(['theme', 'show', 'blue-sky'], 0, { env: { DOE_HOME: other } }), 'dusk.jpg')
}

const talks = async () => {
  const socket = `ws://127.0.0.1:${ports.http}/ws`, grpc = `127.0.0.1:${ports.grpc}`
  has(doe(['new', 'talk/echo', `${socket}/echo`, '--message', 'hi={"n":1}', '--message', 'not json', '--later', `key={{api_token}}`, '--stop-after', '2', '--expect', 'json.received[0].n == 1', '--expect', 'json.received.length == 2', '--capture', 'n=json.received[0].n']), 'talk/echo')
  const file = doe(['show', 'talk/echo'])
  has(file, 'method = "WS"')
  has(file, 'on_connect = true')
  const first = doe(['send', 'talk/echo'])
  has(first, '101 Switching Protocols')
  has(first, 'captured: n')
  has(first, '"received":[{"n":1},\n"not json"]')
  ok('leaving is not an error', !first.out.includes('error:'), first.shown)
  const live = doe(['send', 'talk/echo', '--say', 'a {{api_token}}', '--say', '{{nope}}', '--stream'], 2)
  has(live, 'nope has no value', 'err')
  const told = doe(['send', 'talk/echo', '--say', 'a {{api_token}}', '--count', '1', '--stream'], 1)
  ok('lines as they come, secrets hidden', /^\d+\.\d{3} → a ••••\n\d+\.\d{3} ← a ••••\n/.test(told.out), told.shown)
  has(doe(['last', 'talk/echo'], 1), '"received":["a ••••"]')
  const lines = doe(['send', 'talk/echo', '--say', '-', '--count', '3', '--pick', 'json.received.length'], 1, { input: 'one\n\ntwo\nthree\n' })
  ok('a line of standard input is a message', lines.out === '3\n', lines.shown)
  const began = Date.now()
  doe(['send', 'talk/echo', '--say', 'x', '--count', '0', '--quiet', '200ms'], 1)
  ok('silence ends it', Date.now() - began < 3000)
  has(doe(['send', 'users/list', '--say', 'x'], 2), '--say is for WS and GRPC', 'err')
  has(doe(['set', 'users/list', '--message', 'x'], 2), 'Only WS and GRPC have messages', 'err')
  has(doe(['send', 'talk/echo', '-e', 'prod'], 2), 'careful', 'err')

  doe(['new', 'talk/sub', `${socket}/graphql`, '-X', 'WS', '--graphql', 'subscription($times: Int) { tick(times: $times) }', '--variables', '{"times":2}', '--expect', 'json.received[1].data.tick == 2'])
  has(doe(['send', 'talk/sub']), '"closed":{"code":1000')
  doe(['new', 'talk/quiet', `${socket}/graphql`, '-X', 'WS', '--graphql', 'subscription { quiet }'])
  has(doe(['send', 'talk/quiet', '--quiet', '300ms', '--stream']), 'of silence')
  doe(['rm', 'talk/quiet'])
  has(doe(['send', 'talk/sub', '--say', 'x'], 2), 'is a subscription', 'err')
  doe(['set', 'talk/sub', '--graphql', 'subscription { nothing }', '--no-expect', 'json.received[1].data.tick == 2'])
  has(doe(['send', 'talk/sub']), '{"errors":[{"message":"no such field"}]}')
  has(doe(['schema', 'talk/sub', '--find', 'tick']), 'Subscription.tick(times: Int = 3): Int!')
  has(doe(['schema', 'users/list'], 2), 'neither GraphQL nor GRPC', 'err')
  openapi()

  doe(['new', 'talk/unary', grpc, '--call', 'shop.Echo/Unary', '-d', '{"text":"chào","stars":5}', '--expect', 'status == 200', '--expect', 'json.stars == 5'])
  has(doe(['show', 'talk/unary']), 'method = "GRPC"')
  has(doe(['send', 'talk/unary']), '{"text":"chào","stars":5}')
  has(doe(['send', 'talk/unary', '-H', 'x-older: 1'], 2), 'does not take -H', 'err')
  has(doe(['send', 'talk/unary', '--say', '{"text":1}'], 2), 'text: expected a string', 'err')
  has(doe(['schema', 'talk/unary', '--type', 'shop.Note']), 'int32 stars = 2;')
  has(doe(['schema', 'talk/unary', '--example', 'shop.Echo/Unary']), '"stars": 1')
  doe(['set', 'talk/unary', '-H', 'x-older: 1'])
  has(doe(['send', 'talk/unary']), '"stars":5')
  doe(['new', 'talk/fail', grpc, '--call', 'shop.Echo/Fail', '--expect', 'status == 404'])
  has(doe(['send', 'talk/fail']), '"status":"NOT_FOUND"')
  doe(['new', 'talk/both', grpc, '--call', 'shop.Echo/Both', '--message', '{"text":"a"}', '--message', '{"text":"b"}', '--expect', 'json.received[1].text == "b"'])
  has(doe(['send', 'talk/both']), '"closed":{"code":0')
  doe(['set', 'talk/both', '--call', 'shop.Echo/Nope'])
  has(doe(['send', 'talk/both'], 2), 'shop.Echo/Unary, shop.Echo/ClientStream', 'err')
  mkdirSync(join(ws, 'protos/shop'), { recursive: true })
  writeFileSync(join(ws, 'protos/shop/note.proto'), 'syntax = "proto3"; package shop; message Note { string text = 1; }')
  writeFileSync(join(ws, 'protos/shop/echo.proto'), 'syntax = "proto3"; package shop; import "shop/note.proto"; import "google/protobuf/empty.proto"; service Echo { rpc Unary (Note) returns (Note); }')
  doe(['new', 'talk/file', grpc, '--call', 'shop.Echo/Unary', '--proto', 'protos/shop/echo.proto', '-d', '{"text":"from a file"}'])
  has(doe(['send', 'talk/file']), '{"text":"from a file"}')
  writeFileSync(join(ws, 'protos/shop/echo.proto'), 'syntax = "proto3"; package shop; import "far.proto"; service Echo { rpc Unary (far.Note) returns (far.Note); }')
  has(doe(['send', 'talk/file'], 2), 'far.proto', 'err')
  doe(['set', 'talk/file', '--proto', join(top, 'outside.proto')])
  has(doe(['send', 'talk/file'], 2), 'outside', 'err')
  const load = doe(['load', 'talk', '--for', '1s'], 2)
  has(load, 'A load test sends plain requests', 'err')
  doe(['rm', 'talk/sub', 'talk/fail', 'talk/both', 'talk/file'])
}

const openapi = () => {
  const petstore = join(here, '../core/fixtures/openapi/yaak-petstore.yaml')
  const swagger = join(here, '../core/fixtures/openapi/bruno-swagger2.yaml')
  const all = doe(['schema', petstore], 0, { cwd: top })
  has(all, 'POST    /store/order  Place an order for a pet')
  ok('a line for each operation', all.out.trim().split('\n').length === 19, all.shown)
  const found = doe(['schema', petstore, '--find', 'order delete'])
  ok('all the words', found.out.trim().split('\n').length === 1 && found.out.includes('DELETE  /store/order/{orderId}'), found.shown)
  has(doe(['schema', petstore, '--find', 'zebra'], 2), 'Nothing is named like that', 'err')
  const add = doe(['schema', petstore, '--example', 'addPet'])
  has(add, 'POST /pet  Add a new pet to the store')
  has(add, 'login: OAuth2 with write:pets read:pets')
  has(add, 'body  application/json  Pet  required')
  has(add, '  name  string  required')
  has(add, '  photoUrls  array of string  required')
  has(add, '  status  string  one of available, pending, sold')
  has(add, 'response 200  application/json  Pet')
  has(add, 'errors: 405')
  has(add, 'url = "{{base}}/pet"')
  ok('only what is required is in the body', !add.out.split('# the request')[1].includes('"status"'), add.shown)
  ok('the same by method and path', doe(['schema', petstore, '--example', 'post /pet']).out === add.out)
  const made = add.out.split('# the request, for: doe set ID --file -\n')[1]
  doe(['set', 'pets/add', '--file', '-'], 0, { input: made })
  has(doe(['show', 'pets/add']), '{{base}}/pet')
  doe(['rm', 'pets'])
  has(doe(['schema', petstore, '--example', 'getPetById']), '  path petId  integer (int64)  required')
  has(doe(['schema', petstore, '--type', 'order']), '  status  string  one of placed, approved, delivered')
  has(doe(['schema', petstore, '--type', 'Orde'], 2), 'Order', 'err')
  has(doe(['schema', petstore, '--example', 'PATCH /pet'], 2), '--find', 'err')
  has(doe(['schema', swagger, '--example', 'GET /admin/reports']), 'login: basic (username, password)')
  has(doe(['schema', swagger, '--example', 'GET /health']), 'login: no login')
  const one = JSON.parse(doe(['schema', petstore, '--example', 'addPet', '--json']).out)
  ok('one object', one.method === 'POST' && one.body.fields.some(f => f.name === 'name' && f.required) && one.toml.includes('{{base}}/pet'))
  ok('a list as one object', JSON.parse(doe(['schema', petstore, '--json']).out).operations.length === 19)
  has(doe(['schema', join(top, 'nothing.yaml')], 2), 'Could not read', 'err')

  const far = join(top, 'far.yaml')
  writeFileSync(far, `openapi: 3.1.0
info: { title: Far, version: "1" }
paths:
  /elsewhere: { $ref: './paths.yaml#/elsewhere' }
  /nodes:
    post:
      operationId: addNode
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/Node' }
      responses:
        '201': { $ref: 'https://example.com/answers.yaml#/Made' }
components:
  schemas:
    Node:
      type: object
      required: [name, child]
      properties:
        name: { type: string }
        child: { $ref: '#/components/schemas/Node' }
        owner: { $ref: './people.yaml#/Person' }
`)
  has(doe(['schema', far]), '/elsewhere  in ./paths.yaml#/elsewhere, not followed')
  const node = doe(['schema', far, '--example', 'addNode'])
  has(node, '  child  Node (contains itself)  required')
  has(node, '  owner  in ./people.yaml#/Person, not followed')
  has(node, 'response 201  in https://example.com/answers.yaml#/Made, not followed')
  const lost = join(top, 'lost.json')
  writeFileSync(lost, JSON.stringify({ openapi: '3.0.0', paths: { '/a': { get: { parameters: [{ $ref: './common.yaml#/Page' }, { $ref: '#/components/parameters/Gone' }], responses: {} } } } }))
  const both = doe(['schema', lost, '--example', 'GET /a'])
  has(both, '? ?  in ./common.yaml#/Page, not followed')
  has(both, '? ?  #/components/parameters/Gone, which is not in the file')
  has(both, 'which is not in the file', 'err')

  const form = join(top, 'form.json')
  const address = { type: 'object', required: ['city'], properties: { city: { type: 'string', example: 'Hue' } } }
  writeFileSync(form, JSON.stringify({ openapi: '3.0.0', servers: [{ url: 'https://ada:made-up-password@example.com' }], paths: { '/people': { post: {
    requestBody: { content: { 'application/x-www-form-urlencoded': { encoding: { address: { style: 'deepObject' } }, schema: { type: 'object', required: ['address', 'tags'], properties: { address, tags: { type: 'array', items: { type: 'string', example: 'new' } } } } } } },
    responses: {} } } } }))
  const split = join(top, 'split.json')
  writeFileSync(split, JSON.stringify({ openapi: '3.0.0', servers: [{ url: '/api' }], paths: { '/a': { get: { responses: {} }, post: { servers: [{ url: 'https://ada:made-up-password@files.example.com' }], responses: {} } } } }))
  const near = doe(['schema', split, '--example', 'GET /a'])
  has(near, 'login: the file does not say')
  has(near, 'gives no full server address; set it with: doe env set base URL', 'err')
  ok('a path is not offered as an address', !near.err.includes('base /api'), near.shown)
  const upload = doe(['schema', split, '--example', 'POST /a'])
  has(upload, 'url = "https://files.example.com/a"')
  ok('a password in the address of one operation is not printed', !`${upload.out}${upload.err}`.includes('made-up-password'), upload.shown)
  const person = doe(['schema', form, '--example', 'POST /people'])
  has(person, '"address[city]" = "Hue"')
  has(person, 'tags = "new"')
  has(person, 'doe env set base https://example.com', 'err')
  ok('a password in a server address is not printed', !`${person.out}${person.err}`.includes('made-up-password'), person.shown)
}

const mcp = async () => {
  const child = spawn(binary, ['mcp'], { cwd: ws, env, stdio: ['pipe', 'pipe', 'pipe'] })
  const waiting = new Map()
  const said = []
  createInterface({ input: child.stdout }).on('line', line => {
    said.push(line)
    const message = JSON.parse(line)
    waiting.get(message.id)?.(message)
  })
  let next = 0
  const ask = (method, params) => new Promise((done, fail) => {
    const id = ++next
    const late = setTimeout(() => fail(new Error(`no answer to ${method}`)), 20000)
    waiting.set(id, message => { clearTimeout(late); done(message) })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  })
  const use = async (name, args, bad = false) => {
    const reply = await ask('tools/call', { name, arguments: args })
    const text = reply.result?.content?.[0]?.text ?? JSON.stringify(reply.error)
    ok(`mcp ${name} ${JSON.stringify(args).slice(0, 100)}`, Boolean(reply.result?.isError) === bad, text.slice(0, 600))
    return text
  }

  const hello = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } })
  ok('initialize answers', hello.result?.serverInfo?.name === 'doe', JSON.stringify(hello))
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
  const tools = (await ask('tools/list', {})).result.tools
  ok('thirteen tools', tools.length === 13, tools.map(t => t.name).join(' '))

  ok('list', (await use('list', {})).includes('users/create'))
  await use('write', { id: 'agent/ping', toml: `url = "{{base}}/echo"\nexpect = ["status == 200"]\n` })
  await use('write', { id: 'agent/typo', toml: `urll = "x"\n` }, true)
  ok('read', (await use('read', { id: 'agent/ping' })).includes('{{base}}/echo'))
  ok('send', (await use('send', { id: 'agent/ping' })).startsWith('200'))
  ok('send pick', (await use('send', { id: 'agent/ping', pick: 'json.method' })).includes('GET'))
  ok('send shows what was sent', (await use('send', { id: 'me', sent: true })).includes('> Authorization: ••••'))
  ok('send masks', !(await use('send', { id: 'me', full: true })).includes(secret))
  ok('a conversation', (await use('send', { id: 'talk/echo', say: ['one', '@two', '-'], count: 3 })).includes('"received":["one",\n" @two",\n" -"]'))
  const from = Date.now()
  await use('send', { id: 'talk/echo', say: ['one'], for_ms: 300, quiet_ms: 60_000 })
  ok('an agent does not wait longer than it said', Date.now() - from < 3000)
  ok('a schema', (await use('schema', { id: 'talk/unary' })).includes('shop.Echo/Unary (Note) returns (Note)'))
  const spec = join(here, '../core/fixtures/openapi/yaak-petstore.yaml')
  ok('an OpenAPI file', (await use('schema', { id: spec, find: 'order place' })).includes('POST    /store/order'))
  ok('one operation of it', (await use('schema', { id: spec, example: 'placeOrder' })).includes('url = "{{base}}/store/order"'))
  ok('run', (await use('run', { folder: 'agent' })).includes('1 sent: 1 passed'))
  const before = (await stats()).requests
  ok('careful', (await use('send', { id: 'users/create', env: 'prod' }, true)).includes('call open with id "users/create" and env "prod"'))
  await use('send', { id: 'users/create', env: 'prod', confirm: true }, true)
  ok('careful, a folder', (await use('run', { folder: 'users', env: 'prod' }, true)).includes('doe run users -e prod'))
  ok('no tool takes a yes from an agent', !JSON.stringify(tools).includes('confirm'))
  await use('write', { id: 'agent/graph', toml: `method = "POST"\nurl = "{{base}}/echo"\n[body]\ntype = "graphql"\nquery = "{ a }"\n` })
  ok('careful, a schema', (await use('schema', { id: 'agent/graph', env: 'prod' }, true)).includes('another environment'))
  ok('an agent over MCP writes nothing to a careful environment', (await stats()).requests === before)
  await use('delete', { id: 'agent/graph' })
  await use('open', { id: 'users/create', env: 'prod' })
  const sentOnce = await use('send', { id: 'agent/ping' })
  ok('send names its run', /^run \S+$/m.test(sentOnce), sentOnce)
  ok('run names each run', /agent\/ping  run \S+/.test(await use('run', { folder: 'agent' })))
  ok('history says agent', (await use('history', { id: 'agent/ping', limit: 1 })).includes('agent'))
  const key = (await use('history', { id: 'agent/ping', limit: 1 })).split(' ')[0]
  ok('history by key', (await use('history', { id: 'agent/ping', run: key })).startsWith('200'))
  await use('move', { source_id: 'agent/ping', target_id: 'agent/pong' })
  ok('move to a place', (await use('move', { source_id: 'agent/pong', after: 'users/list' })).includes('users/pong'))
  await use('move', { source_id: 'users/pong', target_id: 'agent/pong' })
  await use('delete', { id: 'agent/pong' })
  await use('read', { id: 'agent/pong' }, true)
  ok('env list', (await use('env', {})).includes('prod careful'))
  await use('env', { action: 'set', name: 'page', value: '3', env: 'dev' })
  ok('env show', (await use('env', { action: 'show', env: 'dev' })).includes('page = 3'))
  await use('env', { action: 'forget' }, true)
  await use('env', { action: 'forget', name: 'user_id', env: 'dev' })
  ok('forget drops it', !(await use('env', { action: 'show', env: 'dev' })).includes('user_id'))
  ok('env show keeps secrets', !(await use('env', { action: 'show', env: 'dev' })).includes(secret))
  ok('import', (await use('import', { text: `curl ${base}/echo`, into: 'fromagent' })).includes('fromagent/'))
  await use('open', { id: 'users/create' })
  await use('send', { id: 'nothing' }, true)
  await use('send', { id: 'users/create', surprise: 1 }, true)

  await use('write', { id: 'agent/js/one', toml: `url = "{{base}}/echo?n={{n}}"\n[script]\nafter = '''pm.test('echoed', () => pm.expect(pm.response.json().query[0][1]).to.equal(pm.iterationData.get('n') ?? '0'))\nconsole.log('n', pm.variables.get('n'))'''\n` })
  ok('write refuses a broken script', (await use('write', { id: 'agent/js/two', toml: `url = "x"\n[script]\nbefore = "}{"\n` }, true)).includes('cannot be read'))
  const scripted = await use('send', { id: 'agent/js/one', vars: ['n=0'] })
  ok('send shows console lines', scripted.includes('console: n 0'), scripted)
  writeFileSync(join(top, 'n.json'), '[{"n":1},{"n":2}]')
  const ran = await use('run', { folder: 'agent/js', data: join(top, 'n.json'), iterations: 3, bail: true, delay: 1, report: join(ws, 'mcp.xml') })
  ok('run takes data and writes a report', ran.includes('3 sent: 3 passed') && ran.includes('console: n 2') && readFileSync(join(ws, 'mcp.xml'), 'utf8').includes('name="echoed"'), ran)
  ok('an agent writes no report outside', (await use('run', { folder: 'agent/js', report: join(top, 'out.xml') }, true)).includes('outside the workspace'))
  writeFileSync(join(ws, 'mine.html'), '<p>mine</p>')
  ok('an agent writes no report over a file', (await use('run', { folder: 'agent/js', report: join(ws, 'mine.html') }, true)).includes('not a report'))
  const who = JSON.parse(doe(['history', 'agent/js/one', '-n', '1', '--json']).out)[0]
  ok('history names the MCP client', who.who === 'e2e' && who.by === 'agent', JSON.stringify(who))

  ok('only JSON on stdout', said.every(line => line.startsWith('{')))
  ok('no secret over MCP', said.every(line => !line.includes(secret)))
  child.stdin.end()
  const code = await new Promise(done => child.on('exit', done))
  ok('mcp ends with its input', code === 0, `${code}`)
}

const linux = async () => {
  const alone = { env: { DBUS_SESSION_BUS_ADDRESS: `unix:path=${join(top, 'no-bus')}` } }
  const refused = doe(['secret', 'set', 'other_token'], 2, { ...alone, input: `${secret}\n` })
  has(refused, 'Doe does not write secrets to a file', 'err')
  has(doe(['send', 'me'], 2, alone), 'No keyring is open here', 'err')
  ok('no secret in any file', everyFile(top).every(path => !readFileSync(path).includes(secret)))

  const xdg = join(top, 'xdg'), bin = join(top, 'bin'), opened = join(top, 'opened')
  mkdirSync(bin)
  writeFileSync(join(bin, 'doe-app'), `#!/bin/sh\necho yes > '${opened}'\n`, { mode: 0o755 })
  const own = { env: { DOE_STATE: undefined, XDG_STATE_HOME: xdg, DOE_OPEN: undefined, DISPLAY: ':99', PATH: `${bin}:${process.env.PATH}` } }
  doe(['send', 'users/get'], 0, own)
  ok('state is kept under XDG_STATE_HOME', everyFile(join(xdg, 'doe')).length > 0)
  if (!existsSync(join(dirname(binary), 'doe-app'))) {
    doe(['open', 'me'], 0, own)
    for (let i = 0; i < 50 && !existsSync(opened); i++) await new Promise(done => setTimeout(done, 100))
    ok('doe open starts doe-app', existsSync(opened))
    rmSync(opened)
    has(doe(['open', 'me'], 2, { env: { ...own.env, DISPLAY: '', WAYLAND_DISPLAY: '' } }), 'no Wayland or X11 display', 'err')
    const window = spawn('flock', ['-s', join(xdg, 'doe/.window.lock'), 'sleep', '30'], { detached: true })
    await new Promise(done => setTimeout(done, 300))
    const again = doe(['open', 'users/get'], 0, own)
    has(again, 'Doe is open and shows users/get', 'err')
    await new Promise(done => setTimeout(done, 300))
    ok('an open window is not opened twice', !existsSync(opened))
    process.kill(-window.pid)
    has(doe(['open', 'me'], 2, { env: { ...own.env, PATH: '/usr/bin:/bin' } }), 'Install doe-app beside doe', 'err')
  }
}

const onWindows = async () => {
  const local = join(top, 'local'), roaming = join(top, 'roaming'), bin = join(top, 'bin')
  const own = { env: { DOE_STATE: undefined, DOE_HOME: undefined, DOE_OPEN: undefined, LOCALAPPDATA: local, APPDATA: roaming } }
  doe(['send', 'users/get'], 0, own)
  ok('state is kept under LOCALAPPDATA', everyFile(join(local, 'Doe')).length > 0)
  doe(['theme', 'new', 'kept', '--from', 'Night'], 0, own)
  ok('settings are kept under APPDATA', existsSync(join(roaming, 'Doe/themes/kept.toml')))
  ok('a secret is in the Credential Manager', spawnSync('cmdkey', ['/list'], { encoding: 'utf8' }).stdout.includes(`Doe:${accounts()[0]}`))

  has(doe(['ls'], 0, { cwd: join(ws, 'users') }), 'users/get')
  for (const id of ['con', 'users/nul', 'aux/one']) has(doe(['new', id, 'x'], 2), 'Windows', 'err')
  writeFileSync(join(ws, 'crlf.toml'), 'url = "{{base}}/echo"\r\nmethod = "POST"\r\n[headers]\r\nX-Trace = "abc"\r\n')
  has(doe(['send', 'crlf', '--sent']), '> X-Trace: abc\n')
  doe(['rm', 'crlf'])

  mkdirSync(bin)
  const path = `${bin};${process.env.SystemRoot}\\System32`
  if (!existsSync(join(dirname(binary), 'doe-app.exe'))) {
    has(doe(['open', 'me'], 2, { env: { ...own.env, PATH: path, Path: undefined } }), 'Install doe-app beside doe', 'err')
    copyFileSync(join(process.env.SystemRoot, 'System32/whoami.exe'), join(bin, 'doe-app.exe'))
    has(doe(['open', 'me'], 0, { env: { ...own.env, PATH: path, Path: undefined } }), 'Opening Doe at me', 'err')
  }
}

const freePort = () => new Promise(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })

const rawly = (port, text, { host = '127.0.0.1', ms = 7000 } = {}) => new Promise(done => {
  let got = ''
  const socket = net.connect(port, host, () => socket.write(text))
  const late = setTimeout(() => { socket.destroy(); done(`${got}[no end]`) }, ms)
  socket.on('data', part => { got += part }).on('error', () => {}).on('close', () => { clearTimeout(late); done(got) })
})

const signIn = async (args, code, act, more = {}) => {
  const child = spawn(binary, ['login', ...args], { cwd: ws, env: { ...env, DOE_BROWSER: windows ? env.DOE_OPEN : '/usr/bin/true', ...more }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', err = ''
  const ended = new Promise(done => child.on('close', (status, signal) => done(status ?? signal)))
  child.stdout.on('data', part => { out += part })
  const address = new Promise(done => {
    child.stderr.on('data', part => { err += part; const at = /^http\S+$/m.exec(err); if (at && err.includes(`${at[0]}\n`)) done(at[0]) })
    ended.then(() => done(''))
  })
  const from = Date.now()
  const late = setTimeout(() => child.kill('SIGKILL'), 40000)
  if (act) await act(await address, child)
  const status = await ended
  clearTimeout(late)
  const shown = `  $ doe login ${args.join(' ')}\n  exit ${status}\n  stdout: ${out}\n  stderr: ${err}`
  ok(`exit ${code}: doe login ${args.join(' ')}`, status === code || (windows && code === 2 && status === 'SIGINT'), shown)
  return { out, err, shown, ms: Date.now() - from, address: await address }
}

const signingIn = async () => {
  const port = await freePort(), callback = `http://127.0.0.1:${port}/callback`
  const register = (id, redirect = callback, hidden = '') => fetch(`${base}/app?${new URLSearchParams({ id, redirect, secret: hidden })}`)
  const visit = address => fetch(address, { redirect: 'manual', headers: { connection: 'close' } })
  const back = async address => (await visit(address)).headers.get('location')
  const browse = async address => { const page = await fetch(await back(address), { headers: { connection: 'close' } }); return { status: page.status, headers: page.headers, text: await page.text() } }
  const free = async (at = port) => new Promise(done => { const s = net.createServer().once('error', () => done(false)).listen(at, '127.0.0.1', () => s.close(() => done(true))) })
  const secrets = []
  const remember = at => { const q = new URL(at).searchParams; for (const name of ['code', 'state']) if (q.get(name)) secrets.push(q.get(name)); return at }
  const tokenFiles = () => everyFile(state).filter(path => path.includes('/tokens/') || path.includes('\\tokens\\'))
  const kept = () => tokenFiles().map(path => readFileSync(path, 'utf8')).filter(text => text).map(text => JSON.parse(text))
  const request = (id, { at = '/bearer', redirect = callback, client = 'shop-app', ask = '', give = '', more = '' } = {}) => {
    mkdirSync(dirname(join(ws, `${id}.toml`)), { recursive: true })
    writeFileSync(join(ws, `${id}.toml`), `url = "{{base}}${at}"\n\n[auth]\ntype = "oauth2"\nauth_url = "{{base}}/authorize${ask}"\ntoken_url = "{{base}}/grant${give}"\nredirect = "${redirect}"\nclient_id = "${client}"\nscope = "read write"\n${more}`)
  }
  await register('shop-app')
  request('sso/me')
  request('sso/echo', { at: '/leak' })

  has(doe(['send', 'sso/me'], 2), 'Sign in first: doe login sso/me -e dev', 'err')
  has(doe(['run', 'sso'], 2), 'Sign in first: doe login sso/me -e dev')
  has(doe(['login', 'users/get'], 2), 'does not sign in with a browser', 'err')

  const ran = join(top, 'browsed.json'), fake = join(top, 'browser.mjs')
  writeFileSync(fake, `#!${process.execPath}\nimport { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(ran)}, JSON.stringify(process.argv.slice(2)))\n`, { mode: 0o755 })
  let page, first
  const good = await signIn(['sso/me'], 0, async address => { first = address; page = await browse(address) }, windows ? {} : { DOE_BROWSER: fake })
  has(good, 'Signed in. Now run: doe send sso/me', 'err')
  has(good, `You sign in at 127.0.0.1:${ports.http}. What comes of it goes to 127.0.0.1:${ports.http}.`, 'err')
  for (let i = 0; i < 100 && !windows && !existsSync(ran); i++) await new Promise(done => setTimeout(done, 50))
  ok('the browser gets the address, and only that', windows || readFileSync(ran, 'utf8') === JSON.stringify([first]), good.shown)
  ok('the page says it can be closed and holds nothing else', page.status === 200 && page.text.includes('You can close this page') && !/script|code|state|http/i.test(page.text) && page.headers.get('content-security-policy').startsWith("default-src 'none'") && page.headers.get('cache-control') === 'no-store' && page.headers.get('referrer-policy') === 'no-referrer', page.text)
  ok('the port is free again', await free(), '')
  has(doe(['send', 'sso/me']), '"good":true')
  has(doe(['send', 'sso/me'], 0, night), '"good":true')
  has(doe(['run', 'sso/me']), '1 sent')
  ok('two sign-ins have nothing in common', (() => { const q = new URL(first).searchParams; secrets.push(q.get('state')); return q.get('state').length === 43 && q.get('code_challenge').length === 43 && q.get('state') !== q.get('code_challenge') })(), first)
  const own = tokenFiles()
  ok('only the person can read the token', windows || (own.length > 0 && own.every(path => (statSync(path).mode & 0o077) === 0) && (statSync(dirname(own[0])).mode & 0o077) === 0), own.join(' '))

  const given = kept().find(x => x.token).token
  for (const args of [['send', 'sso/echo'], ['send', 'sso/echo', '--full', '--sent', '--json'], ['send', 'sso/echo', '--stream'], ['last', 'sso/echo', '--full', '--sent'], ['history', '--json']]) {
    const said = doe(args)
    ok(`a token that is echoed stays hidden: ${args.join(' ')}`, !said.out.includes(given) && !said.err.includes(given), said.shown)
  }
  has(doe(['send', 'sso/echo']), '••••')
  request('sso/talk')
  writeFileSync(join(ws, 'sso/talk.toml'), readFileSync(join(ws, 'sso/talk.toml'), 'utf8').replace('url = "{{base}}/bearer"', `method = "WS"\nurl = "ws://127.0.0.1:${ports.http}/ws/about"`))
  for (const more of [[], ['--stream']]) {
    const said = doe(['send', 'sso/talk', '--count', '1', ...more])
    ok(`a conversation does not say the token: ${more}`, said.out.includes('Bearer ••••') && !said.out.includes(given), said.shown)
  }
  doe(['rm', 'sso/talk'])

  const evil = await signIn(['sso/me'], 0, async address => {
    const landed = new URL(remember(await back(address))), q = landed.searchParams
    const get = path => `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`
    const silent = net.connect(port, '127.0.0.1').on('error', () => {})
    const half = rawly(port, `GET /callback?code=${q.get('code')}`)
    for (const [what, text, status] of [
      ['a wrong state', get(`/callback?code=x&state=${q.get('state').slice(0, -1)}${q.get('state').endsWith('A') ? 'E' : 'A'}`), 400], ['no state', get('/callback?code=x'), 400], ['two states', get(`/callback?code=x&state=no&state=${q.get('state')}`), 400],
      ['an error without the state', get('/callback?error=access_denied'), 400], ['an error with a wrong state', get('/callback?error=access_denied&state=x'), 400], ['the state alone', get(`/callback?state=${q.get('state')}`), 400],
      ['another path', get(`/callback/${landed.search}`), 404], ['a path that leads there', get(`/x/../callback${landed.search}`), 404], ['the icon', get('/favicon.ico'), 404],
      ['POST', `POST /callback${landed.search} HTTP/1.1\r\nHost: x\r\nContent-Length: 0\r\n\r\n`, 405], ['HEAD', get(`/callback${landed.search}`).replace('GET', 'HEAD'), 405],
      ['not HTTP', 'hello\r\n\r\n', 400], ['a huge request', `GET /callback${landed.search} HTTP/1.1\r\nX: ${'a'.repeat(40000)}\r\n\r\n`, 431]
    ]) {
      const got = await rawly(port, text)
      ok(`${what} is answered ${status}`, got.startsWith(`HTTP/1.1 ${status} `) && !got.includes(q.get('state')) && !got.includes(q.get('code')), got.slice(0, 300))
    }
    ok('half a request ends by itself', (await half).startsWith('HTTP/1.1 408 '), await half)
    ok('the sign-in gets through beside a silent one', (await rawly(port, get(`/callback${landed.search}`))).startsWith('HTTP/1.1 200 '), '')
    ok('a second callback finds nobody', (await rawly(port, get(`/callback${landed.search}`))) === '', '')
    silent.destroy()
  })
  has(evil, 'Signed in', 'err')
  ok('another address of this computer is not listened on', await (async () => {
    const other = Object.values(networkInterfaces()).flat().find(x => x.family === 'IPv4' && !x.internal)?.address
    if (!other) return true
    let got
    await signIn(['sso/me'], 1 + 1, async (address, child) => { got = await rawly(port, 'GET / HTTP/1.1\r\n\r\n', { host: other, ms: 7000 }); child.kill('SIGINT') })
    return got === ''
  })())

  const before = (await stats()).signed
  const no = await signIn(['sso/me', '--var', 'x=1'], 2, async (address, child) => child.kill('SIGINT'))
  if (!windows) { has(no, 'Cancelled. Nobody was signed in.', 'err'); ok('a cancel is quick and frees the port', no.ms < 3000 && await free(), no.shown) }
  request('sso/denied', { ask: '?answer=denied' })
  const denied = await signIn(['sso/denied'], 2, async address => { page = await browse(address) })
  has(denied, 'The sign-in did not go through: access_denied, "The person said no[2J Really"', 'err')
  ok('the page repeats nothing of a refusal', page.status === 200 && !page.text.includes('denied') && !page.text.includes('person said'), page.text)
  ok('the port is free after a refusal', await free(), '')
  request('sso/late', { ask: '?code_ms=-1' })
  has(await signIn(['sso/late'], 2, browse), 'No token from the token server: it answered 400 invalid_grant', 'err')
  request('sso/blames', { give: '?blames' })
  const blamed = await signIn(['sso/blames'], 2, async address => { remember(await back(address)); await browse(address) })
  has(blamed, '"Not •••• with •••• of ', 'err')
  ok('nobody was signed in by those', (await stats()).signed === before, '')

  const holder = net.createServer().listen(port, '127.0.0.1')
  await new Promise(done => holder.on('listening', done))
  has(await signIn(['sso/me'], 2), `Another program listens on port ${port}`, 'err')
  await new Promise(done => holder.close(done))
  const everywhere = net.createServer(socket => socket.destroy()).listen(port, '0.0.0.0')
  await new Promise(done => everywhere.on('listening', done))
  has(await signIn(['sso/me'], 2), `Another program listens on port ${port}`, 'err')
  await new Promise(done => everywhere.close(done))
  for (const [n, bad] of ['https://127.0.0.1/callback', 'http://0.0.0.0:4977/callback', 'http://example.com:4977/callback', `http://127.0.0.1:${port}/callback?a=b`].entries()) {
    request(`sso/bad${n}`, { redirect: bad })
    has(await signIn([`sso/bad${n}`], 2), 'The callback address has to be on this computer', 'err')
    doe(['rm', `sso/bad${n}`])
  }
  request('sso/file', {})
  writeFileSync(join(ws, 'sso/file.toml'), readFileSync(join(ws, 'sso/file.toml'), 'utf8').replace('{{base}}/authorize', 'file:///etc/hosts'))
  has(await signIn(['sso/file'], 2), 'The auth_url has to be a web address', 'err')
  request('sso/elsewhere', { redirect: 'http://127.0.0.1:1/other' })
  doe(['rm', 'sso/file', 'sso/elsewhere', 'sso/late', 'sso/blames', 'sso/denied'])

  const named = await freePort()
  await register('by-name', `http://localhost:${named}/back`)
  request('sso/name', { client: 'by-name', redirect: `http://localhost:${named}/back` })
  await signIn(['sso/name'], 0, async address => {
    const both = await Promise.all(['127.0.0.1', '::1'].map(host => rawly(named, 'GET / HTTP/1.1\r\n\r\n', { host })))
    ok('localhost is listened on under both its addresses', both.every(got => got.startsWith('HTTP/1.1 404 ')), both.join('\n'))
    await browse(address)
  })
  has(doe(['send', 'sso/name']), '"good":true')

  await register('far')
  request('sso/far', { client: 'far' })
  writeFileSync(join(ws, 'sso/far.toml'), readFileSync(join(ws, 'sso/far.toml'), 'utf8').replace('{{base}}/bearer', `http://localhost:${ports.http}/bearer`))
  const unasked = await signIn(['sso/far'], 2)
  has(unasked, `goes to localhost:${ports.http} and 127.0.0.1:${ports.http}.`, 'err')
  has(unasked, 'No browser was opened. Show this to the user, and when they agree run: doe login sso/far -e dev --yes', 'err')
  if (!windows) await signIn(['sso/far', '--yes'], 2, async (address, child) => child.kill('SIGINT'))
  ok('a sign-in that did not happen allows nothing', !doe(['allow']).out.includes('dev/far'), doe(['allow']).out)
  await signIn(['sso/far', '--yes'], 0, browse)
  has(doe(['allow']), `sign-in  dev/far at 127.0.0.1:${ports.http} to localhost:${ports.http}`)
  has(doe(['send', 'sso/far']), '"good":true')

  has(await signIn(['sso/me'], 2, async address => { page = await fetch(`${remember(await back(address))}&iss=https://evil.example`) }), 'the answer says it is from https://evil.example, and you signed in at 127.0.0.1', 'err')
  await signIn(['sso/me'], 0, async address => { page = await fetch(`${remember(await back(address))}&iss=${base}`) })

  await register('closed', callback, 'made-up-client-secret')
  secrets.push('made-up-client-secret')
  request('sso/closed', { client: 'closed', more: 'client_secret = "made-up-client-secret"\n' })
  await signIn(['sso/closed', '--json'], 0, browse).then(ran => ok('json', JSON.parse(ran.out).signed_in === true, ran.shown))
  has(doe(['send', 'sso/closed']), '"good":true')
  ok('the client secret is not in what is opened', !(await signIn(['sso/closed'], 0, browse)).address.includes('made-up-client'), '')

  await register('short')
  request('sso/short', { client: 'short', give: '?life=2' })
  await signIn(['sso/short'], 0, browse)
  const renewed = (await stats()).renewed
  await new Promise(done => setTimeout(done, 2100))
  has(doe(['send', 'sso/short']), '"good":true')
  await new Promise(done => setTimeout(done, 2100))
  has(doe(['send', 'sso/short'], 0, night), '"good":true')
  const pair = (await stats()).renewed
  await new Promise(done => setTimeout(done, 2100))
  const both = await Promise.all([0, 1].map(() => new Promise(done => { const child = spawn(binary, ['send', 'sso/short'], { cwd: ws, env }); let out = ''; child.stdout.on('data', part => { out += part }); child.stderr.on('data', part => { out += part }); child.on('close', () => done(out)) })))
  ok('two at once renew it once and both go through', both.every(out => out.includes('"good":true')) && (await stats()).renewed === pair + 1, both.join('\n'))
  await signIn(['sso/short'], 0, browse)
  ok('an old token is renewed, each time with the newest refresh token', (await stats()).renewed === renewed + 3, '')
  await new Promise(done => setTimeout(done, 2100))
  const wrote = tokenFiles().find(path => readFileSync(path, 'utf8').includes(kept().sort((a, b) => a.until_ms - b.until_ms)[0].refresh)), whole = readFileSync(wrote, 'utf8')
  const sso = readFileSync(join(ws, 'sso/short.toml'), 'utf8')
  await fetch(`${base}/forget-refreshes`)
  const over = doe(['send', 'sso/short'], 3)
  has(over, 'Sign in again: doe login sso/short -e dev')
  ok('a refusal says what the server said', over.out.includes('invalid_grant'), over.shown)
  ok('the refused refresh token is forgotten', readFileSync(wrote, 'utf8') !== whole, '')
  has(doe(['send', 'sso/short'], 2), 'Sign in first: doe login sso/short -e dev', 'err')

  await register('once')
  request('sso/once', { client: 'once', give: '?life=0&once' })
  await signIn(['sso/once'], 0, browse)
  has(doe(['send', 'sso/once']), '"good":true')
  await fetch(`${base}/forget-tokens`)
  has(doe(['send', 'sso/once']), '401')
  has(doe(['send', 'sso/once'], 2), 'Sign in first', 'err')
  has(doe(['send', 'sso/me']), '401')
  await signIn(['sso/me'], 0, browse)

  request('sso/stray', {})
  writeFileSync(join(ws, 'sso/stray.toml'), readFileSync(join(ws, 'sso/stray.toml'), 'utf8').replace('{{base}}/bearer', `http://localhost:${ports.http}/leak`))
  const count = (await stats()).requests
  has(doe(['send', 'sso/stray'], 2, night), `where it has not been before. If that is right, the user runs: doe allow sign-in 'dev/shop-app' '127.0.0.1:${ports.http}' 'localhost:${ports.http}'`, 'err')
  has(doe(['send', 'sso/stray'], 2), 'doe allow sign-in', 'err')
  has(doe(['login', 'sso/stray'], 2), 'doe allow sign-in', 'err')
  ok('nothing left for the other host', (await stats()).requests === count, '')
  doe(['allow', 'sign-in', 'dev/shop-app', `127.0.0.1:${ports.http}`, `localhost:${ports.http}`, '--yes'], 2, night)
  doe(['allow', 'sign-in', 'dev/shop-app', `127.0.0.1:${ports.http}`, `localhost:${ports.http}`, '--yes'])
  has(doe(['allow']), `sign-in  dev/shop-app at 127.0.0.1:${ports.http} to localhost:${ports.http}`)
  has(doe(['send', 'sso/stray']), '••••')
  doe(['allow', 'rm', 'sign-in', 'dev/shop-app', `127.0.0.1:${ports.http}`, `localhost:${ports.http}`])
  doe(['send', 'sso/stray'], 2)
  const other = ['-e', 'prod', '--var', `base=${base}`]
  has(doe(['send', 'sso/me', ...other], 2), 'Sign in first: doe login sso/me -e prod', 'err')

  const say = (id, method, params) => JSON.stringify({ jsonrpc: '2.0', id, method, params })
  const told = doe(['mcp'], 0, { input: [say(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } }), say(2, 'tools/list', {}), ...[['send', { id: 'sso/echo', full: true, sent: true }], ['run', { folder: 'sso/echo' }], ['history', { id: 'sso/echo', limit: 5 }], ['login', { id: 'sso/me' }], ['send', { id: 'sso/stray' }]].map(([name, args], i) => say(i + 3, 'tools/call', { name, arguments: args }))].join('\n') + '\n' })
  const answers = told.out.trim().split('\n').map(line => JSON.parse(line)), by = id => JSON.stringify(answers.find(x => x.id === id))
  ok('no tool signs in', !/"name":"(login|logout)"/.test(by(2)) && /error/i.test(by(6)), by(6))
  ok('an agent over MCP uses the sign-in and never sees it', by(3).includes('••••') && by(5).includes('sso/echo') && !kept().some(x => x.token && told.out.includes(x.token)), [3, 4, 5].map(by).join('\n').slice(0, 1500))
  ok('an agent over MCP does not take it elsewhere', by(7).includes('doe allow sign-in'), by(7))

  has(doe(['login', 'sso/me'], 2, night), 'Only the user can sign in. Ask them to run it in their own terminal: doe login sso/me', 'err')
  has(doe(['logout', 'sso/me'], 2, night), 'Only the user can sign out', 'err')
  has(doe(['load', 'sso/me', '--users', '2', '--for', '1s', '--yes']), '0% failed')
  has(doe(['logout', 'sso/me']), 'Signed out', 'err')
  ok('logout says what was done', JSON.parse(doe(['logout', 'sso/me', '--json']).out).signed_out === false, '')
  has(doe(['send', 'sso/me'], 2), 'Sign in first', 'err')
  has(doe(['load', 'sso/me', '--users', '1', '--for', '1s', '--yes'], 1), 'Sign in first')

  secrets.push(given, ...kept().flatMap(x => [x.token, x.refresh]).filter(Boolean))
  for (const path of [...everyFile(ws), ...everyFile(state)]) {
    if (tokenFiles().includes(path)) continue
    const text = readFileSync(path, 'latin1')
    for (const one of secrets) if (!(one === 'made-up-client-secret' && path.endsWith('closed.toml'))) ok(`nothing of a sign-in in ${path.slice(top.length)}`, !text.includes(one), one.slice(0, 4))
  }
  rmSync(join(ws, 'sso'), { recursive: true })
}

// A release as GitHub serves one, and an installed Doe that is older than it.
const updating = async () => {
  const version = '99.1.0', mac = process.platform === 'darwin', work = join(top, 'release'), home = join(top, 'someone')
  const arch = { arm64: 'arm64', x64: 'x86_64' }[process.arch]
  const name = `doe-${version}-${mac ? `mac-${arch}.zip` : `linux-${arch}.tar.gz`}`
  const run = (command, ...args) => { const ran = spawnSync(command, args, { encoding: 'utf8' }); if (ran.status !== 0) throw new Error(`${command}: ${ran.stderr}`) }
  const put = (from, to) => { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to) }
  const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }
  const root = join(here, '..'), script = join(root, 'install.sh')
  const lay = (to, mark) => {
    if (mac) { put(binary, join(to, 'Doe.app/Contents/Resources/doe')); put(script, join(to, 'Doe.app/Contents/Resources/install.sh')); write(join(to, 'Doe.app/Contents/mark'), mark); return }
    for (const program of ['doe', 'doe-app']) put(binary, join(to, 'bin', program))
    put(script, join(to, 'share/doe/update.sh'))
    for (const file of ['share/doe/fonts/mark', 'share/licenses/doe/doe.txt', 'share/icons/hicolor/scalable/apps/doe.svg']) write(join(to, file), mark)
    put(join(root, 'tools/linux/doe.desktop'), join(to, 'share/applications/doe.desktop'))
    writeFileSync(join(to, 'install.sh'), readFileSync(join(root, 'tools/linux/install.sh'), 'utf8').replace('@ARCH@', arch))
  }
  const place = join(top, 'programs'), mark = join(place, mac ? 'Doe.app/Contents/mark' : 'share/doe/fonts/mark'), installed = join(place, mac ? 'Doe.app/Contents/Resources/doe' : 'bin/doe')
  let sum = '', newest = version, asked = []
  const github = http.createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    if (req.url === '/latest') return res.writeHead(302, { location: `http://127.0.0.1:${github.address().port}/tag/v${newest}` }).end()
    if (req.url === `/tag/v${newest}`) return res.end()
    if (req.url === `/download/v${version}/${name}`) return res.end(readFileSync(join(work, name)))
    if (req.url === `/download/v${version}/SHA256SUMS`) return res.end(`${sum}  ${name}\n`)
    res.writeHead(404).end()
  })
  await new Promise(done => github.listen(0, '127.0.0.1', done))
  const releases = `http://127.0.0.1:${github.address().port}`
  // The server lives in this process, so the program cannot be waited for with spawnSync.
  const update = (program, args, code, more = {}) => new Promise(done => {
    const child = spawn(program, ['update', ...args], { cwd: top, env: { ...env, HOME: home, DOE_RELEASES: releases, ...more } })
    let out = '', err = ''
    child.stdout.on('data', part => { out += part }); child.stderr.on('data', part => { err += part })
    child.on('close', status => { const shown = `  $ doe update ${args.join(' ')}\n  exit ${status}\n  stdout: ${out}\n  stderr: ${err}`; ok(`exit ${code}: doe update ${args.join(' ')}`, status === code, shown); done({ out, err, shown }) })
  })
  mkdirSync(home)
  const loose = join(top, 'loose', windows ? 'doe.exe' : 'doe')
  put(binary, loose)

  const told = await update(loose, ['--check'], 0)
  has(told, `Doe ${version} is out.`); has(told, `${releases}/tag/v${version}`)
  ok('only the number was asked for', asked.join() === 'HEAD /latest', asked.join())
  has(await update(loose, [], 2), 'was not put there by an installer', 'err')
  ok('the json says the same', JSON.parse((await update(loose, ['--check', '--json'], 0)).out).newer === true, '')
  newest = '0.0.1'
  has(await update(loose, ['--check'], 0), 'is the newest')
  newest = 'next; rm'
  has(await update(loose, [], 2), 'No release of Doe was found', 'err')
  newest = version
  await update(loose, ['--check'], 3, { DOE_RELEASES: 'http://127.0.0.1:1' })

  if (!windows) {
    mkdirSync(work)
    lay(mac ? join(work, 'in') : join(work, `doe-${version}-linux-${arch}`), 'new')
    if (mac) run('/usr/bin/ditto', '-c', '-k', '--keepParent', join(work, 'in/Doe.app'), join(work, name))
    else run('tar', '-czf', join(work, name), '-C', work, `doe-${version}-linux-${arch}`)
    lay(place, 'old')
    sum = '0'.repeat(64)
    has(await update(installed, [], 2), 'The download is not what the release says it is', 'err')
    ok('a wrong sum replaces nothing', readFileSync(mark, 'utf8') === 'old', '')
    sum = createHash('sha256').update(readFileSync(join(work, name))).digest('hex')
    has(await update(installed, ['--check'], 0), 'Install it with: doe update')
    ok('a check replaces nothing', readFileSync(mark, 'utf8') === 'old', '')
    await update(installed, [], 0)
    ok('the new one is where the old one was', readFileSync(mark, 'utf8') === 'new', '')
    ok('what was installed still runs', spawnSync(installed, ['--version'], { encoding: 'utf8' }).stdout.startsWith('doe '), '')
  }
  github.close()
}

const accounts = () => [ws, join(realpathSync(top), 'shop')].map(root => `${createHash('sha256').update(root.replaceAll('\\', '/')).digest('hex').slice(0, 16)}/dev/api_token`)

try {
  await commandLine()
  await talks()
  if (windows) await onWindows()
  if (process.platform === 'linux') await linux()
  await walls()
  await scripts()
  await crowds()
  await signingIn()
  await mcp()
  await sharing()
  await updating()
} finally {
  doe(['secret', 'rm', 'api_token'])
  for (const account of accounts()) {
    const mac = process.platform === 'darwin'
    const found = mac ? spawnSync('/usr/bin/security', ['find-generic-password', '-s', 'Doe', '-a', account])
      : windows ? spawnSync('cmdkey', ['/list'])
      : spawnSync('/usr/bin/secret-tool', ['search', 'service', 'Doe', 'account', account])
    ok('no secret is left', mac ? found.status === 44 : found.status === 0 && (windows ? !`${found.stdout}`.includes(account) : !`${found.stdout}${found.stderr}`), `status ${found.status}`)
  }
  server.stdin.end()
  rmSync(top, { recursive: true, force: true, maxRetries: 10 })
}
console.log(failures.length ? `${failures.join('\n\n')}\n\n${failures.length} of ${checks} checks failed` : `${checks} checks passed`)
process.exit(failures.length ? 1 : 0)
