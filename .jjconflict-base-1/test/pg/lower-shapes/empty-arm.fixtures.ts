/**
 * What empty-arm.test.ts reads: its schema, its reads of unions one arm of which its own conditions prove empty, at
 * the statement's level, as an attach's statement and in a world view's body, and one case's run of each.
 *
 * The base holds Item(kind, id, w), keyed by its kind and its id. Each union's first arm reads Item at kind 1, its second
 * at another kind beside a class of two unequal constants, which PostgreSQL proves empty and plans no read of
 * (equivclass.c generate_base_implied_equalities_const), a dummy child its set operation skips (prepunion.c, allpaths.c
 * set_append_rel_size); but one world view's, Bounded's, beside two bounds no value meets, which the binding proves and
 * PostgreSQL does not, its text standing as installed, so PostgreSQL plans its scan.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { type PlanNode, planNodes } from "#bench/harness/explain.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import type { AnyLoginRole } from "#compiler/types/schema/world.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate, type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection, SubstrateTemplate } from "#test/support/substrate/substrate.ts"

const Item = relation("Item", { kind: int4, id: int4, w: int4 }, ["kind", "id"])

const Base = schema("EmptyArm", [Item], [])

/**
 * A UNION ALL told apart by kind (analysis/physical/rules.ts unionProps), read at an id: its first arm Item at kind 1,
 * its second at kind 2 and `w = 3 AND w = 4`, reading a placeholder, so its text states it `WHERE false` beside the
 * placeholder (sql/bind.ts statedSetOp, beneathEmpty) and the append relation is left one member.
 */
const allAt = query(Base)
	.rule((r) => {
		const { kind, id, w } = v(Item, "a")
		return r
			.match(Item, { kind, id, w })
			.where(Logic.eq(kind, 1))
			.where(Logic.eq(id, param("p", int4)))
			.find({ kind, id, w })
	})
	.rule((r) => {
		const { kind, id, w } = v(Item, "b")
		return r
			.match(Item, { kind, id, w })
			.where(Logic.eq(kind, 2))
			.where(Logic.eq(w, 3))
			.where(Logic.eq(w, 4))
			.where(Logic.eq(id, param("q", int4)))
			.find({ kind, id, w })
	})

/** The same UNION ALL over a range of w, under a take of its first three rows by id: a derived table of its own. */
const takenAll = query(Base)
	.rule((r) => {
		const { kind, id, w } = v(Item, "a")
		return r
			.match(Item, { kind, id, w })
			.where(Logic.eq(kind, 1))
			.where(Logic.eq(w, param("p", int4)))
			.find({ kind, id, w })
	})
	.rule((r) => {
		const { kind, id, w } = v(Item, "b")
		return r
			.match(Item, { kind, id, w })
			.where(Logic.eq(kind, 2))
			.where(Logic.eq(w, 3))
			.where(Logic.eq(w, 4))
			.where(Logic.eq(id, param("q", int4)))
			.find({ kind, id, w })
	})
	.orderBy(["id", "asc"])
	.take(3)

/**
 * Item at kind 1 and an id, each row with its rows at kind 2, `w = 3 AND w = 4` and above a w, attached: an attach's
 * statement is a UNION ALL alone, the head's arm and the attachment's, which PostgreSQL flattens into an append relation
 * of the statement's own level (prepjointree.c flatten_simple_union_all, sql/plan.ts PlanLevel `append`), the
 * attachment's arm reading a placeholder, so its text states it `WHERE false` beside the placeholder and the append
 * level is left one member, the head's arm.
 */
const attachedAt = query(Base)
	.rule((r) => {
		const { kind, id, w } = v(Item, "a")
		return r
			.match(Item, { kind, id, w })
			.where(Logic.eq(kind, 1))
			.where(Logic.eq(id, param("p", int4)))
			.find({ kind, id, w })
	})
	.attach(
		"more",
		(head) =>
			query(Base).rule((r) => {
				const { kind, w } = v(Item, "b")
				return r
					.match(Item, { kind, id: head.id, w })
					.where(Logic.eq(kind, 2))
					.where(Logic.eq(w, 3))
					.where(Logic.eq(w, 4))
					.where(Logic.gt(w, param("q", int4)))
					.find({ kind, w })
			}),
		"array"
	)

