import { InstanceBase, InstanceStatus } from '@companion-module/base'
import { SelahLink, address } from './client.js'
import { actions } from './actions.js'
import { feedbacks } from './feedbacks.js'
import { presets } from './presets.js'
import { VARIABLES, mediaLeft, timerLeft, variables } from './logic.js'

export const UpgradeScripts = []

export default class Selah extends InstanceBase {
	#link = null
	#state = null
	#ahead = 0
	#sent = {}
	#tick = null
	#kind = ''
	#queue = Promise.resolve()
	#pending = null

	async init(config, _first, secrets) {
		const state = () => this.#state
		// Resolve relative targets (next item, chorus, volume) in press order,
		// after the previous command has been reflected in the stream.
		const buttons = actions(state, (type, fields) => this.#act(type, fields))
		for (const button of Object.values(buttons)) {
			const run = button.callback
			button.callback = (...args) => {
				const link = this.#link
				if (!link || !this.#state) return this.log('warn', 'Selah is not connected, so that button did nothing')
				const press = () => link === this.#link && this.#state && run(...args)
				return (this.#queue = this.#queue.then(press, press))
			}
		}
		this.setActionDefinitions(buttons)
		this.setFeedbackDefinitions(feedbacks(state, () => this.#now()))
		this.setVariableDefinitions(Object.fromEntries(Object.entries(VARIABLES).map(([id, name]) => [id, { name }])))
		const p = presets(this.label)
		this.setPresetDefinitions(p.sections, p.all)
		this.#tick = setInterval(() => this.#clock(), 500)
		await this.configUpdated(config, secrets)
	}

	async configUpdated(config, secrets) {
		this.#link?.stop()
		this.#pending?.done()
		this.#link = null
		this.#state = null
		this.#kind = ''
		this.#show()
		const base = address(config?.host, config?.port)
		if (!base)
			return this.updateStatus(InstanceStatus.BadConfig, 'Type the address shown in Selah, Settings, Companion')
		const link = (this.#link = new SelahLink(base, secrets?.pin, {
			status: (kind, text) => {
				if (this.#link === link) this.#status(kind, text)
			},
			event: (name, data) => {
				if (this.#link === link) this.#event(name, data)
			},
		}))
		link.start()
	}

	async destroy() {
		clearInterval(this.#tick)
		this.#link?.stop()
		this.#pending?.done()
		this.#link = null
	}

	getConfigFields() {
		return [
			{
				type: 'static-text',
				id: 'help',
				width: 12,
				label: 'Connect to Selah',
				value:
					'In Selah open Settings and look under Companion. It shows the address and the PIN. If Selah is on this computer, leave the address as it is and leave the PIN empty.',
			},
			{ type: 'textinput', id: 'host', label: 'Address', width: 6, default: '127.0.0.1' },
			{ type: 'number', id: 'port', label: 'Port', width: 2, default: 4850, min: 1, max: 65535 },
			{ type: 'secret-text', id: 'pin', label: 'PIN', width: 4 },
		]
	}

	#now() {
		return Date.now() + this.#ahead
	}

	#status(kind, text) {
		if (kind !== 'online' && this.#state) {
			this.#state = null
			this.#pending?.done()
			this.#show()
		}
		if (kind === this.#kind) return
		this.#kind = kind
		if (kind === 'online') this.updateStatus(InstanceStatus.Ok)
		else if (kind === 'connecting') this.updateStatus(InstanceStatus.Connecting)
		else if (kind === 'pin')
			this.updateStatus(
				InstanceStatus.AuthenticationFailure,
				'Selah wants its PIN. It is in Selah, Settings, Companion',
			)
		else if (kind === 'wait')
			this.updateStatus(
				InstanceStatus.AuthenticationFailure,
				'Too many wrong PINs. Selah will let you try again in ten minutes',
			)
		else this.updateStatus(InstanceStatus.ConnectionFailure, text)
	}

	#event(name, data) {
		if (name === 'state') {
			if (this.#state && data.rev < this.#state.rev) return
			this.#ahead = (Number(data.serverTime) || Date.now()) - Date.now()
			this.#state = data
			if (this.#pending && data.rev >= this.#pending.rev) this.#pending.done()
			this.#show()
		} else if (name === 'mediastate' && this.#state) {
			this.#state.media = data
			this.#values()
			this.checkFeedbacks('playing', 'media_low')
		}
	}

	#show() {
		this.#values()
		this.checkAllFeedbacks()
	}

	/** only what changed is sent on */
	#values() {
		const now = variables(this.#state, this.#now()),
			changed = {}
		for (const [k, v] of Object.entries(now)) if (this.#sent[k] !== v) changed[k] = v
		this.#sent = now
		if (Object.keys(changed).length) this.setVariableValues(changed)
	}

	#clock() {
		const S = this.#state
		if (!S || (timerLeft(S, 0) === null && mediaLeft(S) === null)) return
		this.#values()
		this.checkFeedbacks('timer_low')
	}

	async #act(type, fields) {
		const link = this.#link
		const before = this.#state.rev
		try {
			const rev = (await link.act(type, fields)) || before + 1 // older Selah has no revision header
			if (link !== this.#link || !this.#state || this.#state.rev >= rev) return
			await new Promise((resolve) => {
				const done = () => {
					clearTimeout(timer)
					this.#pending = null
					resolve()
				}
				const timer = setTimeout(() => {
					this.log('warn', 'Selah has not confirmed the change. Reconnecting.')
					link.reconnect()
				}, 5000)
				this.#pending = { rev, done }
			})
		} catch (e) {
			if (this.#link === link) this.log('error', e.name === 'TimeoutError' ? 'Selah did not answer in time' : e.message)
		}
	}
}
