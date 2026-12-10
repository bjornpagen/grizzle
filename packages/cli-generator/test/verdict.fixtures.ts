/**
 * What verdict.test.ts reads: the generator's `verdict` command (main.ts) run in process over the golden package's
 * document and author config, its entry and one `--document` member each readable or not, and what the run leaves: its
 * stdout, its stderr and its exit code.
 */

import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { Array as Arr, Cause, Effect, Exit, FileSystem, Path, Runtime, Stdio, Stream } from "effect"
import { main } from "#main.ts"
import { receiving } from "#test/support/stdio.ts"

/** One verdict run: whether its entry can be read, and its one member, absent or readable or not. */
type VerdictCase = Readonly<{
	entry: "readable" | "unreadable"
	member: "none" | "readable" | "unreadable"
}>

/** Every run once. */
export const verdictSpace: FiniteSpace<VerdictCase> = finite((source) => ({
	entry: source.draw(element(["readable", "unreadable"] as const)),
	member: source.draw(element(["none", "readable", "unreadable"] as const))
}))

export type VerdictFeature =
	| "an unreadable entry"
	| "an unreadable member"
	| "an unreadable entry beside a readable member"
	| "a readable set"

export const verdictFeaturesOf = (c: VerdictCase): ReadonlyArray<VerdictFeature> => [
	...(c.entry === "unreadable" ? (["an unreadable entry"] as const) : []),
	...(c.member === "unreadable" ? (["an unreadable member"] as const) : []),
	...(c.entry === "unreadable" && c.member === "readable"
		? (["an unreadable entry beside a readable member"] as const)
		: []),
	...(c.entry === "readable" && c.member !== "unreadable" ? (["a readable set"] as const) : [])
]

/** Whether a run can reach a verdict: every document of its set can be read. */
export const readable = (c: VerdictCase): boolean =>
	c.entry === "readable" && c.member !== "unreadable"

/** What a run leaves: its two streams and its exit code. */
type Ran = Readonly<{ exitCode: number; stderr: string; stdout: string }>

/**
 * Runs `verdict` under `scratch/<name>`: the golden document as the entry, or a path no file stands at, and its member
 * a JSON fragment, or a path no file stands at, under an absolute retrieval URI.
 */
export const verdictRun = (scratch: string, name: string, c: VerdictCase) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const directory = path.join(scratch, name)
		const golden = path.join(import.meta.dirname, "fixtures/golden/users-update")
		const spec = path.join(directory, "openapi.json")
		const member = path.join(directory, "member.json")
		const config = path.join(directory, "author-config.json")
		yield* fs.makeDirectory(directory, { recursive: true })
		yield* fs.copyFile(path.join(golden, "author-config.json"), config)
		if (c.entry === "readable") {
			yield* fs.copyFile(path.join(golden, "openapi.json"), spec)
		}
		if (c.member === "readable") {
			yield* fs.writeFileString(member, "{}")
		}
		const documents =
			c.member === "none" ? [] : ["--document", `https://example.com/member.json=${member}`]
		const out: Array<string> = []
		const err: Array<string> = []
		const stdio = Stdio.make({
			args: Effect.succeed(["verdict", spec, "--config", config, ...documents]),
			stderr: receiving((text) => {
				err.push(text)
			}),
			stdin: Stream.empty,
			stdout: receiving((text) => {
				out.push(text)
			})
		})
		const exit = yield* main.pipe(Effect.provideService(Stdio.Stdio, stdio), Effect.exit)
		const ran: Ran = {
			exitCode: Exit.isSuccess(exit) ? 0 : exit.cause.pipe(Cause.squash, Runtime.getErrorExitCode),
			stderr: Arr.join(err, ""),
			stdout: Arr.join(out, "")
		}
		return ran
	})
