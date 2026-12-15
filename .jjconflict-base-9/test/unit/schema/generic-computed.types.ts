/**
 * A heading holding a refinement type parameter takes computed attributes (qti-pie's level factories, generic over
 * their learner type, with a computed attribute beside the learner column): g.withComputed states no per-attribute
 * conditional over the stored heading (one a type parameter defers, refusing the heading and losing the relation's
 * rows); a stored attribute that is itself computed is refused when described (index.ts withComputed, GZ0102). Each
 * line below must type-check.
 */

import * as g from "@bjornpagen/grizzle-schema"

export const levelOf = <const Learner extends g.Refinement<string, g.Scalar, never>>(
	learner: Learner
) => {
	const Window = g.relation(
		"Window",
		g.withComputed({ child: learner, n: g.natural }, (r) => ({
			next: g.computed(g.natural, g.add(r.n, g.natural.of(1n)))
		})),
		(r) => [r.child, r.n]
	)
	const windows = g.query("windows", g.schema("probe", [Window], [])).rule((r) => {
		const { child, n, next } = r.vars({ w: Window }).w
		return r.atom(Window, { child, n, next }).project({ child, n, next })
	})
	return { Window, windows }
}

export const concrete = levelOf(
	g.refinement("ProbeLearner", g.str.matching(g.regexDotAll("^.{1,255}$")))
)
export const child: g.Refinement<"ProbeLearner", g.Text, string>["ty"] =
	concrete.Window.row.child.ty
