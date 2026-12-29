// Draws words onto a button. Companion has no Sinhala letters and does not join them correctly, so the plugin does it with Selah's own fonts.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as hb from 'harfbuzzjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const file = (name) => [path.join(here, name), path.join(here, '..', 'fonts', name)].find((f) => fs.existsSync(f))
const FILES = { latin: 'NotoSans.ttf', si: 'NotoSansSinhala.ttf', ta: 'NotoSansTamil.ttf' }
const fonts = {}
function font(key) {
	if (!fonts[key]) {
		const b = fs.readFileSync(file(FILES[key]))
		const face = new hb.Face(new hb.Blob(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)))
		fonts[key] = { font: new hb.Font(face), upem: face.upem, paths: new Map() }
	}
	return fonts[key]
}
const scriptOf = (c) =>
	c >= 0x0d80 && c <= 0x0dff
		? 'si'
		: c >= 0x0b80 && c <= 0x0bff
			? 'ta'
			: c === 0x200c || c === 0x200d || c === 0x25cc
				? null
				: 'latin'

/** one word -> its glyphs in units of the font size */
const shaped = new Map()
function shape(word) {
	let r = shaped.get(word)
	if (r) return r
	const runs = []
	for (const ch of word) {
		const s = scriptOf(ch.codePointAt(0)),
			last = runs.at(-1)
		if (last && (s === null || s === last.key)) last.text += ch
		else runs.push({ key: s || 'latin', text: ch })
	}
	const glyphs = []
	let x = 0
	for (const run of runs) {
		const f = font(run.key),
			buf = new hb.Buffer()
		buf.addText(run.text)
		buf.guessSegmentProperties()
		hb.shape(f.font, buf)
		const infos = buf.getGlyphInfos(),
			pos = buf.getGlyphPositions()
		infos.forEach((g, i) => {
			if (g.codepoint === 0) return // a sign no font here has: leave it out rather than draw a box
			glyphs.push({ f, id: g.codepoint, x: x + pos[i].xOffset / f.upem, y: pos[i].yOffset / f.upem })
			x += pos[i].xAdvance / f.upem
		})
	}
	r = { glyphs, width: x }
	if (shaped.size > 3000) shaped.clear()
	shaped.set(word, r)
	return r
}

/** glyph outline as straight pieces, in units of the font size */
function outline(f, id) {
	let segs = f.paths.get(id)
	if (segs) return segs
	segs = []
	let x = 0,
		y = 0,
		sx = 0,
		sy = 0
	const line = (a, b) => {
		if (b !== y) segs.push([x, y, a, b])
		x = a
		y = b
	}
	const curve = (at) => {
		const N = 6
		for (let i = 1; i <= N; i++) {
			const [a, b] = at(i / N)
			line(a, b)
		}
	}
	for (const m of f.font.glyphToPath(id).matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
		const v = (m[2].match(/-?\d*\.?\d+(?:e-?\d+)?/g) || []).map((n) => Number(n) / f.upem),
			x0 = x,
			y0 = y
		if (m[1] === 'M') {
			;[x, y] = v
			sx = x
			sy = y
		} else if (m[1] === 'L') line(v[0], v[1])
		else if (m[1] === 'Q')
			curve((t) => {
				const u = 1 - t
				return [u * u * x0 + 2 * u * t * v[0] + t * t * v[2], u * u * y0 + 2 * u * t * v[1] + t * t * v[3]]
			})
		else if (m[1] === 'C')
			curve((t) => {
				const u = 1 - t
				return [0, 1].map(
					(k) => u ** 3 * [x0, y0][k] + 3 * u * u * t * v[k] + 3 * u * t * t * v[2 + k] + t ** 3 * v[4 + k],
				)
			})
		else line(sx, sy)
	}
	f.paths.set(id, segs)
	return segs
}

const LINE = 1.28,
	SPACE = 0.26
function wrap(paras, size, width) {
	const lines = []
	let fits = true
	for (const p of paras) {
		let cur = [],
			w = 0
		for (const word of p) {
			const ww = shape(word).width * size
			if (ww > width) fits = false
			if (cur.length && w + SPACE * size + ww > width) {
				lines.push({ words: cur, w })
				cur = []
				w = 0
			}
			w += (cur.length ? SPACE * size : 0) + ww
			cur.push(word)
		}
		if (cur.length) lines.push({ words: cur, w })
	}
	return { lines, fits }
}

