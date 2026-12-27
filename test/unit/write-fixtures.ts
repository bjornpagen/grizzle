#!/usr/bin/env -S node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect, Record as Rec } from "effect"
import { writeFixtures, writtenRequests } from "#test/support/written.ts"
import { counterparts } from "#test/unit/edsl/counterparts.fixtures.ts"

/**
 * Writes every fixture a writer writes, each the text its writer writes now (test/support/written.ts, and the Idris
 * API's counterparts): `pnpm gen:fixtures`. Each fixture's test holds the committed text to the writer's.
 */
const main = Effect.gen(function* () {
	const requests = yield* Effect.all(writtenRequests)
	const texts = yield* Effect.all(Rec.values(counterparts))
	const paths = yield* writeFixtures([...requests, ...texts])
	for (const path of paths) {
		yield* Console.log(`wrote ${path}`)
	}
})

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)))
