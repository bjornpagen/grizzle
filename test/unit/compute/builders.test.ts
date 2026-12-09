/**
 * The scalar builders' typing (scalar/compute/builders.ts, scalar/compute/typing.ts) and the boundary where a JavaScript
 * caller's operands meet them.
 *
 * - Typing: every binary builder over every pair of operands, every conditional's two branches and every range function
 *   is typed, or refused as MalformedDescription, exactly as the builders' typing rules say, over the whole box.
 *   Oracle: the typing rules as a checker (nominalOf, hostKindOf, the range's own endpoint).
 * - Wild operands: a literal's type, a cast's target and a literal's value build from a descriptor a builder made and
 *   an int8 bigint, round's and trunc's scale from a JavaScript integer, which each takes, and every other value is
 *   refused as MalformedDescription, an absent scale among them. Oracle: the boundary's specification.
 *
 * Features: each binary builder typed and refused but an equality, which meets every pair of the box's operands, all of
 * one base carrier, bigint; a conditional typed and refused, each range function typed and refused; live and every wild
 * kind at each site.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, oneOf } from "@bjornpagen/testing/gen"
import { drawnFeature, passed } from "@bjornpagen/testing/lsw"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { int8Max, int8Min } from "#compiler/core/integers.ts"
import { sameScalarType, typeLabel } from "#compiler/ir/scalar.ts"
import { computeCore } from "#compiler/scalar/compute/builders.ts"
import { type ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { exactType, sameCarrier } from "#compiler/scalar/compute/types.ts"
import { testPg, testRange, v } from "#test/support/unit/compute/support.ts"
import {
	binary,
	type BinaryOp,
	boundarySituations,
	boundarySpace,
	type BoundaryFeature,
	type BuilderCase,
	type BuilderFeature,
	cents,
	type Endpoint,
	endpointOf,
	firstOf,
	firsts,
	flag,
	hostKindOf,
	int,
	nominalOf,
	operands,
	otherOf,
	others,
	type RangeFn,
	scaleOf,
	operandTerms,
	throws,
	typedAs,
	typeOf,
	wrongEndpointOf
} from "#test/unit/compute/builders.fixtures.ts"

/** scalar builders type and refuse operands by the builders' typing rules. */
export const computeBuildersTypeAndRefuseOperandsByTheBuildersTypingRules = property.exhaust(
	finite(
		oneOf<BuilderCase>([
			(source) => ({
				kind: "binary",
				op: source.draw(element<BinaryOp>(["add", "eq", "least", "greatest"])),
				a: source.draw(element(operands)),
				b: source.draw(element(operands))
			}),
			(source) => ({
				kind: "cond",
				first: source.draw(element(firsts)),
				other: source.draw(element(others))
			}),
			(source) => ({
				kind: "range",
				fn: source.draw(element<RangeFn>(["lower", "upper", "width"])),
				endpoint: source.draw(element<Endpoint>(["cents", "integer", "bigint"])),
				descriptor: source.draw(element(["own", "other"] as const)),
				operand: source.draw(element(["range", "no range"] as const))
			})
		])
	),
	{
		needs: {},
		situations: [
			"binary add typed",
			"binary add refused",
			"binary eq typed",
			"binary least typed",
			"binary least refused",
			"binary greatest typed",
			"binary greatest refused",
			"cond typed",
			"cond refused",
			"range lower typed",
			"range lower refused",
			"range upper typed",
			"range upper refused",
			"range width typed",
			"range width refused"
		] satisfies ReadonlyArray<Reached<BuilderFeature>>,
		check: (_, c: Case<BuilderFeature>) => (sketch: BuilderCase) =>
			Effect.sync(() => {
				switch (sketch.kind) {
					case "binary": {
						const [a, b] = [sketch.a, sketch.b]
						const build = () => binary[sketch.op](operandTerms[a], operandTerms[b])
						const meets =
							sketch.op === "eq"
								? sameCarrier(nominalOf[a].scalar, nominalOf[b].scalar)
								: sameScalarType(nominalOf[a].scalar, nominalOf[b].scalar)
						if (!meets) {
							c.note(`binary ${sketch.op} refused`)
							assert.equal(
								throws(build).reason._tag,
								"MalformedDescription",
								`${sketch.op}(${a}, ${b})`
							)
							return
						}
						c.note(`binary ${sketch.op} typed`)
						const built = build()
						if (built === "predicate") {
							return
						}
						const expected =
							sketch.op === "add" ? exactType("exactInteger", 20) : nominalOf[a].scalar
						assert.ok(
							sameScalarType(built, expected),
							`${sketch.op}(${a}, ${b}) typed ${typeLabel(built)}`
						)
						return
					}
					case "cond": {
						const [firstName, otherName] = [sketch.first, sketch.other]
						const [first, other] = [firstOf[firstName], otherOf[otherName]]
						const build = () => computeCore.cond(flag, first.operand, other.operand)
						const meets =
							first.term !== undefined &&
							(other.meets.kind === "typed"
								? sameScalarType(other.meets.type.scalar, first.term.scalar)
								: other.meets.host === hostKindOf(first.term))
						if (first.term === undefined || !meets) {
							c.note("cond refused")
							assert.equal(
								throws(build).reason._tag,
								"MalformedDescription",
								`cond(${firstName}, ${otherName})`
							)
							return
						}
						c.note("cond typed")
						assert.equal(typedAs(build(), first.term), true, `cond(${firstName}, ${otherName})`)
						return
					}
					case "range": {
						const endpoint = endpointOf[sketch.endpoint]
						const operand = sketch.operand === "range" ? v("s", testRange(endpoint)) : cents
						const descriptor =
							sketch.descriptor === "own" ? endpoint : wrongEndpointOf[sketch.endpoint]
						const build = () => computeCore[sketch.fn](operand, descriptor)
						if (sketch.operand === "no range" || sketch.descriptor === "other") {
							c.note(`range ${sketch.fn} refused`)
							assert.equal(throws(build).reason._tag, "MalformedDescription")
							return
						}
						c.note(`range ${sketch.fn} typed`)
						const built = typeOf(build())
						assert.ok(
							sketch.fn === "width"
								? built.carrier === "exactInteger"
								: sameScalarType(built, endpoint.scalar),
							`${sketch.fn} over a range of ${sketch.endpoint}`
						)
						return
					}
				}
			}),
		oracle: { kind: "specification", name: "the builders' typing rules as a checker" },
		box: "every binary builder over every pair of operands, every conditional's two branches, and every range function over each endpoint, descriptor and operand",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/builders.ts",
				original: "\t\tif (range !== undefined && !compatible(range.endpoint, field.scalar)) {",
				replacement: "\t\tif (range === undefined) {",
				why: "A range function takes any endpoint descriptor, its range's own or not; the typing property fails."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "\t\tif (!meets(against, term.nominal) && !refinedPair(against, term.nominal)) {",
				replacement: "\t\tif (!meets(against, term.nominal)) {",
				why: "An equality of two refinements of one base carrier, Cents and EpochDay, or Cents and a bigint, is refused as any comparison of two types is; the typing property fails."
			},
			{
				file: "packages/engine/src/scalar/literal.ts",
				original:
					'\t\tcase "int8":\n\t\t\treturn typeof value === "bigint" ? Result.ok(value) : Result.err("integerType")',
				replacement:
					'\t\tcase "int8":\n\t\t\treturn typeof value === "number" ? Result.ok(BigInt(value)) : typeof value === "bigint" ? Result.ok(value) : Result.err("integerType")',
				why: "A JavaScript number is read as a bigint literal's value; the typing and wild operands properties fail."
			}
		]
	}
)

