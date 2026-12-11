/** What the property of indexed-in-place.test.ts reads: its schemas, its box, and each case's install. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect, Result } from "effect"
import { installWrites } from "#bench/write/support/writes.ts"
import { type CompileError, isCompileError } from "#compiler/core/errors.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { key, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"

/**
 * The relation a case installs, Clock, read by a program at its field a, so an index of its table reads a:
 * - `wide`: Clock(k, a, b), mutable, a and b its payload: a put updates a in place beside b, which no index reads;
 * - `narrow`: Clock(k, a), mutable, a its only payload: no field beside it;
 * - `closed`: Clock(k, a, b), insert-only: no write updates it in place;
 * - `keyed`: Clock(k, a, b), mutable, a also its candidate key (key(on(Clock, "a"))): a row whose a differs is
 *   re-placed, never updated in place, so no index reads a field updated in place.
 */
export type Shape = "wide" | "narrow" | "closed" | "keyed"

export const shapeGen: Gen<Shape> = element(["wide", "narrow", "closed", "keyed"] as const)

export type IndexedFeature = `a ${Shape} relation`

const Wide = relation("Clock", { k: int8, a: int8, b: int8 }, ["k"])
const Narrow = relation("Clock", { k: int8, a: int8 }, ["k"])

const wideOf = (name: string, shape: Exclude<Shape, "narrow">) => {
	switch (shape) {
		case "wide":
			return schema(name, [Wide], [unit("K", { k: int8 }), mutable(Wide)])
		case "closed":
			return schema(name, [Wide], [unit("K", { k: int8 })])
		case "keyed":
			return schema(name, [Wide], [unit("K", { k: int8 }), mutable(Wide), key(on(Wide, "a"))])
	}
}

const narrowOf = (name: string) => schema(name, [Narrow], [unit("K", { k: int8 }), mutable(Narrow)])

/** The IndexedInPlace refusal an install refused with, `other` for any other failure, `installed` where it installs. */
export type Installed =
	| Extract<CompileError["reason"], { readonly _tag: "IndexedInPlace" }>
	| { readonly _tag: "other"; readonly error: string }
	| { readonly _tag: "installed" }

const outcomeOf = <A, E>(outcome: Result.Result<A, E>): Installed => {
	if (Result.isSuccess(outcome)) {
		return { _tag: "installed" }
	}
	const error = outcome.failure
	return isCompileError(error) && error.reason._tag === "IndexedInPlace"
		? error.reason
		: { _tag: "other", error: String(error) }
}

/** A case's install, with a program reading Clock's keys at a parameter's a, and a role that writes Clock. */
export const installed = (shape: Shape) =>
	Effect.scoped(
		Effect.gen(function* () {
			const name = `Indexed${shape}`
			if (shape === "narrow") {
				const S = narrowOf(name)
				const byA = query(S).rule((r) => {
					const { k, a } = v(Narrow, "row")
					return r
						.match(Narrow, { k, a })
						.where(Logic.eq(a, param("a", int8)))
						.find({ k })
				})
				const outcome = yield* Effect.result(
					installWrites(S, `indexed${shape}`, {
						programs: { byA },
						writes: { Clock: "write" },
						logins: () => []
					})
				)
				return outcomeOf(outcome)
			}
			const S = wideOf(name, shape)
			const byA = query(S).rule((r) => {
				const { k, a, b } = v(Wide, "row")
				return r
					.match(Wide, { k, a, b })
					.where(Logic.eq(a, param("a", int8)))
					.find({ k, b })
			})
			const outcome = yield* Effect.result(
				installWrites(S, `indexed${shape}`, {
					programs: { byA },
					writes: { Clock: shape === "closed" ? "insert" : "write" },
					logins: () => []
				})
			)
			return outcomeOf(outcome)
		})
	)
