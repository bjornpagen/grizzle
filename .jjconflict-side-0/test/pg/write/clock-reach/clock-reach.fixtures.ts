/**
 * What clock-reach.test.ts installs: Visit(learner, at, kind), keyed (learner, at), `at` a clock whose scope is the
 * unit Learner, Visit mutable inside it; the role `student`, which writes the visits of kind 1 alone through a filtered
 * query entry (it inserts among them, so it calls Learner's stamp function), and `filer`, which inserts any visit; and
 * filer's workload, `file`, the insert of visits with their instants left out.
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { instant, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** The installation under the schema name `name`. */
export const visitsAt = (name: string) => {
	const Visit = relation("Visit", { learner: int4, at: instant, kind: int4 }, ["learner", "at"])
	const base = schema(name, [Visit], [unit("Learner", { learner: int4 }), mutable(Visit)])
	const ones = query(base).rule((r) => {
		const { learner, at, kind } = v(Visit, "c")
		return r
			.match(Visit, { learner, at, kind })
			.where(Logic.eq(kind, 1))
			.find({ learner, at, kind })
	})
	const student = role(
		base,
		"student",
		{ Ones: ones },
		{ writes: { Ones: "insert" }, contexts: [], scope: {} }
	)
	const filer = role(
		base,
		"filer",
		{ Visit },
		{ writes: { Visit: "insert" }, contexts: [], scope: {} }
	)
	return {
		Visit,
		student,
		filer,
		base,
		login: login(base, "visits", [student, filer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(filer, { file: ChangeSet.empty(filer).insert(filer.relations.Visit, []) })
			]
		})
	}
}

export const visitsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "clock reach",
	stored: [],
	live: [],
	options: {
		label: "visits",
		first: (name) => {
			const s = visitsAt(name)
			return { schema: s.base, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
