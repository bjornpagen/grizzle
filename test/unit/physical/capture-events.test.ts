/**
 * A capture trigger compiles its own event's statements alone (physical/ddl/rules.ts addCapture): PL/pgSQL compiles a
 * trigger function once for each trigger that runs it (pl_comp.c plpgsql_compile keys a trigger function's compile by
 * the trigger's OID), so a table's three capture triggers running one function that branched on TG_OP compiled all three
 * events' statements three times, two of them never run: qti-pie's node table's capture compiled about 13 KB of log
 * chaining at every first firing of each event in a session. Each transition trigger now runs a function no other
 * trigger runs, and no IF of it tests TG_OP, so a session's first firing of an event compiles that event's statements,
 * once. And a capture writes its own table's sides alone (physical/ddl/rules.ts JudgeLog, sql/ast.ts CreateJudgeRows):
 * PostgreSQL plans an INSERT over every attribute of its relation (preptlist.c expand_insert_targetlist) and forms each
 * row over them, so a capture that wrote one log of every judged table's sides planned qti-pie's 794 columns at each of
 * its 157 INSERTs, 22 ms of a session's first publish, and formed 794-attribute rows at every call.
 *
 * The box, exhausted: netting-image's, T keyed and mutable, its removed side read by two or three readers, its added side
 * read by checks or by no rule, so its captures stand for INSERT where a side of news does, and for UPDATE and DELETE. The
 * oracle is the specification: every capture trigger runs a function of its own, which tests no event.
 *
 * Features: a capture of each event.
 */
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type CaptureReached,
	eventsCompiledAlone
} from "#test/unit/physical/capture-events.fixtures.ts"
import { shapeGen } from "#test/unit/physical/netting-image.fixtures.ts"

/** Each capture trigger runs a function of its own, which tests no event and writes its own table's sides alone. */
export const eachCaptureTriggerRunsAFunctionOfItsOwnThatTestsNoEventAndWritesItsOwnSidesAlone =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: [
			"an insert capture",
			"an update capture",
			"a delete capture"
		] satisfies ReadonlyArray<ReachedOf<CaptureReached>>,
		check: (_, c: Case<CaptureReached>) => (shape) =>
			Effect.sync(() => eventsCompiledAlone(shape, c.note)),
		oracle: {
			kind: "specification",
			name: "every capture trigger runs a function no other trigger runs, no IF of it tests TG_OP, and every relation it writes holds the log's own columns and its table's sides alone"
		},
		box: "T's removed side read by two or three readers' containments in T's facts at a field each; its added side read by checks of those facts or by no rule",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/identity.ts",
				original:
					'\t\t\t[conversionOf(relation), event],\n\t\t\t["capture", ...nameSegments(relation), event],\n',
				replacement:
					'\t\t\t[conversionOf(relation)],\n\t\t\t["capture", ...nameSegments(relation)],\n',
				why: "A table's captures are one function again, named by its relation alone, so its three triggers run one function and each compiles every event's statements; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\tconst sidesInOrder = sortNonEmpty(t.sides, (x, y) =>\n",
				replacement:
					"\t\t\tconst sidesInOrder = sortNonEmpty(mapNonEmpty([s0, ...ss], ({ s: side }) => side), (x, y) =>\n",
				why: "Each table's rows hold every judged table's sides, the one wide log again, so a capture's INSERT plans the other tables' sides; the property fails."
			}
		]
	})
