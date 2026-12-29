// Runs the plugin's own parts against the real Selah server from Documents/Selah, on a throwaway library.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { createRequire } from 'node:module'
import { SelahLink, address } from '../src/client.js'
import { actions } from '../src/actions.js'
import { feedbacks } from '../src/feedbacks.js'
import { presets } from '../src/presets.js'
import { VARIABLES, clock, variables, partTarget } from '../src/logic.js'
import { draw } from '../src/text.js'
const SELAH = new URL('../../Selah/server/index.js', import.meta.url),
	here = fs.existsSync(SELAH),
	needs = { skip: here ? false : 'needs the Selah server' }
const start = here ? createRequire(import.meta.url)('../../Selah/server/index.js').start : null

const song = (title, labels) => ({
	id: title,
	type: 'song',
	title,
	slides: labels.map((label, i) => ({
		id: title + i,
		kind: 'lyrics',
		label,
		blocks: [{ text: `${title} ${label} ${i}`, lang: 'en' }],
	})),
})
const until = async (ok, what) => {
	for (let i = 0; i < 200; i++) {
		if (ok()) return
		await new Promise((r) => setTimeout(r, 15))
	}
	assert.fail('never happened: ' + what)
}

async function rig(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'selah-companion-'))
	const srv = await start({ port: 4900 + Math.floor(Math.random() * 90), dataDir: dir })
	const r = { S: null, status: [], srv }
	const link = new SelahLink('http://127.0.0.1:' + srv.port, '', {
		status: (k) => r.status.push(k),
		event: (n, d) => {
			if (n === 'state') r.S = d
			else if (n === 'mediastate') r.S.media = d
		},
	})
	t.after(() => {
		link.stop()
		srv.close()
		fs.rmSync(dir, { recursive: true, force: true })
	})
	link.start()
	await until(() => r.S, 'connected')
	srv.state.act({ type: 'schedule.clear' })
	for (const it of [
		song('A', ['Verse 1', 'Chorus', 'Verse 2', 'Chorus']),
		{ id: 'h', type: 'heading', title: 'Sermon', slides: [] },
		song('දෙවියන්', ['Verse 1', 'Chorus 1']),
		song('C', ['Verse 1']),
	])
		srv.state.act({ type: 'schedule.add', item: it })
	await until(() => r.S.schedule.items.length === 4, 'service filled')
	const A = actions(
			() => r.S,
			(type, f) => link.act(type, f),
		),
		F = feedbacks(
			() => r.S,
			() => Date.now(),
		)
	r.press = (id, options = {}) => A[id].callback({ options })
	r.lit = (id, options = {}) => F[id].callback({ options })
	r.A = A
	r.F = F
	r.link = link
	return r
}

test('service items, slides, parts and screen buttons drive the real Selah', needs, async (t) => {
	const r = await rig(t),
		at = (title, i) => until(() => r.S.live.item?.title === title && r.S.live.index === i, title + ' slide ' + i)
	await r.press('next')
	await at('A', 0)
	assert.ok(r.lit('item_live', { n: 1 }) && r.lit('slide_live', { n: 1 }) && !r.lit('item_live', { n: 2 }))
	await r.press('part', { part: 'Chorus' })
	await at('A', 1)
	await r.press('part', { part: 'chorus' })
	await at('A', 3)
	await r.press('part', { part: 'Chorus' })
	await at('A', 1)
	assert.ok(r.lit('part_live', { part: 'Chorus' }) && r.lit('part_missing', { part: 'Bridge' }))
	await r.press('part', { part: 'Bridge' })
	await r.press('slide', { n: 99 })
	await at('A', 1)
	await r.press('slide', { n: 3 })
	await at('A', 2)
	await r.press('step_item', { dir: 1 })
	await at('දෙවියන්', 0) // passes over the heading
	assert.equal(partTarget(r.S, 'Chorus'), 1)
	await r.press('item', { n: 3 })
	await at('C', 0)
	await r.press('step_item', { dir: 1 })
	await at('C', 0) // nothing after the last item
	await r.press('step_item', { dir: -1 })
	await at('දෙවියන්', 0)
	const mode = (m) => until(() => r.S.mode === m, 'mode ' + m)
	await r.press('mode', { mode: 'black', to: 'on' })
	await mode('black')
	await r.press('mode', { mode: 'black', to: 'on' })
	assert.ok(r.srv.state.raw.mode === 'black' && r.lit('mode', { mode: 'black' }))
	await r.press('mode', { mode: 'logo', to: 'off' })
	assert.equal(r.srv.state.raw.mode, 'black')
	await r.press('mode', { mode: 'logo', to: 'toggle' })
	await mode('logo')
	await r.press('normal')
	await mode('normal')
	await r.press('mode', { mode: 'clear', to: 'toggle' })
	await mode('clear')
	await r.press('mode', { mode: 'clear', to: 'off' })
	await mode('normal')
	await r.press('off')
	await until(() => !r.S.live.item, 'taken off')
	r.srv.state.act({ type: 'preview.set', item: song('P', ['Verse 1']) })
	await until(() => r.lit('preview'), 'preview light')
	await r.press('take')
	await at('P', 0)
})

