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
 * transport bounds a statement's Bind and nothing else: a call is never cut into executions or shares.
 */
export interface Transport {
	readonly messageBytes: number
	readonly frame: BindFrame
}

/** The transport in force over the wire's frame: PostgreSQL's longest message. */
export const inForce = (frame: BindFrame): Transport => ({
	messageBytes: messageMaxBytes,
	frame
})