/** The schema installed through its first migration, with a reader whose workload's indexes the reads earn. */
export const unionTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "empty arm",
	fixture: Base,
	programs: { allAt, takenAll, attachedAt },
	contexts: [],
	label: "empty_arm",
	ambient: ordinarySession
})

/**
 * The schema under `name`, its role `reader` whose query entries are unions of an arm its own conditions prove empty,
 * the reads of each at an id and the login serving them: Emptied a UNION, its second arm at `kind = 2 AND kind = 3`;
 * EmptiedAll a UNION ALL told apart by kind, its second arm at kind 2 and `w = 3 AND w = 4`; Bounded a UNION ALL told
 * apart by kind, its second arm at kind 2 and `w > 5 AND w < 3`, two bounds no value meets, which PostgreSQL proves
 * nothing of at the level it plans the arm at (sql/bind.ts Prover). A world view's body is bound as its installation
 * states it (sql/naming.ts ViewScope), every arm in its text.
 */
const builtOf = (name: string) => {
	const base = schema(name, [Item], [])
	const emptied = query(base)
		.rule((r) => {
			const { kind, id, w } = v(Item, "a")
			return r.match(Item, { kind, id, w }).where(Logic.eq(kind, 1)).find({ kind, id, w })
		})
		.rule((r) => {
			const { kind, id, w } = v(Item, "b")
			return r
				.match(Item, { kind, id, w })
				.where(Logic.eq(kind, 2))
				.where(Logic.eq(kind, 3))
				.find({ kind, id, w })
		})
	const emptiedAll = query(base)
		.rule((r) => {
			const { kind, id, w } = v(Item, "a")
			return r.match(Item, { kind, id, w }).where(Logic.eq(kind, 1)).find({ kind, id, w })
		})
		.rule((r) => {
			const { kind, id, w } = v(Item, "b")
			return r
				.match(Item, { kind, id, w })
				.where(Logic.eq(kind, 2))
				.where(Logic.eq(w, 3))
				.where(Logic.eq(w, 4))
				.find({ kind, id, w })
		})
	const bounded = query(base)
		.rule((r) => {
			const { kind, id, w } = v(Item, "a")
			return r.match(Item, { kind, id, w }).where(Logic.eq(kind, 1)).find({ kind, id, w })
		})
		.rule((r) => {
			const { kind, id, w } = v(Item, "b")
			return r
				.match(Item, { kind, id, w })
				.where(Logic.eq(kind, 2))
				.where(Logic.gt(w, 5))
				.where(Logic.lt(w, 3))
				.find({ kind, id, w })
		})
	const reader = role(
		base,
		"reader",
		{
			Emptied: emptied,
			EmptiedAll: emptiedAll,
			Bounded: bounded
		},
		{ writes: {}, contexts: [], scope: {} }
	)
	const { Emptied, EmptiedAll, Bounded } = reader.relations
	const emptiedAt = query(reader).rule((r) => {
		const { kind, w } = v(Emptied, "e")
		return r.match(Emptied, { kind, id: param("id", int4), w }).find({ kind, w })
	})
	const emptiedAllAt = query(reader).rule((r) => {
		const { kind, w } = v(EmptiedAll, "e")
		return r.match(EmptiedAll, { kind, id: param("id", int4), w }).find({ kind, w })
	})
	const boundedAt = query(reader).rule((r) => {
		const { kind, w } = v(Bounded, "e")
		return r.match(Bounded, { kind, id: param("id", int4), w }).find({ kind, w })
	})
	const programs = { emptiedAt, emptiedAllAt, boundedAt }
	return {
		schema: base,
		reader,
		programs,
		login: login(base, "web", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(reader, programs)]
		})
	}
}

