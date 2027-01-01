const readline = require('node:readline')

const JWT = /eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]*/
let last = null

function claimsIn(line) {
  const token = line.match(JWT)
  if (!token) return null
  try {
    return JSON.parse(Buffer.from(token[1], 'base64url').toString())
  } catch {
    return null // It only looked like a token.
  }
}

function describe(claims) {
  const said = Object.entries(claims)
    .filter(([name]) => name !== 'exp' && name !== 'iat' && name !== 'nbf')
    .map(([name, value]) => `${name} ${typeof value === 'object' ? JSON.stringify(value) : value}`)
  if (claims.exp) {
    const minutes = Math.round((claims.exp * 1000 - Date.now()) / 60000)
    said.push(minutes < 0 ? `expired ${-minutes} min ago` : `expires in ${minutes} min`)
  }
  return said.join(', ')
}

const answers = {
  annotate({ body }) {
    last = null
    const notes = []
    body.split('\n').forEach((line, i) => {
      const claims = claimsIn(line)
      if (!claims) return
      last ??= claims
      notes.push({ line: i + 1, text: describe(claims) })
    })
    return { notes }
  },
  command() {
    return last ? { copy: JSON.stringify(last, null, 2) } : { say: 'There is no token in this response.' }
  },
}

readline.createInterface({ input: process.stdin }).on('line', line => {
  const call = JSON.parse(line)
  console.log(JSON.stringify({ id: call.id, ...answers[call.call](call) }))
})
