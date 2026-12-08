import type { Coverage } from "@bjornpagen/testing/calls"
import { Array as Arr, Option, Record as Rec, String as Str } from "effect"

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

/** A function a count is kept under: its module, by its path from the packages' directory, its place in it and its name. */
const functionKey = (file: string, offset: number, name: string): string =>
	`${file}:${offset} ${name}`

/**
 * Every function's calls in a take of the counts, of the modules `kept` keeps, each under its module's path from the
 * packages' directory, its place in the module and its name, so two functions of one name stay apart.
 */
export const keptCounts = (
	scripts: Coverage,
	kept: (file: string) => boolean
): ReadonlyMap<string, number> => {
	const counts = new Map<string, number>()
	for (const script of scripts) {
		const url = Arr.headNonEmpty(Str.split(script.url, "?"))
		const file = Option.match(Str.indexOf("/packages/")(url), {
			onNone: () => url,
			onSome: (at) => Str.slice(at + 1)(url)
		})
		if (!kept(file)) {
			continue
		}
		for (const f of script.functions) {
			for (const range of Arr.take(f.ranges, 1)) {
				const key = functionKey(file, range.startOffset, f.functionName)
				counts.set(key, (counts.get(key) ?? 0) + range.count)
			}
		}
	}
	return counts
}