/** a word in pieces no wider than this, never splitting a letter from its vowel signs */
function cut(word, width) {
	if (shape(word).width <= width) return [word]
	const parts = ['']
	for (const { segment } of new Intl.Segmenter().segment(word)) {
		if (parts.at(-1) && shape(parts.at(-1) + segment).width > width) parts.push('')
		parts[parts.length - 1] += segment
	}
	return parts
}

/** RGBA pixels, width * height * 4; the words are as large as fits, and end in … when even the smallest size is too large */
export function draw(text, width, height, { color = [255, 255, 255], max = 0.34, min = 0.13 } = {}) {
	const out = Buffer.alloc(width * height * 4)
	const paras = String(text || '')
		.normalize('NFC')
		.split('\n')
		.map((l) => l.split(/\s+/).filter(Boolean))
		.filter((l) => l.length)
	if (!paras.length) return out
	const side = Math.min(width, height),
		pad = Math.max(2, Math.round(side * 0.04)),
		W = width - pad * 2,
		H = height - pad * 2
	const smallest = Math.max(9, side * min),
		tiny = Math.max(7, side * 0.1)
	let size = Math.max(smallest, side * max),
		got
	for (;;) {
		got = wrap(paras, size, W)
		if (got.fits ? got.lines.length * size * LINE <= H || size <= smallest : size <= tiny) break
		size = Math.max(got.fits ? smallest : tiny, size * 0.94)
	}
	if (!got.fits)
		got = wrap(
			paras.map((p) => p.flatMap((w) => cut(w, W / size))),
			size,
			W,
		) // one word wider than the whole button
	let lines = got.lines
	const room = Math.max(1, Math.floor(H / (size * LINE)))
	if (lines.length > room) {
		lines = lines.slice(0, room)
		const last = { words: [...lines[room - 1].words] }
		const measure = () => last.words.reduce((a, w, i) => a + (i ? SPACE * size : 0) + shape(w).width * size, 0)
		last.words.push('…')
		while (last.words.length > 2 && measure() > W) last.words.splice(-2, 1)
		last.w = measure()
		lines[room - 1] = last
	}
	const segs = []
	const top = (height - lines.length * size * LINE) / 2
	lines.forEach((l, n) => {
		let x = Math.max(pad, (width - l.w) / 2)
		const base = top + n * size * LINE + size * 0.96
		for (const w of l.words) {
			const g = shape(w)
			for (const q of g.glyphs)
				for (const [a, b, c, d] of outline(q.f, q.id))
					segs.push([x + (q.x + a) * size, base - (q.y + b) * size, x + (q.x + c) * size, base - (q.y + d) * size])
			x += (g.width + SPACE) * size
		}
	})
	fillPath(out, width, height, segs, color)
	return out
}

/** fills the outline with smooth edges: five thin rows for each row of pixels, exact coverage along each */
function fillPath(out, width, height, segs, [r, g, b]) {
	const ROWS = 5,
		rows = Array.from({ length: height * ROWS }, () => [])
	for (const [x0, y0, x1, y1] of segs) {
		const dir = y1 > y0 ? 1 : -1,
			[ax, ay, bx, by] = dir > 0 ? [x0, y0, x1, y1] : [x1, y1, x0, y0]
		const from = Math.max(0, Math.ceil(ay * ROWS - 0.5)),
			to = Math.min(rows.length - 1, Math.ceil(by * ROWS - 0.5) - 1)
		for (let i = from; i <= to; i++) rows[i].push([ax + ((bx - ax) * ((i + 0.5) / ROWS - ay)) / (by - ay), dir])
	}
	const cover = new Float32Array(width)
	for (let y = 0; y < height; y++) {
		cover.fill(0)
		for (let k = 0; k < ROWS; k++) {
			const row = rows[y * ROWS + k].sort((p, q) => p[0] - q[0])
			let wind = 0
			for (let i = 0; i < row.length - 1; i++) {
				wind += row[i][1]
				if (!wind) continue
				const a = Math.max(0, row[i][0]),
					c = Math.min(width, row[i + 1][0])
				for (let px = Math.floor(a); px < c; px++) cover[px] += Math.min(c, px + 1) - Math.max(a, px)
			}
		}
		for (let x = 0; x < width; x++) {
			const v = Math.min(1, cover[x] / ROWS)
			if (v > 0) {
				const at = (y * width + x) * 4
				out[at] = r
				out[at + 1] = g
				out[at + 2] = b
				out[at + 3] = Math.round(v * 255)
			}
		}
	}
}
