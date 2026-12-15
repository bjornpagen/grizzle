/**
 * A den flow whose one task kind holds a resource of one seat (test/pg/run/den-busy.test.ts): two roots' tasks claimed
 * at once meet on the resource's slot, so one claims it and the other answers resourceBusy, rolled back whole.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

export const Code = g.refinement("Code", g.str.bytes(32))

export const Note = g.relation("Note", { code: Code, at: g.timestamp }, (n) => [n.code])

export const Busy = g.schema("Busy", [Note], [])

export const worker = g.principal("worker", Busy, [], [], [], [], [], [g.policy(Note, g.allTuples)], [], [])

/** The resource Desk: the one seat every Work task holds while claimed. */
export const slot = den.resource("Desk", 1)

/** A task holding the slot. */
export const Work = den.task("Work", {
	input: den.payload({ code: den.flat(Code) }),
	output: den.nothing,
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [slot],
	retry: den.untilSettled,
	waits: den.untilSettled,
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing
})

export const Begin = den.root("Begin", {
	entry: den.commanded(den.given),
	input: den.payload({ code: den.flat(Code) }),
	start: (input) => [Work.of({ code: input.code })],
	finish: {
		reads: [Work],
		output: den.nothing,
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.untilSettled,
		commit: den.commitsNothing
	},
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const Works = den.flow("Works", Busy, {
	writer: worker,
	tasks: [Work],
	groups: [],
	roots: [Begin],
	edges: [],
	resources: [slot],
	pauseHandles: []
})

export const workers = g.loginRole("workers", Busy, [worker], 8, 10_000)
