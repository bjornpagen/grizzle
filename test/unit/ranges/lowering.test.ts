/**
 * Range parameters and windows, as the builder records them and the compiler lowers them.
 *
 * - pointIn of two parameters: over every pair of a point's type and a window's endpoint (integer, bigint), the
 *   builder and the compile of the same description both admit it exactly where the two are one type, compatibility
 *   being nominal (scalar/compute/types.ts compatible); the compile refuses any other as MalformedDescription at
 *   pointIn's point. Oracle: the specification, nominal compatibility.
 * - pointIn of a stored point and a range literal: over each field of Stamp read as the point, an int8 and an instant,
 *   the compile admits the int8's and refuses the instant's at pointIn's point as UnsupportedOperation, the rangeEndpoint
 *   capability of the one admission of range endpoints. Oracle: the specification, a range's endpoint types.
 * - Fixed-width ranges: a window or an equated value of Shift's slot, a range of integer fixed at width 15, is bound at
 *   its declared type, int4range, in every statement of both artifacts, and its encoder admits exactly the ranges of
 *   width 15, written as [start, end), refusing every other width at bind (rangeWidth). The widths are drawn from the
 *   column's, its neighbours one unit either side, where the encoder's comparison turns, and 1 to 60. Oracle: the
 *   specification.
 *
 * Features: admitted and refused pairs; the column's width, a width one unit off it, and another width.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { Reached } from "@bjornpagen/testing/features"
import { aimed, constant, element, finite, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { identity } from "#compiler/core/identity.ts"

import { range, int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { pointIn } from "#compiler/query/build/terms.ts"

import { assert } from "@bjornpagen/testing/assert"
import { placeOf, refusalLoc, refused } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"

import { paramText } from "#test/support/wire.ts"
import {
	encoders,
	endpoints,
	equated,
	equatedChecksNeed,
	literalPointInDescription,
	pointInDescription,
	type PointInFeature,
	Slot,
	Ranges,
	stampPoints,
	Stamps,
	window
} from "#test/unit/ranges/lowering.fixtures.ts"

/** Range parameters and windows admits a pointIn of two parameters exactly where the point's type is the window's endpoint, at the builder and at the compile. */
export const rangeParametersAndWindowsAdmitsAPointInOfTwoParametersExactlyWhereThePointsTypeIsTheWindowsEndpointAtTheBuilderAndAtTheCompile =
	property.exhaust(
		finite((source) => [source.draw(element(endpoints)), source.draw(element(endpoints))] as const),
		{
			needs: {},
			situations: ["admitted", "refused"] satisfies ReadonlyArray<Reached<PointInFeature>>,
			check:
				(_, c: Case<PointInFeature>) =>
				([pointType, endpoint]) =>
					Effect.sync(() => {
						const admits = pointType === endpoint
						const built = catchCompileError(() =>
							query(Ranges).rule((r) => {
								const { id } = v(Slot, "slot")
								const point = pointType === "int4" ? r.param("point", int4) : r.param("point", int8)
								const window =
									endpoint === "int4"
										? r.param("window", range(int4))
										: r.param("window", range(int8))
								return r.match(Slot, { id }).where(pointIn(point, window)).find({ id })
							})
						)
						assert.equal(
							built.ok,
							admits,
							`the builder over a ${pointType} point and a ${endpoint} window`
						)
						if (!built.ok) {
							assert.equal(built.error.reason._tag, "MalformedDescription")
						}
						const compiled = compileTemplate(pointInDescription(pointType, endpoint), Ranges, {
							...testCompile,
							installation: identity.schema(parsedSchemaName("ranges"))
						})
						c.note(admits ? "admitted" : "refused")
						if (admits) {
							assert.ok(compiled.ok, "a point meets a window of its own endpoint type")
							return
						}
						const failure = refused(compiled, "MalformedDescription")
						assert.deepEqual(
							Arr.takeRight(placeOf(refusalLoc(failure)).path, 2),
							["pointIn", "point"],
							"the refusal names pointIn's point"
						)
					}),
			oracle: {
				kind: "specification",
				name: "nominal compatibility: a point meets a window exactly at the window's endpoint type"
			},
			box: "every pair of a point parameter's type and a window parameter's endpoint, of integer and bigint",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/check/checker.ts",
					original:
						'\t\t\t\t\tconst point = operand(desc.point, range.range.endpoint, childLoc(loc, "pointIn", "point"))',
					replacement: "\t\t\t\t\tconst point = unwrap(lower(desc.point)).expr",
					why: "The compile of pointIn over a range term admits a point of any type, its window's endpoint type unchecked (check/checker.ts); the pointIn property fails."
				}
			]
		}
	)

