/**
 * A whole rule's witness reads a group its query folds as a group, never as one row (analysis/theory/query.ts
 * witnesses): an occurrence of both polarities, which only an aggregate reads (RelationRead), stands among the witness's
 * `present` and `absent`, never among its `rows`, so the borrow rules (analysis/isolation/borrows.ts memberBorrows) never
 * take a writer's one row of the group for the one occurrence its write makes true. Over GroupWitness
 * (group-witness.fixtures.ts): T immutable, keyed by its package first and under no declared unit, a whole check over
 * each package's count, sum, min or max of T's rows, or over each row of T apart, and a writer that inserts T alone.
 *
 * Each transaction judges the rule at COMMIT under a snapshot of its own, so two that each insert a row of one package
 * both pass a check over its count before either commits, and together break it, unless a lock holds the group: the
 * group's rows are read by every judge of it, never one row of the writer's own, and no borrow holds a group of a
 * relation under no unit.
 *
 * Oracle: universal: a writer of rows a whole check reads as a group is refused at T's law (BorrowRefused), and one whose
 * row a whole check reads as one row of a match is served, borrowing nothing.
 *
 * Features: a count, a sum, a min, a max, and one row of a match.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	drawnGen,
	type GroupWitnessFeature,
	runProved
} from "#test/unit/analysis/isolation/group-witness.fixtures.ts"

/**
 * A writer of rows a whole rule folds, under no unit, is refused at the rule's law, and a writer of rows it reads one at
 * a time is served, borrowing nothing.
 */
export const aWholeRulesWitnessReadsAGroupItFoldsAsAGroupSoAnInsertOnlyWriterOfItUnderNoUnitIsRefused =
	property.exhaust(finite(drawnGen), {
		box: "one or two statements, the relations in the unit, each relation's grant and each law's shape, tie and hold",
		needs: {},
		situations: [
			"a count",
			"a sum",
			"a min",
			"a max",
			"one row of a match"
		] satisfies ReadonlyArray<GroupWitnessFeature>,
		check: (_, c) => (drawn) => runProved(drawn, c),
		oracle: {
			kind: "universal",
			name: "a writer of rows a whole check reads as a group is refused at T's law, one whose row it reads as one row of a match served, borrowing nothing"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/query.ts",
				original:
					'\t\t\tconst [first, ...rest] = at(["positive"])\n\t\t\treturn [\n\t\t\t\t{\n\t\t\t\t\trows:\n\t\t\t\t\t\tfirst === undefined\n\t\t\t\t\t\t\t? mapNonEmpty(rule.reads, unclassed)\n\t\t\t\t\t\t\t: [first, ...rest],\n\t\t\t\t\tpresent: at(["both"]),',
				replacement:
					'\t\t\tconst [first, ...rest] = at(["positive", "both"])\n\t\t\treturn [\n\t\t\t\t{\n\t\t\t\t\trows:\n\t\t\t\t\t\tfirst === undefined\n\t\t\t\t\t\t\t? mapNonEmpty(rule.reads, unclassed)\n\t\t\t\t\t\t\t: [first, ...rest],\n\t\t\t\t\tpresent: [],',
				why: "A read a whole rule folds stands among its witness's rows, one row of a match, as before: the writer's one row of the group is the one occurrence its write makes true, so a writer beside a whole check over a count, a sum, a min or a max is served with no borrow, and two of its calls break the check together."
			}
		]
	})
