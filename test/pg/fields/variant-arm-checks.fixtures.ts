/**
 * What variant-arm-checks.test.ts reads: a schema of variants of one arm each, every arm's field of a type whose stored
 * column carries a column check (physical/ddl/column-checks.ts valueChecks), and the direct writes of a value of each,
 * one its column's check admits and one it refuses.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect, Result } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { Logic } from "#compiler/public/compute.ts"
import { date, domain, int4, numeric, range, variant } from "#compiler/public/fields.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

const positiveKey: unique symbol = Symbol("Positive")

/**
 * The schema under `name`: the roster One of the one handle it, which codes 0; Positive, an integer above 0; and a
 * variant of One per checked type, its one arm `it` holding `value`: Day a date, Count numeric(5, 0), Part
 * numeric.within(2, 1), Range a range of integers, Pair one of width 2, and Held one of Positive's, each of which the
 * level lists; and Holds, one of each per id, so each variant is installed.
 */
const armChecksOf = (name: string) => {
	const One = closed.unordered("One", ["it"])
	const Positive = domain(positiveKey, "Positive", int4, (x) => Logic.gt(x, 0), undefined)
	const Day = variant("Day", One, { it: { value: date } })
	const Count = variant("Count", One, { it: { value: numeric(5, 0) } })
	const Part = variant("Part", One, { it: { value: numeric.within(2, 1) } })
	const Range = variant("Range", One, { it: { value: range(int4, undefined) } })
	const Pair = variant("Pair", One, { it: { value: range(int4, 2) } })
	const Held = variant("Held", One, { it: { value: range(Positive, undefined) } })
	const Holds = relation(
		"Holds",
		{ id: int4, day: Day, count: Count, part: Part, ranged: Range, pair: Pair, held: Held },
		["id"]
	)
	return { schema: schema(name, [One, Day, Count, Part, Range, Pair, Held, Holds], []), logins: [] }
}

/**
 * The direct writes of the box: each a value of the arm of `variant`, written as its attribute's base type, admitted
 * where a stored column of the field's type admits it, refused (23514) where that column's check refuses it.
 */
export const armWrites = [
	{ variant: "Day", value: "'2024-02-29'::date", admitted: true, feature: "a day admitted" },
	{
		variant: "Day",
		value: "'infinity'::date",
		admitted: false,
		feature: "an infinite day refused"
	},
	{
		variant: "Day",
		value: "'0001-12-31 BC'::date",
		admitted: false,
		feature: "a day before the common era refused"
	},
	{ variant: "Count", value: "7::numeric", admitted: true, feature: "an integer admitted" },
	{
		variant: "Count",
		value: "'NaN'::numeric",
		admitted: false,
		feature: "an integer's NaN refused"
	},
	{ variant: "Part", value: "12.5::numeric", admitted: true, feature: "a bounded value admitted" },
	{
		variant: "Part",
		value: "123.4::numeric",
		admitted: false,
		feature: "a value past its bound's digits refused"
	},
	{
		variant: "Part",
		value: "1.25::numeric",
		admitted: false,
		feature: "a value past its bound's scale refused"
	},
	{ variant: "Range", value: "'[1,3)'::int4range", admitted: true, feature: "a range admitted" },
	{
		variant: "Range",
		value: "'empty'::int4range",
		admitted: false,
		feature: "an empty range refused"
	},
	{
		variant: "Range",
		value: "'[1,)'::int4range",
		admitted: false,
		feature: "an unbounded range refused"
	},
	{
		variant: "Pair",
		value: "'[1,3)'::int4range",
		admitted: true,
		feature: "a range of its width admitted"
	},
	{
		variant: "Pair",
		value: "'[1,5)'::int4range",
		admitted: false,
		feature: "a range of another width refused"
	},
	{
		variant: "Held",
		value: "'[1,3)'::int4range",
		admitted: true,
		feature: "a range of its endpoints' domain admitted"
	},
	{
		variant: "Held",
		value: "'[-1,3)'::int4range",
		admitted: false,
		feature: "a range of an endpoint outside its domain refused"
	}
] as const

/** A write of the box. */
export type ArmWrite = (typeof armWrites)[number]

/** What a case of the property notes it reached. */
export type ArmWriteFeature = ArmWrite["feature"]

/** A case of the property: one of the writes. */
export const armWriteGen: Gen<ArmWrite> = (source) => source.draw(element(armWrites))

/**
 * A case over the schema, installed as `grizzle generate` drafts it: the owner, a direct writer, casts the record of
 * the arm `it` (code 0) holding the write's value to its variant's composite and then its domain, whose CHECK admits it
 * or refuses it (23514); whether it was admitted.
 */
export const armWriteCase = (w: ArmWrite) =>
	Effect.gen(function* () {
		const generated = yield* installGenerated(armChecksOf, {
			label: "variant_arm_checks",
			ambient: ordinarySession
		})
		const names = generated.installed.names
		const owner = yield* Substrate.pipe(
			Effect.flatMap((s) => s.session({ ...ownerSession(), label: "variant arm direct writer" }))
		)
		const name = parsedName(w.variant)
		const written = yield* Effect.result(
			owner.query(
				`SELECT ROW(0::int2, ${w.value})::${printObjectName(names.variantRow(name))}::${printObjectName(names.variantDomain(name))}`,
				[]
			)
		)
		if (Result.isFailure(written)) {
			const reason = written.failure.reason
			assert.ok(
				reason._tag === "ServerError" && reason.fields.code === sqlstates.checkViolation,
				`a direct writer's ${w.variant} of ${w.value} is refused by its domain's CHECK (23514)`
			)
			return false
		}
		return true
	})
