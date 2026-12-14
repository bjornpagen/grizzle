/** What the property of explain-carried.test.ts reads: its schema, its programs, its template and its space. */

import { element } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { contained, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** An attempt a learner took, keyed by the learner and its number. */
const Attempt = relation("Attempt", { child: int4, n: int4 }, ["child", "n"])

/** An attempt's grade, keyed as the attempt is, which it is contained in. */
const Graded = relation("Graded", { child: int4, n: int4, score: int4 }, ["child", "n"])

/** The schema under `name`: Attempt and Graded under the unit Learner at their child, every Graded an Attempt's. */
const schemaOf = (name: string) =>
	schema(
		name,
		[Attempt, Graded],
		[
			unit("Learner", { child: int4 }, "keyed"),
			contained(on(Graded, "child", "n"), on(Attempt, "child", "n"))
		]
	)

/**
 * The login's programs over the schema under `name`: `answer`, a sequence of `record`, an insert of an Attempt for each
 * attempt the relation parameter `taken` holds, then `grade`, an insert of a Graded of each at the score :score, read
 * back as the Attempts the call added joined to their grades. The read-back runs after the last stratum, over the delta
 * of Attempt the statement writing it carries out of itself into a carrier (write/schedule/plan.ts CarriedSide), set
 * from that statement's own rows, so no statement of the flight fills it apart, and the read-back reads it as it is
 * planned.
 */
export const programsOf = (name: string) => {
	const base = schemaOf(name)
	const record = ChangeSet.empty(base).insert(
		Attempt,
		query(base).rule((r) => {
			const taken = r.relation("taken", { child: Attempt.fields.child, n: Attempt.fields.n })
			const { child, n } = v(taken, "taken")
			return r.match(taken, { child, n }).find({ child, n })
		})
	)
	const grade = ChangeSet.empty(base).insert(
		Graded,
		query(base).rule((r) => {
			const taken = r.relation("taken", { child: Attempt.fields.child, n: Attempt.fields.n })
			const { child, n } = v(taken, "taken")
			return r.match(taken, { child, n }).find({ child, n, score: param("score", int4) })
		})
	)
	return {
		answer: ChangeSet.sequence(record, grade).read("written", (d) =>
			query(base).rule((r) => {
				const { child, n } = v(Attempt, "written")
				const { score } = v(Graded, "grade")
				return r
					.match(d.added(Attempt), { child, n })
					.match(Graded, { child, n, score })
					.find({ child, n, score })
			})
		)
	}
}

/** The installation, a template each case clones. */
export const carriedTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "explain_carried",
	content: { programs: ["answer"] },
	build: (name) => {
		const base = schemaOf(name)
		return { schema: base, logins: [fullWorld(base, programsOf(name), []).server] }
	},
	ambient: ordinarySession
})

/** The served world over the installation's declared name. */
export const worldOf = (declared: string) => fullWorld(schemaOf(declared), programsOf(declared), [])

/** How many attempts of learner 1 the call takes: one, or two. */
export const attempts = element([1, 2] as const)

/** The call each explain plans and the answer makes: learner 1's first `count` attempts from 3 on, each graded 7. */
export const inputOf = (count: 1 | 2) =>
	({
		params: {
			score: 7,
			taken: Array.from({ length: count }, (_, at) => ({ child: 1, n: 3 + at }))
		},
		facts: {}
	}) as const
