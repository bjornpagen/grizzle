/**
 * What one-unit-places.test.ts reads: a put of a payload whose rows sit in one unit at their own key and at their run's,
 * compiled for READ COMMITTED as generate compiles it, and its member's borrows and faults (test/support/change-login.ts
 * compiledMembers).
 */

import { Array as Arr } from "effect"
import { keyValueText } from "#compiler/analysis/isolation/borrows.ts"
import type { BorrowFault, KeyField, KeySite, KeyTuples } from "#compiler/core/certificate.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import {
	closed,
	key,
	login,
	mirrors,
	on,
	relation,
	role,
	schema,
	select
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { guardedRelations } from "#compiler/write/borrow/plan.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"
import { opened } from "#test/support/open.ts"

/** The unit both relations sit in, over the integer `id` their keys lead with (test/support/open.ts opened). */
export const UNIT = "id_integer"

const Stage = closed.ordered("Stage", ["s0", "s1"])

/** A run, keyed by its `id`, its stage the handle its payload arms. */
const Run = relation("Run", { id: int4, stage: closedId(Stage) }, ["id"])

/** A run's payload, keyed by its own `id`, its run's `run` a candidate key. */
const Pay = relation("Pay", { id: int4, run: int4, amount: int4 }, ["id"])

/**
 * The tagged arms schema of one handle (test/support/laws/boxes.ts runs): Pay mirrored with the runs at stage `s0`, so
 * every write of Pay's rows holds the group of its run, and both open in the one unit their keys lead with.
 */
const Runs = schema(
	"OneUnitPlaces",
	[Stage, Run, Pay],
	[
		mirrors(
			on(Pay, "run"),
			on(
				select(Run, (r) => Logic.eq(r.stage, "s0")),
				"id"
			)
		),
		key(on(Pay, "run")),
		...opened([Run, Pay])
	]
)

/** A role writing both, whose members put Pay and insert Run, its rows stated by the call. */
const app = role(
	Runs,
	"app",
	{ Run, Pay },
	{ writes: { Run: "write", Pay: "write" }, contexts: [], scope: {} }
)

const putPay = ChangeSet.empty(app).put(app.relations.Pay, [])
const insertRun = ChangeSet.empty(app).insert(app.relations.Run, [])

/**
 * The put's faults, its borrow of the unit by its sites and mode, and the relations its guard reads again
 * (write/borrow/plan.ts guardedRelations), one for each variant its flight sends.
 */
export const putsOf = (): ReadonlyArray<{
	readonly faults: ReadonlyArray<BorrowFault>
	readonly unit: ReadonlyArray<KeySite>
	readonly mode: string | undefined
	readonly guarded: ReadonlyArray<string>
}> =>
	Arr.flatMap(
		compiledMembers(
			changeLogin(
				login(Runs, "places_app", [app], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(app, { putPay, insertRun })]
				})
			)
		),
		({ member, entry }) => {
			if (member !== "putPay") {
				return []
			}
			const { faults, borrows } = entry.compiled.locks
			const unit = Arr.findFirst(borrows, (b) => b.lock.kind === "unit" && b.lock.unit === UNIT)
			return [
				{
					faults,
					unit: unit._tag === "Some" ? unit.value.keys : [],
					mode: unit._tag === "Some" ? unit.value.mode : undefined,
					guarded: guardedRelations(borrows)
				}
			]
		}
	)

/** A key site's text: its kind, each key field's source, a found one's lookup in turn, and a held lookup's unit. */
export const siteText = (site: KeySite): string => {
	switch (site.kind) {
		case "bound":
			return `bound ${keysText(site.keys)}`
		case "unfounded":
			return `unfounded ${site.relation}(${keysText(site.keys)}).${Arr.join(site.columns, ",")}`
		case "learned":
			return `learned ${site.relation}(${keysText(site.keys)}).${Arr.join(site.columns, ",")}`
		case "held":
			return `held ${site.relation}(${keysText(site.keys)}).${Arr.join(site.columns, ",")} under ${site.under.kind === "unit" ? site.under.unit : site.under.relation}`
		case "delta":
			return `delta ${site.relation}`
	}
}

/** A site's keys' text: each key's, apart by " | ", where the site's lookup is one at several keys. */
const keysText = (keys: KeyTuples): string => Arr.join(Arr.map(keys, keyText), " | ")

/** A key's text: each field at its source, an input's field by name, a found column after its lookup's site. */
const keyText = (key: ReadonlyArray<KeyField>): string =>
	Arr.join(
		Arr.map(key, ({ field, source }) => {
			switch (source.kind) {
				case "found":
					return `${field}=(${siteText(source.site)}).${source.column}`
				case "input":
					return `${field}=input.${source.field}`
				case "param":
					return `${field}=:${source.name}`
				case "context":
					return `${field}=context.${source.context}.${source.field}`
				case "constant":
					return `${field}=${source.spelled}`
				case "generated":
					return `${field}=${keyValueText(source)}`
			}
		}),
		","
	)
