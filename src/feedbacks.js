import { itemNumber, liveItem, mediaLeft, partSlides, textFor, timerLeft } from './logic.js'
import { MODES, PARTS } from './actions.js'
import { draw } from './text.js'

export const COLOR = {
	white: 0xffffff,
	ink: 0x0b101c,
	night: 0x16203a,
	live: 0xe9a23b,
	red: 0xc62828,
	blue: 0x2f6fb5,
	green: 0x2e7d4f,
	grey: 0x5b6478,
}
const LIVE = { bgcolor: COLOR.live, color: COLOR.ink }
const num = (id, label, def, min, max) => ({ type: 'number', id, label, default: def, min, max, asInteger: true })
export const TEXTS = [
	['item', 'Title of a service item'],
	['slide', 'Words of a slide of the live item'],
	['title', 'Title of what is live'],
	['now', 'Words on screen now'],
	['next', 'Words of the next slide'],
	['preview', 'Title in the preview'],
	['service', 'Name of the service'],
].map(([id, label]) => ({ id, label }))

/** state() is what Selah last said, or null while there is no link; now() is Selah's own clock */
export function feedbacks(state, now) {
	const yes = (name, options, defaultStyle, test) => ({
		type: 'boolean',
		name,
		options,
		defaultStyle,
		callback: ({ options: o }) => {
			const S = state()
			return !!S && !!test(S, o)
		},
	})
	return {
		mode: yes(
			'Screen is black, cleared or on the logo',
			[{ type: 'dropdown', id: 'mode', label: 'Screen', choices: MODES, default: 'black' }],
			{ bgcolor: COLOR.red, color: COLOR.white },
			(S, o) => S.mode === o.mode,
		),
		item_live: yes('Service item number is live', [num('n', 'Item', 1, 1, 200)], LIVE, (S, o) => itemNumber(S) === o.n),
		slide_live: yes(
			'Slide number is showing',
			[num('n', 'Slide', 1, 1, 999)],
			LIVE,
			(S, o) => liveItem(S) && S.live.index === o.n - 1,
		),
		part_live: yes(
			'Song part is showing',
			[{ type: 'dropdown', id: 'part', label: 'Part', choices: PARTS, default: 'Chorus', allowCustom: true }],
			LIVE,
			(S, o) => partSlides(S, o.part).includes(S.live.index),
		),
		part_missing: yes(
			'Live item has no such song part',
			[{ type: 'dropdown', id: 'part', label: 'Part', choices: PARTS, default: 'Chorus', allowCustom: true }],
			{ color: COLOR.grey },
			(S, o) => !partSlides(S, o.part).length,
		),
		preview: yes(
			'Something is ready in the preview',
			[],
			{ bgcolor: COLOR.green, color: COLOR.white },
			(S) => S.preview?.item,
		),
		message: yes(
			'A stage message is showing',
			[],
			{ bgcolor: COLOR.blue, color: COLOR.white },
			(S) => S.stage?.message,
		),
		alert: yes(
			'An alert is on screen',
			[],
			{ bgcolor: COLOR.red, color: COLOR.white },
			(S) => S.alert && S.alert.until > now(),
		),
		timer_on: yes(
			'Stage timer is running',
			[],
			{ bgcolor: COLOR.blue, color: COLOR.white },
			(S) => timerLeft(S, now()) !== null,
		),
		timer_low: yes(
			'Stage timer has this many seconds left or fewer',
			[num('sec', 'Seconds', 60, 0, 3600)],
			{ bgcolor: COLOR.red, color: COLOR.white },
			(S, o) => {
				const t = timerLeft(S, now())
				return t !== null && t <= o.sec
			},
		),
		playing: yes(
			'Sound or video is playing',
			[],
			{ bgcolor: COLOR.green, color: COLOR.white },
			(S) => S.media?.playing,
		),
		media_low: yes(
			'Sound or video has this many seconds left or fewer',
			[num('sec', 'Seconds', 15, 0, 3600)],
			{ bgcolor: COLOR.red, color: COLOR.white },
			(S, o) => {
				const t = mediaLeft(S)
				return t !== null && S.media.playing && t <= o.sec
			},
		),
		music: yes('Background music is on', [], { bgcolor: COLOR.green, color: COLOR.white }, (S) => S.bed),
		screen_open: yes(
			'A Selah screen is switched on',
			[
				{
					type: 'dropdown',
					id: 'role',
					label: 'Screen',
					choices: [
						{ id: 'main', label: 'Main screen' },
						{ id: 'stage', label: 'Stage screen' },
						{ id: 'stream', label: 'Stream output' },
					],
					default: 'main',
				},
			],
			{ bgcolor: COLOR.green, color: COLOR.white },
			(S, o) => S.outputs?.[o.role]?.open,
		),
		offline: {
			type: 'boolean',
			name: 'Selah is not connected',
			options: [],
			defaultStyle: { bgcolor: COLOR.ink, color: COLOR.grey },
			callback: () => !state(),
		},
		words: {
			type: 'advanced',
			name: 'Show a title or words (English, Sinhala, Tamil)',
			description: 'Draws the words on the button. Leave the button’s own text empty.',
			options: [
				{ type: 'dropdown', id: 'what', label: 'Show', choices: TEXTS, default: 'item' },
				{
					...num('n', 'Number', 1, 1, 999),
					isVisibleExpression: "$(options:what) == 'item' || $(options:what) == 'slide'",
				},
			],
			callback: ({ options: o, image }) => {
				const text = textFor(state(), o.what, o.n)
				if (!text) return {}
				const width = (image?.width || 72) * 2,
					height = (image?.height || 72) * 2 // drawn at double size, so it stays sharp on large keys and screens
				return {
					imageBuffer: picture(
						text,
						width,
						height,
						(o.what === 'item' && itemNumber(state()) === o.n) ||
							(o.what === 'slide' && state().live.index === o.n - 1),
					),
					imageBufferEncoding: { pixelFormat: 'RGBA' },
					imageBufferPosition: { x: 0, y: 0, width, height, drawScale: 0.5 },
				}
			},
		},
	}
}

const pictures = new Map()
function picture(text, w, h, dark) {
	const key = [w, h, dark, text].join('|')
	let p = pictures.get(key)
	if (!p) {
		if (pictures.size > 400) pictures.clear()
		p = draw(text, w, h, { color: dark ? [11, 16, 28] : [255, 255, 255], max: 0.28 }).toString('base64')
		pictures.set(key, p)
	}
	return p
}
