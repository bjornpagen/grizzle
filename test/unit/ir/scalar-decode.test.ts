import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
/**
 * A scalar type's descriptor decodes by its kind, each holding exactly its own fields (ir/scalar-shape.ts
 * scalarTypeShape): a domain's its carrier and its domain alone, a plain type's its carrier's fields and the
 * capabilities its carrier, its roster's order or its arms derive (ir/scalar.ts nativeCapabilities), an arm's check a predicate over
 * its variant's VALUE as a domain's predicate is over its base, and a roster's closed relation by the name it holds,
 * a declared name or one a library derives, of any length. A call's outside form passes one parameter for each
 * argument, and a variant's operation its own number of arguments: one subject for its tag, its digest and a field.
 *
 * Property: each descriptor below decodes as itself where it holds its kind's rule, and is refused where it breaks it,
 * never decoded with a field dropped or a claim taken as stated.
 *
 * Oracle: the specification of each kind's fields (ir/scalar.ts ScalarType, ir/expr.ts ExprSpecOver `call` and
 * `variant`).
 *
 * Inputs, exhaustive: a domain stating a search configuration, a plain type claiming a capability its carrier lacks or
 * lacking one it has, a variant whose arm's check reads another type's VALUE, a closed id of a roster whose derived
 * name passes an identifier's length, a call of an argument no parameter types, and a variant's tag of two subjects.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { admittedFunctionDigest } from "#compiler/core/fingerprint.ts"
import { parseDerivedName } from "#compiler/core/identity.ts"
import { ExprId } from "#compiler/core/ids.ts"
import { decodeScalarType, tableExprShape } from "#compiler/ir/scalar-shape.ts"
import {
	capabilitySet,
	capsOf,
	Roster,
	rosterOf,
	type ScalarType,
	closedIdCapabilities
} from "#compiler/ir/scalar.ts"
import { decodeWith } from "#compiler/ir/shape.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { succeeded } from "#test/support/assert.ts"
import { scalarTypes } from "#test/support/unit/ir/fixture.ts"
import { allocated } from "#test/unit/ir/scalar.fixtures.ts"

type Feature =
	| "a domain stating a search configuration"
	| "a plain type claiming a capability its carrier lacks"
	| "a plain type lacking a capability its carrier has"
	| "an arm's check over another type's VALUE"
	| "a closed id of a long derived roster name"
	| "a call of an argument no parameter types"
	| "a variant's tag of two subjects"

const features = [
	"a domain stating a search configuration",
	"a plain type claiming a capability its carrier lacks",
	"a plain type lacking a capability its carrier has",
	"an arm's check over another type's VALUE",
	"a closed id of a long derived roster name",
	"a call of an argument no parameter types",
	"a variant's tag of two subjects"
] as const satisfies ReadonlyArray<Reached<Feature>>

/** A roster whose closed relation's name a library derives, longer than any identifier PostgreSQL holds. */
const longRoster = (): Roster =>
	Roster.of(succeeded(parseDerivedName(`Library${Str.repeat(30)("Kind")}`)), "ordered", [
		"Automatic",
		"Manual"
	])

