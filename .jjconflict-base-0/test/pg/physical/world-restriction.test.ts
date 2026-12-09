/**
 * A world view's reader that fixes the view's key reads the body's table at that key, past the body's WITH: a body that
 * reads the claims twice reads them through the claims' one MATERIALIZED CTE, which keeps PostgreSQL from pulling the
 * body up into its reader (prepjointree.c is_simple_subquery) and never from pushing the reader's qual into it
 * (allpaths.c subquery_is_pushdown_safe checks no WITH), so PostgreSQL applies the qual at the body's read of Visit, and
 * grizzle binds it there as that read's restriction (sql/bind.ts restrictionsPast, Binder `#restrictions`), its access
 * path taking the key. Where the walk stopped at the WITH, grizzle planned the body as though no qual reached it, a
 * whole read of Visit hashed against the claims, while PostgreSQL, the key in hand, read Visit at it in a nested loop:
 * the advice's HASH_JOIN failed and its nested loop was disabled (Law 1), the shape of the generated documents worlds'
 * Note and Visit entries read at their keys (world-model plan's alpha.view_2, gamma.view_1).
 *
 * The bound: the read fixes Visit's key in full, so it reads Visit at most once, at most one row, O(log n).
 *
 * Box: world-restriction.fixtures.ts, a visitor whose entry Mine is the visits the signed-in user owns but the one its
 * token bars, read at each number of twenty visits two users own alternately, and at one past them, signed in as one
 * of them.
 *
 * Oracle: specification, the visit's value at the number where the signed-in user owns it and its token does not bar
 * it, else none (`visitsAnswered`); the plan laws over the read (test/support/advice.ts servedRun, Laws 1 and 2 among them);
 * and the bound, Visit's scans reading at most one row.
 *
 * Features: a visit the signed-in user owns; one another user owns; one the token bars; no visit at the number.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import {
	visitsAnswered,
	builtOf,
	featureOf,
	numbers,
	ownerOf,
	type RestrictionFeature,
	restrictionGen,
	restrictionTemplate,
	signedIn,
	barred
} from "#test/pg/physical/world-restriction.fixtures.ts"
import { caseTransaction, servedRead, servedRun } from "#test/support/advice.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { sealedEntrySql } from "#test/support/session-seal.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A world view whose body holds a WITH, read at its key, reads the body's table at the key. */
export const aWorldViewReadAtItsKeyReadsTheBodysTableAtTheKeyPastTheBodysWith = property.exhaust(
	finite(restrictionGen),
	{
		needs: { stored: Substrate.rolledBack(restrictionTemplate) },
		situations: [
			"a visit the signed-in user owns",
			"a visit another user owns",
			"a visit the token bars",
			"no visit at the number"
		] satisfies ReadonlyArray<Reached<RestrictionFeature>>,
		check:
			({ stored }, k) =>
			(no) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					const installed = value.installed
					const built = builtOf(installed.declared)
					const visits = namesOf(installed).table(built.Visit)
					yield* connection.query(
						`INSERT INTO ${visits} (no, owner, v) SELECT n, CASE WHEN n % 2 = 1 THEN '${signedIn}' ELSE '${ownerOf(2)}' END, n * 10 FROM generate_series(1, ${String(numbers)}) AS n(n)`,
						[]
					)
					yield* connection.query(
						sealedEntrySql(
							installed.names.claimsReader.schema,
							`{"Session":{"sub":"${signedIn}","barred":"${String(barred)}"}}`
						),
						[]
					)
					const read = yield* servedRead(
						installed,
						built.login.roles.visitor,
						built.programs.mineAt,
						"mineAt, a read of Mine at its key"
					)
					const plan = yield* servedRun(caseTransaction(connection), read, { no })
					const at = `${String(no)}: ${read.statement.sql}`
					assert.equal(
						plan.actualRows,
						visitsAnswered(no).length,
						`${at}\nthe read answers the visit at the number where the signed-in user owns it, else none`
					)
					const visit = regex('\\."([^"]+)"$').exec(visits)?.[1]
					const scans = Arr.map(
						Arr.filter([...planNodes(plan)], (n) => Option.getOrUndefined(n.relation) === visit),
						(n) => ({
							node: n.nodeType,
							rows: (n.actualRows + n.rowsRemovedByFilter) * n.actualLoops
						})
					)
					assert.ok(
						Arr.reduce(scans, 0, (sum, n) => sum + n.rows) <= 1,
						`${at}\nthe read of Visit at its key reads at most one row: ${Formatter.format(scans)}`
					)
					k.note(featureOf(no))
				}),
		oracle: {
			kind: "specification",
			name: "the visit's value at the number where the signed-in user owns it and its token does not bar it, else none; the plan laws over the read (Laws 1 and 2 among them); and Visit's scans reading at most one row"
		},
		box: "a visitor whose entry Mine, the visits the signed-in user owns but the one its token bars, reads the claims through a MATERIALIZED CTE, read at each number of twenty visits two users own alternately and one past them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					"\tif (opaque(c) || !qualifiersOf(c).has(alias) || q.limit !== undefined || q.offset !== undefined) {\n",
				replacement:
					"\tif (opaque(c) || !qualifiersOf(c).has(alias) || q.with !== undefined || q.limit !== undefined || q.offset !== undefined) {\n",
				why: "A WITH stops a world view reader's restriction: the body of Mine, which reads the claims through their MATERIALIZED CTE, is planned without the key PostgreSQL pushes onto its read of Visit, a whole read hashed against the claims, where PostgreSQL reads Visit at the key in a nested loop: HASH_JOIN matched, failed, its Nested Loop disabled (Law 1)."
			}
		]
	}
)
