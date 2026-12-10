/**
 * Dependent-sum keys on closed relations, from the declaration to the planned constants (schema/relation.ts slotField,
 * schema/own.ts, physical/ddl/constants.ts plannedKey, ir/cells.ts KeySpace):
 *
 * - **The planned string is the dependent sum:** over every count relation of four owners, each counting 0 to 2 slots
 *   or holding no row, and each of three slotted shapes (two slots, one slot, a closed id before a slot), the slotted
 *   relation's pack holds exactly Σ over owners of its block, each row at the position the dependent sum's enumeration
 *   gives its key, and its owner functions hold each owner's base and count. The rows held are a sparse half of the
 *   points that no exchange of a block's coordinates maps to itself (heldPoints), so a block enumerated in another order
 *   of its coordinates moves some row. Oracle: that enumeration, written out from the count relation's rows and the
 *   installation's codes, sharing nothing with the planner's index.
 * - **A fault planted in a valid declaration is refused where it is planted:** a drawn declaration of the box above
 *   compiles, and the same declaration with one fault planted is refused as MalformedDescription at the relation and
 *   field the fault breaks, by the builder that takes it or by the compiler: a row whose slot is past its owner's
 *   count (at that row's slot), a count past the slot roster's codes (at the count relation's row that states it), a count that is not natural, an owner key that does not pair with the
 *   key's first fields, a slot inside the owner prefix, two owner prefixes, a slot in the payload or in an ordinary
 *   relation, a fin over an ordinary relation, a family over a closed relation's fin, a count relation outside the
 *   schema, and a slot over another count relation of its name. Oracle: the planted fault, each with the site its rule names.
 * - **A payload code a bigint:** a payload space of n codes is refused exactly when n is past 2^63, whose greatest code,
 *   n - 1, is bigint's greatest value (payloadCodesBound), the refusal naming the constant, the bound and n; and a
 *   declared relation over five drawn payload rosters is planned exactly when the product of their sizes is within it.
 *
 * - **A key's cells a bigint index:** a slotted relation whose key, an owner counting n slots of a 16-code roster and
 *   three or four closed ids of a 32,767-code roster after them, holds n * 32,767^k cells (a product of its fields'
 *   codes past the bound at one slot and four ids, which a dependent sum is not), and one keyed by four or five such
 *   closed ids alone 32,767^k; each is planned exactly when its cells are within 2^63 - 1 (constantMaxCells),
 *   and refused past it as its own cells (constantCells), naming the relation, never as a dependent key's block bases'
 *   payload codes, which count one more.
 *
 * Features: each count an owner holds and each slotted shape; each planted fault; a payload within the bound planned
 * and one past it refused; each key shape within the cells bound planned and past it refused.
 */

import { assert, assertVariant, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import {
	constantMaxCells,
	payloadCodesBound,
	payloadMaxCodes
} from "#compiler/physical/ddl/constants.ts"
import { closedId, natural, slot } from "#compiler/public/fields.ts"
import { closed, schema, slots } from "#compiler/public/schema.ts"
import { closedRelation } from "#compiler/schema/relation.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { refusalLoc, refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import {
	type Bounded,
	codesGen,
	compiled,
	declarations,
	type Declared,
	faultedGen,
	type FaultKind,
	faultKinds,
	faultTags,
	greatest,
	type Planned,
	planned,
	plant,
	rosterOf,
	schemaOf,
	sizesGen
} from "#test/support/unit/physical/fin.fixtures.ts"

/** A slotted closed relation's planned constants packs exactly the dependent sum, each row at its key's position. */
export const aSlottedClosedRelationsPlannedConstantsPacksExactlyTheDependentSumEachRowAtItsKeysPosition =
	property.exhaust(finite(declarations), {
		needs: {},
		situations: [
			"an owner with no row",
			"an owner counting no slot",
			"every owner counting slots",
			"an empty space",
			"a closed id before a slot",
			"two slots"
		] satisfies ReadonlyArray<Reached<Planned>>,
		check: (_, c: Case<Planned>) => (value) => planned(value, c),
		oracle: {
			kind: "second-implementation",
			name: "the dependent sum enumerated owner by owner from the count relation's rows"
		},
		box: "every count relation of 4 owners, each holding no row or counting 0 to 2 slots, under 3 slotted shapes",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/cells.ts",
				original:
					"\t\tblockRadices(space.block, space.counts, owner),\n\t\tdigits.slice(space.owner.length)",
				replacement:
					"\t\tblockRadices(space.block, space.counts, owner).toReversed(),\n\t\tdigits.slice(space.owner.length).toReversed()",
				why: "A block's codes are read least significant first."
			}
		]
	})

