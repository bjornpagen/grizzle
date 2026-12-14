/**
 * A test module that throws as it loads is refused naming the module whose top level threw (runner/load.ts imported,
 * thrownAt): the test module itself, where its own top level throws; or a module it imports, where that module's top
 * level calls into a chain of functions far deeper than V8's default ten frames and the throw comes from the bottom of
 * it, as a mutant that breaks a compile a support module runs at import throws (grizzle's kernel/naming.ts, 2026-12-11:
 * its known schema compiled at import made every kill breaking a compile unjudged, "red by its run"). The kill gate
 * reads that refusal as its own verdict (mutate/kills.ts judgedRed, mutate/verdict.ts Unjudged `red at its import`).
 * Each case writes its modules into a directory of its own (Scratch.dir) and imports them in this process, so no import
 * is answered from another case's. Oracle: the specification, the thrower's file and line as
 * written.
 */
import { Effect, FileSystem, Option, Result, String as Str } from "effect"
import { assert } from "#assert.ts"
import { property } from "#property.ts"
import { Scratch } from "#resources/scratch.ts"
import {
	installations,
	modulesOf,
	namesThrower,
	refusalIn,
	throwers
} from "#runner/load.fixtures.ts"
import { discover } from "#runner/load.ts"

export const aModuleThatThrowsAsItLoadsIsRefusedNamingTheModuleWhoseTopLevelThrew =
	property.exhaust(throwers, {
		box: "a test module throwing at its own top level, and one importing a module whose top level throws forty calls down",
		needs: { directory: Scratch.dir },
		situations: [],
		check:
			({ directory }) =>
			(thrower) =>
				Effect.gen(function* () {
					const root = yield* directory
					const fs = yield* FileSystem.FileSystem
					const made = modulesOf(thrower)
					yield* Effect.forEach(made.files, ([file, text]) =>
						fs.writeFileString(`${root}/${file}`, text)
					)
					const loaded = yield* Effect.result(discover(root, [made.test]))
					const message = Result.getFailure(loaded).pipe(Option.map((failed) => failed.message))
					assert.ok(
						Option.exists(message, (text) => namesThrower(text, made.at)),
						`${thrower}: the refusal names ${made.at[0]}:${String(made.at[1])}, where it threw, not ${String(Option.getOrUndefined(message))}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "a module that throws as it loads is refused naming the module whose top level threw, at its line"
		},
		kept: [],
		kills: [
			{
				file: "packages/testing/src/runner/load.ts",
				original: "\tError.stackTraceLimit = Number.POSITIVE_INFINITY\n",
				replacement: "",
				why: "The stack is cut at V8's ten frames: a throw forty calls down in an imported module names no module, and the refusal says only that the test module did not load."
			},
			{
				file: "packages/testing/src/runner/load.ts",
				original: "\t\tOption.flatMap((at) => Arr.get(lines, at - 1)),\n",
				replacement: "\t\tOption.flatMap((at) => Arr.get(lines, at)),\n",
				why: "The frame read is node's own module evaluation, not the module's top level: no file location is found, and the refusal names no module."
			}
		]
	})

/**
 * A package's test.config.ts is read only by the runner the package installs: a root whose node_modules installs
 * another @bjornpagen/testing than this runner is refused naming both and the root's own toolchain-test (runner/load.ts
 * ownRunner), and one installing this runner goes on to read its config. Each case links the installation in a
 * directory of its own (Scratch.dir). Oracle: the specification, ownRunner's JSDoc.
 */
export const aConfigIsReadOnlyByTheRunnerItsPackageInstalls = property.exhaust(installations, {
	box: "a root installing another runner, and one installing this runner",
	needs: { directory: Scratch.dir },
	situations: [],
	check:
		({ directory }) =>
		(installation) =>
			Effect.gen(function* () {
				const root = yield* directory
				const refusal = yield* refusalIn(root, installation)
				const refused = Option.exists(refusal, Str.includes("this toolchain-test is the runner at"))
				assert.equal(
					refused,
					installation === "another runner",
					`${installation}: ${String(Option.getOrUndefined(refusal))}`
				)
			}),
	oracle: {
		kind: "specification",
		name: "a config is read only by the runner its package installs"
	},
	kept: [],
	kills: [
		{
			file: "packages/testing/src/runner/load.ts",
			original: "\t\tif (mine !== theirs) {\n",
			replacement: "\t\tif (false) {\n",
			why: "A config is read by another checkout's runner, whose classes it was not written against, so every config reads as no defineRunner and the run says nothing of why."
		}
	]
})
