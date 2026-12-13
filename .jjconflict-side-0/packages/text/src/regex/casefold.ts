import { defect } from "#text/base/invariant.ts"
import { type CharSet, charSet, has, union } from "#text/regex/charset.ts"
import { foldRuns } from "#text/regex/fold.generated.ts"

/**
 * Unicode simple case folding as sets of code points: the classes of code points that fold alike (CaseFolding.txt's
 * C and S mappings, fold.generated.ts), each of two members or more, and the closure of a set under them, which a
 * pattern read under the `i` flag reads each of its atoms by (parse.ts).
 *
 * A pattern under `i` matches a text exactly where ECMAScript's /iu does: ECMA-262 22.2.2.7.3 Canonicalize under `u`
 * is simple case folding, a character matches an atom's set when some member folds as it does, and a negated class
 * when none does. So an atom's set is read as its closure, the union of every class that meets it, and a class is
 * negated after its members are closed, never before: [^a] under `i` holds neither a nor A. A closed set's complement
 * is closed (the classes partition the code space), so a closure taken again, or of a complement, changes nothing,
 * and the pattern's IR, matched as it is with no flag, by the host's automata and by PostgreSQL's `~` over the ARE it
 * prints, states the language the pattern means. PostgreSQL never folds a pattern grizzle sends: its `~*` reads a
 * pattern character c as {lower(c), upper(c)}, which is no equivalence (it omits a titlecase c itself and reads U+0130
 * as i and İ, while i reads as i and I), so no closure of a set could print as it.
 */

/** A run of foldRuns: start, count, stride and delta, each a base-36 integer. */
const foldRun = (run: string): readonly [number, number, number, number] => {
	const fields = run.split(":").map((n) => Number.parseInt(n, 36))
	const [start, count, stride, delta] = fields
	if (
		fields.length !== 4 ||
		start === undefined ||
		count === undefined ||
		stride === undefined ||
		delta === undefined ||
		fields.some((n) => !Number.isSafeInteger(n))
	) {
		return defect(`fold.generated.ts holds a run of four base-36 integers: ${run}`)
	}
	return [start, count, stride, delta]
}

/** A case-folding class of two members or more: its code points, and the set they make. */
interface FoldClass {
	readonly points: ReadonlyArray<number>
	readonly set: CharSet
}

/**
 * Every case-folding class of two members or more: the code points foldRuns maps to one least member, that member among
 * them, each class with its set.
 */
export const foldClasses: ReadonlyArray<FoldClass> = (() => {
	const members = new Map<number, Array<number>>()
	for (const run of foldRuns.split(",")) {
		const [start, count, stride, delta] = foldRun(run)
		for (let i = 0; i < count; i += 1) {
			const point = start + i * stride
			const least = point + delta
			const known = members.get(least)
			if (known === undefined) {
				members.set(least, [least, point])
			} else {
				known.push(point)
			}
		}
	}
	return Object.freeze(
		[...members.values()].map((points) =>
			Object.freeze({
				points: Object.freeze(points),
				set: charSet(points.map((p) => [p, p] as const))
			})
		)
	)
})()

/** The closure of `set` under case folding: the set and every class a code point of which it holds (foldClasses). */
export const caseClosure = (set: CharSet): CharSet =>
	union([
		set,
		...foldClasses
			.filter((fold) => fold.points.some((point) => has(set, point)))
			.map((fold) => fold.set)
	])