test('stage, alert, sound and video buttons', needs, async (t) => {
	const r = await rig(t),
		raw = r.srv.state.raw
	await r.press('stage_message', { text: 'ආයුබෝවන්' })
	await until(() => r.lit('message'), 'message light')
	assert.equal(raw.stage.message, 'ආයුබෝවන්')
	await r.press('stage_message', { text: '' })
	await until(() => !r.lit('message'), 'message gone')
	await r.press('stage_timer', { label: 'Sermon', min: 1, sec: 30 })
	await until(() => r.lit('timer_on'), 'timer light')
	assert.ok(!r.lit('timer_low', { sec: 60 }) && r.lit('timer_low', { sec: 90 }))
	assert.match(variables(r.S, Date.now()).timer, /^1:(30|29)$/)
	await r.press('stage_timer_stop')
	await until(() => !r.lit('timer_on'), 'timer stopped')
	await r.press('alert', { text: 'Car', sec: 20 })
	await until(() => r.lit('alert'), 'alert light')
	await r.press('alert_clear')
	await until(() => !r.lit('alert'), 'alert gone')
	await r.press('volume', { pct: 40 })
	await until(() => r.S.media.volume === 0.4, 'volume 40')
	await r.press('volume_step', { pct: 5 })
	await until(() => r.S.media.volume === 0.45, 'volume 45')
	await r.press('volume_step', { pct: -100 })
	await until(() => r.S.media.volume === 0, 'volume 0')
	r.srv.state.act({ type: 'media.report', playing: true, position: 50, duration: 60 })
	await until(() => r.lit('playing'), 'playing light')
	assert.ok(r.lit('media_low', { sec: 15 }))
	assert.equal(variables(r.S, Date.now()).media_left, '0:10')
	const sent = []
	const A = actions(
		() => r.S,
		(type, f) => sent.push([type, f.cmd, f.value]),
	)
	A.media_skip.callback({ options: { sec: 30 } })
	A.media_skip.callback({ options: { sec: -90 } })
	A.media.callback({ options: { cmd: 'toggle' } })
	assert.deepEqual(sent, [
		['media.cmd', 'seek', 60],
		['media.cmd', 'seek', 0],
		['media.cmd', 'pause', undefined],
	])
	raw.bed = { id: 'x', name: 'Pad' }
	r.srv.state.push()
	await until(() => r.lit('music'), 'music light')
	await r.press('music_stop')
	await until(() => !r.lit('music'), 'music off')
})

