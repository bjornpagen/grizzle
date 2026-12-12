#!/usr/bin/env -S node

import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect, FileSystem, Path } from "effect"
import {
	categoriesSource,
	foldSource,
	lowerSource,
	nfcSource
} from "#scripts/gen/unicode/generate.ts"

/**
 * Writes packages/text/src/regex/categories.generated.ts, packages/text/src/regex/fold.generated.ts,
 * packages/text/src/lower.generated.ts and packages/text/src/nfc.generated.ts from the generator:
 * `node scripts/gen/unicode/main.ts`. The XSD reader's unit test and the lowercase table's hold the committed tables to
 * the generator's, so a Node that ships another Unicode, or a stale table, fails the tests until they are regenerated.
 */
const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const text = path.join(import.meta.dirname, "../../../packages/text/src")
	for (const [target, source] of [
		[path.join(text, "regex/categories.generated.ts"), categoriesSource()],
		[path.join(text, "regex/fold.generated.ts"), foldSource()],
		[path.join(text, "lower.generated.ts"), lowerSource()],
		[path.join(text, "nfc.generated.ts"), nfcSource()]
	] as const) {
		yield* fs.writeFileString(target, source)
		yield* Console.log(`wrote ${target}`)
	}
})

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)))
