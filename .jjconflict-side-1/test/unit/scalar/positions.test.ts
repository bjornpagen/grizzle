/**
 * The runtime builders admit a stored type at a position exactly where the roster does (ir/positions.ts
 * carrierPositions), read off its resolved carrier, and refuse it with the roster's refusal: a domain's base
 * (scalar/registry.ts domainOver), an accumulated field's type (schema/relation.ts accumulatedField) and a variant arm's
 * field (scalar/registry.ts armFieldRefusal), the positions the constructors' types read from the same roster
 * (test/types/schema/positions.test.ts). Before it, accumulatedField tested a Description's kind, so an accumulated
 * search document was admitted until the schema's analysis refused it, and the three refused positions each kept a
 * list of their own.
 *
 * The space: the roster itself, every carrier at every position, each carrier by a descriptor of it. Oracle: the
 * roster, its admission per cell: a builder's refusal by one of the position's refusals is the position's verdict, any
 * other (a start value no type of it holds) is no refusal of the position. Kills: an accumulated field held to its
 * Description's kind again; a domain's base held to no roster.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import { carrierPositions, type Position } from "#compiler/ir/positions.ts"
import type { Carrier } from "#compiler/ir/scalar.ts"
import {
	accumulated,
	bit,
	bool,
	bytea,
	cidr,
	closedId,
	date,
	domain,
	exactInteger,
	exactMoney,
	type FieldBase,
	float4,
	float8,
	inet,
	int2,
	int4,
	int8,
	money,
	numeric,
	range,
	sha256,
	uuid,
	variant,
	vector
} from "#compiler/public/fields.ts"
import { closed } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { searchDescriptor } from "#compiler/scalar/search.ts"

const Tier = closed.ordered("Tier", ["a", "b"])
const probeKey = Symbol("Probe")
const idKey = Symbol("Id")

/** A descriptor of each carrier, the roster's every key. */
const descriptors: { readonly [C in Carrier]: FieldBase } = {
	int2,
	int4,
	int8,
	numeric,
	float4,
	float8,
	money,
	bool,
	uuid: domain(idKey, "Id", uuid),
	date,
	inet,
	cidr,
	text: str.regex("^.*$", "su"),
	bytes: bytea,
	sha256,
	code: closedId(Tier),
	bits: bit(Tier),
	range4: range(int4),
	range8: range(int8),
	rangeDate: range(date),
	vector: vector(3),
	tsvector: searchDescriptor("english"),
	exactInteger,
	exactMoney,
	variant: variant("Kind", Tier, { a: { n: int4 }, b: {} })
}

/** Each position's build of a descriptor at it. */
const builds: { readonly [P in Position]: (descriptor: FieldBase) => unknown } = {
	domainBase: (d) => domain(probeKey, "Probe", d),
	accumulated: (d) => accumulated(d, undefined),
	armField: (d) => variant("Probe", Tier, { a: { f: d } })
}

/** The positions the roster rules, its entries' keys. */
const positions = Rec.keys(carrierPositions.int2)

/** One cell: a carrier at a position. */
interface Cell {
	readonly carrier: Carrier
	readonly position: Position
}

const carriers = Rec.keys(carrierPositions)

const nonEmpty = <A>(xs: ReadonlyArray<A>): Arr.NonEmptyReadonlyArray<A> =>
	Arr.isReadonlyArrayNonEmpty(xs) ? xs : assert.fail("a roster of at least one entry")

const cellGen: Gen<Cell> = (source) => ({
	carrier: element(nonEmpty(carriers))(source),
	position: element(nonEmpty(positions))(source)
})

/** The refusals a position states, any carrier's. */
const refusalsAt = (position: Position): ReadonlySet<string> =>
	new Set(Arr.map(carriers, (c) => carrierPositions[c][position]))

/** The builders admit a stored type at a position exactly where the roster does, and refuse it with its refusal. */
export const theBuildersAdmitAStoredTypeAtAPositionExactlyWhereTheRosterDoesAndRefuseItWithItsRefusal =
	property.exhaust(finite(cellGen), {
		box: "every carrier of the roster at every position, each by a descriptor of it",
		needs: {},
		situations: [],
		check: () => (cell) =>
			Effect.sync(() => {
				const built = catchCompileError(() => builds[cell.position](descriptors[cell.carrier]))
				const refusal: Refused | "admitted" =
					!built.ok &&
					built.error.reason._tag === "Refused" &&
					refusalsAt(cell.position).has(built.error.reason.refusal)
						? built.error.reason.refusal
						: "admitted"
				assert.equal(
					refusal,
					carrierPositions[cell.carrier][cell.position],
					`${cell.carrier} at ${cell.position}`
				)
			}),
		oracle: { kind: "specification", name: "the roster's admission at each carrier and position" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/relation.ts",
				original: "\tconst admission = carrierPositions[described.scalar.carrier].accumulated\n",
				replacement:
					'\tconst admission =\n\t\tdescribed.desc.kind === "range" || described.desc.kind === "vector"\n\t\t\t? carrierPositions.range4.accumulated\n\t\t\t: carrierPositions.int4.accumulated\n',
				why: "An accumulated field is held to its Description's kind again: a search document and bytes are admitted."
			},
			{
				file: "packages/engine/src/scalar/registry.ts",
				original:
					'const isDomainBase = (t: DeclaredType): t is DomainBase => admitsAt(t.carrier, "domainBase")',
				replacement: "const isDomainBase = (t: DeclaredType): t is DomainBase => true",
				why: "A domain's base is held to no roster: a domain over a set, a variant or bytea is admitted."
			}
		]
	})
