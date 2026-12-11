import { assert } from "@bjornpagen/testing/assert"
/**
 * A containment's check probes its target once per distinct key a write names, never once per row it writes. The bound
 * from first principles: a statement's source rows name some set of target keys, and the law asks only that each
 * stands, so the check reads each distinct key once, one descent of the target's key index, whatever the number of
 * rows naming it; a probe per row is O(rows) descents where O(keys) suffice, 4,000 for one key (qti-pie's timeback:
 * a publish of 68,998 references probed each content target once or twice per reference).
 *
 * On PostgreSQL 19, over DistinctProbes (distinct-probes.fixtures.ts): S(g, n) contained by g in four targets, each a
 * kind of check: E, closed, its every field its key's, held by its probes at the statement; B, closed, with a field
 * beyond its key, its probes parking an unmet key for COMMIT; M, mutable, held by its row triggers at COMMIT, one probe per row, whose searches this property does not bound;
 * K, closed and keyed by (g, kind), which no key holds apart at g, the set judge's at COMMIT. Each case
 * writes the targets at `keys` units, then `rows` source rows by one INSERT spread over the units, and runs the checks
 * as at COMMIT; it counts each target's index searches across the insert and the checks
 * (pg_stat_get_xact_numscans, one per B-tree descent). Counted, never timed. Its red, at 997ed376: 64 searches of
 * every target for 64 rows at one key, a foreign key's probe of each row (ri_triggers.c ri_FastPathCheck), a row
 * trigger's of each row, and the judge's NOT EXISTS before its DISTINCT; here one.
 *
 * Oracle: universal, the bound: each target's indexes are searched at most once per distinct key the rows name.
 *
 * Across transactions, the same check takes no lock on the target's row: two writers each inserting a source row at one
 * unit, both open, leave each target's row there unlocked (xmax 0), where a foreign key's FOR KEY SHARE from each made
 * the row's xmax a MultiXact (red at 997ed376: E's and B's rows at MultiXact 1), its members in the shared SLRU and
 * the heap page dirtied by every writer. A closed target loses no row, so its probe needs no lock (FK option 1's
 * refinement); a mutable target's losses are probed at COMMIT, under its unit's borrow for a served write.
 *
 * Features: each case's shape, one row, many at one key, many at a few keys, each at its own key.
 */
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type DistinctCase,
	distinctCases,
	distinctTemplate,
	lockedByTwoWriters,
	type ParkedCase,
	parked,
	parkedCases,
	searched,
	targets
} from "#test/pg/laws/distinct-probes.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A case's feature: its rows and the distinct keys they name. */
type DistinctFeature = `${number} rows at ${number} keys`

const featureOf = (c: DistinctCase): DistinctFeature => `${c.rows} rows at ${c.keys} keys`