/**
 * Range parameters and windows admits a pointIn of a stored point and a range literal exactly where the point is a
 * range endpoint, and refuses an instant's at the point as the rangeEndpoint capability, its one admission
 * (scalar/registry.ts rangeType).
 */
export const rangeParametersAndWindowsAdmitsAPointInOfAStoredPointAndARangeLiteralExactlyWhereThePointIsARangeEndpointAndRefusesAnInstant =
	property.exhaust(
		finite((source) => source.draw(element(stampPoints))),
		{
			needs: {},
			situations: ["admitted", "refused"] satisfies ReadonlyArray<Reached<PointInFeature>>,
			check: (_, c: Case<PointInFeature>) => (point) =>
				Effect.sync(() => {
					const compiled = compileTemplate(literalPointInDescription(point), Stamps, {
						...testCompile,
						installation: identity.schema(parsedSchemaName("stamps"))
					})
					c.note(point === "n" ? "admitted" : "refused")
					if (point === "n") {
						assert.ok(compiled.ok, "an int8 point meets a range literal over int8")
						return
					}
					const failure = refused(compiled, "UnsupportedOperation")
					assert.deepEqual(
						Arr.takeRight(placeOf(refusalLoc(failure)).path, 2),
						["pointIn", "point"],
						"the refusal names pointIn's point"
					)
				}),
			oracle: {
				kind: "specification",
				name: "a range's endpoints are int4, int8, date and domains over them, an instant never"
			},
			box: "each field of Stamp read as the point of a pointIn opposite a range literal: an int8 and an instant",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/scalar/registry.ts",
					original: "\tif (!isRangeEndpointType(endpoint) || isInstantType(endpoint)) {",
					replacement: "\tif (!isRangeEndpointType(endpoint)) {",
					why: "The one admission of range endpoints admits an instant (scalar/registry.ts rangeType), so pointIn reads an instant against a range literal of instants no caller may state; the property fails."
				}
			]
		}
	)

/** A window from a drawn start, of a width `width` draws. */
const windowOf =
	(width: Gen<number>): Gen<{ readonly start: number; readonly width: number }> =>
	(source) => ({ start: source.draw(int(-1000, 1000)), width: source.draw(width) })

/** Windows of any width, aimed at each situation: 15, 14 or 16, and a width two or more off 15. */
const widthSpace = aimed(windowOf(oneOf([constant(15), int(14, 16), int(1, 60)])), {
	"the column's width": windowOf(constant(15)),
	"a width one unit off it": windowOf(element([14, 16])),
	"another width": windowOf(oneOf([int(1, 13), int(17, 60)]))
})

/**
 * Range parameters and windows binds a window or an equated value of a fixed-width range at its declared width, and
 * refuses another width at bind.
 *
 * Budget: its rotating stream runs 100 cases, what its suite stated before it became a property
 * (test/unit/ranges/lowering.test.ts:187 at 8cad5bce); its space is aimed at each of its situations (widthSpace), so
 * its steered phase is one case per situation, derived.
 */
export const rangeParametersAndWindowsBindsAWindowOrAnEquatedValueOfAFixedWidthRangeAtItsDeclaredWidthAndRefusesAnotherWidthAtBind =
	property.explore(widthSpace, {
		needs: { equatedChecksNeed },
		budget: { floor: 25 },
		check:
			(
				{ equatedChecksNeed },
				c: Case<"the column's width" | "a width one unit off it" | "another width">
			) =>
			({ start, width }) =>
				Effect.gen(function* () {
					yield* equatedChecksNeed
					return yield* Effect.sync(() => {
						c.note(
							width === 15
								? "the column's width"
								: Math.abs(width - 15) === 1
									? "a width one unit off it"
									: "another width"
						)
						/** Each statement's encoder of the parameter, of its declared type: the column's fixed-width range. */
						const declared = [...encoders(window), ...encoders(equated)]
						for (const encode of declared) {
							const encoded = encode({ start, end: start + width })
							if (width === 15) {
								assert.deepEqual(encoded, Result.ok(paramText(`[${start},${start + width})`)))
							} else {
								refused(encoded, "rangeWidth")
							}
						}
					})
				}),
		oracle: {
			kind: "specification",
			name: "a fixed-width range parameter binds exactly the ranges of its width, as [start, end)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/range.ts",
				original:
					'\treturn units(range.value.end) - units(range.value.start) === width\n\t\t? range\n\t\t: Result.err("rangeWidth")',
				replacement:
					'\treturn [width, width + 1n].includes(units(range.value.end) - units(range.value.start))\n\t\t? range\n\t\t: Result.err("rangeWidth")',
				why: "A fixed width admitting one more unit at bind (scalar/values/range.ts); the fixed-width binding property fails."
			}
		]
	})
