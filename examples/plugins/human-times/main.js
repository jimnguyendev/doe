const readline = require('node:readline')

const ISO = /"(\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d)?(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d))"/
// A bare number is only a time when its name says so: "created_at": 1767225600
const EPOCH = /"\w*(?:_at|At|_time|Time|timestamp|exp|iat)"\s*:\s*(\d{10}|\d{13})\b/
const STEPS = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'], [Infinity, 'year']]
const words = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

function fromNow(ms) {
  let n = (ms - Date.now()) / 1000
  for (const [size, unit] of STEPS) {
    if (Math.abs(n) < size) return words.format(Math.round(n), unit)
    n /= size
  }
}

function timeIn(line) {
  const iso = line.match(ISO)
  if (iso) return Date.parse(iso[1])
  const epoch = line.match(EPOCH)
  if (epoch) return Number(epoch[1]) * (epoch[1].length === 10 ? 1000 : 1)
  return NaN
}

function annotate(body) {
  const notes = []
  body.split('\n').forEach((line, i) => {
    const ms = timeIn(line)
    if (!Number.isNaN(ms)) notes.push({ line: i + 1, text: fromNow(ms) })
  })
  return { notes }
}

readline.createInterface({ input: process.stdin }).on('line', line => {
  const call = JSON.parse(line)
  console.log(JSON.stringify({ id: call.id, ...annotate(call.body) }))
})
