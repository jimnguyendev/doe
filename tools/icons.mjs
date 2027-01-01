#!/usr/bin/env node
// Writes app/src/components/icon_shapes.blood: the icons for systems without SF Symbols, from Lucide.
// Get the version below (npm pack lucide-static@1.98.0), unpack it, then:
//   node tools/icons.mjs <package>/icons
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const VERSION = '1.98.0'
// SF Symbol: Lucide's name, and how much larger to draw it so that both look the same size.
const ICONS = {
  'arrow.triangle.2.circlepath': ['refresh-cw', 1],
  'checkmark': ['check', 1.05],
  'chevron.down': ['chevron-down', 1.35],
  'chevron.right': ['chevron-right', 1.35],
  'chevron.up': ['chevron-up', 1.35],
  'circle': ['circle', 0.9],
  'clock': ['clock', 0.95],
  'doc.on.doc': ['copy', 1],
  'ellipsis': ['ellipsis', 1],
  'exclamationmark.triangle': ['triangle-alert', 1],
  'folder': ['folder', 1],
  'gearshape': ['settings', 1],
  'keyboard': ['keyboard', 1],
  'magnifyingglass': ['search', 1],
  'minus': ['minus', 1.1],
  'paintbrush': ['paintbrush', 1],
  'photo': ['image', 1],
  'play': ['play', 0.95],
  'plus': ['plus', 1.1],
  'plus.square.on.square': ['copy-plus', 1],
  'questionmark.circle': ['circle-question-mark', 1],
  'safari': ['compass', 1],
  'sidebar.left': ['panel-left', 1],
  'slider.horizontal.3': ['sliders-horizontal', 1],
  'square': ['square', 0.9],
  'square.and.arrow.down': ['download', 1],
  'square.on.square': ['copy', 1],
  'stop.fill': ['square', 0.7],
  'tablecells': ['table', 0.95],
  'text.alignleft': ['text-align-start', 1],
  'trash': ['trash-2', 1],
  'xmark': ['x', 1.1],
}

