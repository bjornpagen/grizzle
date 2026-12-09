/**
 * What range-width.test.ts reads: a schema of two relations, each holding a week, a daterange of fixed width 7, and a
 * pair, an int4range of fixed width 2, and the direct writes of a value of each, one their columns' checks admit and
 * each kind they refuse. The relations' names put their columns' CHECKs in both orders PostgreSQL evaluates a table's
 * CHECKs in, by name (relcache.c CheckConstraintFetch sorts them): Stay's shape CHECK before its width CHECK, and the
 * long name's width CHECK first, its stem cut before the check's own segment (core/identity.ts rangeCheck).
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Result } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { date, int4, range } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** The relation whose shape CHECK PostgreSQL evaluates first, and the one whose width CHECK it evaluates first. */
const relations = ["Stay", "RelationWithANameLongEnoughToCutItsStem"] as const

/** A relation of the schema. */
type Held = (typeof relations)[number]

/** Whether PostgreSQL evaluates `field`'s width CHECK on `held` before its shape CHECK: whether its name sorts first. */
const widthFirst = (held: Held, field: string): boolean =>
	identifierOf(identity.rangeCheck(held, field, { kind: "width" })) <
	identifierOf(identity.rangeCheck(held, field, { kind: "shape" }))

/** Each relation's fields: its id, its week and its pair. */
const fieldsOf = () => ({ id: int4, week: range.fixed(date, 7), pair: range.fixed(int4, 2) })

const rangeWidthsOf = (name: string) => ({
	schema: schema(
		name,
		[
			relation("Stay", fieldsOf(), ["id"]),
			relation("RelationWithANameLongEnoughToCutItsStem", fieldsOf(), ["id"])
		],
		[]
	),
	logins: []
})

/**
 * The direct writes of the box: each a value of a field, admitted where its type admits it, refused by a CHECK (23514)
 * where it does not: a range of no finite width, empty, unbounded or bounded by ±infinity, is of no fixed width.
 */
const widthWrites = [
	{ field: "week", value: "'[2026-01-05,2026-01-12)'", admitted: true, feature: "a week admitted" },
	{
		field: "week",
		value: "'[2026-01-05,2026-01-09)'",
		admitted: false,
		feature: "a short week refused"
	},
	{
		field: "week",
		value: "'[2026-01-05,infinity)'",
		admitted: false,
		feature: "a week ending at infinity refused"
	},
	{
		field: "week",
		value: "'[-infinity,2026-01-05)'",
		admitted: false,
		feature: "a week starting at -infinity refused"
	},
	{
		field: "week",
		value: "'[-infinity,infinity)'",
		admitted: false,
		feature: "a week of both infinities refused"
	},
	{
		field: "week",
		value: "'[2026-01-05,)'",
		admitted: false,
		feature: "an unbounded week refused"
	},
	{ field: "week", value: "'empty'", admitted: false, feature: "an empty week refused" },
	{ field: "pair", value: "'[1,3)'", admitted: true, feature: "a pair admitted" },
	{ field: "pair", value: "'[1,)'", admitted: false, feature: "an unbounded pair refused" },
	{ field: "pair", value: "'empty'", admitted: false, feature: "an empty pair refused" }
] as const

/** A write of the box, into one of the relations. */
export interface WidthWrite {
	readonly held: Held
	readonly write: (typeof widthWrites)[number]
}

/** What a case of the property notes it reached. */
export type WidthFeature =
	`${(typeof widthWrites)[number]["feature"]}, ${"width" | "shape"} CHECK first`

/** The feature a write reaches. */
export const featureOf = (w: WidthWrite): WidthFeature =>
	`${w.write.feature}, ${widthFirst(w.held, w.write.field) ? "width" : "shape"} CHECK first`

/** Every write into every relation. */
export const allWrites: Arr.NonEmptyReadonlyArray<WidthWrite> = Arr.flatMap(relations, (held) =>
	Arr.map(widthWrites, (write) => ({ held, write }))
)

/** A case of the property: one write into one relation. */
export const widthWriteGen: Gen<WidthWrite> = (source) => source.draw(element(allWrites))

/**
 * A case over the schema, installed as `grizzle generate` drafts it: the owner, a direct writer, inserts a row holding
 * the write's value in its field and a valid value in the other, admitted, or refused by a CHECK (23514) and never by
 * an error of evaluating one; whether it was admitted.
 */
export const widthWriteCase = (w: WidthWrite) =>
	Effect.gen(function* () {
		const generated = yield* installGenerated(rangeWidthsOf, {
			label: "range_widths",
			ambient: ordinarySession
		})
		const names = generated.installed.names
		const owner = yield* Substrate.pipe(
			Effect.flatMap((s) => s.session({ ...ownerSession(), label: "range width direct writer" }))
		)
		const table = names.relation(w.held)
		const column = (field: string) => quoteIdent(names.column(w.held, field))
		const values = {
			week: "'[2026-01-05,2026-01-12)'",
			pair: "'[1,3)'",
			[w.write.field]: w.write.value
		}
		const written = yield* Effect.result(
			owner.query(
				`INSERT INTO ${quoteIdent(table.schema)}.${quoteIdent(table.name)} (${column("id")}, ${column("week")}, ${column("pair")}) VALUES (1, ${values.week}, ${values.pair})`,
				[]
			)
		)
		if (Result.isFailure(written)) {
			const fields = pgErrorFields(written.failure)
			assert.equal(
				fields?.code,
				sqlstates.checkViolation,
				`a direct writer's ${w.held}.${w.write.field} of ${w.write.value} is refused by a CHECK (23514)`
			)
			return false
		}
		return true
	})
