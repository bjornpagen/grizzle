#!/usr/bin/env -S node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect } from "effect"
import { writeFixtures, writtenRequests } from "#test/support/written.ts"

/**
 * Writes every fixture a writer writes, each the text its writer writes now (test/support/written.ts):
 * `pnpm gen:fixtures`.
 */
const main = Effect.gen(function* () {
	const requests = yield* Effect.all(writtenRequests)
	const paths = yield* writeFixtures(requests)
	for (const path of paths) {
		yield* Console.log(`wrote ${path}`)
	}
})

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)))
