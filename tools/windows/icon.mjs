#!/usr/bin/env node
// Writes app/doe.ico from the pictures in art/brand/Doe.icns: node tools/windows/icon.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const root = new URL('../../', import.meta.url)
const icns = readFileSync(new URL('art/brand/Doe.icns', root))
const parts = new Map()
for (let at = 8; at < icns.length; at += icns.readUInt32BE(at + 4)) parts.set(icns.toString('latin1', at, at + 4), icns.subarray(at + 8, at + icns.readUInt32BE(at + 4)))

// Alpha, red, green and blue one after the other, each packed in runs.
function unpack(part, side) {
  const all = []
  for (let at = 4; all.length < 4 * side * side;) {
    const n = part[at++]
    if (n < 128) { all.push(...part.subarray(at, at + n + 1)); at += n + 1 } else { all.push(...Array(n - 125).fill(part[at++])) }
  }
  const area = side * side, rows = Buffer.alloc(side * (4 * side + 1))
  for (let i = 0; i < area; i++) for (let c = 0; c < 4; c++) rows[Math.floor(i / side) * (4 * side + 1) + 1 + 4 * (i % side) + c] = all[area * ((c + 1) % 4) + i]
  return rows
}

function png(side, rows) {
  const chunk = (name, body) => {
    const out = Buffer.alloc(body.length + 12)
    out.writeUInt32BE(body.length); out.write(name, 4, 'latin1'); body.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(side); head.writeUInt32BE(side, 4); head.set([8, 6], 8)
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

const pictures = [[16, png(16, unpack(parts.get('ic04'), 16))], [32, parts.get('ic11')], [64, parts.get('ic12')], [128, parts.get('ic07')], [256, parts.get('ic08')]]
const head = Buffer.alloc(6 + 16 * pictures.length)
head.writeUInt16LE(1, 2); head.writeUInt16LE(pictures.length, 4)
let from = head.length
pictures.forEach(([side, body], i) => {
  const at = 6 + 16 * i
  head.set([side % 256, side % 256, 0, 0, 1, 0, 32, 0], at)
  head.writeUInt32LE(body.length, at + 8); head.writeUInt32LE(from, at + 12)
  from += body.length
})
writeFileSync(new URL('app/doe.ico', root), Buffer.concat([head, ...pictures.map(([, body]) => body)]))
