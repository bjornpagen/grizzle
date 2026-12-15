/**
 * The surface's one guard (surface.ts surfaced): every function `g` exports, called with any one of its declared
 * parameters missing, is refused where it is called by a typed SurfaceRefusal (GZ0103) naming the function and that
 * parameter, never a TypeError in its body; with every parameter given, the guard calls through. The table is each
 * function's own declaration, so this holds of every function `g` exports, a new one included.
 *
 * Oracle: the specification, surface.ts's JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { SurfaceRefusal, parameterNames, surfaced } from "@bjornpagen/grizzle-schema/surface"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import { argumentsOf } from "#test/support/arguments.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { argumentsOf } from "#test/support/arguments.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { argumentsOf } from "#test/support/arguments.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A class declaration's source: a function that is a class takes no call. */
const classSource = regex("^class[\\s{]", "u")

const guardedSurface = surfaced(g)

/** Every exported function of at least one parameter, with each of its parameters' names. */
const every: ReadonlyArray<readonly [string, number, string]> = Arr.flatMap(
	Rec.toEntries(g),
	([name, value]) =>
		typeof value === "function" &&
		value.length > 0 &&
		!classSource.test(Function.prototype.toString.call(value))
			? Arr.map(
					Arr.take(parameterNames(value), value.length),
					(p, i): readonly [string, number, string] => [name, i, p]
				)
			: []
)

/** At least one: g exports functions. */
const calls = Arr.isReadonlyArrayNonEmpty(every) ? every : assert.fail("g exports no function")

export const everyConstructorRefusesAMissingArgument = property.exhaust(
	finite((source) => source.draw(element(calls))),
	{
		needs: {},
		situations: [],
		check:
			() =>
			([name, missing, parameter]: readonly [string, number, string]) =>
				Effect.sync(() => {
					const f: unknown = Reflect.get(guardedSurface, name)
					assert.ok(typeof f === "function", `g.${name} is guarded`)
					if (typeof f !== "function") {
						return
					}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					const args = Arr.makeBy(f.length, (i) => (i === missing ? undefined : 0))
=======
					const args = argumentsOf(
						Array.from({ length: f.length }, (_, i) => (i === missing ? undefined : 0))
					)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					const args = argumentsOf(
						Array.from({ length: f.length }, (_, i) => (i === missing ? undefined : 0))
					)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					const args = argumentsOf(
						Array.from({ length: f.length }, (_, i) => (i === missing ? undefined : 0))
					)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					let refused: unknown = undefined
					try {
						Reflect.apply(f, undefined, args)
					} catch (e) {
						refused = e
					}
					assert.ok(
						refused instanceof SurfaceRefusal &&
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
							refused.code === "GZ0103" &&
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
							Str.includes(`g.${name} takes`)(refused.message) &&
							Str.includes(`${parameter} is missing`)(refused.message),
						`g.${name} without ${parameter} is refused GZ0103, naming it`
					)
				}),
		oracle: { kind: "specification", name: "surface.ts's JSDoc" },
		box: "every function g exports, each of its parameters missing in turn",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/surface.ts",
				original: "if (args[i] === undefined) {",
				replacement: "if (false) {",
				why: "A missing argument reaches the function's body, which fails on a member it lacks (a TypeError)."
			}
		]
	}
)