/**
 * A JavaScript caller's operands build from a descriptor and an int8 literal, and refuse every wild descriptor and
 * value as malformed.
 *
 * @limitKind derived
 * @owner test/unit/compute/builders.test.ts's boundary property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 250, a quarter of 1000, its suite's before it was a property (test/unit/compute/builders.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (builders.fixtures.ts boundarySpace: the live descriptor, a wild value of the kind, a value at the
 *   site), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts
 *   Turns), so no situation is pending after as many steered cases as there are situations
 */
export const aJavaScriptCallersOperandsBuildFromADescriptorAndAnInt8LiteralAndRefuseEveryWildDescriptorAndValueAsMalformed =
	property.explore(boundarySpace, {
		needs: {},
		budget: { floor: 250, steered: boundarySituations.length },
		situations: boundarySituations satisfies ReadonlyArray<Reached<BoundaryFeature>>,
		check:
			(_, c: Case<BoundaryFeature>) =>
			([d, site]) =>
				Effect.sync(() => {
					c.note(drawnFeature(d))
					c.note(`site ${site}`)
					const x = passed(d)
					const numeric = v("x", testPg.numeric)
					/**
					 * What the site builds, and whether the boundary admits its value: an int8 literal exactly a bigint within
					 * int8's range (the literal boundary admits any bigint, and building the term refuses one outside the
					 * range), which the wild kind bigint-for-number draws both of; a scale exactly a JavaScript integer, which
					 * a wild number may be; and no wild value is a descriptor a builder made.
					 */
					const at = (): { readonly build: () => ScalarTerm; readonly admitted: boolean } => {
						switch (site) {
							case "literal type":
								return { build: () => computeCore.literal(x, 1n), admitted: d.kind === "live" }
							case "cast target":
								return { build: () => computeCore.cast(int, x), admitted: d.kind === "live" }
							case "literal value":
								return {
									build: () => computeCore.literal(testPg.bigint, x),
									admitted: typeof x === "bigint" && x >= int8Min && x <= int8Max
								}
							case "round scale":
								return {
									build: () => computeCore.round(numeric, x),
									admitted: typeof x === "number" && Number.isSafeInteger(x)
								}
							case "trunc scale":
								return {
									build: () => computeCore.trunc(numeric, x),
									admitted: typeof x === "number" && Number.isSafeInteger(x)
								}
						}
					}
					const { build, admitted } = at()
					if (!admitted) {
						assert.equal(throws(build).reason._tag, "MalformedDescription")
					} else if (site === "round scale" || site === "trunc scale") {
						assert.ok(
							scaleOf(build()) === x,
							`${site} builds its rounding at the scale it is passed`
						)
					} else {
						assert.equal(typedAs(build(), testPg.bigint), true)
					}
				}),
		oracle: {
			kind: "specification",
			name: "a descriptor a builder made and an int8 bigint build; every wild value is malformed"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/literal.ts",
				original:
					'\t\tcase "int8":\n\t\t\treturn typeof value === "bigint" ? Result.ok(value) : Result.err("integerType")',
				replacement:
					'\t\tcase "int8":\n\t\t\treturn typeof value === "number" ? Result.ok(BigInt(value)) : typeof value === "bigint" ? Result.ok(value) : Result.err("integerType")',
				why: "A JavaScript number is read as a bigint literal's value; the typing and wild operands properties fail."
			},
			{
				file: "packages/engine/src/scalar/compute/builders.ts",
				original: `\t\tif (typeof scale !== "number" || !Number.isSafeInteger(scale)) {\n\t\t\treturn malformed(call.loc, \`an integer scale for \${fn}\`)\n\t\t}\n\t\treturn call.finishPlain(\n\t\t\t{ kind: "compute", fn, args: [x.real], scale },\n\t\t\t{ kind: "compute", fn, args: [x.ph], scale }\n\t\t)`,
				replacement: `\t\tconst digits = scale ?? 0\n\t\tif (typeof digits !== "number" || !Number.isSafeInteger(digits)) {\n\t\t\treturn malformed(call.loc, \`an integer scale for \${fn}\`)\n\t\t}\n\t\treturn call.finishPlain(\n\t\t\t{ kind: "compute", fn, args: [x.real], scale: digits },\n\t\t\t{ kind: "compute", fn, args: [x.ph], scale: digits }\n\t\t)`,
				why: "An absent scale is read as 0, round(x) and round(x, 0) two spellings of one rounding: the wild undefined at a rounding's scale builds where the boundary refuses it."
			}
		]
	})
