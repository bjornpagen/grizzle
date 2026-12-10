/** What the property of keyed-writes.test.ts reads: its schema of counts, its template, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import type { BenchSession } from "#bench/harness/session.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { derivedTemplate } from "#test/pg/derived/oracle/harness.ts"
import {
	heldTransaction,
	lawsOver,
	type PgClassState,
	pgClassStates,
	plannedScope,
	routineScopes,
	type StateLoad,
	standIn
} from "#test/support/advice.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { judgeStatementsOf } from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/**
 * A store's or a source's name, a short text as qti-pie keys its counts by (a child, a package, a path): a text key's
 * comparisons cost more than an integer's, so PostgreSQL derives the changed groups by a hash, where an integer key's
 * sorted groups tipped its cost tie the other way.
 */
const Name = str.bytes(24)

/** A pull's tests, each of a kind, open in the pull's unit: qti-pie's PullTest. */
const PullTest = relation("PullTest", { store: Name, source: Name, test: int4, kind: int4 }, [
	"store",
	"source",
	"kind",
	"test"
])

/** A store's pull of a source, open: the root of the pull's unit. */
const Pull = relation("Pull", { store: Name, source: Name }, ["store", "source"])

const Base = schema(
	"KeyedWrites",
	[Pull, PullTest],
	[mutable(Pull), mutable(PullTest), unit("PullUnit", { store: Name, source: Name })]
)

/**
 * Each pull's count of its tests of each kind, stored by its count's form at (store, source, kind): its upkeep takes
 * each group a write changes out of its table at the group's key, the DELETE ... USING (<change>) whose target the
 * change's rows bind (physical/ddl/rules.ts countedCalls), the statement of qti-pie's submit that read its whole index
 * once a changed group under counted-empty statistics (NO-ADVICE-AUDIT, 2026-12-10).
 */
const KindTally = derived(
	"KindTally",
	query(Base).rule((r) => {
		const { store, source, test, kind } = v(PullTest, "t")
		return r
			.match(PullTest, { store, source, test, kind })
			.find({ store, source, kind, n: r.count() })
	})
)

/** Each pull's count of its tests, and 0 at each pull none of whose tests stands: a count with a zero arm. */
const TestTally = derived(
	"TestTally",
	query(Base)
		.rule((r) => {
			const { store, source, test, kind } = v(PullTest, "t")
			return r.match(PullTest, { store, source, test, kind }).find({ store, source, n: r.count() })
		})
		.rule((r) => {
			const { store, source } = v(Pull, "p")
			return r
				.match(Pull, { store, source })
				.where(r.not(PullTest, { store, source }))
				.find({ store, source, n: 0n })
		})
)

const Keyed = schema.extend([Base], "KeyedWrites_1", [KindTally, TestTally], [])

/** The counts' schema installed once per member: a case takes a clone of it. */
export const keyedWritesTemplate = derivedTemplate(import.meta, "keyed_writes", Keyed, "keyed_writes")

/** A case: the pg_class state every table stands in when the laws read the routines. */
export interface KeyedCase {
	readonly state: PgClassState
}

export const keyedGen: Gen<KeyedCase> = (s) => ({ state: s.draw(element(pgClassStates)) })

export type KeyedFeature = `every table ${PgClassState}`

/**
 * The rows each table loads: 2^19, a key index three levels deep, as qti-pie's counts stood at its submit (324,921 rows
 * a table). Counted empty, a descent of that index and a scan of it whole each cost about one row, the deeper descent
 * pricing a probe at the key no lower than the whole scan, so PostgreSQL holds to the scan without the key where the
 * statement leaves the choice to it; at 2^14 rows the shallower index tipped the tie to the probe.
 */
const filledRows = 2 ** 19

/**
 * Each table of the installation as a load (StateLoad): its rows g = 0 .. filledRows - 1, each column's value an
 * expression of g that keeps every key unique, every count above zero.
 */
const loadsOf = (session: BenchSession, installed: Installed): ReadonlyArray<StateLoad> => {
	const names = namesOf(installed)
	const tables = [
		{ relation: Pull, columns: { store: "'s' || g / 64", source: "'p' || g % 64" } },
		{
			relation: PullTest,
			columns: {
				store: "'s' || g / 1024",
				source: "'p' || (g / 16) % 64",
				kind: "(g / 4) % 4",
				test: "g % 4"
			}
		},
		{
			relation: KindTally,
			columns: { store: "'s' || g / 256", source: "'p' || (g / 4) % 64", kind: "g % 4", n: "1 + g % 5" }
		},
		{ relation: TestTally, columns: { store: "'s' || g / 64", source: "'p' || g % 64", n: "1 + g % 5" } }
	] as const
	return Arr.map(tables, ({ relation: r, columns }) => {
		const quoted = names.table(r)
		const fields = Object.entries(columns)
		return {
			tables: [quoted],
			units: filledRows,
			load: (from: number, to: number) =>
				Effect.asVoid(
					session.values(
						`INSERT INTO ${quoted} (${Arr.join(
							Arr.map(fields, ([f]) => names.column(r, f)),
							", "
						)}) SELECT ${Arr.join(
							Arr.map(fields, ([, sql]) => sql),
							", "
						)} FROM pg_catalog.generate_series(${from - 1}, ${to - 1}) AS g`,
						[]
					)
				)
		}
	})
}

/** The routines of `installed`'s stored relations' upkeeps, by their qualified names (test/support/judge.ts). */
const upkeepRoutines = (installed: Installed): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(judgeStatementsOf(installed.installation), (s) =>
			s.kind === "upkeep"
				? [`${s.routine.created.name.schema}.${s.routine.created.name.name}`]
				: []
		)
	)

/**
 * A case on its clone, in one transaction rolled back: every table loaded and stood in the case's state, then the plan
 * laws over every routine of the counts' upkeeps (test/support/advice.ts routineScopes, lawsOver), each planned generic
 * under the advice its SET clause carries: Law 2 holds that every column a read binds, the target of a write among
 * them, is in its scan's index or TID condition, never a join's filter.
 */
export const runKeyed = (
	c: KeyedCase,
	installed: Installed,
	session: RawSession,
	note: (feature: KeyedFeature) => void
) =>
	Effect.gen(function* () {
		note(`every table ${c.state}`)
		const problems = yield* heldTransaction(session, (held) =>
			Effect.gen(function* () {
				for (const load of loadsOf(held, installed)) {
					yield* standIn(held, load, c.state)
				}
				const found: Array<string> = []
				const upkeeps = upkeepRoutines(installed)
				const scopes = Arr.filter(
					routineScopes(installed.installation),
					(scope) =>
						scope.vehicle.kind === "routine" &&
						upkeeps.has(`${scope.vehicle.routine.schema}.${scope.vehicle.routine.name}`)
				)
				assert.ok(scopes.length > 0, "the counts' upkeeps install a routine each")
				for (const scope of scopes) {
					const planned = yield* plannedScope(held, scope)
					found.push(...lawsOver(scope, planned))
				}
				return found
			})
		)
		assert.deepEqual(problems, [], `the plan laws hold over every routine in ${c.state}`)
	})
