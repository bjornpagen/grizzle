/** The architecture's example den flow (architecture.md section 2.8), in the TypeScript API: a fixture of the description tests. */

import * as g from "@bjornpagen/grizzle-schema"
import * as den from "@bjornpagen/grizzle-schema/flow"
import { Author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"

export const Page = den.task("ImportPage", {
	input: den.payload({ standard: den.flat(StandardId), page: den.flat(g.natural) }),
	output: den.payload({ read: den.tagged({ next: { cursor: g.str.bytes(256) }, done: {} }) }),
	error: den.never,
	reads: [],
	awaits: [],
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
	due: den.dueWhenSpawned,
	commit: den.commitsNothing
})
export const NextPage = den.edge("nextPage", Page, Page, (c) => [
	den.byArm("read", {
		next: () => [
			Page.of({
				standard: c.input("standard"),
				page: g.compute("add", c.input("page"), g.integer(1n))
			})
		],
		done: () => []
	})
])
export const Import = den.group("Import", {
	input: den.payload({ standard: den.flat(StandardId) }),
	start: (c) => [Page.of({ standard: c.input("standard"), page: g.integer(0n) })],
	finish: {
		reads: [Page],
		output: den.nothing,
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.once,
		commit: den.commitsNothing
	}
})
export const Nightly = den.root("ImportNightly", {
	trigger: den.schedule(
		{
			minute: den.at(0),
			hour: den.at(7),
			dayOfMonth: den.every,
			month: den.every,
			dayOfWeek: den.every
		},
		"Import"
	),
	source: den.given,
	input: den.nothing,
	start: () => [],
	finish: {
		reads: [],
		output: den.nothing,
		error: den.never,
		uses: [],
		retry: den.untilSettled,
		waits: den.once,
		commit: den.commitsNothing
	},
	exclusive: den.shared,
	window: den.always,
	precondition: den.noPrecondition
})
export const importFlow = den.flow(Qti, "import", {
	writer: Author,
	tasks: [Page],
	groups: [Import],
	roots: [Nightly],
	edges: [NextPage],
	resources: [],
	pauseHandles: []
})
