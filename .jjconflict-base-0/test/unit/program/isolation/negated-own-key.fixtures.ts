/** What negated-own-key.test.ts reads: its drawn login, compiled for READ COMMITTED as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

const Name = str.regex("^[a-z]{1,8}$")

/** An hour a bell chimes at, keyed by both, insert-only and in no unit, as den's census writes it, in a schema of each
 * case's own, its role in that one login. */
const Hour = relation("Hour", { at: int8, bell: Name }, ["at", "bell"])

/**
 * Where the census's negation stands: at the key its row is inserted at, `Hour(at, bell)`, which the insert's
 * arbitration decides; or at another key, `Hour(other, bell)`, an absence another call's insert of that key can change.
 */
export type Negated = "the inserted row's own key" | "another key of the relation"

const negations = [
	"the inserted row's own key",
	"another key of the relation"
] as const satisfies ReadonlyArray<Negated>

export const negatedGen: Gen<Negated> = element(negations)

/**
 * den's census (test/pg/served/empty-level.fixtures.ts): the insert into Hour of the row the request's parameters
 * state, where Hour holds no row at the negation's key, a rule's `r.not`, which lowers to a NOT EXISTS over a derived
 * table of Hour.
 */
export const censusLogin = (negated: Negated) => {
	const base = schema(
		negated === "the inserted row's own key" ? "NegatedOwnKey" : "NegatedOtherKey",
		[Hour],
		[]
	)
	const den = role(base, "den", { Hour }, { writes: { Hour: "insert" }, contexts: [], scope: {} })
	const hourOf = query(schema.empty).rule((r) =>
		r.find({ at: param("at", int8), bell: param("bell", Name) })
	)
	const census = ChangeSet.empty(den).insert(
		Hour,
		query(den).rule((r) => {
			const derived = hourOf.bind({
				at: param("hourAt", int8),
				bell: param("hourBell", Name)
			})
			const { at, bell } = v(derived, "derived")
			return r
				.match(derived, { at, bell })
				.where(
					r.not(Hour, {
						at: negated === "the inserted row's own key" ? at : param("otherAt", int8),
						bell
					})
				)
				.find({ at, bell })
		})
	)
	return changeLogin(
		login(base, "desk", [den], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(den, { census })]
		})
	)
}
