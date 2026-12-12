#!/usr/bin/env -S node

import { createHash } from "node:crypto"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect, FileSystem, Path } from "effect"
import { enUsCollationSource, lcCollateDigest } from "#scripts/gen/collation/generate.ts"

/**
 * Writes packages/text/src/collation/en-us.generated.ts from the LC_COLLATE named on the command line:
 * `node scripts/gen/collation/main.ts <LC_COLLATE>`, the file /usr/lib/locale/en_US.utf8/LC_COLLATE of Amazon Linux 2's
 * glibc-langpack-en-2.26-59.amzn2.aarch64.rpm (generate.ts names its digests). A file of another digest is refused.
 */
const main = Effect.gen(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const input = process.argv[2]
	if (input === undefined) {
		return yield* Effect.die(new Error("usage: node scripts/gen/collation/main.ts <LC_COLLATE>"))
	}
	const file = yield* fs.readFile(input)
	const digest = createHash("sha256").update(file).digest("hex")
	if (digest !== lcCollateDigest) {
		return yield* Effect.die(new Error(`${input} has SHA-256 ${digest}, not ${lcCollateDigest}`))
	}
	const target = path.join(
		import.meta.dirname,
		"../../../packages/text/src/collation/en-us.generated.ts"
	)
	yield* fs.makeDirectory(path.dirname(target), { recursive: true })
	yield* fs.writeFileString(target, enUsCollationSource(file))
	yield* Console.log(`wrote ${target}`)
})

NodeRuntime.runMain(main.pipe(Effect.provide(NodeServices.layer)))
