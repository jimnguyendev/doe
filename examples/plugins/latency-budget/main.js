const fs = require('node:fs')
const readline = require('node:readline')

// The plugin's own folder for data is its home folder, and the only place it can write.
const FILE = `${process.env.HOME}/budget.json`
const PHASES = [['Find host', 'dns'], ['Connect', 'tcp'], ['Secure', 'tls'], ['Send', 'sent'], ['Wait', 'first'], ['Download', 'total']]

let budget = 500
try {
  budget = JSON.parse(fs.readFileSync(FILE, 'utf8'))
} catch (error) {
  if (error.code !== 'ENOENT') console.error(`Starting again with ${budget} ms: ${error.message}`)
}
let timing = null

// Each time counts from the start of the run, and 0 means the phase did not happen.
function phases() {
  let before = 0
  return PHASES.map(([label, key]) => {
    const spent = timing[key] === 0 ? 0 : Math.max(0, timing[key] - before)
    before = Math.max(before, timing[key])
    return [label, Math.round(spent * 10) / 10]
  })
}

function panel(warning) {
  const items = [{ type: 'field', label: 'Budget in ms', value: String(budget), event: 'budget' }]
  if (warning) items.push({ type: 'text', text: warning, tone: 'bad' })
  if (timing) {
    const over = Math.round(timing.total - budget)
    items.push({ type: 'text', text: over > 0 ? `${over} ms over` : `${-over} ms to spare`, tone: over > 0 ? 'bad' : 'good' })
    const spent = phases()
    items.push({ type: 'bars', values: spent.map(p => p[1]), labels: spent.map(p => `${p[0]} ${p[1]} ms`) })
  }
  return { panel: { type: 'col', items } }
}

const answers = {
  panel(call) {
    timing = call.run.timing
    return panel()
  },
  event({ name, value }) {
    if (name !== 'budget') return {}
    if (!/^[1-9]\d{0,6}$/.test(value.trim())) return panel('Write a number of milliseconds, such as 500.')
    budget = Number(value)
    fs.writeFileSync(FILE, JSON.stringify(budget))
    return panel()
  },
}

readline.createInterface({ input: process.stdin }).on('line', line => {
  const call = JSON.parse(line)
  console.log(JSON.stringify({ id: call.id, ...answers[call.call](call) }))
})
