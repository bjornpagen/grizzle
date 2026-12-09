/**
 * A judge's part claims the deltas of every table two parts or more read in one statement, however many such tables it
 * reads (physical/ddl/rules.ts claimsOf): each delta the first netted row's at its table's tag, or the empty array where
 * the transaction logged none, read by one statement of scalar sub-queries. PL/pgSQL plans each statement and each
 * expression of a function at its first run in a session, so a part that stated three per table, the tuple id's
 * assignment, its test and the fetch, planned three per table at a session's first COMMIT: qti-pie's publish planned 258
 * assignments, 258 tests and 327 fetches over 159 parts, about 60 ms of its first call's planning.
 *
 * Box: T, mutable, its removed side read by two or three readers' containments, and its added side by checks of those
 * or by no rule, so its deltas are read by two parts, which share them through its netting, or by one part, which
 * claims them itself (netting-image.fixtures.ts).
 *
 * Oracle: specification, the claim's statement count: no part reads the netted rows in more than one statement, and
 * where T's deltas are shared its two readers' parts each read them in one.
 *
 * Features: two and three readers; a netting of olds; a capture alone.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { PlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { judgePartsOf } from "#test/support/judge.ts"
import {
	installedShape,
	type Reached,
	shapeGen
} from "#test/unit/physical/netting-image.fixtures.ts"

/** Whether `s` reads the netted rows, their tuple ids the judge passes each part or one of them (rules.ts judgeNames). */
const readsNetted = (s: PlStatement): boolean => {
	const read: Array<string> = []
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "plVar") {
				read.push(e.name)
			}
			return e
		}
	}).plStatement(s)
	return Arr.some(read, (name) => name === "__netted_tids" || name === "__netted")
}

/** Each part reads the netted rows in one statement where it reads a shared table's deltas, and in none where not. */
export const aJudgesPartClaimsTheDeltasOfEveryTableItSharesInOneStatement = property.exhaust(
	finite(shapeGen),
	{
		needs: {},
		situations: [
			"two readers",
			"three readers",
			"a netting of olds",
			"a capture alone"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (shape) =>
			Effect.sync(() => {
				c.note(shape.read === 2 ? "two readers" : "three readers")
				c.note(shape.netted ? "a netting of olds" : "a capture alone")
				const parts = judgePartsOf(installedShape(shape))
				assert.ok(parts.length > 0, "the judge's parts")
				const counts = Arr.map(parts, (p) => Arr.filter(p.created.body.body, readsNetted).length)
				assert.deepEqual(
					Arr.filter(counts, (n) => n > 1),
					[],
					"no part reads the netted rows in more than one statement: its shared deltas are claimed together"
				)
				assert.equal(
					Arr.filter(counts, (n) => n === 1).length,
					shape.netted ? 2 : 0,
					shape.netted
						? "the two parts that read T's deltas each read its netted row, in one statement"
						: "no part reads a netted row: one part reads T's deltas and claims them itself"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the claim's statement count: one statement of a part reads the netted rows where it reads a shared table, none where not"
		},
		box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\tshared(t) ? deltas.map((d) => ({ t, d })) : []\n",
				replacement: "\t\t\tshared(t) ? [] : []\n",
				why: "No part claims a shared table's deltas: the parts that read T's deltas read no netted row, where its netting holds them; the property fails."
			}
		]
	}
)