/**
 * A write's containment checks search each target's indexes at most once per distinct key its rows name, into a closed
 * target checked at the statement or at COMMIT and into a mutable one alike.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aContainmentsCheckSearchesItsTargetAtMostOncePerDistinctKeyTheWriteNamesNeverOncePerRow =
	property.exhaust(
		finite((s) => s.draw(element(distinctCases))),
		{
			needs: { distinct: Substrate.rolledBack(distinctTemplate) },
			situations: Arr.map(distinctCases, featureOf) satisfies ReadonlyArray<
				Reached<DistinctFeature>
			>,
			check:
				({ distinct }, c) =>
				(drawn) =>
					Effect.gen(function* () {
						const { connection, value } = yield* distinct
						const counts = yield* searched(value, connection, drawn)
						assert.ok(
							Arr.every(counts, (t) => t.searches <= drawn.keys),
							`${featureOf(drawn)}: ${Arr.join(
								Arr.map(counts, (t) => `${t.target} searched ${String(t.searches)} times`),
								"; "
							)}, past one search per distinct key, ${String(drawn.keys)}`
						)
						c.note(featureOf(drawn))
					}),
			oracle: {
				kind: "universal",
				name: "bound: each target's indexes are searched at most once per distinct key the written rows name"
			},
			box: "five shapes of one INSERT of 1 to 4,096 source rows over 1 to 256 keys, into a closed target checked at the statement, one checked at COMMIT, and a mutable one",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original:
						'\t\treturn { kind: "judged", rule: probedRuleOf(law, d), holder: { kind: "probes", timing } }\n',
					replacement: "\t\treturn unchangingNative\n",
					why: "A plain containment into a closed target is its foreign key again, PostgreSQL's probe and FOR KEY SHARE of each row: E and B are searched once per row, and two writers share their rows as a MultiXact; the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/dedup/policy.ts",
					original:
						'\tnode.kind === "SemiJoin" || node.kind === "AntiJoin" ? node.left : undefined\n',
					replacement: "\tundefined\n",
					why: "A duplicate elimination owed on an anti-join sits on it again, after its NOT EXISTS: each probe block over many rows, the statement probes' and the judge's, descends its target once per row; the property fails."
				}
			]
		}
	)

/**
 * Two concurrent writers naming one target row each run their checks without locking it, so no MultiXact forms on it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const twoConcurrentWritersNamingOneTargetRowCheckItWithoutLockingItSoNoMultiXactForms =
	property.exhaust(
		finite(() => targets.length),
		{
			needs: { distinct: Substrate.fresh(distinctTemplate) },
			situations: ["two writers at one key"] satisfies ReadonlyArray<
				Reached<"two writers at one key">
			>,
			check:
				({ distinct }, c) =>
				() =>
					Effect.gen(function* () {
						const { substrate, value } = yield* distinct
						const first = yield* substrate.session({ ...ownerSession(), label: "first" })
						const second = yield* substrate.session({ ...ownerSession(), label: "second" })
						const locked = yield* lockedByTwoWriters(value, [first, second])
						assert.ok(
							Arr.every(locked, (t) => t.xmax === "0"),
							`two writers at one key: ${Arr.join(
								Arr.map(locked, (t) => `${t.target}'s row has xmax ${t.xmax}`),
								"; "
							)}, past 0: a check locked the row`
						)
						c.note("two writers at one key")
					}).pipe(Effect.scoped),
			oracle: {
				kind: "universal",
				name: "no lock: a target row two open writers' checks read keeps xmax 0"
			},
			box: "two open writers, each one source row at unit 1, every target's row there committed before",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/laws/model/plan.ts",
					original:
						'\t\treturn { kind: "judged", rule: probedRuleOf(law, d), holder: { kind: "probes", timing } }\n',
					replacement: "\t\treturn unchangingNative\n",
					why: "A plain containment into a closed target is its foreign key again, PostgreSQL's probe and FOR KEY SHARE of each row: E and B are searched once per row, and two writers share their rows as a MultiXact; the property fails."
				}
			]
		}
	)

/**
 * A statement's rows a deferred containment parks for COMMIT are refused there only where a row still standing names a
 * key its target lacks: P's rows at units 1 and 2, B holding 1 alone, commit once the row at 2 is deleted, and are
 * refused under 23503 while it stands. Its red, the parked rows judged whole at COMMIT: the block found unit 2 unmet and
 * the row at 1 standing, two facts of two rows, and refused a lawful transaction (Neon,
 * research/agent-raw/contain-distinct/p2-review/q2-update).
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aParkedStatementsRowsAreRefusedAtCommitOnlyWhereARowStillStandingNamesAnUnmetKey =
	property.exhaust(
		finite((s) => s.draw(element(parkedCases))),
		{
			needs: { distinct: Substrate.rolledBack(distinctTemplate) },
			situations: parkedCases satisfies ReadonlyArray<Reached<ParkedCase>>,
			check:
				({ distinct }, c) =>
				(drawn) =>
					Effect.gen(function* () {
						const { connection, value } = yield* distinct
						const code = yield* parked(value, connection, drawn)
						assert.equal(
							code,
							drawn === "the unmet row deleted" ? undefined : "23503",
							`${drawn}: the checks at COMMIT`
						)
						c.note(drawn)
					}),
			oracle: {
				kind: "specification",
				name: "the law at COMMIT: refused exactly where a P row standing names a unit B lacks"
			},
			box: "P's rows at units 1 and 2 over B's row at 1, the row at 2 deleted or kept before COMMIT",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/rules.ts",
					original:
						'\t\t\t\t\t\t\t\tparams.map((p): Expr => ({ kind: "plVar", name: p.variable }))\n',
					replacement: '\t\t\t\t\t\t\t\tparams.map((p) => field("NEW", p.variable))\n',
					why: "The park's rows judged whole at COMMIT, the row at 2 deleted among them: the block finds unit 2 unmet and the row at 1 standing and refuses the lawful transaction; the deleted case fails."
				}
			]
		}
	)
