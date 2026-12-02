/**
 * A region that joins a union by columns another of its occurrences binds, one the statement's values restrict, reads
 * the union at the key set those values give it (lower/shapes/share/keys.ts, magic sets; share/keyed.ts KeyedLowering
 * atKeys, lower/shapes/union keyedUnion): `LATERAL ((SELECT ... FROM <arm 1> WHERE k = p.k) UNION (...))` per key of
 * a DISTINCT key set, where the whole union was read and joined beside, as PostgreSQL moves no join of its reader into a
 * UNION's arms: edullm's ledger answer read every attempt's outcomes in force, each attempt's snapshot no assertion
 * replaced and its assertions, deduplicated whole and then joined to the call's attempt, 35 ms of 780 at 5,220 attempts
 * and growing with them.
 *
 * And a union beside a stored relation alone is read whole, derived once and joined: a stored relation read whole fixes
 * no key. And a union whose restriction by the statement's values binds every column its reads key it at is read as it
 * stands, never at keys (share/keys.ts valuesBind): the outcomes in force of the call's latest sessions, the union bound
 * to them and read at each session alone. But a union restricted at a strict prefix of the columns its reads key it at
 * is read at those keys still: the outcomes in force of the call's latest attempts, the union bound to their sessions
 * beside a fold of them, read at (session, attempt), each session's latest attempt, where the restriction leaves every
 * attempt of the session in it (edullm's grade admission, C1, at 85910d893). Measured on PostgreSQL 19, EXPLAIN
 * (ANALYZE, BUFFERS) of the latest attempts' write, its r1 PREPAREd, six warm executions, 8 variables an attempt, 10%
 * of them asserted, both deliveries identical; shared buffers hit, rows the plan's scans returned and ms, the union read
 * whole against read at its keys:
 *
 *   sessions × attempts   whole              at keys
 *   500 × 1               26 / 11 / 0.099    26 / 11 / 0.089
 *   500 × 3               58 / 33 / 0.104    24 / 11 / 0.091
 *   500 × 10              190 / 106 / 0.197  27 / 20 / 0.093
 *   500 × 50              962 / 530 / 0.757  29 / 60 / 0.109
 *   5000 × 10             191 / 106 / 0.205  28 / 20 / 0.093
 *
 * The whole read grows with each session's attempts, the keyed read with its latest attempt's outcomes alone.
 *
 * The box, exhausted: the outcomes in force written at the sessions of the attempts opened at the call's value, joined
 * in the write's own rule, so no relation parameter restricts the union and only the key set the attempts give it reads
 * it at their sessions (share/keys.ts's in-place candidates alone: a relation parameter's restriction walk reaches the
 * union of the next box by itself, so that box reads it LATERAL either way); or written at the call's sessions, a
 * relation parameter bound to the sessions of the attempts opened at the call's value, which stored rows hold (a
 * session the call names is a parameter each arm reads at directly, lower/optimize/propagate, no key set), or at the
 * call's latest attempts, or at the call's latest sessions, or beside every stored attempt, which no value of the call
 * restricts, or read beside every stored attempt by a workload's read.
 *
 * Oracle: specification, the union read LATERAL per key of its key set, each arm at the key, where the call's sessions
 * bind it or its restriction leaves a column its reads key it at free, and read as it stands where its restriction binds
 * every such column or beside every stored attempt.
 *
 * Features: written at the attempts opened at the call's value; written at the call's sessions; written at the call's
 * latest attempts; written at the call's latest sessions; written beside every attempt; read beside every attempt.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	boxGen,
	type Joined,
	readsASetOperationLaterally,
	scans,
	statementsOf
} from "#test/unit/lower/shapes/union-probe.fixtures.ts"

/** A region joining a union by columns a restricted occurrence binds reads it per binding, each arm at those values. */
export const aRegionJoiningAUnionByColumnsARestrictedOccurrenceBindsReadsEachArmAtTheirValues =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: [
			"written at the attempts opened at the call's value",
			"written at the call's sessions",
			"written at the call's latest attempts",
			"written at the call's latest sessions",
			"written beside every attempt",
			"read beside every attempt"
		],
		check: (_, k: Case<Joined>) => (box) =>
			Effect.sync(() => {
				k.note(box.joined)
				const statements = statementsOf(box)
				const sql = Arr.join(
					Arr.map(statements, (s) => s.text),
					"\n"
				)
				const probed =
					box.joined === "written at the call's sessions" ||
					box.joined === "written at the attempts opened at the call's value" ||
					box.joined === "written at the call's latest attempts"
				assert.equal(
					readsASetOperationLaterally(statements),
					probed,
					`the outcomes in force ${box.joined}: the union ${probed ? "read per key, LATERAL" : "read as it stands"}\n${sql}`
				)
				assert.equal(
					scans(statements, "snapshot"),
					1,
					`the outcomes in force ${box.joined}: Snapshot read in the union's one arm\n${sql}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the union read LATERAL, each arm at its key, where the call's sessions bind it or its restriction leaves a column its reads key it at free; as it stands where its restriction binds every such column, and whole beside every attempt"
		},
		box: "the outcomes in force, a union of two rules, written at the attempts opened at the call's value, at the call's sessions, at the call's latest attempts, at the call's latest sessions or beside every stored attempt, or read beside every stored attempt",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: '\t\t\t(node.kind === "Union" || node.kind === "Group") &&\n',
				replacement: '\t\t\tnode.kind === "Group" &&\n',
				why: "No union a statement lowers in place is read at its keys: the region reads the outcomes in force whole, every session's, and joins the call's sessions beside."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\t\t\t: beyondValues([node], computedAt(node, analysis.keysOf(node)), statement.fixed),\n",
				replacement: "\t\t\t\t: computedAt(node, analysis.keysOf(node)),\n",
				why: "A union whose restriction binds every column its reads key it at is read at keys too: the call's latest sessions' outcomes in force are read LATERAL per session, where they are read as they stand."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\tkeys: overComputed(node)\n",
				replacement: "\t\t\tkeys: restrictedByValues(node) || overComputed(node)\n",
				why: "The gate back to any restriction by values: the call's latest attempts' outcomes in force, restricted at their sessions alone, are read whole, every attempt's of each session, where they are read at (session, attempt)."
			}
		]
	})