const LINE = 1, ARC = 2, CURVE = 3
/** An SVG arc of a circle as its centre, radius and two angles. */
function arc(x0, y0, r, large, sweep, x1, y1) {
  const dx = (x0 - x1) / 2, dy = (y0 - y1) / 2, half = Math.hypot(dx, dy)
  r = Math.max(r, half)
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, r * r - half * half)) / half
  const cx = k * dy + (x0 + x1) / 2, cy = -k * dx + (y0 + y1) / 2
  const a0 = Math.atan2(y0 - cy, x0 - cx)
  let a1 = Math.atan2(y1 - cy, x1 - cx)
  if (sweep && a1 < a0) a1 += 2 * Math.PI
  if (!sweep && a1 > a0) a1 -= 2 * Math.PI
  return [ARC, cx, cy, r, a0, a1]
}
/** An arc of an oval, as curves: an arc of a circle, pressed flat. */
function oval(x0, y0, rx, ry, large, sweep, x1, y1) {
  const k = ry / rx, [, cx, cy, r, a0, a1] = arc(x0, y0 / k, rx, large, sweep, x1, y1 / k)
  const parts = Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2)), step = (a1 - a0) / parts, h = 4 / 3 * Math.tan(step / 4) * r
  return Array.from({ length: parts }, (_, i) => {
    const a = a0 + i * step, b = a + step
    const at = (t, by) => [cx + r * Math.cos(t) - by * Math.sin(t), (cy + r * Math.sin(t) + by * Math.cos(t)) * k]
    return [CURVE, ...at(a, 0), ...at(a, h), ...at(b, -h), ...at(b, 0)]
  })
}
function path(d) {
  const out = []
  let x = 0, y = 0, sx = 0, sy = 0
  for (const [, op, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const low = op.toLowerCase(), rel = op === low
    // The two flags of an arc may stand right against the number after them.
    const text = low === 'a' ? rest.replace(/(-?[\d.]+[ ,]*-?[\d.]+[ ,]+-?[\d.]+)[ ,]+([01])[ ,]*([01])/g, '$1 $2 $3 ') : rest
    const n = (text.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const size = { m: 2, l: 2, h: 1, v: 1, a: 7, c: 6, z: 0 }[low]
    if (size === undefined || (size ? n.length % size : n.length)) throw new Error(`cannot read "${op}${rest}"`)
    const line = (to) => { if (Math.hypot(to[0] - x, to[1] - y) > 1e-6) out.push([LINE, x, y, ...to]);[x, y] = to }
    if (low === 'z') { line([sx, sy]); continue }
    for (let i = 0; i < n.length; i += size) {
      const at = (j) => [n[i + j] + (rel ? x : 0), n[i + j + 1] + (rel ? y : 0)]
      if (low === 'm' && i === 0) { [x, y] = [sx, sy] = at(0) }
      else if (low === 'm' || low === 'l') line(at(0))
      else if (low === 'h') line([n[i] + (rel ? x : 0), y])
      else if (low === 'v') line([x, n[i] + (rel ? y : 0)])
      else if (low === 'a') { const to = at(5), a = [n[i + 3], n[i + 4]]; out.push(...(n[i] === n[i + 1] ? [arc(x, y, n[i], ...a, ...to)] : oval(x, y, n[i], n[i + 1], ...a, ...to)));[x, y] = to }
      else { const to = at(4); out.push([CURVE, x, y, ...at(0), ...at(2), ...to]);[x, y] = to }
    }
  }
  return out
}
function shapes(svg) {
  const out = []
  for (const [, tag, rest] of svg.matchAll(/<(path|circle|rect|line)\b([^>]*)>/g)) {
    const a = Object.fromEntries([...rest.matchAll(/([a-z0-9]+)="([^"]*)"/g)].map((m) => [m[1], m[1] === 'd' ? m[2] : Number(m[2])]))
    if (tag === 'path') out.push(...path(a.d))
    else if (tag === 'circle') out.push([ARC, a.cx, a.cy, a.r, 0, 2 * Math.PI])
    else if (tag === 'line') out.push([LINE, a.x1, a.y1, a.x2, a.y2])
    else { const r = a.rx, w = a.width - 2 * r, h = a.height - 2 * r; out.push(...path(`M${a.x + r} ${a.y}h${w}a${r} ${r} 0 0 1 ${r} ${r}v${h}a${r} ${r} 0 0 1 -${r} ${r}h-${w}a${r} ${r} 0 0 1 -${r} -${r}v-${h}a${r} ${r} 0 0 1 ${r} -${r}`)) }
  }
  return out
}

const num = (n) => { const s = String(Number(n.toFixed(3))); return s.includes('.') ? s : `${s}.0` }
let rows = '', arms = ''
for (const [name, [lucide, scale]] of Object.entries(ICONS)) {
  const svg = readFileSync(join(process.argv[2], `${lucide}.svg`), 'utf8')
  if (!svg.includes(`v${VERSION}`)) throw new Error(`${lucide}.svg is not of Lucide ${VERSION}`)
  const flat = shapes(svg).flat(), id = lucide.toUpperCase().replaceAll('-', '_')
  if (!rows.includes(`const ${id}:`)) rows += `priv const ${id}: [f32; ${flat.length}] = [${flat.map(num).join(', ')}]\n`
  arms += `        "${name}" => .Some(Shape { scale: ${num(scale)}, strokes: ${id}.to_vec() })\n`
}
writeFileSync(join(import.meta.dirname, '../app/src/components/icon_shapes.blood'), `/// The icons of systems without SF Symbols, from Lucide ${VERSION}. Its licence is in \`art/icons/LICENSE\`.
/// Written by \`node tools/icons.mjs\`; add an icon there, not here.
namespace doe.parts

/// Strokes on a grid of 24, one after another: 1 a line (two points), 2 a part of a circle (centre,
/// radius, two angles), 3 a curve (four points).
pub struct Shape { pub scale: f32, pub strokes: Vec<f32> }

pub fn shape_of(name: str) -> Option<Shape> {
    match name {
${arms}        _ => .None
    }
}

${rows}`)
