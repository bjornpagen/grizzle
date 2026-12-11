/**
 * Sides are partial projections, and fin.md §5.1 lowers every law over them by one set of rules, each read here from
 * the installation's DDL by structure, never by its text:
 *
 * - the guarded term of a selected side, the one over its earliest field (its primary key's first), and every pred
 *   term, is a law column of its own, `GENERATED ALWAYS AS (CASE WHEN φ THEN t END) STORED`: its WHEN reads exactly
 *   the selection's fields, and for pred(x) x alone (x > 0), and its THEN reads exactly the term's field (x - 1 for
 *   pred). Every other field term is its field's own column, a side over every fact's too, since one null column keeps
 *   a row out of a key and a reference;
 * - a law column is typed by its field's base type, never a domain;
 * - a key is one UNIQUE over exactly its side's columns;
 * - a containment is one FOREIGN KEY from its left side's columns to its right side's, in term order, into a key over
 *   exactly the referenced columns, and an index leads with its referencing columns;
 * - a target selection that fixes a field to a constant is a constant law column on the source, NOT NULL and reading no
 *   field, which the reference carries after its terms into the target's superkey over its terms and that field: one
 *   such UNIQUE however many constants reference it, so the target needs no index per constant; but where the target's
 *   own columns, its terms under its selection, cost the schema fewer indexes and columns, the reference meets those,
 *   under a UNIQUE the target's key implies too, with no constant (laws/model/plan.ts takingShared): two containments
 *   into one constant selection share its one law column and UNIQUE, where the superkey would cost a constant on each
 *   source;
 * - a foreign key is DEFERRABLE INITIALLY DEFERRED exactly when it lies on a cycle of the references or its target
 *   holds a field beside the referenced ones, which a write can replace at the key; otherwise it is NOT DEFERRABLE;
 * - mirrors(a, b) is sugar: it installs exactly what contained(a, b) and contained(b, a) install.
 *
 * The search draws one law over five relations: a key over Item's owner and its code or pred(at), a containment of
 * Item's owner, and its code into a superkey, into Owner's id and rank, a set of references among three relations of
 * their keys and fields, or mirrors of Owner or Item with Profile. Every Item side is over every fact or a drawn
 * selection, a boolean field fixed, a code compared, or both; every Owner side over every fact, a drawn comparison or
 * range of rank, or a fixed live, beside a second constant selection from Note or none. The oracle is §5.1 turned into
 * a checker of the drawn law's DDL.
 *
 * `NULLS DISTINCT` and `MATCH SIMPLE` are the printer's spelling of every UNIQUE and FOREIGN KEY node, so no structure
 * here holds them. A containment whose target a cascade feeds is deferred too, which no law of this box does.
 *
 * Features: a key over fields, a selected side, a pred term or a selected pred term; a containment, into a superkey,
 * from or into a selected side, into a constant selection; two constant selections of one target, and two
 * containments into one constant selection at its own column; a reference on a
 * cycle, into a replaceable target, or off every cycle into a key no write replaces; mirrors over whole relations or a
 * selected side; and each Item selection.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	checkContainment,
	checkKey,
	checkReferences,
	containmentsOf,
	type Feature,
	installed,
	lawSpace,
	Reading,
	situations,
	statementsOf
} from "#test/unit/laws/model/projection.fixtures.ts"

/**
 * Partial projections lower by §5.1's rules every drawn law installs its DDL: generated CASE columns, keys and
 * references over them, constant columns, deferral, and mirrors as its containments.
 *
 * @limitKind derived
 * @owner test/unit/laws/model/projection.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 8, a quarter of 32, its suite's before it was a property (test/unit/laws/model/projection.test.ts
 *   at 4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (projection.fixtures.ts lawSpace, a law written for each situation and each pair of facets), and the
 *   runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no
 *   situation is pending after as many steered cases as there are situations
 */
