#!/usr/bin/env node
// Checks the window's layers, and writes docs/parts.md from the comments beside the code.
//   node app/tools/ui.mjs          report what breaks a rule, exit 1 when something does
//   node app/tools/ui.mjs docs     rewrite docs/parts.md
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), src = process.env.UI_SRC || join(app, 'src')
const files = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.blood') ? [join(d, e.name)] : [])
const all = files(src).map(path => ({ path, at: relative(src, path), text: readFileSync(path, 'utf8') }))
const layer = at => at === 'tokens.blood' ? 'tokens' : at.split('/')[0].replace(/\.blood$/, '')

// What a layer may not name, and why.
const never = {
  tokens: [[/\bdoe\.(parts|blocks|app)\b/, 'tokens know nothing above them']],
  components: [[/\bdoe\.(blocks|app|wire)\b/, 'a component knows tokens only'], [/\bdoe\.core\b/, 'a component knows nothing of requests; make it a block']],
  blocks: [[/\bdoe\.(app|wire)\b/, 'a block gets plain values and sends messages it was given']],
  features: [],
}
const problems = []
const say = (f, i, why) => problems.push(`app/src/${f.at}:${i + 1}  ${why}`)
for (const f of all) {
  const of = layer(f.at)
  f.text.split('\n').forEach((line, i) => {
    const code = line.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, '')
    for (const [re, why] of never[of] || []) if (re.test(code)) say(f, i, why)
    if (of !== 'tokens' && /0x[0-9a-fA-F]{6}\b/.test(code) && !/0xffffff/.test(code)) say(f, i, 'colours come from tokens')
    if (of !== 'tokens' && /0xffffff/.test(code) && f.at !== 'blocks/sky.blood') say(f, i, 'colours come from tokens')
    if (/\bfocus_for\b/.test(code)) say(f, i, 'focus is shown by a coloured line, not by the toolkit\'s ring: l.pressable or frame.pane')
    if (of === 'features' && /Font\.(sized|aligned)\(/.test(code)) say(f, i, 'type styles come from tokens')
    if (/(^|\/)view\.blood$/.test(f.at)) {
      if (/\bui\.Style\s*\{/.test(code)) say(f, i, 'a view does not style; use a part, or make one')
      if (/\bdoe\.wire\b|\bstd\.(fs|sys|process)\b|\bneeds\b/.test(code)) say(f, i, 'a view draws what it is given; files and network belong to the model')
    }
    if (/(^|\/)controller\.blood$/.test(f.at) && /\bui\.View\b/.test(code)) say(f, i, 'a controller does not draw')
    if (/(^|\/)model\.blood$/.test(f.at) && /\bui\.(?!WindowHost|desktop|engine\.host_clipboard)/.test(code)) say(f, i, 'a model does not draw')
  })
}
// What can be pressed says so: a name for VoiceOver, a hand under the pointer, and a look of its own
// under the pointer and when pressed.
for (const f of all.filter(f => ['components', 'blocks', 'features'].includes(layer(f.at)))) {
  const lines = f.text.split('\n')
  lines.forEach((line, i) => {
    const drag = /\bv\.on_drag\b/.test(line), click = /\bv\.on_click\(/.test(line)
    if (!drag && !click) return
    const near = lines.slice(Math.max(0, i - 4), i + 5).join('\n')
    if (!/describe_(label|link)/.test(near)) say(f, i, 'what can be pressed needs a name: v.describe_label')
    const away = f.at === 'blocks/overlay.blood'
    if (!away && !/v\.cursor\(/.test(near)) say(f, i, 'what can be pressed shows a hand: v.cursor(.Pointer)')
    const above = lines.slice(Math.max(0, i - 14), i + 10).join('\n')
    if (click && !away && !/pressable/.test(above)) say(f, i, 'what can be pressed answers to the pointer and the keyboard: style it with l.pressable')
  })
}
// Every part is documented and looked at.
const gallery = all.filter(f => layer(f.at) === 'gallery').map(f => f.text).join('\n')
const parts = all.filter(f => ['components', 'blocks'].includes(layer(f.at)))
// These only hold the window together, so the picture of the whole window shows them.
const frame = ['ground', 'clipped', 'line', 'tabs_w', 'tabs_tight_w']
for (const f of parts) {
  if (!f.text.startsWith('/// ')) say(f, 0, 'say what it is for, and when not to use it')
  f.text.split('\n').forEach((line, i) => {
    const m = line.match(/^pub fn ([a-z_]+)<Msg/)
    // In the gallery by itself, or as a piece of another part that is.
    if (m && !frame.includes(m[1]) && ![gallery, ...parts.map(p => p.text.replace(/^pub fn.*$/gm, ''))].some(t => new RegExp(`\\b${m[1]}\\(mut`).test(t))) say(f, i, `${m[1]} is not in the gallery`)
  })
}
if (process.argv[2] === 'docs') {
  let out = '# Parts\n\nWritten by `node app/tools/ui.mjs docs` from the comments in `app/src`. Do not edit.\n'
  for (const [dir, title] of [['components', 'Components'], ['blocks', 'Blocks']]) {
    out += `\n## ${title}\n`
    for (const f of parts.filter(p => layer(p.at) === dir)) {
      const doc = f.text.split('\nnamespace')[0].split('\n').map(l => l.replace(/^\/\/\/ ?/, '')).join('\n')
      const api = [...f.text.matchAll(/^pub fn ([a-z_]+)<Msg[^>]*>\(mut v: ui\.View<Msg>, (.*)\)(?: ->.*)? \{/gm)].map(m => `${m[1]}(mut v, ${m[2]})`)
      out += `\n### ${f.at}\n\n${doc}\n\n\`\`\`blood\n${api.join('\n')}\n\`\`\`\n`
    }
  }
  writeFileSync(join(app, 'docs/parts.md'), out)
  console.log('wrote app/docs/parts.md')
}
if (problems.length) { console.log(problems.join('\n')); process.exit(1) }
console.log(`${all.length} files follow the layers`)
