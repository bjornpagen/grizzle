/**
 * A relation whose heading is a type parameter is read as itself (qti-pie's learner binding, generic over the
 * application's mapping): `r.vars` and `r.atom` take it with its own variables, no cast; and a refinement's brand holds
 * for variables at any column, generic or not (a variable is invariant in its type), so another refinement's variable
 * binds no learner column. Each line must type-check, and each `@ts-expect-error` states a binding tsc must refuse.
 */

import * as g from "@bjornpagen/grizzle-schema"

/**
 * A read generic over a mapping relation of name MN and heading H: its atom reads it as itself (here of no binding: a
 * binding naming its columns is the application's, at its own heading), no cast to a relation of no name.
 */
export const mappedOf = <MN extends string, H extends g.Heading, N extends string>(
	mapping: g.Relation<MN, H, "insertOnly" | "mutable">,
	layer: g.Layer<N | MN | "Sitting">,
	Sitting: g.Relation<"Sitting", { readonly stage: typeof g.int8 }, "insertOnly">
) =>
	g.query("mapped", layer).rule((r) => {
		const { stage } = r.vars({ s: Sitting }).s
		return r.atom(mapping, {}).atom(Sitting, { stage }).project({ stage })
	})

/** The learner columns of a ledger generic over its learner type L. */
export const learnerOf = <L extends g.Refinement<string, g.Ty, string>>(learner: L) => {
	const Session = g.relation("Session", { stage: g.int8, child: learner }, (r) => [r.stage])
	const Other = g.refinement("Other", g.str.bytes(64))
	const Foreign = g.relation("Foreign", { who: Other }, (r) => [r.who])
	const L = g.schema("probe", [Session, Foreign], [])
	const own = g.query("own", L).rule((r) => {
		const { s, t } = r.vars({ s: Session, t: Session })
		return r
			.atom(Session, { stage: s.stage, child: s.child })
			.atom(Session, { stage: t.stage, child: s.child })
			.project({ stage: t.stage })
	})
	const foreign = g.query("foreign", L).rule((r) => {
		const { f } = r.vars({ f: Foreign })
		const { s } = r.vars({ s: Session })
		return (
			r
				.atom(Foreign, { who: f.who })
				// @ts-expect-error another refinement's variable binds no column of the learner's
				.atom(Session, { stage: s.stage, child: f.who })
				.project({ stage: s.stage })
		)
	})
	return { Session, own, foreign }
}

const Learner = g.refinement("Learner", g.str.bytes(64))
const Account = g.relation("Account", { sub: g.str.bytes(64), learner: Learner }, (r) => [r.sub])
const Sitting = g.relation("Sitting", { stage: g.int8 }, (r) => [r.stage])
const App = g.schema("App", [Account, Sitting], [])
export const mapped = mappedOf(Account, App, Sitting)
export const ledger = learnerOf(Learner)