/** A fault planted in a valid slotted declaration admits a valid declaration and refuses it with any one fault planted, at the site the fault breaks. Its budget is its suite's before it was a property (test/unit/physical/fin.test.ts at 4ca3036a): 200 runs and 400 steered cases. */
export const aFaultPlantedInAValidSlottedDeclarationAdmitsAValidDeclarationAndRefusesItWithAnyOneFaultPlantedAtTheSiteTheFaultBreaks =
	property.explore(faultedGen, {
		needs: {},
		budget: { floor: 50, steered: 400 },
		situations: faultKinds satisfies ReadonlyArray<Reached<FaultKind>>,
		check: (_, k: Case<FaultKind>) => (c) =>
			Effect.sync(() => {
				succeeded(compiled(schemaOf(c.declaration)), "the declaration without its fault")
				const planted = plant(c)
				const tag = faultTags[c.fault.kind]
				const refusal =
					planted.stage === "builder"
						? throwsRefused(planted.attempt, tag, c.fault.kind)
						: refused(planted.attempt(), tag, c.fault.kind)
				const at = refusalLoc(refusal, c.fault.kind)
				assert.deepEqual({ path: at.path, label: at.label }, planted.at, c.fault.kind)
				k.note(c.fault.kind)
			}),
		oracle: {
			kind: "specification",
			name: "the planted fault: its rule's reason at the relation and slot the rule names"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/constants.ts",
				original: "\t\t\tat(slot.field),",
				replacement: '\t\t\tSourceLoc("closed relation", []),',
				why: "A row whose slot is past its owner's count is refused at no row of the relation."
			},
			{
				file: "packages/engine/src/physical/ddl/constants.ts",
				original: "\t\t\t\t\tover.loc,",
				replacement: '\t\t\t\t\tSourceLoc("closed relation", []),',
				why: "A count past its slot's roster's codes is refused at no row of its count relation."
			},
			{
				file: "packages/text/src/base/tuple-map.ts",
				original:
					'if (\n\t\t\tx !== y &&\n\t\t\t!(typeof x === "number" && typeof y === "number" && Number.isNaN(x) && Number.isNaN(y))\n\t\t) {\n\t\t\treturn false\n\t\t}',
				replacement: "{}",
				why: 'Operator mutant fe4ffa61b6 at packages/text/src/base/tuple-map.ts:39 in sameFrom: `if (    x !== y &&    !(typeof x === "number" && typeof y === "number" && Number.isNaN(x) && Number.isNaN(y))   ) {    return false   }` becomes `{}`; the property fails (the census, lane TESTPOLICY2).'
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original:
					"\t\t\t\townerDeclared !== undefined &&\n\t\t\t\t!sameContent(ownerDeclared, owner)\n",
				replacement: "\t\t\t\townerDeclared !== undefined &&\n\t\t\t\tfalse\n",
				why: "A slot over another closed relation of its count relation's name is admitted, its rows proved against that relation's counts and read against the schema's."
			}
		]
	})

