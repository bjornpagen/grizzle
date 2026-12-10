/**
 * A capture trigger compiles its own event's statements alone (physical/ddl/rules.ts addCapture): PL/pgSQL compiles a
 * trigger function once for each trigger that runs it (pl_comp.c plpgsql_compile keys a trigger function's compile by
 * the trigger's OID), so a table's three capture triggers running one function that branched on TG_OP compiled all three
 * events' statements three times, two of them never run: qti-pie's node table's capture compiled about 13 KB of
 * bookkeeping at every first firing of each event in a session. Each transition trigger now runs a function no other
 * trigger runs, and no IF of it tests TG_OP, so a session's first firing of an event compiles that event's statements,
 * once. And a capture sets its own table's sides alone (physical/ddl/rules.ts logged), the settings of the tag it
 * appends to the tags', so no capture carries another table's rows into what the judge reads of its own.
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

/** Each capture trigger runs a function of its own, which tests no event and sets its own table's sides alone. */
export const eachCaptureTriggerRunsAFunctionOfItsOwnThatTestsNoEventAndSetsItsOwnSidesAlone =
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
			name: "every capture trigger runs a function no other trigger runs, no IF of it tests TG_OP, and every side setting it sets is its own table's, the tag it appends"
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
				original:
					'\t\t\t\t\t\t\t\tsettingName(settings, judgeSuffixes.side("d", own.tag, side.side)),\n',
				replacement:
					'\t\t\t\t\t\t\t\tsettingName(settings, judgeSuffixes.side("d", 0, side.side)),\n',
				why: "Every capture sets the first table's sides, whatever table it captures: a capture of any other judged table sets a side of a table not its own; the property fails."
			}
		]
	})
