/**
 * A level factory generic over its learner type (qti-pie's ledger levels, LEDGER-NEXT bb8bb6ac), held by the type
 * checker: a relation whose column is typed by a refinement type parameter types its rules as any column does (an
 * atom binding it, a head projecting it), and its variable carries the refinement's own type, so a term of another
 * type is refused where the learner is required: the nominal guarantee the learner scope rests on.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const levelOf = <const Learner extends g.Refinement<string, g.Scalar, never>>(
	learner: Learner
) => {
	const Attempt = g.relation(
		"Attempt",
		{ child: learner, n: g.natural, note: g.str.bytes(10) },
		(r) => [r.child, r.n]
	)
	/** A read scoped to the learner: its term must be of exactly the learner's type. */
	const scopedBy = <V extends string>(term: g.Expr<Learner["ty"], V>) => term
	const attempts = g.query("attempts", g.schema("probe", [Attempt], [])).rule((r) => {
		const { child, n, note } = r.vars({ a: Attempt }).a
		scopedBy(child)
		// @ts-expect-error a text is no learner
		scopedBy(note)
		return r.atom(Attempt, { child, n, note }).project({ child, n })
	})
	return { Attempt, attempts }
}

export const concrete = levelOf(
	g.refinement("ProbeLearner", g.str.matching(g.regexDotAll("^.{1,255}$")))
)
