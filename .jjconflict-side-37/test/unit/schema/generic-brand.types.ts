/**
 * A refinement keeps its brand through a relation whose column's type is a type parameter (qti-pie's level factories,
 * generic over their learner type): inside the factory and at its instantiation, a term of another refinement binds
 * no column of the learner's, though Slot relates a generic column through its constraint (rule.ts SameBrand). Each
 * `@ts-expect-error` states a binding tsc must refuse (an unused directive is itself an error, so a form that loosens
 * fails the typecheck).
 */

import * as g from "@bjornpagen/grizzle-schema"

export const levelOf = <const Learner extends g.Refinement<string, g.Scalar, never>>(
	learner: Learner
) => {
	const TestSession = g.relation("TestSession", { child: learner, n: g.natural }, (r) => [
		r.child,
		r.n
	])
	const Other = g.refinement("Other", g.str.matching(g.regexDotAll("^.{1,9}$")))
	const Foreign = g.relation("Foreign", { who: Other }, (r) => [r.who])
	const L = g.schema("probe", [TestSession, Foreign], [])
	const own = g.query("own", L).rule((r) => {
		const { s, t } = r.vars({ s: TestSession, t: TestSession })
		return r
			.atom(TestSession, { child: s.child, n: s.n })
			.atom(TestSession, { child: s.child, n: t.n })
			.project({ n: t.n })
	})
	const foreign = g.query("foreign", L).rule((r) => {
		const { f } = r.vars({ f: Foreign })
		const { s } = r.vars({ s: TestSession })
		return (
			r
				.atom(Foreign, { who: f.who })
				// @ts-expect-error another refinement's term binds no column of the learner's
				.atom(TestSession, { child: f.who, n: s.n })
				.project({ n: s.n })
		)
	})
	return { TestSession, Foreign, L, own, foreign }
}

const level = levelOf(g.refinement("ProbeLearner", g.str.matching(g.regexDotAll("^.{1,255}$"))))

export const outside = g.query("outside", level.L).rule((r) => {
	const { f } = r.vars({ f: level.Foreign })
	const { s } = r.vars({ s: level.TestSession })
	return (
		r
			.atom(level.Foreign, { who: f.who })
			// @ts-expect-error at the instantiation too
			.atom(level.TestSession, { child: f.who, n: s.n })
			.project({ n: s.n })
	)
})
