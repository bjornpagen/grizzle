import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Result } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { queryInput } from "#compiler/program/input.ts"
import { refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import { checkOptions } from "#test/support/policy.ts"
import {
	type Arm,
	armsSpace,
	checked,
	expectedOf,
	type Feature,
	featuresOf,
	headLiteralSituations,
	tokenOf,
	unionOf
} from "#test/unit/check/head-literals.fixtures.ts"

/**
 * Head literal typing types a head literal by the field it writes, its union's term-typed arms or its value, and a
 * handle by its roster.
 *
 * @limitKind derived
 * @owner test/unit/check/head-literals.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of 400, its suite's count before it was a property
 *   (test/unit/check/head-literals.test.ts at 4ca3036a); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (head-literals.fixtures.ts armsSpace, a union built for each fixed
 *   situation, and plain literals of one JavaScript default for each default), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const headLiteralTypingTypesAHeadLiteralByTheFieldItWritesItsUnionsTermTypedArmsOrItsValueAndAHandleByItsRoster =
	property.explore(armsSpace, {
		needs: {},
		budget: { floor: 100, steered: headLiteralSituations.length },
		situations: headLiteralSituations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawnArms) =>
			Effect.sync(() => {
				const [first, ...rest] = drawnArms
				const arms: Arr.NonEmptyReadonlyArray<Arm> = [defined(first, "a drawn arm"), ...rest]
				const expected = expectedOf(arms)
				c.noteAll(featuresOf(arms, expected))
				if (Result.isFailure(Result.try(() => unionOf(arms)))) {
					assert.equal(
						expected.kind,
						"refused",
						"the builder refuses only a union the rule refuses: one whose arms deliver c at carriers no rule combines, refused as its rules are added (schema/record.ts carrierUnion); the checker refuses any other"
					)
					throwsRefused(() => unionOf(arms), "MalformedDescription", "the union's arms' carriers")
					return
				}
				const input = succeeded(
					queryInput(unionOf(arms)),
					"the builder admits every union whose arms' carriers it combines"
				)
				const result = checkQuery(checked, input.desc, checkOptions("head literals"))
				if (expected.kind === "refused") {
					refused(result, "MalformedDescription", "the union the rule refuses is refused")
					return
				}
				const dag = succeeded(result, "the union the rule types is checked").dag
				const root = dag.root
				Option.match(
					Arr.findFirst(root.heading, (col) => col.name === "c"),
					{
						onNone: () => assert.fail("the checked root delivers the head field c"),
						onSome: (column) => {
							assert.equal(
								tokenOf(column.type),
								expected.type,
								"c takes the type the rule gives it"
							)
						}
					}
				)
			}),
		oracle: {
			kind: "specification",
			name: "the head literal rule over a universe of types this file states"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/literal.ts",
				original: 'return plainType("int4")',
				replacement: 'return plainType("int8")',
				why: "A plain safe integer defaults to bigint (scalar/compute/literal.ts bareLiteralType); the property fails."
			}
		]
	})
