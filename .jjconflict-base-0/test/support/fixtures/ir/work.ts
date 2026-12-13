/**
 * The worked example, in IR form: the Work schema, its Reports extension and the Plans schema as SchemaDescs,
 * and the example's queries as checked relational IR.
 *
 * Each query is the IR the checker produces for the example's rule, written out: one MatchRegion per rule with the
 * rule's shared variables as its heading, a ProjectSet for a plain find, a Group over the complete bound tuple for an
 * aggregate head, a Union of rule arms grouped by heading, Take over a completed order, Attach with its correlation
 * and delivered cardinality.
 */

import { once } from "#compiler/core/lazy.ts"
import type { SchemaDesc } from "#compiler/ir/desc.ts"
import { ownedFixture } from "#test/support/evidence.ts"
import { SchemaModel } from "#test/support/fixtures/ir/build.ts"

import {
	closed,
	closedRelation,
	contained,
	decodedQuery,
	decodedSchema,
	eq,
	f,
	field,
	ge,
	literal,
	mirrors,
	mutable,
	on,
	onWhere,
	relation,
	unit,
	value
} from "#test/support/fixtures/ir/desc.ts"

const CentsDesc = f.domain("Cents", f.bigint, ge(value, literal(0n)))
const Name = f.wildcard
/** The account name's anchored pattern bounds it to 200 code points, so a B-tree on it is representable. */
const AccountName = f.regex("^.{1,200}$", "su")

const Kind = closed.ordered("Kind", ["Automatic", "Manual"])
const Account = relation("Account", { id: f.id, name: AccountName }, ["id"])
const Task = relation("Task", { id: f.id, account: f.id, kind: f.closedId("Kind") }, ["id"])
const AutomaticTask = relation("AutomaticTask", { task: f.id, budget: CentsDesc }, ["task"])
const ManualTask = relation("ManualTask", { task: f.id, operator: Name }, ["task"])
const TaskNote = relation("TaskNote", { task: f.id, note: Name }, ["task"])

/** A task's kind carries its detail: each kind's arm mirrored with the tasks of that kind. */
const taskKinds = Object.freeze([
	...mirrors(
		on("AutomaticTask", ["task"]),
		onWhere("Task", ["id"], eq(field("kind"), literal("Automatic")))
	),
	...mirrors(
		on("ManualTask", ["task"]),
		onWhere("Task", ["id"], eq(field("kind"), literal("Manual")))
	)
])

/** The laws: the containments, each kind's arm mirrored with its tasks, the units and the mutable relations. */
export const WorkDesc: SchemaDesc = decodedSchema({
	name: "Work",
	relations: [Kind, Account, Task, AutomaticTask, ManualTask, TaskNote],
	statements: [
		contained(on("Task", ["account"]), on("Account", ["id"])),
		contained(on("TaskNote", ["task"]), on("Task", ["id"])),
		...taskKinds,
		unit("Entity", { id: f.id }),
		unit("Task", { task: f.id }),
		mutable("Task"),
		mutable("AutomaticTask"),
		mutable("ManualTask"),
		mutable("TaskNote")
	],
	bases: []
})

/**
 * AccountBudget is the automaticBudget query, a live derived relation in a schema.extend level. Its definition is
 * recorded as the IR below (automaticBudget); the Description's QueryDesc form belongs to the query frontend, so
 * the level carries the derived relation with the definition's head as the minimal rules stage.
 */
export const ReportsDesc: SchemaDesc = decodedSchema({
	name: "Reports",
	bases: [WorkDesc],
	relations: [
		{
			kind: "derived",
			name: "AccountBudget",
			level: 1,
			query: decodedQuery({
				kind: "rules",
				arms: [
					{
						vars: [
							{ id: "id", origin: { relation: "Task", field: "id" } },
							{ id: "account", origin: { relation: "Task", field: "account" } },
							{ id: "budget", origin: { relation: "AutomaticTask", field: "budget" } }
						],
						matches: [
							{
								source: { kind: "relation", name: "Task" },
								bindings: {
									id: { kind: "var", var: "id" },
									account: { kind: "var", var: "account" },
									kind: literal("Automatic")
								}
							},
							{
								source: { kind: "relation", name: "AutomaticTask" },
								bindings: {
									task: { kind: "var", var: "id" },
									budget: { kind: "var", var: "budget" }
								}
							}
						],
						where: [],
						head: {
							account: { kind: "var", var: "account" },
							tasks: { kind: "aggregate", fn: "count" },
							budget: { kind: "aggregate", fn: "sum", arg: { kind: "var", var: "budget" } }
						},
						interiors: [],
						attach: []
					}
				]
			})
		}
	],
	statements: []
})

const Tier = closed.ordered("Tier", ["Free", "Pro"])

/** Each tier's budget: a closed relation keyed by its tier. */
const TierBudget = closedRelation(
	"TierBudget",
	{ tier: f.closedId("Tier"), budget: CentsDesc },
	["tier"],
	[
		{ tier: "Free", budget: 100n },
		{ tier: "Pro", budget: 1000n }
	]
)

const Subscription = relation("Subscription", { account: f.id, tier: f.closedId("Tier") }, [
	"account"
])

export const PlansDesc: SchemaDesc = decodedSchema({
	name: "Plans",
	relations: [Tier, TierBudget, Subscription],
	statements: [contained(on("Subscription", ["tier"]), on("Tier", ["id"]))],
	bases: []
})

/** The fixture schemas owned, their law models compiled and their catalogs built, where a test first reads them. */
const workFixture = once(() => ownedFixture(WorkDesc))

export const workModel = (): SchemaModel => new SchemaModel(workFixture(), {})
