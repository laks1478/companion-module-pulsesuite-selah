import { liveItem, partTarget, playable, stepItem } from './logic.js'

export const MODES = [
	{ id: 'black', label: 'Black' },
	{ id: 'clear', label: 'Clear words' },
	{ id: 'logo', label: 'Logo' },
]
export const PARTS = [
	'Verse 1',
	'Verse 2',
	'Verse 3',
	'Verse 4',
	'Verse 5',
	'Chorus',
	'Pre-Chorus',
	'Bridge',
	'Tag',
	'Intro',
	'Ending',
].map((p) => ({ id: p, label: p }))
const num = (id, label, def, min, max) => ({ type: 'number', id, label, default: def, min, max, asInteger: true })

/** act(type, fields) sends to Selah; state() is what Selah last said */
export function actions(state, act) {
	const go = (item) => item && act('schedule.go', { id: item.id })
	const media = () => state()?.media
	return {
		next: { name: 'Slides: next', options: [], callback: () => act('live.next') },
		prev: { name: 'Slides: back', options: [], callback: () => act('live.prev') },
		slide: {
			name: 'Slides: go to slide number',
			options: [num('n', 'Slide', 1, 1, 999)],
			callback: ({ options: o }) => {
				if (liveItem(state())?.slides[o.n - 1]) return act('live.goto', { index: o.n - 1 })
			},
		},
		part: {
			name: 'Slides: go to a song part',
			description: 'Press again to go to the next one with the same name.',
			options: [{ type: 'dropdown', id: 'part', label: 'Part', choices: PARTS, default: 'Chorus', allowCustom: true }],
			callback: ({ options: o }) => {
				const index = partTarget(state(), o.part)
				if (index >= 0) return act('live.goto', { index })
			},
		},
		item: {
			name: 'Service: go to item number',
			description: 'Counts the items of the open service from the top. Headings are not counted.',
			options: [num('n', 'Item', 1, 1, 200)],
			callback: ({ options: o }) => go(playable(state())[o.n - 1]),
		},
		step_item: {
			name: 'Service: next or previous item',
			options: [
				{
					type: 'dropdown',
					id: 'dir',
					label: 'Go to',
					choices: [
						{ id: 1, label: 'Next item' },
						{ id: -1, label: 'Previous item' },
					],
					default: 1,
				},
			],
			callback: ({ options: o }) => go(stepItem(state(), Number(o.dir))),
		},
		take: { name: 'Preview: go live', options: [], callback: () => act('live.fromPreview') },
		off: { name: 'Screen: take everything off', options: [], callback: () => act('live.clearItem') },
		mode: {
			name: 'Screen: black, clear words or logo',
			options: [
				{ type: 'dropdown', id: 'mode', label: 'Screen', choices: MODES, default: 'black' },
				{
					type: 'dropdown',
					id: 'to',
					label: 'Do',
					choices: [
						{ id: 'toggle', label: 'Turn on or off' },
						{ id: 'on', label: 'Turn on' },
						{ id: 'off', label: 'Turn off' },
					],
					default: 'toggle',
				},
			],
			callback: ({ options: o }) => {
				const on = state()?.mode === o.mode // Selah flips the mode it is given, so on and off are only sent when they change something
				if (o.to === 'toggle' || (o.to === 'on') !== on) return act('mode.set', { mode: o.mode })
			},
		},
		normal: {
			name: 'Screen: back to normal',
			options: [],
			callback: () => {
				const S = state()
				if (S && S.mode !== 'normal') return act('mode.set', { mode: S.mode })
			},
		},
		stage_message: {
			name: 'Stage: show a message',
			description: 'Leave it empty to clear the message.',
			options: [{ type: 'textinput', id: 'text', label: 'Message', default: '', useVariables: true }],
			callback: ({ options: o }) => act('stage.message', { text: String(o.text ?? '') }),
		},
		stage_timer: {
			name: 'Stage: start a timer',
			options: [
				{ type: 'textinput', id: 'label', label: 'Name', default: '', useVariables: true },
				num('min', 'Minutes', 5, 0, 600),
				num('sec', 'Seconds', 0, 0, 59),
			],
			callback: ({ options: o }) => act('stage.timer', { label: String(o.label ?? ''), seconds: o.min * 60 + o.sec }),
		},
		stage_timer_stop: {
			name: 'Stage: stop the timer',
			options: [],
			callback: () => act('stage.timer', { seconds: 0 }),
		},
		alert: {
			name: 'Alert: show on the main screen',
			options: [
				{ type: 'textinput', id: 'text', label: 'Words', default: '', useVariables: true },
				num('sec', 'Seconds', 20, 3, 600),
			],
			callback: ({ options: o }) => act('alert.show', { text: String(o.text ?? ''), seconds: o.sec }),
		},
		alert_clear: { name: 'Alert: take off', options: [], callback: () => act('alert.clear') },
		media: {
			name: 'Sound and video: play, pause, restart',
			options: [
				{
					type: 'dropdown',
					id: 'cmd',
					label: 'Do',
					choices: [
						{ id: 'toggle', label: 'Play or pause' },
						{ id: 'play', label: 'Play' },
						{ id: 'pause', label: 'Pause' },
						{ id: 'restart', label: 'Start again' },
					],
					default: 'toggle',
				},
			],
			callback: ({ options: o }) =>
				act('media.cmd', { cmd: o.cmd === 'toggle' ? (media()?.playing ? 'pause' : 'play') : o.cmd }),
		},
		media_skip: {
			name: 'Sound and video: skip',
			options: [num('sec', 'Seconds (minus goes back)', 10, -3600, 3600)],
			callback: ({ options: o }) => {
				const m = media()
				if (m?.duration > 0)
					return act('media.cmd', { cmd: 'seek', value: Math.max(0, Math.min(m.position + o.sec, m.duration)) })
			},
		},
		volume: {
			name: 'Sound and video: set volume',
			options: [num('pct', 'Percent', 100, 0, 100)],
			callback: ({ options: o }) => act('media.cmd', { cmd: 'volume', value: o.pct / 100 }),
		},
		volume_step: {
			name: 'Sound and video: volume up or down',
			options: [num('pct', 'Change in percent', 5, -100, 100)],
			callback: ({ options: o }) => {
				const v = media()?.volume
				if (v != null)
					return act('media.cmd', { cmd: 'volume', value: Math.max(0, Math.min(Math.round(v * 100 + o.pct) / 100, 1)) })
			},
		},
		music_stop: { name: 'Sound and video: stop the background music', options: [], callback: () => act('bed.stop') },
	}
}
