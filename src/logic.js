// Plain questions about Selah's state. No Companion code in here, so it can be tested on its own.
export const playable = (S) => (S?.schedule?.items || []).filter((x) => x.slides?.length)
export const liveItem = (S) => S?.live?.item || null
export const itemNumber = (S) => {
	const it = liveItem(S)
	return it ? playable(S).findIndex((x) => x.id === it.id) + 1 : 0
}

const KIND = { countdown: 'Countdown', camera: 'Live camera' }
export const words = (slide) =>
	!slide
		? ''
		: slide.blocks?.length
			? slide.blocks.map((b) => b.text).join('\n')
			: slide.media?.name || KIND[slide.kind] || ''

const tidy = (s) =>
	String(s || '')
		.trim()
		.toLowerCase()
		.replace(/\s+/g, ' ')
/** which slides of the live item carry this label; "Chorus" also finds "Chorus 1" when there is no plain "Chorus" */
export function partSlides(S, part) {
	const want = tidy(part),
		slides = liveItem(S)?.slides || []
	if (!want) return []
	const pick = (ok) => slides.flatMap((s, i) => (ok(tidy(s.label)) ? [i] : []))
	const exact = pick((l) => l === want)
	return exact.length ? exact : pick((l) => l.startsWith(want) && /^[ \d]/.test(l.slice(want.length)))
}
/** the next slide with that label after the one showing, else the first one; -1 when the song has none */
export function partTarget(S, part) {
	const list = partSlides(S, part)
	return list.find((i) => i > S.live.index) ?? list[0] ?? -1
}
/** the service item before (-1) or after (1) the live one */
export function stepItem(S, dir) {
	const list = playable(S),
		n = itemNumber(S)
	if (!n) return dir > 0 && !liveItem(S) ? list[0] || null : null
	return list[n - 1 + dir] || null
}

export function clock(sec) {
	const past = sec < 0,
		s = Math.abs(Math.ceil(sec)),
		two = (n) => String(n).padStart(2, '0'),
		h = Math.floor(s / 3600)
	return (past && s ? '-' : '') + (h ? h + ':' + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + two(s % 60)
}
/** seconds left on the stage timer (below zero once it has run over), or null when none is set */
export const timerLeft = (S, now) => (S?.stage?.timer?.endsAt ? (S.stage.timer.endsAt - now) / 1000 : null)
export function mediaLeft(S) {
	const m = S?.media
	return m?.duration > 0 ? Math.max(0, m.duration - m.position) : null
}

/** text for the picture buttons */
export function textFor(S, what, n) {
	if (!S) return ''
	const it = liveItem(S)
	switch (what) {
		case 'item':
			return playable(S)[n - 1]?.title || ''
		case 'slide':
			return words(it?.slides?.[n - 1])
		case 'title':
			return it?.title || ''
		case 'now':
			return words(S.live.slide)
		case 'next':
			return words(S.live.next)
		case 'preview':
			return S.preview?.item?.title || ''
		case 'service':
			return S.schedule?.name || ''
	}
	return ''
}

export const VARIABLES = {
	live_title: 'What is live: title',
	live_type: 'What is live: song, scripture, media…',
	slide_number: 'Slide number',
	slide_count: 'Slides in the live item',
	slide_label: 'Part showing now (Verse 1, Chorus)',
	slide_text: 'Words on screen now',
	next_label: 'Next slide: part',
	next_text: 'Next slide: words',
	next_item: 'Next service item: title',
	preview_title: 'Preview: title',
	service_name: 'Service name',
	item_number: 'Live item number in the service',
	item_count: 'Items in the service',
	mode: 'Screen: normal, black, clear or logo',
	stage_message: 'Stage message',
	timer: 'Stage timer: time left',
	timer_label: 'Stage timer: name',
	alert: 'Alert on screen',
	media_state: 'Sound or video: playing or paused',
	media_left: 'Sound or video: time left',
	media_position: 'Sound or video: time played',
	volume: 'Volume in percent',
	music: 'Background music that keeps playing',
	connected: 'Connected to Selah (true or false)',
}
export function variables(S, now) {
	if (!S) return { ...Object.fromEntries(Object.keys(VARIABLES).map((k) => [k, ''])), connected: false }
	const it = liveItem(S),
		left = timerLeft(S, now),
		ml = mediaLeft(S)
	return {
		live_title: it?.title || '',
		live_type: it?.type || '',
		slide_number: it ? S.live.index + 1 : 0,
		slide_count: it?.slides.length || 0,
		slide_label: S.live.slide?.label || '',
		slide_text: words(S.live.slide),
		next_label: S.live.next?.label || '',
		next_text: words(S.live.next),
		next_item: stepItem(S, 1)?.title || '',
		preview_title: S.preview?.item?.title || '',
		service_name: S.schedule?.name || '',
		item_number: itemNumber(S),
		item_count: playable(S).length,
		mode: S.mode,
		stage_message: S.stage?.message || '',
		timer: left === null ? '' : clock(left),
		timer_label: S.stage?.timer?.label || '',
		alert: S.alert?.text || '',
		media_state: ml === null ? '' : S.media.playing ? 'playing' : 'paused',
		media_left: ml === null ? '' : clock(ml),
		media_position: ml === null ? '' : clock(Math.floor(S.media.position)),
		volume: Math.round((S.media?.volume ?? 1) * 100),
		music: S.bed?.name || '',
		connected: true,
	}
}
