/**
 * The closed rosters call-error.test.ts exhausts: every SQLSTATE the runtime branches on (core/sqlstate.ts sqlstates),
 * deadlock_detected first, and every source a call's failure is met at, the event model's own roster (live/events.ts
 * failures), its door first; and every cause a live source meets at its listener and at its leader alike.
 */

import { dictionary } from "@bjornpagen/testing/dictionary"
import { Array as Arr, Record as Rec } from "effect"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import { type FailureSource, failures } from "#compiler/live/events.ts"

/** Every SQLSTATE the runtime branches on (core/sqlstate.ts sqlstates). */
export const states = dictionary<Sqlstate>([
	sqlstates.deadlockDetected,
	...Arr.filter(Rec.values(sqlstates), (state) => state !== sqlstates.deadlockDetected)
])

/** Every source a call's failure is met at, the event model's own roster (live/events.ts failures). */
export const sources = dictionary<FailureSource>([
	"door",
	...Arr.filter(
		Arr.map(Rec.toEntries(failures), ([source]) => source),
		(source) => source !== "door"
	)
])

/**
 * The causes a live source meets at its listener and at its leader alike (adapter/live/source.ts SourceRefusal, and
 * adapter/live/leader.ts LeaderReason), each a tag both unions hold.
 */
export type SharedCause =
	| "SecretUnreadable"
	| "UnreadableAnswer"
	| "InputTooLarge"
	| "DriverFailure"

/** Every cause a live source meets at its listener and at its leader alike (SharedCause). */
export const sharedCauses = dictionary<SharedCause>([
	"SecretUnreadable",
	"UnreadableAnswer",
	"InputTooLarge",
	"DriverFailure"
])
