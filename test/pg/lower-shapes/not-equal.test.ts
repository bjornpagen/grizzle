/**
 * A `<>` joins two stored reads of one level, and the later read is probed for each row of the earlier, its B-tree
 * twice, below the earlier row's value and above it, never read whole for each and filtered after joining. Marks and
 * posts share no variable, so `mark.at <> post.at` alone relates them. Every value of a B-tree's type is below, equal
 * to or above any other of it, one of the three (nbtree's strategies, a NULL none), so `x < v` and `x > v` hold of
 * disjoint rows whose union is exactly those `x <> v` holds of (sql/bind.ts drivenSplit). The binder once made a probe
 * only of an equality, a B-tree comparison, a containment or an Allen relation an earlier item drives, so both reads
 * were whole and PostgreSQL's Nested Loop filtered the `<>` after joining, a binding no index condition held (the plan
 * laws' Law 2), the square of the rows touched whatever the pairs (serving's kept case of `r3.bool <> r2.regexeqsel`
 * between two matches sharing no variable).
 *
 * On PostgreSQL 19, over 400 to 1,000 marks and posts, most of both at one place, every table in each pg_class state
 * (test/support/advice.ts PgClassState), each program as a served Db of the full world runs it, under the advice it
 * carries.
 *
 * Oracle: the host's pairs, each mark and post whose places differ, and a bound: the rows the plan's nodes touch over
 * their loops, those they return and those their filters remove, at most the rows stored and the pairs for each node;
 * and the plan laws over the read's flight (test/support/advice.ts servedRun).
 *
 * Features: each program, the mark matched first and the post matched first; every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type NotEqualFeature,
	notEqualTemplate,
	placedGen,
	runPlaced
} from "#test/pg/lower-shapes/not-equal.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The pairs of a mark and a post at different places are read by a probe of the later read for each row of the earlier. */
export const theMarksAndThePostsAtOtherPlacesAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier =
	property.explore(placedGen, {
		needs: { stored: Substrate.rolledBack(notEqualTemplate) },
		situations: [
			"the mark matched first",
			"the post matched first",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<NotEqualFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runPlaced(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's pairs, and bound: the rows the plan's nodes touch over their loops at most the rows stored and the pairs for each node"
		},
		budget: { floor: 2, steered: 40 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/not-equal.test.ts#theMarksAndThePostsAtOtherPlacesAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier:7f.0:0.0.0.0"
				),
				reason:
					"400 marks and posts, one of each apart from the rest, the mark matched first, every table never vacuumed: the post's read was whole and PostgreSQL's Nested Loop filtered `r1.at <> r2.at` after joining, a binding no index condition held (the plan laws' Law 2), red at main ee0c61ed",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/lower-shapes/not-equal.test.ts#theMarksAndThePostsAtOtherPlacesAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier:7f.0:0.0.1.0"
				),
				reason:
					"400 marks and posts, one of each apart from the rest, the post matched first, every table never vacuumed: the mark's read was whole and PostgreSQL's Nested Loop filtered the `<>` after joining, a binding no index condition held (the plan laws' Law 2), red at main ee0c61ed",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t: drivenSplit(\n\t\t\t\t\t\ttable,\n\t\t\t\t\t\twritten,\n\t\t\t\t\t\tstated.flat(),\n\t\t\t\t\t\tbindings,\n\t\t\t\t\t\townRange === undefined ? { kind: "unranged" } : { ...ownRange, kind: "ranged" },\n\t\t\t\t\t\tbefore,\n\t\t\t\t\t\tdrives\n\t\t\t\t\t)\n',
				replacement: "\t\t\t\t: undefined\n",
				why: "A `<>` an earlier item drives splits no read: the later read is whole and PostgreSQL's Nested Loop filters the `<>` after joining, the square of the rows whatever the pairs."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\treturn [[below(only)], [above(only)]]\n",
				replacement: "\t\treturn [[below(only)]]\n",
				why: "A split around one point keeps its lower half alone: the pairs whose later value is above the earlier row's are lost."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\treturn [[below(only)], [above(only)]]\n",
				replacement: "\t\treturn [[above(only)]]\n",
				why: "A split around one point keeps its upper half alone: the pairs whose later value is below the earlier row's are lost."
			}
		]
	})
