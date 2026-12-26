// Generates the tracker's app icons (a gold microphone on the blue-violet-pink accent gradient, fading to black) and
// the home-screen shortcut icons (mic, record, bits, opportunities) with Node built-ins only. Colours match app.css:
// --grad-1..3 for the background, the dark-theme golds for the glyphs.
// Usage: node scripts/make-icons.mjs   (writes public/app/icons/*.png)
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const OUT_DIR = fileURLToPath(new URL('../public/app/icons/', import.meta.url))
const hex = value => [1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16))
const GRADIENT = ['#2f62d6', '#6b3fd4', '#b03a8c'].map(hex) // --grad-1, --grad-2, --grad-3
const GOLD = ['#c4951a', '#ffe08a', '#e0ac2e', '#c4951a'].map(hex) // dark-theme --gold-3, --gold-2, --gold-1

const mixColor = (from, to, t) => from.map((channel, index) => channel + (to[index] - channel) * t)
// Evenly spaced colour stops, t from 0 to 1.
function along(stops, t) {
  const position = Math.min(Math.max(t, 0), 1) * (stops.length - 1)
  const index = Math.min(Math.floor(position), stops.length - 2)
  return mixColor(stops[index], stops[index + 1], position - index)
}
// The accent gradient (like CSS linear-gradient(110deg, ...)) at the top, fading to black at the
// bottom, like the app's dark page background: a purple glow at the top over true black.
const BLACK = [0, 0, 0]
const smoothstep = t => t * t * (3 - 2 * t)
const background = (u, v) => mixColor(along(GRADIENT, 0.5 + ((u - 0.5) * 0.94 + (v - 0.5) * 0.34) / 1.28), BLACK, smoothstep(v))
// Metallic sheen across the mic: darker at the edges, a bright band just left of centre.
const gold = (u, scale) => along(GOLD, 0.5 + (u - 0.5) / (0.5 * scale))

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = bytes => {
  let c = 0xffffffff
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}
function png(size, pixel) {
  const rows = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y += 1) {
    rows[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x += 1) rows.set(pixel(x, y), y * (size * 3 + 1) + 1 + x * 3)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4)
  header[8] = 8; header[9] = 2 // 8-bit RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

// Microphone glyph in unit coordinates, centred on (0.5, 0.5) and scaled by `scale`. It spans
// y 0.18-0.82, so it sits in the middle of the square.
function inGlyph(u, v, scale) {
  const x = (u - 0.5) / scale + 0.5
  const y = (v - 0.5) / scale + 0.5
  const capsule = (() => { // vertical capsule, x 0.39-0.61, y 0.18-0.53 (round ends)
    const dx = Math.abs(x - 0.5)
    const top = Math.hypot(dx, y - 0.29), bottom = Math.hypot(dx, y - 0.42)
    return (y >= 0.29 && y <= 0.42 && dx <= 0.11) || top <= 0.11 || bottom <= 0.11
  })()
  const ring = Math.abs(Math.hypot(x - 0.5, y - 0.42) - 0.21) <= 0.022 && y >= 0.42
  const stem = Math.abs(x - 0.5) <= 0.022 && y >= 0.62 && y <= 0.78
  const base = Math.abs(x - 0.5) <= 0.12 && y >= 0.775 && y <= 0.82
  return capsule || ring || stem || base
}

// Shortcut glyphs, in the same unit square. Bits: three list lines with a dot before each.
function inLines(u, v, scale) {
  const x = (u - 0.5) / scale + 0.5
  const y = (v - 0.5) / scale + 0.5
  return [0.3, 0.5, 0.7].some(row => {
    const dot = Math.hypot(x - 0.25, y - row) <= 0.05
    const dy = Math.abs(y - row)
    const bar = dy <= 0.045 && ((x >= 0.38 && x <= 0.76) || Math.hypot(x - 0.38, dy) <= 0.045 || Math.hypot(x - 0.76, dy) <= 0.045)
    return dot || bar
  })
}

// Opportunities: a five-pointed star.
const STAR = Array.from({ length: 10 }, (_, index) => {
  const radius = index % 2 ? 0.14 : 0.33
  const angle = -Math.PI / 2 + (index * Math.PI) / 5
  return [0.5 + radius * Math.cos(angle), 0.53 + radius * Math.sin(angle)]
})
function inStar(u, v, scale) {
  const x = (u - 0.5) / scale + 0.5
  const y = (v - 0.5) / scale + 0.5
  let inside = false
  for (let i = 0, j = STAR.length - 1; i < STAR.length; j = i, i += 1) {
    const [xi, yi] = STAR[i], [xj, yj] = STAR[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Record: a dot in a ring.
function inRecord(u, v, scale) {
  const radius = Math.hypot(u - 0.5, v - 0.5) / scale
  return radius <= 0.19 || Math.abs(radius - 0.3) <= 0.03
}

function icon(size, scale, glyph = inGlyph) {
  const samples = 3
  return png(size, (px, py) => {
    let hits = 0
    for (let sy = 0; sy < samples; sy += 1) for (let sx = 0; sx < samples; sx += 1) {
      if (glyph((px + (sx + 0.5) / samples) / size, (py + (sy + 0.5) / samples) / size, scale)) hits += 1
    }
    const mix = hits / (samples * samples)
    const u = (px + 0.5) / size, v = (py + 0.5) / size
    return mixColor(background(u, v), gold(u, scale), mix).map(Math.round)
  })
}

mkdirSync(OUT_DIR, { recursive: true })
// "any" icons fill most of the square; the maskable one keeps the glyph inside the central safe zone.
writeFileSync(`${OUT_DIR}icon-192.png`, icon(192, 1.0))
writeFileSync(`${OUT_DIR}icon-512.png`, icon(512, 1.0))
writeFileSync(`${OUT_DIR}icon-maskable-512.png`, icon(512, 0.72))
// Shortcuts (long-press the home-screen icon): glyphs inside the safe zone, so a launcher's mask can't clip them.
writeFileSync(`${OUT_DIR}shortcut-log-192.png`, icon(192, 0.72))
writeFileSync(`${OUT_DIR}shortcut-record-192.png`, icon(192, 0.8, inRecord))
writeFileSync(`${OUT_DIR}shortcut-bits-192.png`, icon(192, 0.8, inLines))
writeFileSync(`${OUT_DIR}shortcut-opportunities-192.png`, icon(192, 0.8, inStar))
console.log('Wrote icon-192.png, icon-512.png, icon-maskable-512.png and the shortcut icons to', OUT_DIR)
