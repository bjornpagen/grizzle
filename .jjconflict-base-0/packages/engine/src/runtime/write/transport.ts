import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { arrayBytes, arrayHeld } from "#compiler/codec/binary.ts"
import {
	type BoundParam,
	flightMaxBytes,
	maxArrayElements,
	maxArrayHeldBytes,
	messageMaxBytes
} from "#compiler/core/wire.ts"
import type { InputTransport } from "#compiler/sql/ast.ts"

/**
 * The bytes of a Bind message beside its parameters' texts, as the wire writes it: `statement`, its own fields and its
 * statement's name; `parameter`, the fields each parameter adds.
 */
export interface BindFrame {
	readonly statement: number
	readonly parameter: number
}

/** The token only this module holds, without which Transport's constructor refuses (Transport). */
const minted: unique symbol = Symbol("Transport")

/**
 * The bounds a call's Bind arrays are held to (`transportOf`): a Bind message of at most `messageBytes` bytes, as its
 * length word counts it, around `frame`; an array of at most `elements` elements, as array_recv reads one, held in at
 * most `heldBytes` bytes once received; and a flight of at most `flightBytes` bytes of Bind messages, as one write of
 * them carries them. Every statement of a call is executed once, over every fact of the call, so a call is never cut
 * into executions or shares: a call past a bound sends its inputs by their stages instead. Minted only by `inForce`,
 * the bounds PostgreSQL and the wire hold, and `narrowed`, which can only tighten them, so no transport is ever looser
 * than its server's: its constructor refuses every caller but this module's own, which alone holds `minted`, so neither
 * `t.constructor` nor a subclass makes one; its bounds are private fields no spread, literal or Proxy carries, which
 * `narrowed` and `transportOf` read directly, so a value that is no Transport fails there, and each is frozen.
 */
class Transport {
	readonly #messageBytes: number
	readonly #elements: number
	readonly #heldBytes: number
	readonly #flightBytes: number
	readonly #frame: BindFrame

	private constructor(token: typeof minted, bounds: TransportBounds, frame: BindFrame) {
		if (token !== minted) {
			defect("a Transport is made by inForce and narrowed alone")
		}
		this.#messageBytes = bounds.messageBytes
		this.#elements = bounds.elements
		this.#heldBytes = bounds.heldBytes
		this.#flightBytes = bounds.flightBytes
		this.#frame = Object.freeze({ statement: frame.statement, parameter: frame.parameter })
		Object.freeze(this)
	}

	get messageBytes(): number {
		return this.#messageBytes
	}

	get frame(): BindFrame {
		return this.#frame
	}

	/** inForce (see the module's). */
	static inForce(frame: BindFrame): Transport {
		return new Transport(
			minted,
			{
				messageBytes: messageMaxBytes,
				elements: maxArrayElements,
				heldBytes: maxArrayHeldBytes,
				flightBytes: flightMaxBytes
			},
			frame
		)
	}

	/** narrowed (see the module's), reading `transport`'s private bounds. */
	static narrowed(transport: Transport, bounds: TransportBounds): Transport {
		return new Transport(
			minted,
			{
				messageBytes: tighter(bounds.messageBytes, transport.#messageBytes),
				elements: tighter(bounds.elements, transport.#elements),
				heldBytes: tighter(bounds.heldBytes, transport.#heldBytes),
				flightBytes: tighter(bounds.flightBytes, transport.#flightBytes)
			},
			transport.#frame
		)
	}

	/** transportOf (see the module's), reading `transport`'s private bounds. */
	static transportOf(
		statements: ReadonlyArray<ReadonlyArray<BoundParam>>,
		transport: Transport
	): InputTransport {
		const fits = (param: BoundParam): boolean =>
			typeof param === "string" ||
			(param.measure.count <= transport.#elements &&
				arrayHeld(param.measure) <= transport.#heldBytes)
		let flight = 0
		for (const params of statements) {
			let message = transport.#frame.statement
			for (const param of params) {
				if (!fits(param)) {
					return "staged"
				}
				message += transport.#frame.parameter + paramBytes(param)
			}
			if (message > transport.#messageBytes) {
				return "staged"
			}
			flight += message
		}
		return flight > transport.#flightBytes ? "staged" : "bound"
	}
}

/** The type alone leaves this module: only `inForce` and `narrowed` construct a Transport. */
export type { Transport }

/** A transport's bounds, which `narrowed` tightens each of. */
export interface TransportBounds {
	readonly messageBytes: number
	readonly elements: number
	readonly heldBytes: number
	readonly flightBytes: number
}

/**
 * The transport in force over the wire's frame: PostgreSQL's longest message, its most array elements and largest
 * allocation (core/wire.ts), and the most bytes one write of a flight carries.
 */
export const inForce = (frame: BindFrame): Transport => Transport.inForce(frame)

/** `bound` where it is strictly smaller than `own`, `own` otherwise: a bound no number compares under, NaN, never loosens. */
const tighter = (bound: number, own: number): number => (bound < own ? bound : own)

/**
 * `transport` with each of its bounds made `bounds`' where that one is strictly smaller, its own otherwise, its frame
 * its own: a transport no looser than the one it narrows, which a test runs a call under to reach a bound a real call
 * reaches only at scale.
 */
export const narrowed = (transport: Transport, bounds: TransportBounds): Transport =>
	Transport.narrowed(transport, bounds)

/** A placeholder's bytes in a Bind message: a text's UTF-8, an array's header and elements. */
const paramBytes = (param: BoundParam): number =>
	typeof param === "string" ? utf8Length(param) : arrayBytes(param.measure)

/**
 * How a call delivers its relation inputs, from the values its statements' Bind forms would bind, each statement's
 * placeholders, measured and none written (core/wire.ts BoundParam): by their Bind arrays where every statement's Bind
 * message, around `transport`'s frame, and every array in it fit `transport`'s bounds, and the flight of them fits one
 * write; else by their stages, every input of the call, so the call is never refused for its size on the way to
 * PostgreSQL but where a stage numbers fewer rows than an input holds (codec/binary.ts copyRows). One call takes one
 * transport.
 */
export const transportOf = (
	statements: ReadonlyArray<ReadonlyArray<BoundParam>>,
	transport: Transport
): InputTransport => Transport.transportOf(statements, transport)
