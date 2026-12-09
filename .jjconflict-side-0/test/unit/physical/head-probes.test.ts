/**
 * A clock's guard probes its head through the head's primary key (physical/ddl/clocked.ts): the insert guard's test of
 * each distinct key and instant a statement's rows hold, and the move guard's of a moved row, each reads the head's one
 * row at the key, `__instant` and `__stamper` compared beside it, so its bound is one B-tree probe of the head's primary
 * key a test, at most one row read. The installation's catalog binds the read against the head's table as its stamps
 * create it (physical/ddl/stamps.ts headTables, physical/access/catalog.ts lawCatalogOf), whose primary key index
 * planning holds as an installed index (physical/indexes/engine.ts), so the routine's advice names the read an index
 * scan of the key. A catalog that held no head bound the read as one of a table it did not know, advised no access
 * path for it (`NO_GATHER(r2@r1) NO_GATHER(r4@r3)` for the insert guard of the Moment relation under the unit U), and
 * left PostgreSQL free to scan every key's row of the head for each key a statement inserts at (ISEE-PARTS, ~/.cache/
 * qti-pie/ISEE-PARTS/docs/grizzle-findings.md).
 *
 * The box is exhausted: one or two relations of one clock each, keyed after a child of an integer, a text or both, under
 * a unit whose head they share or each stamped from its own child's head.
 *
 * Oracle: the specification, a guard's bound read off physical/ddl/clocked.ts: each clock's two guards each read its
 * head once, and each read is advised an index scan of the head's primary key.
 *
 * Features: the insert guard's probe and the move guard's; a unit's head and a child's; a head keyed by two fields.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import {
	headReadsOf,
	probesItsKey,
	type Shape,
	shapeGen
} from "#test/unit/physical/head-probes.fixtures.ts"

type Reached =
	| "an insert guard's probe"
	| "a move guard's probe"
	| "a unit's head"
	| "a child's head"
	| "a head of two key fields"

/** Each clock's guards probe its head through the head's primary key. */
export const eachClocksGuardsProbeItsHeadThroughTheHeadsPrimaryKey = property.exhaust(
	finite(shapeGen),
	{
		needs: {},
		situations: [
			"an insert guard's probe",
			"a move guard's probe",
			"a unit's head",
			"a child's head",
			"a head of two key fields"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (shape: Shape) =>
			Effect.sync(() => {
				c.note(shape.scope === "unit" ? "a unit's head" : "a child's head")
				if (shape.key === "pair") {
					c.note("a head of two key fields")
				}
				const reads = headReadsOf(shape)
				assert.equal(
					reads.length,
					2 * shape.clocks,
					"each clock's insert guard and move guard each read its head once"
				)
				for (const read of reads) {
					if (Str.startsWith("__clocked_")(read.routine)) {
						c.note("an insert guard's probe")
					} else if (Str.startsWith("__clock_moved_")(read.routine)) {
						c.note("a move guard's probe")
					} else {
						assert.fail(`${read.routine}, which reads a head, is a clock's guard`)
					}
					assert.ok(
						probesItsKey(read),
						`${read.routine} reads its head ${read.alias} through ${read.key}: ${read.advice}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a clock guard's bound (physical/ddl/clocked.ts): one probe of its head's primary key a test"
		},
		box: "one or two relations of one clock each, keyed after a child of an integer, a text or both, under a unit sharing its head or each stamped from its child's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/access/catalog.ts",
				original: "\tfor (const head of headTables(model.theory.instants, names)) {\n",
				replacement:
					"\tfor (const head of headTables(model.theory.instants, names).slice(0, 0)) {\n",
				why: "No catalog over the installation holds a head's table: a guard's read of its head binds as a read of a table the installation's catalog does not know, its routine advised no access path for it, and PostgreSQL may scan every key's row of the head a test."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t...b.keyedTables().map((keyed) => ({\n",
				replacement: "\t\t\t...b.keyedTables().slice(0, 0).map((keyed) => ({\n",
				why: "Index planning holds no keyed table's primary key: the guard's read of its head, keyed by the head's whole key, lands on no index the installation holds, and planning creates one on the head's table, which no relation's installed names place: the compile fails."
			}
		]
	}
)