test('it finds Selah again after a restart, and stops at a wrong PIN', needs, async (t) => {
	const r = await rig(t),
		port = r.srv.port,
		dir = r.srv.db.dataDir
	r.srv.close()
	await until(() => r.status.includes('offline'), 'offline')
	r.S = null
	const again = await start({ port, dataDir: dir, strictPort: true })
	await until(() => r.S, 'connected again')
	let hits = 0
	const deny = http.createServer((q, s) => {
		hits++
		s.writeHead(401)
		s.end('{"error":"pin"}')
	})
	await new Promise((ok) => deny.listen(0, '127.0.0.1', ok))
	t.after(() => deny.close())
	const seen = [],
		link = new SelahLink('http://127.0.0.1:' + deny.address().port, '1', { status: (k) => seen.push(k), event() {} })
	link.start()
	await until(() => seen.includes('pin'), 'pin status')
	await new Promise((ok) => setTimeout(ok, 1500))
	assert.equal(hits, 1)
	link.stop()
	r.link.stop()
	again.close()
})

test('addresses, clocks and what is said while offline', () => {
	assert.equal(address('192.168.1.5', 4850), 'http://192.168.1.5:4850')
	assert.equal(address(' http://192.168.1.5:4851/remote ', 4850), 'http://192.168.1.5:4851')
	assert.equal(address('church-pc', ''), 'http://church-pc:4850')
	assert.equal(address('', 4850), null)
	assert.equal(address('a b', 4850), null)
	assert.deepEqual([90, 3661, 0, -5].map(clock), ['1:30', '1:01:01', '0:00', '-0:05'])
	assert.deepEqual(Object.keys(variables(null, 0)).sort(), Object.keys(VARIABLES).sort())
	const F = feedbacks(
		() => null,
		() => 0,
	)
	for (const [id, f] of Object.entries(F))
		if (f.type === 'boolean') assert.equal(f.callback({ options: {} }), id === 'offline', id)
	const none = []
	for (const [, a] of Object.entries(
		actions(
			() => null,
			(t) => none.push(t),
		),
	))
		a.callback({
			options: { n: 1, dir: 1, part: 'Chorus', mode: 'black', to: 'off', min: 1, sec: 1, pct: 1, cmd: 'play' },
		})
})

test('every ready-made button uses actions, lights and options that exist', () => {
	const A = actions(
			() => null,
			() => {},
		),
		F = feedbacks(
			() => null,
			() => 0,
		),
		{ sections, all } = presets('selah')
	const check = (def, options, where) => {
		assert.ok(def, where)
		for (const o of def.options) assert.ok(o.id in options, where + ' needs ' + o.id)
		for (const k of Object.keys(options))
			assert.ok(
				def.options.some((o) => o.id === k),
				where + ' has extra ' + k,
			)
	}
	for (const [id, p] of Object.entries(all)) {
		for (const s of p.steps)
			for (const list of [s.down, s.up, s.rotate_left || [], s.rotate_right || []])
				for (const a of list) check(A[a.actionId], a.options, id + '/' + a.actionId)
		for (const f of p.feedbacks) check(F[f.feedbackId], f.options, id + '/' + f.feedbackId)
		for (const [, v] of p.style.text.matchAll(/:(\w+)\)/g)) assert.ok(v in VARIABLES, v)
	}
	const used = sections.flatMap((s) => s.definitions.flatMap((g) => g.presets))
	assert.deepEqual([...used].sort(), Object.keys(all).sort())
})

test('words stay inside the button in every language', () => {
	for (const [w, h] of [
		[72, 72],
		[144, 144],
		[200, 100],
	])
		for (const s of [
			'Amazing Grace',
			'දෙවියන් වහන්සේ කෙරෙහි මාගේ විශ්වාසය',
			'நேசிக்கிறார்நேசிக்கிறார்நேசிக்கிறார்',
			'W'.repeat(60),
			'a '.repeat(400),
		]) {
			const p = draw(s, w, h)
			let ink = 0,
				edge = 0
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					const a = p[(y * w + x) * 4 + 3]
					if (a) {
						ink++
						if (x === 0 || x === w - 1 || y === 0 || y === h - 1) edge++
					}
				}
			assert.ok(ink > 40, s.slice(0, 12))
			assert.equal(edge, 0, `${s.slice(0, 12)} touches the edge at ${w}x${h}`)
		}
	assert.ok(draw('😀', 72, 72).every((b) => b === 0))
	assert.ok(draw('', 72, 72).every((b) => b === 0))
})
