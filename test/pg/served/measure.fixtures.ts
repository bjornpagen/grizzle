/** What the property of measure.test.ts reads: its schema, its programs, its template and its space. */

import { element } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { contained, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** An attempt a learner took, keyed by the learner and its number. */
const Attempt = relation("Attempt", { child: int4, n: int4 }, ["child", "n"])

/** An attempt's grade, keyed as the attempt is, which it is contained in. */
const Graded = relation("Graded", { child: int4, n: int4, score: int4 }, ["child", "n"])

/**
 * The schema under `name`: Attempt and Graded under the unit Learner at their child, Attempt mutable in it, every
 * Graded an Attempt's: a containment in a mutable relation, which grizzle judges at COMMIT by a probe of the contained
 * key per written row, no native foreign key's check at its statement.
 */
export const schemaOf = (name: string) =>
	schema(
		name,
		[Attempt, Graded],
		[
			unit("Learner", { child: int4 }, "keyed"),
			mutable(Attempt),
			contained(on(Graded, "child", "n"), on(Attempt, "child", "n"))
		]
	)

/**
 * The login's programs over the schema under `name`: `grade`, an insert of the Graded rows its facts state, each of
 * which the containment holds to an Attempt; `grades`, a read of a learner's grades by its key's first field; and
 * `wanted`, a read of the Attempts its relation parameter names, each by its key.
 */
export const programsOf = (name: string) => {
	const base = schemaOf(name)
	return {
		grade: ChangeSet.empty(base).insert(Graded, []),
		grades: query(base).rule((r) => {
			const { n, score } = v(Graded, "graded")
			return r.match(Graded, { child: param("child", int4), n, score }).find({ n, score })
		}),
		wanted: query(base).rule((r) => {
			const wanted = r.relation("wanted", { child: Attempt.fields.child, n: Attempt.fields.n })
			const { child, n } = v(wanted, "wanted")
			return r.match(wanted, { child, n }).match(Attempt, { child, n }).find({ child, n })
		})
	}
}

/** The installation, a template each case clones. */
export const measureTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "measure",
	content: { programs: ["grade", "grades", "wanted"] },
	build: (name) => {
		const base = schemaOf(name)
		return { schema: base, logins: [fullWorld(base, programsOf(name), []).server] }
	},
	ambient: ordinarySession
})

/** The served world over the installation's declared name. */
export const worldOf = (declared: string) => fullWorld(schemaOf(declared), programsOf(declared), [])

/** How many of learner 1's attempts the call grades. */
export const graded = element([1, 2, 3] as const)

/** The attempts learner 1 took, each the call may grade. */
const attemptsTaken = 5

/** Learner 1's attempts, 1 to attemptsTaken. */
export const factsOf = () => ({
	Attempt: Array.from({ length: attemptsTaken }, (_, at) => ({ child: 1, n: at + 1 })),
	Graded: []
})

/** The call grading learner 1's first `count` attempts, each 7. */
export const gradeOf = (count: number) =>
	({
		params: {},
		facts: {
			insert: {
				Graded: Array.from({ length: count }, (_, at) => ({ child: 1, n: at + 1, score: 7 }))
			}
		}
	}) as const

/** The call reading learner 1's grades. */
export const gradesOf = { params: { child: 1 }, facts: {} } as const

/** The call reading learner 1's attempts 1 to `count`, each by its key. */
export const wantedOf = (count: number) =>
	({
		params: { wanted: Array.from({ length: count }, (_, at) => ({ child: 1, n: at + 1 })) },
		facts: {}
	}) as const
