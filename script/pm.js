// What a request's scripts see: `pm` with the calls people know from Postman, and a few helpers.
// Runs once in a fresh context. `__in` is the input as JSON, `__body` the response as text.
(function (root) {
  'use strict'
  const given = JSON.parse(root.__in)
  const bodyText = root.__body
  delete root.__in
  delete root.__body

  const out = { tests: [], logs: [], set: {}, unset: [], local: {}, errors: [], request: null, skip: false, next: null }
  const show = v => {
    if (typeof v === 'string') return v
    if (typeof v === 'function') return `[function ${v.name}]`
    if (v?.sigBytes !== undefined) return String(v)
    if (v instanceof Error) return `${v.name}: ${v.message}`
    try { const s = JSON.stringify(v); return s === undefined ? String(v) : s } catch { return String(v) }
  }
  const brief = v => { const s = typeof v === 'string' ? `'${v}'` : show(v); return s.slice(0, 20000) }
  const clone = v => v === undefined ? v : JSON.parse(JSON.stringify(v))
  const refuse = (name, instead) => () => { throw new Error(`${name} is not available in Doe. ${instead}`) }

  // ---- console
  const log = level => (...a) => {
    if (out.logs.length === 500) { out.logs.push('… more lines were left out'); return }
    if (out.logs.length < 500) out.logs.push(((level ? `${level}: ` : '') + a.map(show).join(' ')).slice(0, 20000))
  }
  root.console = { log: log(''), info: log(''), debug: log(''), warn: log('warning'), error: log('error'), table: log(''), clear() {} }

  // ---- timers: nothing here waits, so they run in order of time once the script is done
  let timers = [], clock = 0, lastTimer = 0
  root.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++lastTimer, at: clock + Math.max(0, +ms || 0), f, a }); return lastTimer }
  root.setInterval = refuse('setInterval', 'Use setTimeout.')
  root.clearTimeout = root.clearInterval = id => { timers = timers.filter(t => t.id !== id) }

  // ---- equality and words for values
  const dict = rows => Object.assign(Object.create(null), Object.fromEntries(rows.map(x => [x.key, x.value])))
  const kind = v => v === null ? 'null' : Array.isArray(v) ? 'array' : v instanceof Date ? 'date' : v instanceof RegExp ? 'regexp' : typeof v
  const same = (a, b) => {
    if (Object.is(a, b)) return true
    if (kind(a) !== kind(b) || typeof a !== 'object' || a === null) return false
    if (a instanceof Date) return +a === +b
    if (a instanceof RegExp) return String(a) === String(b)
    const x = Object.keys(a), y = Object.keys(b)
    return x.length === y.length && x.every(k => Object.hasOwn(b, k) && same(a[k], b[k]))
  }
  const at = (v, path) => String(path).replace(/\[(\w+)\]/g, '.$1').split('.').filter(k => k !== '').reduce((o, k) => o === null || o === undefined ? undefined : o[k], v)
  const within = (v, want) => Object.keys(want).every(k => v !== null && v !== undefined && k in Object(v) && same(v[k], want[k]))

  // ---- pm.expect, the part of Chai that tests of an API use
  class AssertionError extends Error { constructor(m) { super(m); this.name = 'AssertionError' } }
  const WORDS = ['to', 'be', 'been', 'is', 'that', 'which', 'and', 'has', 'have', 'with', 'at', 'of', 'same', 'but', 'does', 'still', 'also']
  const FLAGS = { not: 'not', deep: 'deep', nested: 'nested', own: 'own', any: 'any', all: 'all', ordered: 'ordered' }
  class Expect {
    constructor(value, note, flags = {}) { this.v = value; this.note = note; this.f = flags }
    must(good, words, plain) {
      if (!!good === !this.f.not) return this
      const what = plain ? `expected ${words.replace(' NOT', this.f.not ? ' not' : '')}` : `expected ${brief(this.v)} ${this.f.not ? 'not ' : ''}to ${words}`
      throw new AssertionError(this.note ? `${this.note}: ${what}` : what)
    }
    size() { const v = this.v; return v === null || v === undefined ? NaN : v.length ?? v.size ?? NaN }
    equal(x) { return this.f.deep ? this.eql(x) : this.must(this.v === x, `equal ${brief(x)}`) }
    eql(x) { return this.must(same(this.v, x), `deeply equal ${brief(x)}`) }
    compare(good, words) { return this.must(good(this.f.length ? this.size() : this.v), words) }
    above(n) { return this.compare(v => v > n, `be above ${brief(n)}`) }
    least(n) { return this.compare(v => v >= n, `be at least ${brief(n)}`) }
    below(n) { return this.compare(v => v < n, `be below ${brief(n)}`) }
    most(n) { return this.compare(v => v <= n, `be at most ${brief(n)}`) }
    within(a, b) { return this.compare(v => v >= a && v <= b, `be within ${a}..${b}`) }
    closeTo(n, d) { return this.must(Math.abs(this.v - n) <= d, `be close to ${n} ± ${d}`) }
    a(type) { const t = String(type).toLowerCase(); return this.must(kind(this.v) === t, `be ${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t}`) }
    instanceof(c) { return this.must(this.v instanceof c, `be an instance of ${c.name}`) }
    include(x) {
      const v = this.v
      const good = typeof v === 'string' ? v.includes(x)
        : Array.isArray(v) ? v.some(i => this.f.deep ? same(i, x) : i === x)
        : v instanceof Set || v instanceof Map ? v.has(x)
        : v !== null && typeof v === 'object' ? within(v, x) : false
      return this.must(good, `include ${brief(x)}`)
    }
    match(re) { return this.must(re.test(this.v), `match ${re}`) }
    string(s) { return this.must(typeof this.v === 'string' && this.v.includes(s), `contain ${brief(s)}`) }
    property(name, ...want) {
      const got = this.f.nested ? at(this.v, name) : this.v === null || this.v === undefined ? undefined : this.v[name]
      const there = this.f.nested ? got !== undefined : this.v !== null && this.v !== undefined && (this.f.own ? Object.hasOwn(Object(this.v), name) : name in Object(this.v))
      if (want.length) this.must(there && (this.f.deep ? same(got, want[0]) : got === want[0]), `have property '${name}' of ${brief(want[0])}${there ? `, but it is ${brief(got)}` : ''}`)
      else this.must(there, `have property '${name}'`)
      return make(got, this.note)
    }
    lengthOf(n) { return this.must(this.size() === n, `have a length of ${n} but got ${this.size()}`) }
    keys(...k) {
      const want = k.length === 1 && Array.isArray(k[0]) ? k[0] : k.length === 1 && kind(k[0]) === 'object' ? Object.keys(k[0]) : k
      const have = Object.keys(Object(this.v))
      const good = this.f.any ? want.some(x => have.includes(x)) : want.every(x => have.includes(x)) && (this.f.contains || have.length === want.length)
      return this.must(good, `have ${this.f.any ? 'any of the ' : ''}keys ${want.map(x => `'${x}'`).join(', ')}`)
    }
    members(list) {
      const eq = this.f.deep ? same : (a, b) => a === b
      const left = Array.isArray(this.v) ? [...this.v] : []
      const good = Array.isArray(this.v) && list.every((x, i) => {
        const ix = this.f.ordered ? (eq(left[i], x) ? i : -1) : left.findIndex(y => eq(x, y))
        if (ix >= 0 && !this.f.ordered) left.splice(ix, 1)
        return ix >= 0
      })
      return this.must(good && (this.f.contains || this.v.length === list.length), `have the members ${brief(list)}`)
    }
    oneOf(list) { return this.must(list.includes(this.v), `be one of ${brief(list)}`) }
    satisfy(f) { return this.must(f(this.v), `satisfy ${f.name || 'the function'}`) }
    throw(want) {
      let error = null
      try { this.v() } catch (e) { error = e }
      const good = error && (want === undefined || (typeof want === 'string' ? String(error.message).includes(want) : want instanceof RegExp ? want.test(error.message) : error instanceof want))
      return this.must(good, `throw${want ? ` ${show(want)}` : ''}`)
    }
    jsonSchema(schema) { const bad = schemaTrouble(this.v === response ? response.json() : this.v, schema, schema, ''); return this.must(!bad, `NOT match the schema${bad ? `: ${bad}` : ''}`.replace('NOT ', '')) }

    // pm.response.to.have…
    status(x) { return typeof x === 'number' ? this.must(this.v.code === x, `the status NOT to be ${x} but it is ${this.v.code}`, true) : this.must(this.v.status === x, `the status text NOT to be '${x}' but it is '${this.v.status}'`, true) }
    header(name, ...want) {
      const got = this.v.headers.get(name)
      return want.length ? this.must(got === want[0], `the header ${name} NOT to be '${want[0]}' but it is ${brief(got)}`, true) : this.must(got !== undefined, `the response NOT to have the header ${name}`, true)
    }
    body(...want) {
      const text = this.v.text()
      if (!want.length) return this.must(text.length > 0, 'the response NOT to have a body', true)
      return this.must(want[0] instanceof RegExp ? want[0].test(text) : typeof want[0] === 'string' ? text === want[0] : same(this.v.json(), want[0]), `the body NOT to be ${brief(want[0])}`, true)
    }
    jsonBody(...a) {
      const data = this.v.json()
      if (!a.length) return this.must(data !== undefined, 'the response NOT to have a JSON body', true)
      if (typeof a[0] !== 'string') return this.must(same(data, a[0]), `the body NOT to be ${brief(a[0])}`, true)
      const got = at(data, a[0])
      return a.length > 1 ? this.must(same(got, a[1]), `${a[0]} NOT to be ${brief(a[1])} but it is ${brief(got)}`, true) : this.must(got !== undefined, `the body NOT to have ${a[0]}`, true)
    }
  }
  const P = Expect.prototype
  for (const [name, others] of Object.entries({ equal: ['equals', 'eq'], eql: ['eqls'], above: ['gt', 'greaterThan'], least: ['gte', 'greaterThanOrEqual'], below: ['lt', 'lessThan'], most: ['lte', 'lessThanOrEqual'], closeTo: ['approximately'], include: ['contain', 'includes', 'contains'], instanceof: ['instanceOf'], match: ['matches'], lengthOf: [], keys: ['key'], throw: ['throws', 'Throw'], satisfy: ['satisfies'], a: ['an'] })) for (const o of others) P[o] = P[name]
  const chain = (e, flags) => make(e.v, e.note, { ...e.f, ...flags })
  const getter = (name, get) => Object.defineProperty(P, name, { get, configurable: true })
  for (const w of WORDS) getter(w, function () { return this })
  for (const [name, flag] of Object.entries(FLAGS)) getter(name, function () { return chain(this, { [flag]: true }) })
  const facts = {
    true: [e => e.v === true, 'be true'], false: [e => e.v === false, 'be false'], null: [e => e.v === null, 'be null'], undefined: [e => e.v === undefined, 'be undefined'],
    NaN: [e => Number.isNaN(e.v), 'be NaN'], exist: [e => e.v !== null && e.v !== undefined, 'exist'], finite: [e => Number.isFinite(e.v), 'be a finite number'],
    empty: [e => (e.v !== null && typeof e.v === 'object' && !(e.v instanceof Set || e.v instanceof Map) ? Object.keys(e.v).length : e.size()) === 0, 'be empty'],
  }
  for (const [name, [good, words]] of Object.entries(facts)) getter(name, function () { return this.must(good(this), words) })
  const group = (name, good, words) => getter(name, function () { return this.v instanceof Response ? this.must(good(this.v.code), `the response NOT to be ${words}, but it is ${this.v.code}`, true) : name === 'ok' ? this.must(this.v, 'be truthy') : this.must(false, `be ${words}`) })
  group('ok', c => c >= 200 && c < 300, 'ok')
  group('success', c => c >= 200 && c < 300, 'a success')
  group('info', c => c >= 100 && c < 200, 'informational')
  group('redirection', c => c >= 300 && c < 400, 'a redirect')
  group('clientError', c => c >= 400 && c < 500, 'a client error')
  group('serverError', c => c >= 500, 'a server error')
  group('error', c => c >= 400, 'an error')
  for (const [name, code] of Object.entries({ accepted: 202, badRequest: 400, unauthorized: 401, forbidden: 403, notFound: 404, rateLimited: 429 })) group(name, c => c === code, `${code}`)
  getter('json', function () { let good = true; try { this.v.json() } catch { good = false }; return this.must(good, 'the response NOT to be JSON', true) })
  getter('withBody', function () { return this.body() })
  getter('length', function () { const f = n => this.lengthOf(n); for (const c of ['above', 'below', 'least', 'most', 'within', 'gt', 'gte', 'lt', 'lte']) f[c] = (...a) => chain(this, { length: true })[c](...a); f.of = f; f.at = f; f.be = f; f.to = f; return f })

  // Words such as `include` and `a` are also links in a chain: `to.be.an('array').that.includes(1)`,
  // `to.include.keys('id')`. So they answer as functions that carry everything else. A misspelt word
  // throws, since a check that does nothing would pass.
  const LINKS = new Set(['a', 'an', 'include', 'includes', 'contain', 'contains', 'lengthOf'])
  const make = (value, note, flags) => new Proxy(new Expect(value, note, flags), {
    get(t, k, self) {
      if (typeof k === 'symbol' || k === 'then') return undefined
      if (!(k in t)) throw new Error(`pm.expect has no '${String(k)}'.`)
      if (!LINKS.has(k)) return Reflect.get(t, k, self)
      const call = (...a) => t[k](...a)
      const rest = k === 'lengthOf' ? chain(t, { length: true }) : /^(inc|con)/.test(k) ? chain(t, { contains: true }) : chain(t, {})
      return new Proxy(call, { get: (_, n) => rest[n] })
    },
  })
  const expect = (value, note) => make(value, note)
  expect.fail = m => { throw new AssertionError(m ?? 'expect.fail()') }

  // ---- JSON Schema: the words an API contract uses. One that is not known is said, not skipped.
  const SAID = new Set(['$schema', '$id', 'id', 'title', 'description', 'default', 'examples', 'example', '$defs', 'definitions', 'format', '$comment', 'readOnly', 'writeOnly', 'deprecated'])
  const KNOWN = new Set(['$ref', 'type', 'nullable', 'enum', 'const', 'properties', 'required', 'additionalProperties', 'patternProperties', 'minProperties', 'maxProperties', 'items', 'minItems', 'maxItems', 'uniqueItems', 'minLength', 'maxLength', 'pattern', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'allOf', 'anyOf', 'oneOf', 'not'])
  const schemaTrouble = (v, s, top, where) => {
    const here = where || 'the value'
    if (s === true) return ''
    if (s === false) return `${here} is not allowed`
    for (const k of Object.keys(s)) if (!KNOWN.has(k) && !SAID.has(k)) throw new Error(`The schema word '${k}' is not supported.`)
    if (s.$ref !== undefined) {
      if (!s.$ref.startsWith('#')) throw new Error(`Only references inside the schema work, not ${s.$ref}.`)
      const to = s.$ref.slice(1).split('/').filter(Boolean).reduce((o, k) => o?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], top)
      if (to === undefined) throw new Error(`The schema has no ${s.$ref}.`)
      return schemaTrouble(v, to, top, where)
    }
    const type = kind(v) === 'number' && Number.isInteger(v) ? 'integer' : kind(v)
    if (v === null && s.nullable) return ''
    if (s.type !== undefined) { const t = [].concat(s.type); if (!t.includes(type) && !(type === 'integer' && t.includes('number'))) return `${here} is ${type}, not ${t.join(' or ')}` }
    if (s.enum && !s.enum.some(x => same(x, v))) return `${here} is ${brief(v)}, not one of ${brief(s.enum)}`
    if ('const' in s && !same(s.const, v)) return `${here} is ${brief(v)}, not ${brief(s.const)}`
    if (kind(v) === 'object') {
      for (const k of s.required ?? []) if (!Object.hasOwn(v, k)) return `${here} has no ${k}`
      const n = Object.keys(v).length
      if (n < s.minProperties || n > s.maxProperties) return `${here} has ${n} properties`
      for (const k of Object.keys(v)) {
        const path = where ? `${where}.${k}` : k
        const rules = []
        if (s.properties && Object.hasOwn(s.properties, k)) rules.push(s.properties[k])
        for (const re of Object.keys(s.patternProperties ?? {})) if (new RegExp(re).test(k)) rules.push(s.patternProperties[re])
        if (!rules.length && s.additionalProperties !== undefined) { if (s.additionalProperties === false) return `${path} is not in the schema`; rules.push(s.additionalProperties) }
        for (const r of rules) { const bad = schemaTrouble(v[k], r, top, path); if (bad) return bad }
      }
    }
    if (Array.isArray(v)) {
      if (v.length < s.minItems || v.length > s.maxItems) return `${here} has ${v.length} items`
      if (s.uniqueItems && v.some((x, i) => v.slice(0, i).some(y => same(x, y)))) return `${here} has the same item twice`
      if (s.items !== undefined) for (let i = 0; i < v.length; i++) { const r = Array.isArray(s.items) ? s.items[i] ?? true : s.items; const bad = schemaTrouble(v[i], r, top, `${where}[${i}]`); if (bad) return bad }
    }
    if (typeof v === 'string') {
      const n = [...v].length
      if (n < s.minLength || n > s.maxLength) return `${here} is ${n} characters long`
      if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) return `${here} does not match ${s.pattern}`
    }
    if (typeof v === 'number') {
      const low = s.exclusiveMinimum === true ? v <= s.minimum : v < s.minimum || v <= s.exclusiveMinimum
      const high = s.exclusiveMaximum === true ? v >= s.maximum : v > s.maximum || v >= s.exclusiveMaximum
      if (low || high) return `${here} is ${v}, outside what the schema allows`
      if (s.multipleOf && Math.abs(v / s.multipleOf - Math.round(v / s.multipleOf)) > 1e-9) return `${here} is not a multiple of ${s.multipleOf}`
    }
    for (const r of s.allOf ?? []) { const bad = schemaTrouble(v, r, top, where); if (bad) return bad }
    if (s.anyOf && !s.anyOf.some(r => !schemaTrouble(v, r, top, where))) return `${here} fits none of anyOf`
    if (s.oneOf && s.oneOf.filter(r => !schemaTrouble(v, r, top, where)).length !== 1) return `${here} does not fit exactly one of oneOf`
    if (s.not !== undefined && !schemaTrouble(v, s.not, top, where)) return `${here} fits what the schema forbids`
    return ''
  }
  root.tv4 = { error: null, validate(v, s) { const bad = schemaTrouble(v, s, s, ''); this.error = bad ? { message: bad } : null; return !bad } }

  // ---- variables. What a script sets wins, and a name set nowhere is undefined.
  const names = dict(given.names)
  const row = dict(given.row)
  const random = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
  const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => (c === 'x' ? random(0, 15) : random(8, 11)).toString(16))
  const made = { $guid: uuid, $uuid: uuid, $randomUUID: uuid, $timestamp: () => Math.floor(Date.now() / 1000), $isoTimestamp: () => new Date().toISOString(), $iso: () => new Date().toISOString(), $timestamp_ms: () => Date.now(), $randomInt: () => random(0, 1000), $random: () => random(0, 1000) }
  const ABC62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const makeUp = t => t.replace(/\[([^\]]*)\]|%(.)/g, (_, list, k) => { if (list !== undefined) { const c = list.split('|'); return c[random(0, c.length - 1)] } return k === 'b' ? random(0, 255) : ABC62[random(0, { d: 9, h: 15 }[k] ?? 61)] })
  for (const { key, value } of given.made) made[key] = () => makeUp(value)
  const look = k => Object.hasOwn(out.local, k) ? out.local[k] : k in row ? row[k] : names[k]
  const fill = (text, depth = 0) => String(text).replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (whole, k) => { const v = made[k] ? made[k]() : look(k); return v === undefined || depth > 9 ? whole : fill(v, depth + 1) })
  const plain = v => v === undefined ? '' : typeof v === 'string' ? v : show(v)
  const name = k => { if (typeof k !== 'string' || !k) throw new Error('A variable needs a name.'); return k }
  const store = {
    get: k => names[k], has: k => k in names, toObject: () => ({ ...names }), replaceIn: fill,
    set(k, v) { names[name(k)] = plain(v); out.set[k] = names[k]; out.unset = out.unset.filter(x => x !== k) },
    unset(k) { delete names[name(k)]; delete out.set[k]; if (!out.unset.includes(k)) out.unset.push(k) },
    clear: refuse('clear()', 'Unset the names you mean.'),
  }
  const local = { get: look, has: k => look(k) !== undefined, set(k, v) { out.local[name(k)] = plain(v) }, unset(k) { delete out.local[k] }, toObject: () => ({ ...names, ...row, ...out.local }), replaceIn: fill }

  // ---- the request
  class Headers {
    constructor(rows) { this.rows = rows }
    find(k) { const low = String(k).toLowerCase(); return this.rows.filter(h => h.key.toLowerCase() === low && !h.disabled) }
    get(k) { return this.find(k)[0]?.value }
    has(k) { return this.find(k).length > 0 }
    one(k) { return this.find(k)[0] }
    add(h, v) { this.rows.push(typeof h === 'string' ? v === undefined ? { key: h.slice(0, h.indexOf(':')).trim(), value: h.slice(h.indexOf(':') + 1).trim() } : { key: h, value: plain(v) } : { key: h.key, value: plain(h.value) }) }
    upsert(h) { const was = this.find(h.key)[0]; if (was) was.value = plain(h.value); else this.add(h) }
    remove(k) { const low = String(typeof k === 'object' ? k.key : k).toLowerCase(); for (let i = this.rows.length - 1; i >= 0; i--) if (this.rows[i].key.toLowerCase() === low) this.rows.splice(i, 1) }
    toObject() { return Object.fromEntries(this.rows.filter(h => !h.disabled).map(h => [h.key, h.value])) }
    each(f) { this.rows.forEach(f) }
    map(f) { return this.rows.map(f) }
    filter(f) { return this.rows.filter(f) }
    all() { return this.rows }
    count() { return this.rows.length }
    toJSON() { return this.rows }
  }
  class Url {
    constructor(text, query) { this.text = text; this.query = new Headers(query) }
    get parts() { return /^(?:([a-z][\w+.-]*):\/\/)?([^/?#]*)([^?#]*)/i.exec(this.text) ?? [] }
    get protocol() { return this.parts[1] }
    get host() { return (this.parts[2] ?? '').replace(/:\d+$/, '').split('.') }
    get path() { return (this.parts[3] ?? '').split('/').slice(1) }
    getHost() { return this.host.join('.') }
    getPath() { return this.parts[3] || '/' }
    getQueryString() { const own = this.text.split('#')[0].split('?').slice(1).join('?'); return [own, ...this.query.rows.filter(q => !q.disabled).map(q => `${q.key}=${q.value}`)].filter(Boolean).join('&') }
    addQueryParams(q) { for (const p of typeof q === 'string' ? q.split('&').map(x => ({ key: x.split('=')[0], value: x.split('=').slice(1).join('=') })) : [].concat(q)) this.query.add(p) }
    removeQueryParams(k) { for (const x of [].concat(k)) this.query.remove(x) }
    update(text) { this.text = String(text) }
    toString() { const q = this.getQueryString(); return this.text.split(/[?#]/)[0] + (q ? `?${q}` : '') }
    toJSON() { return this.toString() }
  }
  const r = given.request
  const body = { mode: r.mode, raw: r.raw, urlencoded: new Headers(r.form), formdata: new Headers(r.form), isEmpty() { return !this.raw && !this.urlencoded.count() }, toString() { return this.raw ?? this.urlencoded.rows.map(x => `${x.key}=${x.value}`).join('&') }, update(b) { this.raw = typeof b === 'string' ? b : b.raw ?? show(b) } }
  const url = new Url(r.url, r.query)
  const request = {
    method: r.method, headers: new Headers(r.headers), body, name: given.info.requestName,
    get url() { return url }, set url(t) { url.update(t); url.query.rows.length = 0 },
    addHeader(h) { this.headers.add(h) }, upsertHeader(h) { this.headers.upsert(h) }, removeHeader(h) { this.headers.remove(h) },
    addQueryParams(q) { url.addQueryParams(q) },
    toJSON() { return { method: this.method, url: url.toString(), headers: this.headers, body: body.raw } },
  }

  // ---- the response
  let parsed
  class Response {
    get code() { return given.response.status }
    get status() { return given.response.reason }
    reason() { return given.response.reason }
    get responseTime() { return given.response.ms }
    get responseSize() { return given.response.size }
    size() { return { body: given.response.size, total: given.response.size } }
    text() { return bodyText }
    json() {
      if (parsed === undefined) try { parsed = JSON.parse(bodyText) } catch (e) { throw new Error(bodyText.trim() ? `The response is not JSON: ${e.message}` : 'The response has no body.') }
      return parsed
    }
  }
  const response = given.response ? new Response() : undefined
  if (response) {
    response.headers = new Headers(given.response.headers)
    response.cookies = given.cookies.map(c => ({ name: c.key, value: c.value }))
    for (const w of ['to', 'should']) Object.defineProperty(response, w, { get: () => expect(response) })
  }

  // ---- tests
  const jar = dict(given.cookies)
  const open = new Set()
  const test = (title, f) => {
    const t = { name: String(title), ok: true, why: '' }
    out.tests.push(t)
    const fail = e => { t.ok = false; t.why = e instanceof AssertionError ? e.message : show(e instanceof Error && e.line ? new Error(`${e.message}`) : e).replace(/^Error: /, '') }
    try {
      if (f.length > 0) { open.add(t); f(e => { open.delete(t); if (e) fail(e) }) } else {
        const p = f()
        if (p && typeof p.then === 'function') { open.add(t); p.then(() => open.delete(t), e => { open.delete(t); fail(e) }) }
      }
    } catch (e) { open.delete(t); fail(e) }
    return pm
  }
  test.skip = title => { out.logs.push(`skipped: ${title}`); return pm }

  const cookies = { get: k => jar[k], has: k => k in jar, toObject: () => ({ ...jar }), jar: refuse('pm.cookies.jar()', 'Cookies are kept and sent by themselves.') }
  const later = what => { out.next = { to: what === null || what === undefined ? '' : String(what) } }
  const pm = {
    test, expect, request, response, cookies,
    environment: { ...store, name: given.info.environment }, globals: store, collectionVariables: store, variables: local,
    iterationData: { get: k => row[k], has: k => k in row, toObject: () => ({ ...row }), toJSON: () => ({ ...row }) },
    info: { ...given.info, eventName: given.after ? 'test' : 'prerequest' },
    execution: { setNextRequest: later, skipRequest() { if (given.after) throw new Error('The request was already sent.'); out.skip = true }, location: { current: given.info.requestName } },
    setNextRequest: later,
    sendRequest: refuse('pm.sendRequest', 'Put that call in its own request and keep its value with pm.environment.set.'),
    visualizer: { set: refuse('pm.visualizer', 'Use a Doe plugin with a panel.') },
    vault: { get: async k => names[k], set: refuse('pm.vault.set', 'Use doe secret set.') },
    require: refuse('pm.require', 'CryptoJS, atob and btoa are built in.'),
  }
  root.pm = pm
  root.require = m => { if (m === 'crypto-js') return root.CryptoJS; if (m === 'tv4') return root.tv4; throw new Error(`require('${m}') is not available in Doe. CryptoJS, tv4, atob and btoa are built in.`) }

  // ---- what older scripts use
  root.tests = {}
  root.postman = { setEnvironmentVariable: store.set, getEnvironmentVariable: store.get, clearEnvironmentVariable: store.unset, setGlobalVariable: store.set, getGlobalVariable: store.get, clearGlobalVariable: store.unset, setNextRequest: later, getResponseHeader: k => response?.headers.get(k) }
  root.environment = root.globals = names
  root.data = row
  root.iteration = given.info.iteration
  if (response) Object.assign(root, { responseBody: bodyText, responseCode: { code: response.code, name: response.status }, responseTime: response.responseTime, responseHeaders: response.headers.toObject() })

  // ---- text and bytes
  const utf8 = s => { const o = []; for (const ch of String(s)) { const c = ch.codePointAt(0); if (c < 0x80) o.push(c); else if (c < 0x800) o.push(0xc0 | c >> 6, 0x80 | c & 63); else if (c < 0x10000) o.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63); else o.push(0xf0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63) } return o }
  const fromUtf8 = b => decodeURIComponent(b.map(x => `%${x.toString(16).padStart(2, '0')}`).join(''))
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const to64 = b => { let s = ''; for (let i = 0; i < b.length; i += 3) { const n = b[i] << 16 | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0); s += ABC[n >> 18] + ABC[n >> 12 & 63] + (i + 1 < b.length ? ABC[n >> 6 & 63] : '=') + (i + 2 < b.length ? ABC[n & 63] : '=') } return s }
  const from64 = s => { const o = []; let n = 0, bits = 0; for (const c of String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/[=\s]/g, '')) { const v = ABC.indexOf(c); if (v < 0) throw new Error('This is not base64.'); n = (n << 6 | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; o.push(n >> bits & 255) } } return o }
  root.btoa = s => to64([...String(s)].map(c => { const n = c.charCodeAt(0); if (n > 255) throw new Error('btoa takes characters up to 255. For other text use CryptoJS.enc.Base64.stringify(CryptoJS.enc.Utf8.parse(text)).'); return n }))
  root.atob = s => from64(s).map(b => String.fromCharCode(b)).join('')

  // ---- the hashes that signatures use, under the names of CryptoJS
  const rotl = (x, n) => x << n | x >>> 32 - n, rotr = (x, n) => x >>> n | x << 32 - n
  const pad = (b, little) => { const m = [...b, 0x80]; while (m.length % 64 !== 56) m.push(0); const hi = Math.floor(b.length / 0x20000000), lo = b.length << 3 >>> 0; const w = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]; const l = little ? [...w(lo).reverse(), ...w(hi).reverse()] : [...w(hi), ...w(lo)]; for (const x of l) m.push(x); return m }
  const words = (m, i, little) => Array.from({ length: 16 }, (_, j) => { const k = i + j * 4; return little ? m[k] | m[k + 1] << 8 | m[k + 2] << 16 | m[k + 3] << 24 : m[k] << 24 | m[k + 1] << 16 | m[k + 2] << 8 | m[k + 3] })
  const bytes = (h, little) => h.flatMap(x => { const b = [x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255]; return little ? b.reverse() : b })
  const primes = []; for (let n = 2; primes.length < 64; n++) if (primes.every(p => n % p)) primes.push(n)
  const frac = x => (x - Math.floor(x)) * 0x100000000 | 0
  const K256 = primes.map(p => frac(Math.cbrt(p))), H256 = primes.slice(0, 8).map(p => frac(Math.sqrt(p)))
  const KMD5 = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) | 0)
  const SMD5 = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]]
  const sha256 = b => {
    const m = pad(b), h = [...H256]
    for (let i = 0; i < m.length; i += 64) {
      const w = words(m, i)
      for (let t = 16; t < 64; t++) { const a = w[t - 15], c = w[t - 2]; w[t] = w[t - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ a >>> 3) + w[t - 7] + (rotr(c, 17) ^ rotr(c, 19) ^ c >>> 10) | 0 }
      let [A, B, C, D, E, F, G, H] = h
      for (let t = 0; t < 64; t++) { const x = H + (rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25)) + (E & F ^ ~E & G) + K256[t] + w[t] | 0, y = (rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22)) + (A & B ^ A & C ^ B & C) | 0; H = G; G = F; F = E; E = D + x | 0; D = C; C = B; B = A; A = x + y | 0 }
      ;[A, B, C, D, E, F, G, H].forEach((x, j) => { h[j] = h[j] + x | 0 })
    }
    return bytes(h)
  }
  const sha1 = b => {
    const m = pad(b), h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0]
    for (let i = 0; i < m.length; i += 64) {
      const w = words(m, i)
      for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1)
      let [A, B, C, D, E] = h
      for (let t = 0; t < 80; t++) { const f = t < 20 ? (B & C | ~B & D) + 0x5a827999 : t < 40 ? (B ^ C ^ D) + 0x6ed9eba1 : t < 60 ? (B & C | B & D | C & D) + 0x8f1bbcdc : (B ^ C ^ D) + 0xca62c1d6; const x = rotl(A, 5) + f + E + w[t] | 0; E = D; D = C; C = rotl(B, 30); B = A; A = x }
      ;[A, B, C, D, E].forEach((x, j) => { h[j] = h[j] + x | 0 })
    }
    return bytes(h)
  }
  const md5 = b => {
    const m = pad(b, true), h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]
    for (let i = 0; i < m.length; i += 64) {
      const w = words(m, i, true)
      let [A, B, C, D] = h
      for (let t = 0; t < 64; t++) { const q = t >> 4; const f = q === 0 ? B & C | ~B & D : q === 1 ? D & B | ~D & C : q === 2 ? B ^ C ^ D : C ^ (B | ~D); const g = [t, 5 * t + 1, 3 * t + 5, 7 * t][q] % 16; const x = A + f + KMD5[t] + w[g] | 0; A = D; D = C; C = B; B = B + rotl(x, SMD5[q][t % 4]) | 0 }
      ;[A, B, C, D].forEach((x, j) => { h[j] = h[j] + x | 0 })
    }
    return bytes(h, true)
  }
  const enc = {
    Hex: { stringify: w => w.b.map(x => x.toString(16).padStart(2, '0')).join(''), parse: s => new Bytes((s.match(/../g) ?? []).map(x => parseInt(x, 16))) },
    Base64: { stringify: w => to64(w.b), parse: s => new Bytes(from64(s)) },
    Base64url: { stringify: w => to64(w.b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), parse: s => new Bytes(from64(s)) },
    Utf8: { stringify: w => fromUtf8(w.b), parse: s => new Bytes(utf8(s)) },
    Latin1: { stringify: w => w.b.map(x => String.fromCharCode(x)).join(''), parse: s => new Bytes([...s].map(c => c.charCodeAt(0) & 255)) },
  }
  class Bytes { constructor(b) { this.b = b; this.sigBytes = b.length } toString(e = enc.Hex) { return e.stringify(this) } concat(o) { this.b.push(...o.b); this.sigBytes = this.b.length; return this } }
  const raw = x => x instanceof Bytes ? x.b : utf8(x)
  const hmac = (h, text, key) => { let k = raw(key); if (k.length > 64) k = h(k); k = [...k, ...Array(64 - k.length).fill(0)]; return new Bytes(h([...k.map(x => x ^ 0x5c), ...h([...k.map(x => x ^ 0x36), ...raw(text)])])) }
  const crypto = {
    enc, SHA256: x => new Bytes(sha256(raw(x))), SHA1: x => new Bytes(sha1(raw(x))), MD5: x => new Bytes(md5(raw(x))),
    HmacSHA256: (x, k) => hmac(sha256, x, k), HmacSHA1: (x, k) => hmac(sha1, x, k), HmacMD5: (x, k) => hmac(md5, x, k),
  }
  root.CryptoJS = new Proxy(crypto, { get: (t, k) => { if (typeof k === 'symbol' || k in t) return t[k]; throw new Error(`CryptoJS.${k} is not available in Doe. It has SHA256, SHA1, MD5, their Hmac forms and enc.`) } })

  // ---- for the host, hidden from the scripts
  const was = JSON.stringify(request.toJSON()) + url.text + show(url.query) + show(body.urlencoded)
  const stop = (label, e) => { out.errors.push(`${label}: ${e instanceof Error ? `${e.name}: ${e.message}${e.line && !e.sourceURL ? ` (line ${e.line})` : ''}` : show(e)}`) }
  Object.defineProperty(root, '__unit', { value: (label, f) => { f().then(undefined, e => stop(label, e)) } })
  Object.defineProperty(root, '__turn', {
    value: () => {
      if (!timers.length) return 'done'
      timers.sort((a, b) => a.at - b.at || a.id - b.id)
      const t = timers.shift()
      clock = t.at
      try { t.f(...t.a) } catch (e) { stop('setTimeout', e) }
      return 'more'
    },
  })
  Object.defineProperty(root, '__end', {
    value: () => {
      for (const t of open) { t.ok = false; t.why = 'It never finished: done() was not called, or a promise never settled.' }
      for (const [k, v] of Object.entries(root.tests)) out.tests.push({ name: k, ok: !!v, why: v ? '' : 'it is false' })
      const rows = h => h.rows.map(x => ({ name: String(x.key), value: plain(x.value), on: !x.disabled }))
      const now = JSON.stringify(request.toJSON()) + url.text + show(url.query) + show(body.urlencoded)
      const changed = !given.after && now !== was
      return JSON.stringify({
        tests: out.tests, logs: out.logs, errors: out.errors, skip: out.skip, jump: out.next !== null, next: out.next?.to ?? '',
        set: Object.entries(out.set).map(([name, value]) => ({ name, value })), unset: out.unset, local: Object.entries(out.local).map(([name, value]) => ({ name, value })),
        changed, method: String(request.method), url: url.text, query: rows(url.query), headers: rows(request.headers), form: rows(body.urlencoded), raw: plain(body.raw),
      })
    },
  })
})(globalThis)