/** The installation of the reader's world, a template each case clones. */
export const viewTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "empty_arm_view",
	content: { programs: ["emptiedAt", "emptiedAllAt", "boundedAt"] },
	build: (name) => {
		const built = builtOf(name)
		return { schema: built.schema, logins: [built.login] }
	},
	ambient: ordinarySession
})

/**
 * A case: `units` ids of Item at each of the kinds 0 to 3, id g's w `g % 7`; the id the reads read at; and the pg_class
 * state its table stands in as the load ends (test/support/advice.ts PgClassState).
 */
interface EmptyArmCase {
	readonly units: number
	readonly at: number
	readonly state: PgClassState
}

export const emptyArmGen: Gen<EmptyArmCase> = (s) => {
	const units = s.draw(int(2, 400))
	return { units, at: s.draw(int(1, units)), state: s.draw(element(pgClassStates)) }
}

export type EmptyArmFeature = `its table ${PgClassState}`

/** The scans of a plan that read a stored relation's rows: none of an arm PostgreSQL proves empty, which it never plans. */
const tableScans = (plan: PlanNode): number =>
	Arr.filter([...planNodes(plan)], (n) => Option.isSome(n.relation)).length

/**
 * Each read of `reads` in one case's one transaction, which the case's end rolls back: Item stored and stood in the
 * case's pg_class state, each read run under its carried advice once the plan laws hold over it (test/support/advice.ts
 * servedRun), and its plan reading Item in the scans the read states: one, its first arm's, where PostgreSQL proves its
 * second arm empty, else two.
 */
const runReads = (
	installed: Installed,
	connection: CaseConnection,
	c: EmptyArmCase,
	k: Case<EmptyArmFeature>,
	role: AnyLoginRole,
	reads: ReadonlyArray<readonly [string, unknown, Readonly<Record<string, unknown>>, 1 | 2]>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const item = namesOf(installed).table(Item)
		yield* standIn(
			session,
			{
				tables: [item],
				units: c.units,
				load: (from, to) =>
					Effect.asVoid(
						connection.query(
							`INSERT INTO ${item} SELECT k, g, g % 7 FROM generate_series(${String(from)}, ${String(to)}) AS g, generate_series(0, 3) AS k`,
							[]
						)
					)
			},
			c.state
		)
		for (const [label, read, params, scans] of reads) {
			const served = yield* servedRead(installed, role, read, label)
			const plan = yield* servedRun(session, served, params)
			assert.equal(
				tableScans(plan),
				scans,
				`${Formatter.format(c)}: ${label} reads Item in ${String(scans)} scans, an arm PostgreSQL proves empty in none\n${served.statement.sql}`
			)
		}
		k.note(`its table ${c.state}`)
	})

/** One case of the unions read at the statement's level, under a take and as an attach's statement (runReads). */
export const runUnions = (
	installed: Installed,
	connection: CaseConnection,
	c: EmptyArmCase,
	k: Case<EmptyArmFeature>
) =>
	runReads(installed, connection, c, k, fullWorldRole(installed, Base, []), [
		["the UNION ALL at an id", allAt, { p: c.at, q: c.at }, 1],
		["the UNION ALL's first three rows of a w", takenAll, { p: c.at % 7, q: c.at }, 1],
		["the attach of an id's rows at kind 2", attachedAt, { p: c.at, q: c.at % 7 }, 1]
	])

/** One case of the reader's entries read at an id (runReads). */
export const runViews = (
	installed: Installed,
	connection: CaseConnection,
	c: EmptyArmCase,
	k: Case<EmptyArmFeature>
) => {
	const built = builtOf(installed.declared)
	return runReads(installed, connection, c, k, built.login.roles.reader, [
		["Emptied at an id", built.programs.emptiedAt, { id: c.at }, 1],
		["EmptiedAll at an id", built.programs.emptiedAllAt, { id: c.at }, 1],
		["Bounded at an id", built.programs.boundedAt, { id: c.at }, 2]
	])
}
