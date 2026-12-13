/**
 * A stored relation's deleter (physical/ddl/tid-delete.ts) under a concurrent writer, at READ COMMITTED: a session B
 * that changes a row of the handed set after the deleter's cursor took its snapshot and before it locked the row, B
 * committing while the deleter waits on that row's lock, PostgreSQL's EvalPlanQual rechecking the cursor's keyed read
 * at the row's latest version (nodeLockRows.c), each case its outcome:
 *
 * - B deletes the row: the deleter skips it, no error;
 * - B moves the row's key out of the set: the recheck fails, the deleter skips it, and the row survives at its new key;
 * - B changes the row and keeps it in the set: the deleter deletes it at its latest version.
 *
 * Every other handed row is deleted. The interleaving is held by a lock wait, never a sleep: B takes the row's lock
 * first, uncommitted, the deleter's call is forked and awaited blocked on B (substrate/barrier.ts awaitBlockedBy), and
 * only then does B commit.
 *
 * Oracle: the specification, Neon r22's EvalPlanQual review (pm-blockers/neon/r22/b1-epq/review.md).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { tidDeleterFunction } from "#compiler/physical/ddl/tid-delete.ts"
import { objectName } from "#compiler/sql/build.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { blockedBefore } from "#test/support/substrate/barrier.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

type Writer = "B deletes the row" | "B moves the row's key out" | "B keeps the row in the set"

const writers = [
	"B deletes the row",
	"B moves the row's key out",
	"B keeps the row in the set"
] as const satisfies ReadonlyArray<Reached<Writer>>

/** What B does to the row at key (3, 'a'), uncommitted until the deleter waits on it. */
const writes: { readonly [W in Writer]: (table: string) => string } = {
	"B deletes the row": (t) => `DELETE FROM ${t} WHERE k1 = 3 AND k2 = 'a'`,
	"B moves the row's key out": (t) => `UPDATE ${t} SET k1 = 103 WHERE k1 = 3 AND k2 = 'a'`,
	"B keeps the row in the set": (t) => `UPDATE ${t} SET v = 99 WHERE k1 = 3 AND k2 = 'a'`
}

/** The keys S holds once the deleter, handed (3, 'a') and (4, 'a'), has run after B. */
const left: { readonly [W in Writer]: ReadonlyArray<string> } = {
	"B deletes the row": ["0:a", "1:a", "2:a", "5:a"],
	"B moves the row's key out": ["0:a", "1:a", "2:a", "5:a", "103:a"],
	"B keeps the row in the set": ["0:a", "1:a", "2:a", "5:a"]
}

const cell = (row: Readonly<Record<string, unknown>>, column: string): string => {
	const value = row[column]
	assert.ok(typeof value === "number" || typeof value === "string", `the read's ${column}`)
	return `${value}`
}

/** A deleter racing a writer of its set deletes, skips or keeps each row as EvalPlanQual's recheck decides. */
export const aDeleterRacingAWriterOfItsSetDeletesSkipsOrKeepsEachRowAsItsRecheckDecides =
	property.exhaust(
		finite((source) => source.draw(element(writers))),
		{
			needs: { box: Substrate.fresh(baseSubstrate) },
			situations: writers,
			check:
				({ box }, c: Case<Writer>) =>
				(writer) =>
					Effect.flatMap(box, ({ substrate }) =>
						Effect.gen(function* () {
							c.note(writer)
							const s = yield* Substrate
							const t = `${quoteIdent("public")}.${quoteIdent("s")}`
							const setup = yield* s.session(ownerSession())
							yield* setup.query(
								`CREATE TABLE ${t} (k1 int4, k2 text, v int4 NOT NULL, PRIMARY KEY (k1, k2))`,
								[]
							)
							yield* setup.query(
								`INSERT INTO ${t} SELECT g, 'a', g FROM generate_series(0, 5) AS g`,
								[]
							)
							yield* setup.query(
								printStatement(
									tidDeleterFunction(
										objectName("public", "deleter"),
										objectName("public", "s"),
										{
											kind: "named",
											schema: installedTypes("public"),
											name: "s",
											typmod: [],
											array: false
										},
										["k1", "k2"]
									)
								),
								[]
							)
							const b = yield* s.session(ownerSession())
							yield* b.begin
							yield* b.query(writes[writer](t), [])
							const a = yield* s.session(ownerSession())
							const [who] = (yield* a.query("SELECT current_user AS u", [])).rows
							const role = cell(who ?? {}, "u")
							const call = yield* a
								.query(
									`SELECT public.deleter(ARRAY[ROW(3, 'a', 0)::${t}, ROW(4, 'a', 0)::${t}])`,
									[]
								)
								.pipe(Effect.forkChild)
							yield* blockedBefore(s.awaitBlockedBy(b.pid, role), call)
							yield* b.commit
							yield* Fiber.join(call)
							const keys = Arr.map(
								(yield* setup.query(`SELECT k1, k2 FROM ${t}`, [])).rows,
								(r) => `${cell(r, "k1")}:${cell(r, "k2")}`
							)
							assertThat(
								keys,
								setOf(left[writer]),
								`${writer}: S's keys once the deleter ran after B`
							)
						}).pipe(Effect.scoped, Effect.provideService(Substrate, substrate))
					),
			oracle: {
				kind: "specification",
				name: "Neon r22: at READ COMMITTED the deleter's cursor rechecks a row B changed at its latest version"
			},
			box: "B deletes, moves out or keeps in the set one handed row while the deleter waits on its lock",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/tid-delete.ts",
					original: "\t\t\t\t\tlockOf: probe,\n",
					replacement: "\t\t\t\t\tlockOf: given,\n",
					why: "A deleter whose cursor locks no row of S: its DELETE WHERE CURRENT OF finds no row the cursor locked, and the write fails."
				}
			]
		}
	)
