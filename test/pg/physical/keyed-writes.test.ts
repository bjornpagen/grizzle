/**
 * A write whose target another item of its statement binds reaches the target's rows by the key it binds, in every
 * pg_class state: a count's upkeep takes each group a write changes out of its table at the group's key (a DELETE ...
 * USING the change's rows, physical/ddl/rules.ts countedCalls), and its target is a probe of the table at that key, a
 * LATERAL subquery planned apart per changed group with the key as its parameter, read at the tuple id the probe finds
 * (sql/bind.ts Binder `written`). qti-pie's submit, under counted-empty statistics, read each such target's whole index
 * once a group (NO-ADVICE-AUDIT 2026-12-10: 6.5M rows filtered to write 20, 2.4 s a statement): advice pins an index
 * and a nested loop, never which clauses become index conditions, so the target was the loop's inner with the key in
 * its join filter (Law 2).
 *
 * Over KeyedWrites (keyed-writes.fixtures.ts): pulls and their tests, open in the pull's unit, and two counts stored by
 * their count's form, KindTally at (store, source, kind) and TestTally at the pull with a zero arm. Each case loads
 * every table with 2^19 rows in one transaction rolled back and stands every table in one pg_class state (never
 * vacuumed; counted empty, every path costing about a row; analyzed; skewed; large), then plans every routine the
 * installation installs under the advice its SET clause carries.
 *
 * Oracle: PostgreSQL 19's own plans (EXPLAIN GENERIC_PLAN, PLAN_ADVICE): Law 1, each routine's generated advice is the
 * advice it carries; Law 2, every column a read binds, a write's target among them, is in its scan's index or TID
 * condition, never a join's filter; Law 3, no alias or level named twice.
 *
 * Kill: the driven write target bound as the inner of a nested loop through its key's index, as before this property:
 * under counted-empty statistics PostgreSQL scans that index with no condition and filters the key in the join.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type KeyedFeature,
	keyedGen,
	keyedWritesTemplate,
	runKeyed
} from "#test/pg/physical/keyed-writes.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** Every routine of a count's installation binds every column it binds, a write's driven target among them, in every pg_class state. */
export const aWriteTargetAnotherItemBindsIsReachedByItsKeyInEveryPgClassState = property.exhaust(
	finite(keyedGen),
	{
		needs: { keyed: Substrate.fresh(keyedWritesTemplate) },
		situations: [
			"every table never vacuumed",
			"every table counted empty",
			"every table analyzed",
			"every table skewed",
			"every table large"
		] satisfies ReadonlyArray<Reached<KeyedFeature>>,
		check:
			({ keyed }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* keyed
					const session = yield* substrate.session({ ...ownerSession(), label: "keyed writes" })
					yield* runKeyed(drawn, value, session, (f) => c.note(f))
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's generated advice, its feedback on the supplied and its scans' conditions, under each routine's own advice in each pg_class state"
		},
		box: "every table of the counts' installation in one of the five pg_class states, 2^19 rows each",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\tconst items = [...bound, probe]\n",
				replacement: "\t\t\tconst items = [...bound]\n",
				why: "The driven target read at a tuple id no item of its statement delivers: the probe gone from its FROM, the statement reads a relation it never names."
			}
		]
	}
)
