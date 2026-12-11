/**
 * A point's containment in a stay joins two stored reads of one level, and the later read is probed for each row of the
 * earlier, never read whole for each and filtered after joining. Points and stays share no variable, so the containment
 * `during @> at` alone relates them. Where the stay is read first, the point's read is probed by its B-tree at the
 * range the containment is, `at >= lower(during) AND at < upper(during)`, exactly the containment since every range
 * value is nonempty, bounded and half-open (sql/bind.ts containedBounds); where the point is read first, the stay's
 * read is probed by its GiST index at the containment itself (sql/bind.ts drivenAllen). The binder once made a probe
 * only of an equality or a B-tree comparison an earlier item drives, so both reads were whole and PostgreSQL's Nested
 * Loop filtered the containment after joining, a binding no index condition held (the plan laws' Law 2), the square of
 * the rows touched (serving's kept case of `r.pointIn(v10, v7)` between two matches sharing no variable).
 *
 * On PostgreSQL 19, over 400 to 1,000 points and stays, each stay of width 1 to 10, every table in each pg_class state
 * (test/support/advice.ts PgClassState), each program as a served Db of the full world runs it, under the advice it
 * carries.
 *
 * Oracle: the host's pairs, each stay's points among the stored ones, and a bound: the rows the plan's nodes touch over
 * their loops, those they return and those their filters remove, at most the rows stored and their pairs for each node;
 * and the plan laws over the read's flight (test/support/advice.ts servedRun).
 *
 * Features: each program, the stay matched first and the point matched first; every table in each pg_class state.
 */
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type PointInRangeFeature,
	pointInRangeTemplate,
	runStayed,
	stayedGen
} from "#test/pg/lower-shapes/point-in-range.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The pairs of a stay and a point it holds are read by a probe of the later read for each row of the earlier. */
export const theStaysAndThePointsTheyHoldAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier =
	property.explore(stayedGen, {
		needs: { stored: Substrate.rolledBack(pointInRangeTemplate) },
		situations: [
			"the stay matched first",
			"the point matched first",
			"the stay matched first, the points derived",
			...Arr.map(pgClassStates, (s) => `with every table ${s}` as const)
		] satisfies ReadonlyArray<PointInRangeFeature>,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.flatMap(stored, (clone) => runStayed(clone, drawn, c)),
		oracle: {
			kind: "universal",
			name: "the host's pairs, and bound: the rows the plan's nodes touch over their loops at most the rows stored and their pairs for each node"
		},
		budget: { floor: 2, steered: 40 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/lower-shapes/point-in-range.test.ts#theStaysAndThePointsTheyHoldAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier:7f.0:0.0.0.0"
				),
				reason:
					"400 points and stays of width 1, the stay matched first, every table never vacuumed: the point's read was whole and PostgreSQL's Nested Loop filtered `r1.during @> r2.at` after joining, a binding no index condition held (the plan laws' Law 2), red at main 33443a16",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/lower-shapes/point-in-range.test.ts#theStaysAndThePointsTheyHoldAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier:7f.0:0.0.1.0"
				),
				reason:
					"400 points and stays of width 1, the point matched first, every table never vacuumed: the stay's read was whole and PostgreSQL's Nested Loop filtered `r2.during @> r1.at` after joining, a binding no index condition held (the plan laws' Law 2), red at main 33443a16",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/lower-shapes/point-in-range.test.ts#theStaysAndThePointsTheyHoldAreReadByAProbeOfTheLaterReadForEachRowOfTheEarlier:ae.3:0.0.2.0"
				),
				reason:
					"400 points and stays of width 1, the stay matched first and the points read through a derived union joined to it by their zones too, every table never vacuumed: the derived table was joined as a set by a hash at the zones and PostgreSQL's Hash Join filtered `r2.during @> r3.c28` after joining, a binding of a stored read no index condition holds (the plan laws' Law 2), red at main ee0c61ed",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\tconst bounds = containedBounds(c, written, table, before)\n",
				replacement: "\t\t\t\tconst bounds = undefined\n",
				why: "A containment of the point in an earlier stay stays a containment: no index of the point's read holds it, so the read is whole and PostgreSQL's Nested Loop filters it after joining, the square of the rows."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\t\t\ttable === undefined ? undefined : drivenAllen(table, written, stated.flat(), before, drives)\n",
				replacement: "\t\t\tundefined\n",
				why: "A stay's containment of an earlier point makes no probe: the stay's read is whole and PostgreSQL's Nested Loop filters the containment after joining, the square of the rows."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t\t\t\t\tdriving === "sought" || !joining.every(this.#hashes) ? "many" : "key"\n',
				replacement: '\t\t\t\t\t\t\tdriving === "sought" ? "many" : "key"\n',
				why: "A derived table joined to an earlier item by a containment beside an equality a hash class serves is derived once and joined as a set by a hash at the equality, which leaves the containment a filter after joining, every pair of the zone read."
			}
		]
	})
