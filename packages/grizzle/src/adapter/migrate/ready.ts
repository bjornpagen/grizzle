import { Array as Arr, Console, Effect, FileSystem, Option, Path, Stdio, Stream } from "effect"

/**
 * When `grizzle migrate` takes its installations' apply locks and runs, once it has read, hashed, checked and filled
 * every committed statement offline and opened its session (`--ready`): at once (`immediate`); at the first line the
 * operator writes to its standard input (`line`); or once the file at `path` exists (`file`). Everything that reads the
 * database (the former roles' binding, the survey under the apply lock, every folder) waits for the go, so nothing is
 * decided on a state read before it, and the time from the go to the lock is the binding's read and the lock's step
 * alone: the process's start and its offline work stand outside the window its readers wait through.
 */
export type Ready =
	| { readonly kind: "immediate" }
	| { readonly kind: "line" }
	| { readonly kind: "file"; readonly path: string }

/** The line migrate writes once it waits for the go (Ready `line` or `file`), naming the installations it will run. */
export const readyLine = (keys: ReadonlyArray<string>): string => `ready ${Arr.join(keys, " ")}`

/**
 * The first line of standard input: a go, or none where the operator's side closed without one, which runs nothing.
 */
const firstLine: Effect.Effect<Option.Option<string>, never, Stdio.Stdio> = Effect.gen(function* () {
	const stdio = yield* Stdio.Stdio
	return yield* stdio.stdin.pipe(Stream.decodeText(), Stream.splitLines, Stream.runHead, Effect.orDie)
})

/** The moment the file at `path` exists: at once where it already does, else when its directory reports it there. */
const fileAppears = (path: string): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const paths = yield* Path.Path
		const there = Effect.orDie(fs.exists(path))
		if (yield* there) {
			return
		}
		yield* fs.watch(paths.dirname(path)).pipe(
			Stream.mapEffect(() => there),
			Stream.takeUntil((exists) => exists),
			Stream.runDrain,
			Effect.orDie
		)
	})

/**
 * Waits for the go `ready` names, having written readyLine (Ready `line` and `file`): it succeeds at the go; standard
 * input ending without one interrupts the command, which then runs nothing.
 */
export const awaitGo = (
	ready: Ready,
	keys: ReadonlyArray<string>
): Effect.Effect<void, never, Stdio.Stdio | FileSystem.FileSystem | Path.Path> => {
	switch (ready.kind) {
		case "immediate":
			return Effect.void
		case "line":
			return Effect.flatMap(Console.log(readyLine(keys)), () =>
				Effect.flatMap(firstLine, (line) => (Option.isSome(line) ? Effect.void : Effect.interrupt))
			)
		case "file":
			return Effect.flatMap(Console.log(readyLine(keys)), () => fileAppears(ready.path))
	}
}
