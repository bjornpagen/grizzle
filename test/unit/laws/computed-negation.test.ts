/**
 * A containment whose source computes the fields it pairs from its variables, `Type.base(child)`, a greatest or a function of
 * a text, compiles to its installation (check/checker.ts #negatedTerm): its violation query negates the target at the
 * source's terms, each computed from the variables of the source's rule, and a negated binding of such a term is a
 * variable of the negated region correlated with the value the term computes from each row, as a text's digest is, so
 * the anti-join seeks the target's column at it. Refused before ("relational negation over a computed binding of
 * variable region.child"): metis's DemandedSitting(child, stage), each demand's Type.base of its child and stage,
 * contained in EssaySittingKey(child, number), stopped metis's generate at OpsViews on grizzle cb4fe6e6.
 *
 * Property: over every case, the schema compiles to its installation.
 *
 * The box: Demand(child: Learner, stage: Stage, item), Learner a domain over a lowercase text and Stage one over int8,
 * and Key(child, number) of their bases; Demanded, each demand's child and stage computed by one head, Type.base of
 * each, the greatest of the stage's base and one, or the child's base lowercased; and Demanded's (child, stage)
 * contained in Key's (child, number), Key insert-only, or for the bases mutable too. metis's shape, the bases into a
 * mutable key, is a case of the box.
 *
 * Oracle: the builders' admission, a schema schema.extend builds compiles to its installation.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseGen, type Feature, judged } from "#test/unit/laws/computed-negation.fixtures.ts"

/** A containment of a source computing its paired fields from its variables compiles. */
export const aContainmentOfASourceComputingItsPairedFieldsFromItsVariablesCompiles = property.exhaust(
	finite(caseGen),
	{
		needs: {},
		situations: [
			"base",
			"greatest",
			"lowercase",
			"a mutable target",
			"an insert-only target",
			"metis's demanded sitting"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c) => (drawn) => Effect.sync(() => judged(drawn, (f) => c.note(f))),
		oracle: {
			kind: "specification",
			name: "the builders' admission: a schema schema.extend builds compiles to its installation"
		},
		box: "Demanded over Demand, its child and stage computed by Type.base, a greatest or a lowercase, contained in an insert-only or mutable Key",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original:
					'\t\treturn term.expr.deps.nodes.includes(left.id)\n\t\t\t? { kind: "computed", column, type: col.type, value: term.expr }\n',
				replacement:
					'\t\treturn term.expr.deps.nodes.includes(left.id)\n\t\t\t? refuse("UnsupportedOperation", at, "relational negation over a computed binding")\n',
				why: "A negated binding computed from the rule's variables is refused, as before: every containment of the box is refused at its violation query, the case's schema compiles to no installation."
			}
		]
	}
)
