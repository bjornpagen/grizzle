import type { Coverage } from "@bjornpagen/testing/calls"
import { Array as Arr, Record as Rec, String as Str } from "effect"

/**
 * The readings of a take of V8's precise coverage at function granularity, which every count of calls reads through the
 * testing library's call counter (@bjornpagen/testing/calls): a process counts calls from its start, in the one mode it
 * never leaves, so a count is exact whatever the process ran before it (coverage.ts there). What a count's window holds
 * is its caller's: one synchronous block in the process that runs a test (kernel/calls.ts), or a process of its own for
 * work that waits on I/O (kernel/count-child.ts); a test names the functions it counts by its CountedFunction.
 */

/**
 * A function whose calls a count reads: the module it is declared in, by its path from the repository's root, and its
 * name as V8 reports it, the name of the declaration or of the constant an arrow function is assigned to.
 */
export interface CountedFunction {
	readonly file: string
	readonly name: string
}

/** Each site's calls in a take of the counts (kernel/calls.ts callCounts). */
export const siteCounts = <K extends string>(
	scripts: Coverage,
	sites: Readonly<Record<K, CountedFunction>>
): Readonly<Record<K, number>> =>
	Rec.map(sites, (site) =>
		Arr.reduce(
			Arr.filter(scripts, (script) =>
				Str.endsWith(`/${site.file}`)(Arr.headNonEmpty(Str.split(script.url, "?")))
			),
			0,
			(n: number, script) =>
				Arr.reduce(
					Arr.filter(script.functions, (f) => f.functionName === site.name),
					n,
					(m: number, f) =>
						m + Arr.reduce(Arr.take(f.ranges, 1), 0, (c: number, range) => c + range.count)
				)
		)
	)