/** What decoding `feature`'s descriptor must give: the descriptor itself, or a refusal. */
const descriptorOf = (
	feature: Feature
): { readonly decode: () => { readonly ok: boolean }; readonly live: ScalarType | undefined } => {
	switch (feature) {
		case "a domain stating a search configuration":
			return {
				decode: () => decodeScalarType({ ...scalarTypes.cents, configuration: "simple" }),
				live: undefined
			}
		case "a plain type claiming a capability its carrier lacks":
			return {
				decode: () =>
					decodeScalarType({
						...plainType("bool"),
						caps: capabilitySet([...capsOf(plainType("bool")), "sum"])
					}),
				live: undefined
			}
		case "a plain type lacking a capability its carrier has":
			return {
				decode: () =>
					decodeScalarType({
						...plainType("int4"),
						caps: capabilitySet(Arr.filter(capsOf(plainType("int4")), (c) => c !== "equality"))
					}),
				live: undefined
			}
		case "an arm's check over another type's VALUE": {
			const pick = scalarTypes.pick
			const variant = defined(
				pick.carrier === "variant" ? pick.variant : undefined,
				"Pick is a variant"
			)
			return {
				decode: () =>
					decodeScalarType({
						...pick,
						variant: {
							...variant,
							arms: mapNonEmpty(variant.arms, (arm) => ({
								...arm,
								check: allocated(["e#0", "e#1", "e#2"])
							}))
						}
					}),
				live: undefined
			}
		}
		case "a closed id of a long derived roster name": {
			const roster = longRoster()
			const code: ScalarType = Object.freeze({
				carrier: "code",
				caps: closedIdCapabilities(roster),
				domain: undefined,
				roster,
				only: undefined
			})
			return { decode: () => decodeScalarType(code), live: code }
		}
		case "a call of an argument no parameter types":
			return {
				decode: () =>
					decodeWith(
						tableExprShape,
						{
							id: ExprId("e#0"),
							kind: "call",
							args: [ExprId("e#1")],
							type: plainType("int4"),
							nonNull: "returned",
							volatility: "immutable",
							deps: { params: [], nodes: [] },
							function: {
								name: "f",
								volatility: "immutable",
								definition: admittedFunctionDigest("f's digest")
							},
							params: []
						},
						"a call"
					),
				live: undefined
			}
		case "a variant's tag of two subjects":
			return {
				decode: () =>
					decodeWith(
						tableExprShape,
						{
							id: ExprId("e#0"),
							kind: "variant",
							op: { kind: "tag" },
							args: [ExprId("e#1"), ExprId("e#2")],
							type: plainType("int2"),
							nonNull: "strict",
							volatility: "immutable",
							deps: { params: [], nodes: [] }
						},
						"a variant's tag"
					),
				live: undefined
			}
	}
}

/** Each descriptor decodes as itself where it holds its kind's rule, and is refused where it breaks it. */
export const aScalarTypesDescriptorHoldsExactlyItsKindsFieldsAndItsDerivedCapabilities =
	property.exhaust(
		finite((source) => source.draw(element(features))),
		{
			needs: {},
			situations: features,
			check: (_, c: Case<Feature>) => (feature) =>
				Effect.sync(() => {
					c.note(feature)
					const { decode, live } = descriptorOf(feature)
					const decoded = decode()
					if (live === undefined) {
						assert.ok(!decoded.ok, `${feature}: decoded`)
						return
					}
					assert.deepEqual(succeeded(decodeScalarType(live)), live, `${feature}: decoded as itself`)
					assert.equal(
						rosterOf(succeeded(decodeScalarType(live)))?.closed,
						longRoster().closed,
						`${feature}: its roster's name`
					)
				}),
			oracle: {
				kind: "specification",
				name: "each scalar type kind's fields, its capabilities its carrier's derivation, a call's parameters one per argument, and a variant operation's arity"
			},
			box: "one descriptor of each rule a scalar type's decoder holds beyond its kind's field shapes",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\tsameOrder(stated, derived)\n",
					replacement: "\tstated.length >= 0\n",
					why: "A plain type's capabilities are taken as stated: bool claiming sum, and int4 claiming no equality, decode, and a key or a join reads a capability no carrier has."
				},
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\tS.struct({ carrier: S.literalsShape(carriers), domain: domainShape }),\n",
					replacement:
						"\tS.structStated({ carrier: S.literalsShape(carriers), domain: domainShape }, { configuration: S.literalsShape(textSearchConfigurations) }, {}),\n",
					why: "A domain's descriptor reads a field no domain holds and drops it: Cents stating a search configuration decodes as Cents."
				},
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\t\t\treturn problem ?? { caps, domain: undefined, variant: t.variant }\n",
					replacement: "\t\t\treturn { caps, domain: undefined, variant: t.variant }\n",
					why: "An arm's check is decoded unchecked: Pick's arms checked by a predicate over an int8's VALUE decode, whose CHECK the variant's domain could not state."
				},
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\tclosed: heldNameShape,\n",
					replacement: "\tclosed: declaredNameShape,\n",
					why: "A roster's name is read by the declared-name rule: a closed id over a library's derived roster, whose name passes an identifier's length, is refused on decode."
				},
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\t\t(call) => call.params.length === call.args.length,\n",
					replacement: "\t\t(call) => call.params.length >= 0,\n",
					why: "A call's outside form passes an argument no parameter types: it decodes, and its lowering casts no argument to its parameter's base."
				},
				{
					file: "packages/engine/src/ir/scalar-shape.ts",
					original: "\t\t\ttag: S.struct(common(operand, strict)),\n",
					replacement: "\t\t\ttag: S.struct(common(S.array(exprIdShape), strict)),\n",
					why: "A variant's tag decodes at any number of arguments: a tag of two subjects decodes, and its lowering and evaluation read one of them."
				}
			]
		}
	)
