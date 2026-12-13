/**
 * A clock's head is read and written only through its primary key's arbiter (physical/ddl/stamps.ts, clocked.ts): the
 * scope's stamp locks and reads each key's head by one INSERT ... ON CONFLICT DO SELECT FOR NO KEY UPDATE, and each
 * clock's insert guard and move guard lock, set and return it by one INSERT ... ON CONFLICT DO UPDATE, their refusal
 * read from the rows it returned; no routine reads a head through a FROM. So each touches the head by one B-tree probe
 * of its primary key a key, the arbiter's, PostgreSQL's own (src/backend/executor/execIndexing.c
 * ExecCheckIndexConstraints), which no advice or plan can turn into a scan. Two such probes a key a stamping relation are
 * the least the head's two parties make: the stamp reads the head before the rows exist, and the guard alone sets it,
 * after the inserting role's policy admitted them.
 *
 * The box is exhausted: one or two relations of one clock each, keyed after a child of an integer, a text or both, under
 * a unit whose head they share or each stamped from its own child's head.
 *
 * Oracle: the specification read off physical/ddl/clocked.ts and stamps.ts: each clock has one insert guard and one
 * move guard, each writing its head by one arbitrated INSERT, the scope's stamp by one, and no routine reads a head
 * through a FROM.
 *
 * Features: the insert guard's write and the move guard's; a unit's head and a child's; a head keyed by two fields.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	headReadsOf,
	headWritersOf,
	type Shape,
	shapeGen
} from "#test/unit/physical/head-probes.fixtures.ts"

type Reached =
	| "an insert guard's probe"
	| "a move guard's probe"
	| "a unit's head"
	| "a child's head"
	| "a head of two key fields"

/** Each clock's guards and its scope's stamp touch its head through the head's primary key's arbiter alone. */
export const eachClocksGuardsAndStampTouchItsHeadThroughTheHeadsPrimaryKeyArbiterAlone =
	property.exhaust(finite(shapeGen), {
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
				const writers = headWritersOf(shape)
				const named = (prefix: string) =>
					Arr.filter(writers, (w) => Str.startsWith(prefix)(w.routine))
				assert.equal(named("__clocked_").length, shape.clocks, "each clock has one insert guard")
				assert.equal(named("__clock_moved_").length, shape.clocks, "each clock has one move guard")
				for (const writer of writers) {
					if (Str.startsWith("__clocked_")(writer.routine)) {
						c.note("an insert guard's probe")
					} else if (Str.startsWith("__clock_moved_")(writer.routine)) {
						c.note("a move guard's probe")
					} else if (!Str.startsWith("__stamp_")(writer.routine)) {
						assert.fail(
							`${writer.routine}, which writes a head, is a clock's guard or its scope's stamp`
						)
					}
					assert.deepEqual(
						[writer.arbitrated, writer.unarbitrated],
						[1, 0],
						`${writer.routine} writes its head by one INSERT, arbitrated by the head's primary key`
					)
				}
				const reads = headReadsOf(shape)
				assert.deepEqual(
					Arr.map(reads, (r) => r.routine),
					[],
					"no routine reads a head through a FROM: each reads it through its arbiter"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a clock head's bound (physical/ddl/clocked.ts, stamps.ts): each guard and the stamp write it by one INSERT arbitrated by its primary key, and nothing reads it through a FROM"
		},
		box: "one or two relations of one clock each, keyed after a child of an integer, a text or both, under a unit sharing its head or each stamped from its child's",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t...b.keyedTables().map((keyed) => ({\n",
				replacement: "\t\t\t...b.keyedTables().slice(0, 0).map((keyed) => ({\n",
				why: "Index planning holds no keyed table's primary key: the head's table is created with no plan of its key, and the installation's compile fails."
			}
		]
	})
