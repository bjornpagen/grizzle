/** An example den flow, in the TypeScript API: a fixture of the description tests. */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import * as g from "@bjornpagen/grizzle-schema"
import * as den from "@bjornpagen/grizzle-schema/flow"
import { Author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"
=======
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"
import { author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"
import { author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"
import { author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"
import { author, Qti, StandardId } from "#test/unit/schema/fixtures/qti.schema.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const Page = den.task("ImportPage", {
	input: den.payload({ standard: den.flat(StandardId), page: den.flat(g.natural) }),
	output: den.payload({ read: den.tagged({ next: { cursor: g.str.bytes(256) }, done: {} }) }),
	error: den.never,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		done: () => []
	})
])
export const Import = den.group("Import", {
	input: den.payload({ standard: den.flat(StandardId) }),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	start: (c) => [Page.of({ standard: c.input("standard"), page: g.integer(0n) })],
=======
	start: (input) => [Page.of({ standard: input.standard, page: g.natural.of(0n) })],
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	start: (input) => [Page.of({ standard: input.standard, page: g.natural.of(0n) })],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	start: (input) => [Page.of({ standard: input.standard, page: g.natural.of(0n) })],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	start: (input) => [Page.of({ standard: input.standard, page: g.natural.of(0n) })],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
	entry: den.commanded(den.given),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	entry: den.commanded(den.given),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	entry: den.commanded(den.given),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	entry: den.commanded(den.given),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	exclusive: den.shared,
	window: den.always,
	precondition: den.noPrecondition
})
export const importFlow = den.flow(Qti, "import", {
	writer: Author,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})
export const importFlow = den.flow("import", Qti, {
	writer: author,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	tasks: [Page],
	groups: [Import],
	roots: [Nightly],
	edges: [NextPage],
	resources: [],
	pauseHandles: []
})
