/** An example den flow, in the TypeScript API: a fixture of the description tests. */

import * as g from "@bjornpagen/grizzle-schema"
import * as den from "@bjornpagen/grizzle-schema/flow"
import { author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"

export const Page = den.task("ImportPage", {
	input: den.payload({ standard: den.flat(StandardId), page: den.flat(g.natural) }),
	output: den.payload({ read: den.tagged({ next: { cursor: g.str.bytes(256) }, done: {} }) }),
	error: den.never,
	reads: () => [],
	awaits: () => [],
	founded: () => [],
	uses: [],
	retry: den.untilSettled,
	waits: den.once,
	due: () => den.dueWhenSpawned,
	commit: den.commitsNothing
})
export const NextPage = den.edge("nextPage", Page, Page, (input, output) => [
	den.byArm(output.read, {
		next: () => [Page.of({ standard: input.standard, page: g.add(input.page, 1n) })],
		done: () => []
	})
])
export const Import = den.group("Import", {
	input: den.payload({ standard: den.flat(StandardId) }),
	start: (input) => [Page.of({ standard: input.standard, page: g.natural.of(0n) })],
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
	entry: den.commanded(den.by(author), den.given),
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
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})
export const importFlow = den.flow("import", Qti, {
	writer: author,
	tasks: [Page],
	groups: [Import],
	roots: [Nightly],
	edges: [NextPage],
	resources: [],
	pauseHandles: []
})