/** A bigint payload code refuses a payload space exactly when its greatest code is past bigint's greatest value, naming the constant, the bound and the codes. Its budget is its suite's before it was a property (test/unit/physical/fin.test.ts at 4ca3036a): 200 runs and 100 steered cases. */
export const aBigintPayloadCodeRefusesAPayloadSpaceExactlyWhenItsGreatestCodeIsPastBigintsGreatestValueNamingTheConstantTheBoundAndTheCodes =
	property.explore(codesGen, {
		needs: {},
		budget: { floor: 50, steered: 100 },
		situations: [
			"at the bound",
			"one past the bound",
			"within the bound",
			"past the bound"
		] satisfies ReadonlyArray<Reached<Bounded>>,
		check: (_, k: Case<Bounded>) => (codes) =>
			Effect.sync(() => {
				assert.equal(payloadMaxCodes, greatest)
				const refusal = payloadCodesBound(codes, "the constant")
				if (codes <= greatest) {
					assert.equal(refusal, undefined, `${codes} codes fit a bigint payload code`)
					k.note(codes === greatest ? "at the bound" : "within the bound")
					return
				}
				const reason = defined(refusal, `${codes} codes are past an integer's`).reason
				assertVariant(reason, "_tag", "ResourceBound")
				assert.deepEqual(reason.bound, {
					kind: "payloadCodes",
					constant: "the constant",
					limit: payloadMaxCodes,
					needed: codes
				})
				k.note(codes === greatest + 1n ? "one past the bound" : "past the bound")
			}),
		oracle: {
			kind: "specification",
			name: "a payload code is a bigint: at most 2^63 codes, the greatest 2^63 - 1"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/constants.ts",
				original: "\tcodes > payloadMaxCodes",
				replacement: "\tcodes >= payloadMaxCodes",
				why: "A payload space of exactly 2^63 codes is refused, whose greatest code is bigint's greatest value."
			}
		]
	})

