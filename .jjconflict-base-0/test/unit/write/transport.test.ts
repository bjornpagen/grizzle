/**
 * A call's transport is held to bounds no looser than its server's (runtime/write/transport.ts): a Transport is made only
 * by `inForce` and `narrowed`, so no code outside the module holds one looser than PostgreSQL's, whatever it reaches
 * through an instance. Two forgeries a caller can write without a cast: the class's constructor, reached as
 * `t.constructor`, called with any bounds; and a Proxy of a transport whose getters answer any bound, given to
 * `narrowed`, or measured against by `transportOf`.
 *
 * Box: the transport in force at a frame of 0, each forgery in turn.
 *
 * Oracle: the specification: each forgery is refused, the constructor's as a broken invariant and a Proxy's at its
 * private fields' read, so no Transport looser than `inForce`'s exists.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { inForce, narrowed, transportOf } from "#compiler/runtime/write/transport.ts"

type Forgery =
	| "the constructor reached through an instance"
	| "a Proxy of a transport narrowed"
	| "a Proxy of a transport measured against"

const forgeries = [
	"the constructor reached through an instance",
	"a Proxy of a transport narrowed",
	"a Proxy of a transport measured against"
] as const satisfies ReadonlyArray<Forgery>

/** Bounds past every one PostgreSQL holds. */
const loose = Object.freeze({
	messageBytes: Number.MAX_SAFE_INTEGER,
	elements: Number.MAX_SAFE_INTEGER,
	heldBytes: Number.MAX_SAFE_INTEGER,
	flightBytes: Number.MAX_SAFE_INTEGER
})

/** A Proxy of `t` whose every bound reads as past PostgreSQL's. */
const spoofedOf = (t: ReturnType<typeof inForce>): ReturnType<typeof inForce> =>
	new Proxy(t, {
		get: (target, prop) => (prop === "frame" ? target.frame : Number.MAX_SAFE_INTEGER)
	})

/** The forgery `kind` of the transport in force, attempted: whether it made something or was refused by a throw. */
const attempt = (kind: Forgery): "made" | "refused" => {
	const t = inForce({ statement: 0, parameter: 0 })
	try {
		switch (kind) {
			case "the constructor reached through an instance":
				Reflect.construct(t.constructor, [loose, t.frame])
				return "made"
			case "a Proxy of a transport narrowed":
				narrowed(spoofedOf(t), loose)
				return "made"
			case "a Proxy of a transport measured against":
				transportOf([], spoofedOf(t))
				return "made"
		}
	} catch {
		return "refused"
	}
}

/** No code outside the transport module makes a Transport, by its constructor or by a Proxy of one. */
export const noTransportIsMadeButByInForceAndNarrowed = property.exhaust(
	finite((source) => source.draw(element(forgeries))),
	{
		needs: {},
		situations: forgeries,
		check: (_, c: Case<Forgery>) => (kind) =>
			Effect.sync(() => {
				assert.equal(attempt(kind), "refused", `${kind}: refused, no Transport made`)
				c.note(kind)
			}),
		oracle: { kind: "specification", name: "a Transport is made by inForce and narrowed alone" },
		box: "the transport in force at a frame of 0; its constructor reached through it, and a Proxy of it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/transport.ts",
				original: "\t\tif (token !== minted) {",
				replacement: "\t\tif (false) {",
				why: "The constructor reached through an instance makes a Transport of any bounds."
			},
			{
				file: "packages/engine/src/runtime/write/transport.ts",
				original:
					"\t\t\t\tmessageBytes: tighter(bounds.messageBytes, transport.#messageBytes),\n\t\t\t\telements: tighter(bounds.elements, transport.#elements),\n\t\t\t\theldBytes: tighter(bounds.heldBytes, transport.#heldBytes),\n\t\t\t\tflightBytes: tighter(bounds.flightBytes, transport.#flightBytes)\n\t\t\t},\n\t\t\ttransport.#frame",
				replacement:
					"\t\t\t\tmessageBytes: tighter(bounds.messageBytes, transport.messageBytes),\n\t\t\t\telements: tighter(bounds.elements, transport.elements),\n\t\t\t\theldBytes: tighter(bounds.heldBytes, transport.heldBytes),\n\t\t\t\tflightBytes: tighter(bounds.flightBytes, transport.flightBytes)\n\t\t\t},\n\t\t\ttransport.frame",
				why: "narrowed reads a Proxy's getter, so it makes a Transport as loose as the Proxy answers."
			}
		]
	}
)
