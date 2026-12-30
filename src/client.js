// The link to Selah: one long-lived event stream for what is on screen, and small POSTs for button presses.
const QUIET_MS = 40000 // Selah sends a ping every 15 s, so this much silence means the link is dead

/** accepts "192.168.1.5", "http://192.168.1.5:4850/remote" or "church-pc" */
export function address(host, port) {
	let h = String(host || '')
		.trim()
		.replace(/^https?:\/\//i, '')
		.replace(/\/.*$/, '')
	const m = /^([^:]+):(\d+)$/.exec(h)
	if (m) {
		h = m[1]
		port = m[2]
	}
	const p = port == null || port === '' ? 4850 : Number(port)
	return h && /^[\w.-]+$/.test(h) && Number.isInteger(p) && p > 0 && p < 65536 ? `http://${h}:${p}` : null
}

export class SelahLink {
	#stop = false
	#abort = null
	#timer = null
	#wait = 1000
	/** on = { status(kind, text), event(name, data) } where kind is connecting | online | offline | pin | wait */
	constructor(base, pin, on) {
		this.base = base
		this.pin = String(pin || '').trim()
		this.on = on
	}

	get headers() {
		return this.pin ? { 'x-selah-pin': this.pin } : {}
	}
	start() {
		this.on.status('connecting')
		this.#run()
	}
	reconnect() {
		this.#abort?.abort()
	}
	stop() {
		this.#stop = true
		clearTimeout(this.#timer)
		this.#abort?.abort()
	}

	#again(ms) {
		if (!this.#stop) this.#timer = setTimeout(() => this.#run(), ms)
	}

	async #run() {
		const abort = (this.#abort = new AbortController())
		let dog
		const feed = (ms = QUIET_MS) => {
			clearTimeout(dog)
			dog = setTimeout(() => abort.abort(), ms)
		}
		try {
			feed(8000)
			const res = await fetch(this.base + '/api/events', { headers: this.headers, signal: abort.signal })
			if (this.#stop) return
			if (res.status === 401) {
				this.on.status('pin')
				return
			} // trying again would only use up Selah's allowed guesses
			if (res.status === 429) {
				this.on.status('wait')
				return this.#again(60000)
			}
			if (!res.ok || !/event-stream/.test(res.headers.get('content-type') || ''))
				throw new Error('That address answered, but it is not Selah')
			feed()
			const text = new TextDecoder()
			let buf = ''
			for await (const chunk of res.body) {
				if (this.#stop) return
				feed()
				buf += text.decode(chunk, { stream: true })
				let at
				while ((at = buf.indexOf('\n\n')) >= 0) {
					this.#message(buf.slice(0, at))
					buf = buf.slice(at + 2)
				}
			}
			throw new Error('Selah was closed')
		} catch (e) {
			if (this.#stop) return
			this.on.status(
				'offline',
				e.name === 'AbortError'
					? 'Selah stopped answering'
					: e.cause?.code === 'ECONNREFUSED'
						? 'Selah is not open on that computer'
						: e.cause?.code || e.message,
			)
			this.#again(this.#wait)
			this.#wait = Math.min(this.#wait * 1.6, 8000)
		} finally {
			clearTimeout(dog)
			abort.abort()
		}
	}

	#message(block) {
		let name = 'message',
			data = ''
		for (const line of block.split('\n')) {
			if (line.startsWith('event: ')) name = line.slice(7)
			else if (line.startsWith('data: ')) data += line.slice(6)
		}
		if (!data) return
		let value
		try {
			value = JSON.parse(data)
		} catch {
			return
		}
		if (name === 'state') {
			this.#wait = 1000
			this.on.status('online')
		}
		this.on.event(name, value)
	}

	/** resolves when Selah has done it, throws an Error with plain words when it has not */
	async act(type, fields) {
		const res = await fetch(this.base + '/api/action', {
			method: 'POST',
			headers: { ...this.headers, 'content-type': 'application/json' },
			body: JSON.stringify({ ...fields, type }),
			signal: AbortSignal.any([this.#abort.signal, AbortSignal.timeout(5000)]),
		})
		if (res.ok) {
			await res.text()
			return Number(res.headers.get('x-selah-rev'))
		}
		const why = await res.json().then(
			(b) => b.error,
			() => '',
		)
		throw new Error(
			res.status === 403 && /remote/.test(why)
				? 'This button needs a newer Selah. Update Selah on the presentation computer.'
				: why || 'Selah answered ' + res.status,
		)
	}
}