/** A bigint payload code plans a declared relation exactly when the product of its payload rosters' sizes is within the bound. Its budget is its suite's before it was a property (test/unit/physical/fin.test.ts at 4ca3036a): 12 runs and 16 steered cases. */
export const aBigintPayloadCodePlansADeclaredRelationExactlyWhenTheProductOfItsPayloadRostersSizesIsWithinTheBound =
	property.explore(sizesGen, {
		needs: {},
		budget: { floor: 3, steered: 16 },
		situations: [
			"a payload within the bound planned",
			"a payload past the bound refused"
		] satisfies ReadonlyArray<Reached<Declared>>,
		check: (_, k: Case<Declared>) => (sizes) =>
			Effect.sync(() => {
				const Key = closed.ordered("Key", ["k"])
				const rosters = Arr.map(sizes, (size, i) => rosterOf(`R${i}`, size))
				const Wide = closed.relation(
					"Wide",
					{
						key: closedId(Key),
						...Rec.fromEntries(Arr.map(rosters, (r, i) => [`p${i}`, closedId(r)] as const))
					},
					["key"],
					[
						{
							key: "k",
							...Rec.fromEntries(Arr.map(rosters, (_, i) => [`p${i}`, "h0"] as const))
						}
					]
				)
				const installation = compiled(schema("Wide", [Key, ...rosters, Wide], []))
				const codes = Arr.reduce(sizes, 1n, (product, size) => product * BigInt(size))
				if (codes <= greatest) {
					succeeded(installation, `${Arr.join(Arr.map(sizes, String), " × ")} payload codes`)
					k.note("a payload within the bound planned")
					return
				}
				const reason = refused(installation, "ResourceBound").reason
				assertVariant(reason, "_tag", "ResourceBound")
				assert.deepEqual(reason.bound, {
					kind: "payloadCodes",
					constant: "closed relation Wide",
					limit: payloadMaxCodes,
					needed: codes
				})
				k.note("a payload past the bound refused")
			}),
		oracle: {
			kind: "specification",
			name: "a payload space holds the product of its rosters' sizes, at most 2^63"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: "this.#scope = scope",
				replacement: "{}",
				why: "Operator mutant 1870d7a524 at packages/engine/src/scalar/compute/typing.ts:1612 in <module>: `this.#scope = scope` becomes `{}`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/** A key whose cells the property bounds: a dependent sum after an owner, or a product of closed ids alone. */
type KeyShape = "dependent" | "product"

/** Where a key's cells stand against the bound a bigint index counts, by its shape. */
type Cells =
	| `a ${KeyShape} key within the cells bound planned`
	| `a ${KeyShape} key past the cells bound refused`

/**
 * Each key, how many closed ids of the 32,767-code roster it holds, and the slots its owner counts of the 16-code roster:
 * a dependent key's n * 32,767^k cells, within 2^63 - 1 at 16 slots and three ids and past it at four, and within at
 * one slot and four ids, where the product of its fields' codes, 16 * 32,767^4, is past it; a product's 32,767^k, within
 * at four and past at five.
 */
const keys: Arr.NonEmptyReadonlyArray<readonly [KeyShape, number, bigint]> = [
	["dependent", 3, 16n],
	["dependent", 4, 16n],
	["dependent", 4, 1n],
	["product", 4, 16n],
	["product", 5, 16n]
]

/** A closed relation's key is planned exactly when its cells are within a bigint index, and refused as its own cells past it. */
export const aClosedRelationsKeyIsPlannedExactlyWhenItsCellsAreWithinABigintIndexAndRefusedAsItsOwnCellsPastIt =
	property.exhaust(
		finite((source) => source.draw(element(keys))),
		{
			box: "an owner counting 16 slots then three or four closed ids of a 32,767-code roster, or one slot then four, or four or five such closed ids alone",
			needs: {},
			situations: [
				"a dependent key within the cells bound planned",
				"a dependent key past the cells bound refused",
				"a product key within the cells bound planned",
				"a product key past the cells bound refused"
			] satisfies ReadonlyArray<Reached<Cells>>,
			check:
				(_, k: Case<Cells>) =>
				([shape, wide, seats]) =>
					Effect.sync(() => {
						const Owner = closed.ordered("Owner", ["o"])
						const Seat = rosterOf("Seat", 16)
						const Big = rosterOf("Big", 32_767)
						const Counts = closed.relation(
							"Counts",
							{ owner: closedId(Owner), seats: natural },
							["owner"],
							[{ owner: "o", seats }]
						)
						const bigs = nonEmpty(Array.from({ length: wide }, (_, i) => `b${i}`))
						const bigFields = Rec.fromEntries(Arr.map(bigs, (b) => [b, closedId(Big)] as const))
						/** The owner, its slot, then the closed ids: a record of fields by name, which the key names. */
						const dependentFields: Readonly<Record<string, FieldBase>> = {
							owner: closedId(Owner),
							seat: slot(closedId(Seat), slots(Counts, "seats")),
							...bigFields
						}
						const Wide =
							shape === "dependent"
								? closedRelation("Wide", dependentFields, ["owner", "seat", ...bigs], [], [])
								: closedRelation("Wide", bigFields, bigs, [], [])
						const installation = compiled(schema("Wide", [Owner, Seat, Big, Counts, Wide], []))
						const cells = (shape === "dependent" ? seats : 1n) * 32_767n ** BigInt(wide)
						if (cells <= constantMaxCells) {
							succeeded(installation, `${cells} cells`)
							k.note(`a ${shape} key within the cells bound planned`)
							return
						}
						const reason = refused(installation, "ResourceBound").reason
						assertVariant(reason, "_tag", "ResourceBound")
						assert.deepEqual(reason.bound, {
							kind: "constantCells",
							constant: "closed relation Wide",
							limit: constantMaxCells,
							needed: cells
						})
						k.note(`a ${shape} key past the cells bound refused`)
					}),
			oracle: {
				kind: "specification",
				name: "a key holds its space's cells, a dependent sum Σ over its owners of its block's, at most 2^63 - 1"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/constants.ts",
					original:
						"\tconst space = boundedSpace(dependentSpace(ownerSizes, coordinates, counts), what)",
					replacement: "\tconst space = dependentSpace(ownerSizes, coordinates, counts)",
					why: "A dependent key past the bound is refused first as its block bases' payload codes, which count one more than its cells, never as its own cells."
				},
				{
					file: "packages/engine/src/physical/ddl/constants.ts",
					original:
						'\t\tspace: boundedSpace({ kind: "product", sizes: mapNonEmpty(keyed, (f) => f.codec.size) }, what),',
					replacement:
						'\t\tspace: { kind: "product", sizes: mapNonEmpty(keyed, (f) => f.codec.size) },',
					why: "A product key past the bound is planned, its index past a bigint."
				}
			]
		}
	)
