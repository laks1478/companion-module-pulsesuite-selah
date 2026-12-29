import { COLOR } from './feedbacks.js'
import { PARTS } from './actions.js'

/** ready-made buttons; label is the name the user gave this connection */
export function presets(label) {
	const v = (id) => `$(${label}:${id})`
	const all = {},
		sections = []
	const button = (id, name, text, down, { fb = [], bg = COLOR.night, size = '18', ...more } = {}) => {
		all[id] = {
			type: 'simple',
			name,
			style: { text, size, color: COLOR.white, bgcolor: bg, show_topbar: false },
			steps: [{ down: down ? [down].map(([actionId, options = {}]) => ({ actionId, options })) : [], up: [], ...more }],
			feedbacks: [
				...fb.map(([feedbackId, options = {}, style]) => ({
					feedbackId,
					options,
					...(style === null ? {} : { style: style || { bgcolor: COLOR.live, color: COLOR.ink } }),
				})),
				{ feedbackId: 'offline', options: {}, style: { bgcolor: COLOR.ink, color: COLOR.grey } },
			],
		}
		return id
	}
	const group = (id, name, presetsIn, description) => ({ id, type: 'simple', name, description, presets: presetsIn })
	const section = (id, name, definitions, description) => sections.push({ id, name, description, definitions })
	const red = { bgcolor: COLOR.red, color: COLOR.white },
		green = { bgcolor: COLOR.green, color: COLOR.white },
		blue = { bgcolor: COLOR.blue, color: COLOR.white }

	section('slides', 'Slides', [
		group('move', 'Move', [
			button('next', 'Next slide', 'NEXT\\n▶', ['next'], { bg: COLOR.green, size: '18' }),
			button('prev', 'Back one slide', 'BACK\\n◀', ['prev']),
			button('next_item', 'Next service item', 'NEXT\\nITEM', ['step_item', { dir: 1 }]),
			button('prev_item', 'Previous service item', 'PREV\\nITEM', ['step_item', { dir: -1 }]),
			button('take', 'Send the preview live', 'GO\\nLIVE', ['take'], { fb: [['preview', {}, green]] }),
		]),
		group('show', 'What is on', [
			button('now', 'Words on screen now', '', null, { fb: [['words', { what: 'now', n: 1 }, null]] }),
			button('upnext', 'Words of the next slide', '', ['next'], { fb: [['words', { what: 'next', n: 1 }, null]] }),
			button('title', 'Title of what is live', '', null, { fb: [['words', { what: 'title', n: 1 }, null]] }),
			button('preview_title', 'Title in the preview (press to go live)', '', ['take'], {
				fb: [['words', { what: 'preview', n: 1 }, null]],
			}),
			button('count', 'Slide number', `${v('slide_label')}\\n${v('slide_number')} / ${v('slide_count')}`, null, {
				size: '14',
			}),
		]),
	])
	section('screen', 'Screen', [
		group('modes', 'Black, clear words, logo', [
			button('black', 'Black screen', 'BLACK', ['mode', { mode: 'black', to: 'toggle' }], {
				fb: [['mode', { mode: 'black' }, red]],
			}),
			button('clear', 'Clear the words', 'CLEAR', ['mode', { mode: 'clear', to: 'toggle' }], {
				fb: [['mode', { mode: 'clear' }, red]],
			}),
			button('logo', 'Logo', 'LOGO', ['mode', { mode: 'logo', to: 'toggle' }], {
				fb: [['mode', { mode: 'logo' }, red]],
			}),
			button('normal', 'Back to normal', 'NORMAL', ['normal'], { size: '14' }),
			button('off', 'Take everything off the screen', 'TAKE\\nOFF', ['off']),
		]),
		group('alerts', 'Alert on the main screen', [
			button(
				'alert_car',
				'Example alert: change the words',
				'ALERT',
				['alert', { text: 'Please move the car blocking the gate', sec: 20 }],
				{ fb: [['alert', {}, red]] },
			),
			button('alert_off', 'Take the alert off', 'ALERT\\nOFF', ['alert_clear']),
		]),
	])
	const many = (n, make) => Array.from({ length: n }, (_, i) => make(i + 1))
	section('service', 'Today’s service', [
		group(
			'items',
			'Items',
			many(32, (n) =>
				button('item' + n, 'Service item ' + n, '', ['item', { n }], {
					fb: [
						['item_live', { n }],
						['words', { what: 'item', n }, null],
					],
				}),
			),
			'Each button shows the title of that item in the open service, so the same page works every week.',
		),
	])
	section('live_slides', 'Slides of this item', [
		group(
			'slides',
			'Slides',
			many(32, (n) =>
				button('slide' + n, 'Slide ' + n, '', ['slide', { n }], {
					fb: [
						['slide_live', { n }],
						['words', { what: 'slide', n }, null],
					],
				}),
			),
			'Each button shows the words of that slide of the song or reading that is live.',
		),
	])
	section('parts', 'Song parts', [
		group(
			'parts',
			'Jump to a part',
			PARTS.map(({ id: part }) =>
				button('part_' + part.toLowerCase().replace(/\W/g, '_'), part, part, ['part', { part }], {
					size: '14',
					fb: [
						['part_missing', { part }, { color: COLOR.grey }],
						['part_live', { part }],
					],
				}),
			),
			'Grey when the live song does not have that part.',
		),
	])
	section('stage', 'Stage screen', [
		group('timers', 'Timers', [
			button(
				'timer',
				'Time left on the stage timer (press to stop it)',
				`${v('timer_label')}\\n${v('timer')}`,
				['stage_timer_stop'],
				{
					fb: [
						['timer_on', {}, blue],
						['timer_low', { sec: 60 }, red],
					],
				},
			),
			...[5, 10, 20, 30, 45].map((min) =>
				button('timer' + min, `Start a ${min} minute timer`, `${min}\\nMIN`, [
					'stage_timer',
					{ label: '', min, sec: 0 },
				]),
			),
		]),
		group('messages', 'Messages', [
			...[
				['slower', 'Slower please'],
				['louder', 'Sing louder'],
				['again', 'Repeat the chorus'],
				['wrap', 'Please finish now'],
				['mic', 'Check your microphone'],
			].map(([id, text]) =>
				button('msg_' + id, 'Stage message: ' + text, text, ['stage_message', { text }], { size: '14' }),
			),
			button('msg_off', 'Clear the stage message', 'MSG\\nOFF', ['stage_message', { text: '' }], {
				fb: [['message', {}, blue]],
			}),
		]),
	])
	section('media', 'Sound and video', [
		group('transport', 'Play and volume', [
			button('play', 'Play or pause', 'PLAY\\nPAUSE', ['media', { cmd: 'toggle' }], {
				size: '14',
				fb: [['playing', {}, green]],
			}),
			button('restart', 'Start again from the beginning', 'START\\nAGAIN', ['media', { cmd: 'restart' }], {
				size: '14',
			}),
			button('back10', 'Back 10 seconds', '-10 s', ['media_skip', { sec: -10 }]),
			button('fwd10', 'Forward 10 seconds', '+10 s', ['media_skip', { sec: 10 }]),
			button('left', 'Time left', `LEFT\\n${v('media_left')}`, null, { fb: [['media_low', { sec: 15 }, red]] }),
			button('vol_down', 'Volume down', 'VOL -', ['volume_step', { pct: -5 }]),
			button('vol_up', 'Volume up', 'VOL +', ['volume_step', { pct: 5 }]),
			button('vol', 'Volume (turn the knob on a Stream Deck +)', `VOL\\n${v('volume')}%`, ['volume', { pct: 100 }], {
				rotate_left: [{ actionId: 'volume_step', options: { pct: -2 } }],
				rotate_right: [{ actionId: 'volume_step', options: { pct: 2 } }],
			}),
			button('music_off', 'Stop the background music', 'MUSIC\\nOFF', ['music_stop'], {
				size: '14',
				fb: [['music', {}, green]],
			}),
		]),
	])
	return { sections, all }
}