export const partialProjectionsLowerBy51sRulesEveryDrawnLawInstallsItsDDLGeneratedCASEColumnsKeysAndReferencesOverThemConstantColumnsDeferralAndMirrorsAsItsContainments =
	property.explore(lawSpace, {
		needs: {},
		budget: { floor: 8, steered: situations.length },
		situations: situations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (law) =>
			Effect.sync(() => {
				const installation = installed(statementsOf(law))
				const at = new Reading(installation)
				switch (law.kind) {
					case "key":
						return checkKey(law, at, c)
					case "containment":
						return checkContainment(law, at, c)
					case "references":
						return checkReferences(law, at, c)
					case "mirrors":
						if (law.left.kind === "Item" && law.left.selection.kind !== "every") {
							c.note("mirrors over a selected side")
							c.note(`selection: ${law.left.selection.kind}`)
						} else {
							c.note("mirrors over whole relations")
						}
						assert.deepEqual(
							installation.statements,
							installed(containmentsOf(law.left)).statements,
							"mirrors installs exactly its two containments"
						)
				}
			}),
		oracle: {
			kind: "specification",
			name: "fin.md §5.1's lowering rules as a checker of the installation's DDL"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/tables.ts",
				original: "\t\t\t\t\t!referenced.has(keyTuple(scalarKeySet(o.relation.name, o.columns)))\n",
				replacement: "\t\t\t\t\ttrue\n",
				why: "A key a foreign key references installed as a unique index of the rows where its law columns hold a value (physical/ddl/tables.ts referenced), which PostgreSQL references no partial index of: a containment into a selected side finds no UNIQUE constraint over its target's columns; the containment's key fails."
			},
			{
				file: "packages/engine/src/physical/ddl/tables.ts",
				original: "\t\t\t\t\tisNonEmpty(nullable) &&\n",
				replacement: "\t\t\t\t\tisNonEmpty(nullable) && false &&\n",
				why: "Every key over law columns NULL outside a selection installed as the UNIQUE of every row (physical/ddl/tables.ts nullSkippingUnique), though no foreign key references it: its index holds an entry for each row outside the selection, which it compares with none; the key's null-skipping unique index fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\treturn { conjuncts: side.selection.conjuncts.filter((c) => !guarded.has(c.text)) }\n",
				replacement: "\treturn side.selection\n",
				why: "A selection of at above zero beside pred(at) guarded on the side's earliest term too (laws/model/plan.ts statedSelection), though pred(at)'s column is NULL exactly where it fails: the key over the owner and pred(at) installs a second law column; the key's law columns fail."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\treturn { conjuncts: side.selection.conjuncts.filter((c) => !guarded.has(c.text)) }\n",
				replacement:
					"\treturn { conjuncts: side.selection.conjuncts.some((c) => guarded.has(c.text)) ? [] : side.selection.conjuncts }\n",
				why: "A selection one conjunct of which pred(at) states dropped whole (laws/model/plan.ts statedSelection): live and at above zero beside pred(at) leaves the owner unguarded, so the key holds apart the facts that are not live; the key's law columns fail."
			},
			{
				file: "packages/engine/src/laws/model/model.ts",
				original:
					"\t\t\t\tonCycle(fk.relation.name, fk.target.name) ||\n\t\t\t\tfk.target.fields.some((c) => !fk.targetFields.includes(c))",
				replacement: "\t\t\t\tonCycle(fk.relation.name, fk.target.name)",
				why: "A foreign key the schema-wide rule decides is never deferred though its target holds a field beside the referenced ones (laws/model/model.ts deferral)."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\t\tterm.kind === guarded.kind && term.column === guarded.column ? stated : everyRow\n",
				replacement: "\t\tstated\n",
				why: "Every term of a selected side is a law column under its selection (laws/model/plan.ts sideColumns), so a write computes the selection once per term of every side, as qti's interaction_attribute computed its 12 selections over 72 columns, a row-function call each."
			}
		]
	})
