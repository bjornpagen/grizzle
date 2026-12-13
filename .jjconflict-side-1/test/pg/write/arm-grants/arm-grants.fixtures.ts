/** What the property of arm-grants.test.ts reads: its schema, its space and its model. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, variant } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** Who made an assignment: an operator, by their staff id, or an older system's history, by its user number. */
const Made = closed.unordered("Made", ["staff", "history"])

/** One variant field of who made it, each arm its own author's fields. */
const Provenance = variant("Provenance", Made, {
	staff: { by: int4 },
	history: { user: int4 }
})

/**
 * Assignments, each closed, keyed by its child and number, and who made it (metis's Assignment and its `madeBy`), written
 * by `loader`, a history load, which reads every assignment whole and inserts only through HistoryAssignment: a writable query entry whose filter holds the variant's tag
 * to its history arm, so the load's write privilege names the arm it may write and the installation enforces it, a row
 * policy whose WITH CHECK is the entry's membership (physical/ddl/roles.ts), against a served write and a direct
 * writer's INSERT alike.
 */
export const armsAt = (name: string) => {
	const Assignment = relation("Assignment", { child: int4, number: int4, madeBy: Provenance }, [
		"child",
		"number"
	])
	const base = schema(name, [Made, Provenance, Assignment], [])
	const history = query(base).rule((r) => {
		const { child, number, madeBy } = v(Assignment, "assignment")
		return r
			.match(Assignment, { child, number, madeBy })
			.where(Logic.in(Provenance.tag(madeBy), ["history"]))
			.find({ child, number, madeBy })
	})
	const every = query(base).rule((r) => {
		const { child, number, madeBy } = v(Assignment, "assignment")
		return r.match(Assignment, { child, number, madeBy }).find({ child, number, madeBy })
	})
	const loader = role(
		base,
		"loader",
		{ ...wholeEntriesOf(base), HistoryAssignment: history },
		{ writes: { HistoryAssignment: "insert" }, contexts: [], scope: {} }
	)
	return {
		Assignment,
		loader,
		login: login(base, "history", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(loader, {
					load: ChangeSet.empty(loader).insert(loader.relations.HistoryAssignment, []),
					assignments: every
				})
			]
		}),
		base
	}
}

/** The assignments installed once per member through their generated migration, each case's clone of them. */
export const armsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "arm grants",
	stored: [],
	live: [],
	options: {
		label: "arms",
		first: (name) => {
			const arms = armsAt(name)
			return { schema: arms.base, logins: [arms.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/**
 * A write of one assignment: its arm, staff or history, and its writer, the load's served write or a direct writer acting
 * as the load's role.
 */
export type ArmWrite = "served staff" | "served history" | "direct staff" | "direct history"

export const armWriteGen: Gen<ArmWrite> = element([
	"served staff",
	"served history",
	"direct staff",
	"direct history"
] as const)
