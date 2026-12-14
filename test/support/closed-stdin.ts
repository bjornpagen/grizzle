import { Effect, Sink, Stdio, Stream } from "effect"

/**
 * The standard streams a command line run in process is given (cli/run.ts runCli requires Stdio, which the bin provides
 * by NodeStdio): no arguments, a standard input ended at once, so a `grizzle migrate --ready line` run sees no go and
 * runs nothing, and its standard output and error drained, as runCli's report already holds every line it writes.
 */
const closedStdio: Stdio.Stdio = Stdio.make({
	args: Effect.succeed([]),
	stdin: Stream.empty,
	stdout: () => Sink.drain,
	stderr: () => Sink.drain
})

/** `run` given closedStdio as its Stdio. */
export const withClosedStdin = <A, E, R>(
	run: Effect.Effect<A, E, R>
): Effect.Effect<A, E, Exclude<R, Stdio.Stdio>> =>
	Effect.provideService(run, Stdio.Stdio, closedStdio)
