/**
 * What world-restriction.test.ts reads: its schema, its visitor's query entry and the read that fixes its key, its
 * template, its space and its model.
 *
 * The base holds Visit(no, owner, v), keyed by its number alone. The role `visitor` reads the context Session, the
 * signed-in user and a number its token bars it from, and holds the query entry Mine, the visits the signed-in user owns
 * but the barred one: its body reads the claims twice, once to match the owner and once in the negation, so it reads
 * them through the claims' one MATERIALIZED CTE, and the body is a query of a WITH, as the generated documents worlds'
 * Note and Visit entries are (world-model plan's alpha.view_2 and gamma.view_1). Its login's workload reads Mine at a number (`mineAt`), a qual of the
 * view's key PostgreSQL pushes past the view's barrier, past the body's WITH, onto the body's read of Visit.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

const Clerk = str.regex("^u_[a-z]{1,8}$")

const Visit = relation("Visit", { no: int4, owner: Clerk, v: int4 }, ["no"])

/** The signed-in user, and a visit number the token bars it from. */
const Session = context.claims("Session", { sub: Clerk, barred: int4 })

/** The schema under `name`, its visitor whose entry is Mine, the read of Mine at a number and the login serving it. */
export const builtOf = (name: string) => {
	const base = schema(name, [Visit], [])
	/** The visits the signed-in user owns, but the one its token bars. */
	const mine = query(base).rule((r) => {
		const { no, owner, v: value } = v(Visit, "visit")
		return r
			.match(Visit, { no, owner, v: value })
			.match(Session, { sub: owner })
			.where(r.not(Session, { barred: no }))
			.find({ no, v: value })
	})
	const visitor = role(
		base,
		"visitor",
		{ Mine: mine },
		{ writes: {}, contexts: [Session], scope: {} }
	)
	const { Mine } = visitor.relations
	/** The visit of Mine at the number `no`. */
	const mineAt = query(visitor).rule((r) => {
		const { v: value } = v(Mine, "mine")
		return r.match(Mine, { no: param("no", int4), v: value }).find({ v: value })
	})
	const programs = { mineAt }
	return {
		schema: base,
		Visit,
		visitor,
		programs,
		login: login(base, "web", [visitor], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(visitor, programs)]
		})
	}
}

/** The installation, a template each case clones. */
export const restrictionTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "world_restriction",
	content: { programs: ["mineAt"] },
	build: (name) => {
		const built = builtOf(name)
		return { schema: built.schema, logins: [built.login] }
	},
	ambient: ordinarySession
})

/** The signed-in user, the other owner, and the numbers each owns: ann the odd ones, bob the even ones, 1 to 20. */
export const signedIn = "u_ann"
const other = "u_bob"
export const numbers = 20
export const ownerOf = (no: number): string => (no % 2 === 1 ? signedIn : other)

/** The number the signed-in user's token bars it from, one it owns. */
export const barred = 7

/** Where a case's number stands. */
export type RestrictionFeature =
	| "a visit the signed-in user owns"
	| "a visit another user owns"
	| "a visit the token bars"
	| "no visit at the number"

/** Every number of the box: each of the stored ones and one past them. */
export const restrictionGen: Gen<number> = element([
	1,
	...Array.from({ length: numbers }, (_, i) => i + 2)
])

/** The values the read answers at `no`, the model: the visit's own where the signed-in user owns it and its token
 * does not bar it, else none. */
export const visitsAnswered = (no: number): ReadonlyArray<number> =>
	no <= numbers && ownerOf(no) === signedIn && no !== barred ? [no * 10] : []

export const featureOf = (no: number): RestrictionFeature =>
	no > numbers
		? "no visit at the number"
		: no === barred
			? "a visit the token bars"
			: ownerOf(no) === signedIn
				? "a visit the signed-in user owns"
				: "a visit another user owns"
