import { defect } from "#text/base/invariant.ts"
import { type CharSet, charSet, has, single, union } from "#text/regex/charset.ts"
import { enUsRuns } from "#text/regex/ctype.generated.ts"

/**
 * The character classification a call's pattern is read under (parse.ts parseCallPattern): Aurora's database default,
 * glibc 2.26's en_US.UTF-8 (Amazon Linux 2), as every TimeBack `~` filter ran, `(column COLLATE "en_US.utf8") ~*
 * pattern` and jsonpath's like_regex under the default collation alike, so a pattern read here matches what it matched
 * there, whatever ctype grizzle's own database runs under (C.UTF-8): a set of code points per POSIX class and the case
 * maps PostgreSQL's regex engine reads (pg_wc_tolower, pg_wc_toupper), each read off that server itself
 * (ctype.generated.ts).
 */

/** The POSIX character classes an ARE names in a bracket expression (`[[:alpha:]]`), each a set under a ctype. */
export const posixClasses = [
	"alnum",
	"alpha",
	"blank",
	"cntrl",
	"digit",
	"graph",
	"lower",
	"print",
	"punct",
	"space",
	"upper",
	"xdigit"
] as const
export type PosixClass = (typeof posixClasses)[number]

export const isPosixClass = (value: string): value is PosixClass =>
	posixClasses.some((name) => name === value)

/** A ctype: each POSIX class's set, and the code points its lower and upper case maps change, each to its image. */
export interface Ctype {
	readonly classes: { readonly [C in PosixClass]: CharSet }
	readonly lower: ReadonlyMap<number, number>
	readonly upper: ReadonlyMap<number, number>
}

/** Runs `start:count:delta`, base 36, joined by commas: each of count code points from start maps to itself plus delta. */
const caseMap = (runs: string): ReadonlyMap<number, number> => {
	const out = new Map<number, number>()
	for (const run of runs.split(",")) {
		const fields = run.split(":").map((n) => Number.parseInt(n, 36))
		const [start, count, delta] = fields
		if (fields.length !== 3 || start === undefined || count === undefined || delta === undefined) {
			return defect(`ctype.generated.ts holds a case run of three base-36 integers: ${run}`)
		}
		for (let i = 0; i < count; i++) {
			out.set(start + i, start + i + delta)
		}
	}
	return out
}

/** Intervals `lo-hi`, base 36, joined by commas. */
const intervals = (runs: string): CharSet =>
	charSet(
		runs.split(",").map((run) => {
			const [lo, hi] = run.split("-").map((n) => Number.parseInt(n, 36))
			if (lo === undefined || hi === undefined) {
				return defect(`ctype.generated.ts holds a class interval of two base-36 integers: ${run}`)
			}
			return [lo, hi] as const
		})
	)

/** The ctype every call's pattern is read under, read off its generated runs (ctype.generated.ts). */
export const enUs: Ctype = {
	classes: {
		alnum: intervals(enUsRuns.classes.alnum),
		alpha: intervals(enUsRuns.classes.alpha),
		blank: intervals(enUsRuns.classes.blank),
		cntrl: intervals(enUsRuns.classes.cntrl),
		digit: intervals(enUsRuns.classes.digit),
		graph: intervals(enUsRuns.classes.graph),
		lower: intervals(enUsRuns.classes.lower),
		print: intervals(enUsRuns.classes.print),
		punct: intervals(enUsRuns.classes.punct),
		space: intervals(enUsRuns.classes.space),
		upper: intervals(enUsRuns.classes.upper),
		xdigit: intervals(enUsRuns.classes.xdigit)
	},
	lower: caseMap(enUsRuns.lower),
	upper: caseMap(enUsRuns.upper)
}

/** The set of each member's lower and upper case under `ctype`, PostgreSQL's allcases of each (regc_locale.c). */
const casesOfMembers = (ctype: Ctype, set: CharSet): CharSet => {
	const out: Array<CharSet> = [set]
	const images = (map: ReadonlyMap<number, number>): CharSet =>
		union([...map].flatMap(([from, to]) => (has(set, from) ? [single(to)] : [])))
	out.push(images(ctype.lower), images(ctype.upper))
	return union(out)
}

/**
 * A pattern character outside a bracket expression under `i`, read as PostgreSQL's regex engine reads it under
 * REG_ICASE (regc_locale.c allcases): the character's lower and upper case, the character itself only where it is one
 * of them, so a titlecase letter matches its two cases and not itself.
 */
export const allcases = (ctype: Ctype, c: number): CharSet => {
	const lower = ctype.lower.get(c) ?? c
	const upper = ctype.upper.get(c) ?? c
	return union([single(lower), single(upper)])
}

/**
 * A bracket expression's characters and ranges under `i` (regc_locale.c range with cases): the set itself and each
 * member's lower and upper case.
 */
export const rangeCases = (ctype: Ctype, set: CharSet): CharSet => casesOfMembers(ctype, set)

/**
 * A POSIX class under `ctype`, as a bracket expression reads it (regc_locale.c cclass): its set, except that under `i`
 * `upper` and `lower` read as `alpha`.
 */
export const classSet = (ctype: Ctype, name: PosixClass, icase: boolean): CharSet =>
	icase && (name === "upper" || name === "lower") ? ctype.classes.alpha : ctype.classes[name]

/** The ARE's `\w` under `ctype`: `[[:alnum:]_]`. */
export const wordSet = (ctype: Ctype): CharSet => union([ctype.classes.alnum, single(0x5f)])
