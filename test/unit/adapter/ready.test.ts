/**
 * `grizzle migrate --ready` waits for the operator's go before it reads the database (adapter/migrate/ready.ts
 * awaitGo): `immediate` goes at once; `line` goes at the first line of standard input and runs nothing where standard
 * input ends without one; `file` goes once its file exists, at once where it already does.
 *
 * - **Property:** each case's wait ends as the case says: done, or interrupted (nothing runs).
 * - **Oracle:** specification, the Ready variant's own statement of each arm.
 * - **Features:** immediate, a line, input closed with no line, a file already there, a file created while waiting.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Console, Deferred, Effect, Exit, FileSystem, Sink, Stdio, Stream } from "effect"
import { awaitGo, type Ready } from "#adapter/migrate/ready.ts"

/** A case: the arm, standard input's bytes, a file created once the wait writes its ready line, and how the wait ends. */
interface GoCase {
	readonly what: string
	readonly ready: (dir: string) => Ready
	readonly stdin: string
	readonly before: "file" | "none"
	readonly after: "file" | "none"
	readonly ends: "done" | "interrupted"
}

const cases: Arr.NonEmptyReadonlyArray<GoCase> = [
	{
		what: "immediate",
		ready: () => ({ kind: "immediate" }),
		stdin: "",
		before: "none",
		after: "none",
		ends: "done"
	},
	{
		what: "a line",
		ready: () => ({ kind: "line" }),
		stdin: "go\n",
		before: "none",
		after: "none",
		ends: "done"
	},
	{
		what: "input closed with no line",
		ready: () => ({ kind: "line" }),
		stdin: "",
		before: "none",
		after: "none",
		ends: "interrupted"
	},
	{
		what: "a file already there",
		ready: (dir) => ({ kind: "file", path: `${dir}/go` }),
		stdin: "",
		before: "file",
		after: "none",
		ends: "done"
	},
	{
		what: "a file created while waiting",
		ready: (dir) => ({ kind: "file", path: `${dir}/go` }),
		stdin: "",
		before: "none",
		after: "file",
		ends: "done"
	}
]

/** Standard streams whose input holds `text`, then its end, and whose output is drained. */
const stdioOf = (text: string): Stdio.Stdio =>
	Stdio.make({
		args: Effect.succeed([]),
		stdin: Stream.make(new TextEncoder().encode(text)),
		stdout: () => Sink.drain,
		stderr: () => Sink.drain
	})

/** `grizzle migrate --ready` goes at the operator's go and at nothing else. */
export const migrateGoesAtTheOperatorsGoAndRunsNothingWithoutOne = property.exhaust(
	finite((source): GoCase => source.draw(element(cases))),
	{
		needs: {},
		situations: Arr.map(cases, (g) => g.what),
		check: (_, c: Case<string>) => (g) =>
			Effect.gen(function* () {
				c.note(g.what)
				const fs = yield* FileSystem.FileSystem
				const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-ready-" })
				if (g.before === "file") {
					yield* fs.writeFileString(`${dir}/go`, "")
				}
				const waiting = yield* Deferred.make<void>()
				const console = yield* Console.Console
				const wait = awaitGo(g.ready(dir), ["qti"]).pipe(
					Effect.provideService(Stdio.Stdio, stdioOf(g.stdin)),
					Effect.provideService(Console.Console, {
						...console,
						log: () => Deferred.doneUnsafe(waiting, Effect.void)
					})
				)
				const created =
					g.after === "file"
						? waiting.pipe(Deferred.await, Effect.andThen(Effect.orDie(fs.writeFileString(`${dir}/go`, ""))))
						: Effect.void
				const [exit] = yield* Effect.all([Effect.exit(wait), created], { concurrency: 2 })
				assert.equal(
					Exit.isSuccess(exit) ? "done" : Exit.hasInterrupts(exit) ? "interrupted" : "failed",
					g.ends,
					`${g.what}: the wait ends ${g.ends}`
				)
			}),
		oracle: { kind: "specification", name: "adapter/migrate/ready.ts Ready, each arm's statement" },
		box: "immediate, a line, input closed with no line, a file already there, a file created while waiting",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/ready.ts",
				original: "(Option.isSome(line) ? Effect.void : Effect.interrupt)",
				replacement: "Effect.void",
				why: "Standard input closed with no go runs the migration: an operator's side that died before deciding starts DDL."
			}
		]
	}
)
