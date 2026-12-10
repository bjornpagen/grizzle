/** What the property of installation-map.test.ts reads: an installation of measure.fixtures.ts's schema, no live read. */

import { type Gen, int, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { check, conversionOf, relation, schema } from "#compiler/public/schema.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { programsOf, schemaOf } from "#test/pg/served/measure.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** The login's one program: measure.fixtures.ts's `grade`, a ChangeSet, so the installation holds no live source. */
const gradeOnly = (name: string) => ({ grade: programsOf(name).grade })

/** The installation, a template each case clones. */
export const mapTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "installation_map",
	content: { programs: ["grade"] },
	build: (name) => {
		const base = schemaOf(name)
		return { schema: base, logins: [fullWorld(base, gradeOnly(name), []).server] }
	},
	ambient: ordinarySession
})

/** The served world over the installation's declared name. */
export const mappedWorldOf = (declared: string) =>
	fullWorld(schemaOf(declared), gradeOnly(declared), [])

/** The schema under `declared`. */
export const mappedSchemaOf = schemaOf

/** The names a drawn schema's relations, fields and checks take: a relation's, a field's and a check's identifiers meet. */
const named = ["Attribute", "Choice", "Document", "Entry"] as const

/** One drawn relation: its name, the fields beside its key `id`, each named as a relation may be, and its checks. */
interface DrawnRelation {
	readonly name: (typeof named)[number]
	readonly fields: ReadonlyArray<string>
	readonly checks: ReadonlyArray<(typeof named)[number]>
}

/**
 * A schema whose identifiers coincide across kinds: one to three relations named from `named`, each with up to three
 * fields named as the relations convert (`attribute`), and the checks named from `named`, each on one of them.
 */
export const coincidingGen: Gen<ReadonlyArray<DrawnRelation>> = (source) => {
	const names = subset(named, { min: 1, max: 3 })(source)
	const fieldsOf = Arr.map(names, () =>
		subset(
			Arr.map(named, (n) => conversionOf(n)),
			{ min: 0, max: 3 }
		)(source)
	)
	const checks = Arr.map(
		subset(named, { min: 0, max: 3 })(source),
		(check) => [check, int(0, names.length - 1)(source)] as const
	)
	return Arr.map(names, (name, at) => ({
		name,
		fields: fieldsOf[at] ?? [],
		checks: Arr.flatMap(checks, ([check, on]) => (on === at ? [check] : []))
	}))
}

/** A drawn relation's fields: its key `id` and the int4 fields beside it. */
type Fields = { readonly id: typeof int4 } & Readonly<Record<string, typeof int4>>

/** Each name's relation of `fields`, keyed by `id`: a relation's name is one literal. */
const relationOf = {
	Attribute: (fields: Fields) => relation("Attribute", fields, ["id"]),
	Choice: (fields: Fields) => relation("Choice", fields, ["id"]),
	Document: (fields: Fields) => relation("Document", fields, ["id"]),
	Entry: (fields: Fields) => relation("Entry", fields, ["id"])
} as const

/** The schema of `drawn` under `name`: each relation keyed by `id`, every field int4, each check `id >= 0`. */
export const coincidingSchema = (drawn: ReadonlyArray<DrawnRelation>, name: string): AnySchema => {
	const relations = Arr.map(drawn, (d) => ({
		drawn: d,
		relation: relationOf[d.name]({
			id: int4,
			...Rec.fromEntries(Arr.map(d.fields, (f) => [f, int4] as const))
		})
	}))
	return schema(
		name,
		Arr.map(relations, (r) => r.relation),
		Arr.flatMap(relations, (r) =>
			Arr.map(r.drawn.checks, (c) => check(c, r.relation, (row) => Logic.ge(row.id, 0)))
		)
	)
}
