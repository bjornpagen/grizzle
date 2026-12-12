import { messageMaxBytes } from "#compiler/core/wire.ts"

/**
 * The bytes of a Bind message beside its parameters' texts, as the wire writes it: `statement`, its own fields and its
 * statement's name; `parameter`, the fields each parameter adds.
 */
export interface BindFrame {
	readonly statement: number
	readonly parameter: number
}

/**
 * What one statement carries, one array per column: a Bind message of at most `messageBytes` bytes, as its length
 * word counts it, around `frame`. Every statement of a call is executed once, over every fact of the call, so a
 * transport bounds a statement's Bind and nothing else: a call is never cut into executions or shares. Minted only by
 * `inForce`, the bounds PostgreSQL holds, and `narrowed`, which can only tighten them, so no transport is ever looser
 * than its server's: the class is this module's alone and holds its bounds in private fields no spread or literal
 * carries, so `{ ...transport, messageBytes }` is no Transport; each is frozen.
 */
class Transport {
	readonly #messageBytes: number
	readonly #frame: BindFrame

	constructor(messageBytes: number, frame: BindFrame) {
		this.#messageBytes = messageBytes
		this.#frame = frame
		Object.freeze(this)
	}

	get messageBytes(): number {
		return this.#messageBytes
	}

	get frame(): BindFrame {
		return this.#frame
	}
}

/** The type alone leaves this module: only `inForce` and `narrowed` construct a Transport. */
export type { Transport }

/** The transport in force over the wire's frame: PostgreSQL's longest message. */
export const inForce = (frame: BindFrame): Transport => new Transport(messageMaxBytes, frame)

/**
 * `transport` with each of its bounds made `bounds`' where that one is strictly smaller, its own otherwise (a bound no
 * number compares under, NaN, among them), its frame its own: a transport no looser than the one it narrows, which a
 * test runs a call under to reach a bound a real call reaches only at scale.
 */
export const narrowed = (
	transport: Transport,
	bounds: Pick<Transport, "messageBytes">
): Transport =>
	new Transport(
		bounds.messageBytes < transport.messageBytes ? bounds.messageBytes : transport.messageBytes,
		transport.frame
	)
