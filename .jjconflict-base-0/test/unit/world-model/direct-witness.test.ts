/**
 * A direct SQL writer's refusal by a foreign key, read back in the schema's own words (worlds/execute/writer.ts
 * nativeWitness): PostgreSQL's `Key (columns)=(values)` DETAIL names the installed columns of the constraint, among them
 * a law column the law model adds for a selected side (laws/model/plan.ts LawColumnPlan, a `term` over a field), and
 * the witness names fields alone, as the worlds model's keys name them (model/session/direct.ts nativeKeys).
 *
 * Box, exhausted: the rooms installation's containment of its talks (Event's id where its kind is Talk) in Talk's
 * events, a foreign key from a law column of Event to Talk's event, refused as a source row no target holds (`is not
 * present in table`) and as a target row still referenced (`is still referenced from table`). At main 11ccd38b the
 * rules suite met the first: "a DETAIL naming event.__id_2ev3j2rfme, which no field holds".
 *
 * Oracle: the specification: rooms.ts's law, the talks in Talk's event, names the source side's field for a missing
 * target and the target side's for a referenced one.
 *
 * Features: each DETAIL form.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { atDeclaredName, installationOf } from "#test/support/kernel/naming.ts"
import type { PgErrorFields } from "#test/support/substrate/errors.ts"
import { buildInstall } from "#test/support/worlds/execute/build.ts"
import { namesOfBuilt } from "#test/support/worlds/execute/names.ts"
import { type LawReading, nativeWitness } from "#test/support/worlds/execute/writer.ts"
import { roomsInstall } from "#test/support/worlds/model/bases/rooms.ts"

/** A refused write of the containment: its source row's target missing, or its target row still referenced. */
type Form = "present" | "referenced"

const built = buildInstall(roomsInstall, roomsInstall.base.name).pipe(Effect.orDie, Effect.runSync)

const reading: LawReading = {
	base: roomsInstall.base,
	names: Effect.runSync(namesOfBuilt(roomsInstall, built, atDeclaredName)),
	installation: installationOf(built.base, atDeclaredName)
}

/** The field the containment's witness names, per rooms.ts's law: its source side's, or its target side's. */
const specified: Readonly<Record<Form, string>> = { present: "id", referenced: "event" }

const tableOf = (relation: string): string => {
	const table = reading.names.tables[relation]
	assert.ok(table !== undefined, `the installed table of ${relation}`)
	return table.name
}

/** The foreign key of the talks into Talk's events: the columns it reads on Event and on Talk, as installed. */
const foreignKey = Option.getOrThrow(
	Arr.findFirst(reading.installation.laws.natives, (n) =>
		n.namespace === "constraint" &&
		n.object.kind === "ForeignKey" &&
		n.object.relation.name === "Event" &&
		n.object.target.name === "Talk"
			? Option.some({
					source: Arr.map(n.object.pairs, (p) => p.source),
					target: Arr.map(n.object.pairs, (p) => p.target)
				})
			: Option.none()
	)
)

/** A native column as PostgreSQL's DETAIL names it: a field's column, or a law column's identifier. */
const columnName = (c: (typeof foreignKey)["source"][number]): string =>
	c.kind === "field" ? c.field.column : c.column

const uuid = "00000000-0000-4000-8000-000000000001"

const forms = nonEmpty(["present", "referenced"] as const, "the DETAIL forms")

/** The foreign key's refusal as PostgreSQL reports it, every column of its DETAIL holding an id. */
const refusal = (form: Form): PgErrorFields => {
	const present = form === "present"
	const columns = Arr.map(present ? foreignKey.source : foreignKey.target, columnName)
	const event = tableOf("Event")
	const talk = tableOf("Talk")
	const keys = `Key (${Arr.join(columns, ", ")})=(${Arr.join(
		Arr.map(columns, () => uuid),
		", "
	)})`
	return {
		code: "23503",
		message: present
			? `insert or update on table "${event}" violates foreign key constraint "fk"`
			: `update or delete on table "${talk}" violates foreign key constraint "fk" on table "${event}"`,
		detail: Option.some(
			present
				? `${keys} is not present in table "${talk}".`
				: `${keys} is still referenced from table "${event}".`
		),
		hint: Option.none(),
		where: Option.none(),
		schema: Option.none(),
		table: Option.some(event),
		column: Option.none(),
		dataType: Option.none(),
		constraint: undefined
	}
}

/** A direct writer's foreign key refusal names its rows by fields alone, never by a law column. */
export const aDirectWritersForeignKeyRefusalNamesItsRowsByFieldsNeverByALawColumn =
	property.exhaust(
		finite((source) => source.draw(element(forms))),
		{
			needs: {},
			box: "the rooms installation's foreign key of its talks into Talk's events, by both DETAIL forms",
			situations: ["present", "referenced"] satisfies ReadonlyArray<Reached<Form>>,
			check: (_, c: Case<Form>) => (form) =>
				Effect.gen(function* () {
					c.note(form)
					const witness = yield* nativeWitness(reading, refusal(form))
					const field = specified[form]
					assert.ok(witness.kind === "shown", "the DETAIL is read back")
					assert.deepEqual(
						Arr.map(witness.keys, Rec.keys),
						[[field]],
						`the witness names ${field} alone`
					)
				}),
			oracle: {
				kind: "specification",
				name: "rooms.ts's containment of its talks in Talk's events, naming the source side's field for a missing target and the target side's for a referenced one"
			},
			kept: [],
			kills: [
				{
					file: "test/support/worlds/execute/writer.ts",
					original: "\t\t\t\t? [[n.object.column, { relation: name, field: n.plan.term.field }]]",
					replacement: "\t\t\t\t? []",
					why: "A law column holding a field's values under a side's selection names no field, so a DETAIL naming it dies as a column no field holds: the rules suite's red at main 11ccd38b, a DETAIL naming event.__id_2ev3j2rfme."
				}
			]
		}
	)
