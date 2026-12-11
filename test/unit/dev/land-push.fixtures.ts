/** What the property of land-push.test.ts reads: its box, the oracle's verdict and the throwaway repository a case lands from. */

import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec, String as Str } from "effect"

/** What the commit under landing changes: a path under packages/*\/src, or only a document. */
const touches = ["src", "docs"] as const

/**
 * The Neon-review trailer the commit carries, by what its path names under the research root: none; an answered
 * review.md; an empty review.md whose call ended stop; a review.md whose call ended length; a combined.md whose last
 * continuation ended stop; an exhausted.md naming a test the commit holds; one naming a test it does not.
 */
const trailers = [
	"none",
	"review",
	"emptyReview",
	"cutReview",
	"combined",
	"exhausted",
	"untested"
] as const

/** One landing: what the commit touches and the trailer it carries. */
export interface Landing {
	readonly touches: (typeof touches)[number]
	readonly trailer: (typeof trailers)[number]
}

/** The box: every pairing of what the commit touches with the trailer it carries. */
export const landings: FiniteSpace<Landing> = finite((source) => ({
	touches: source.draw(element(touches)),
	trailer: source.draw(element(trailers))
}))

/**
 * The specification's verdict (CONTRIBUTING "How changes land"): a commit touching no packages/*\/src path lands; one
 * touching it lands only by an answered review or an exhausted record naming tests it holds.
 */
export const lands = (l: Landing): boolean =>
	l.touches === "docs" ||
	l.trailer === "review" ||
	l.trailer === "combined" ||
	l.trailer === "exhausted"

/**
 * The trailers the message carries, each a path relative to the research root, and the files of their slice, each
 * relative to that root.
 */
const slices: Readonly<
	Record<
		Landing["trailer"],
		{ readonly paths: ReadonlyArray<string>; readonly files: Readonly<Record<string, string>> }
	>
> = {
	none: { paths: [], files: {} },
	review: {
		paths: ["lane/slice/review.md"],
		files: { "lane/slice/review.md": "No findings.\n", "lane/slice/call.log": "d stop 13 0.10\n" }
	},
	emptyReview: {
		paths: ["lane/slice/review.md"],
		files: { "lane/slice/review.md": "\n", "lane/slice/call.log": "d stop 13 0.10\n" }
	},
	cutReview: {
		paths: ["lane/slice/review.md"],
		files: { "lane/slice/review.md": "Finding 1\n", "lane/slice/call.log": "d length 10 0.90\n" }
	},
	combined: {
		paths: ["lane/slice/combined.md"],
		files: {
			"lane/slice/combined.md": "Finding 1, whole.\n",
			"lane/slice/review.md": "Finding 1\n",
			"lane/slice/call.log": "d length 10 0.90\n",
			"lane/slice/cont-1/review.md": ", whole.\n",
			"lane/slice/cont-1/call.log": "d/cont-1 stop 8 0.20\n"
		}
	},
	exhausted: {
		paths: ["lane/slice/exhausted.md"],
		files: { "lane/slice/exhausted.md": "Status: exhausted\nCovered-by: test/unit/held.test.ts\n" }
	},
	untested: {
		paths: ["lane/slice/exhausted.md"],
		files: {
			"lane/slice/exhausted.md": "Status: exhausted\nCovered-by: test/unit/absent.test.ts\n"
		}
	}
}

/** `text` quoted for bash, so the setup writes it byte for byte. */
const quoted = (text: string): string => `'${Str.replaceAll("'", `'\\''`)(text)}'`

/**
 * The bash that builds `l`'s landing in the current directory, the home of the run: bare hub.git and origin.git, whose
 * main holds a first commit with test/unit/held.test.ts; work, a clone of it on main with the commit under landing on
 * top, its message carrying the trailer; and the slice's files under .cache/grizzle/research.
 */
export const setupOf = (l: Landing): string => {
	const changed = l.touches === "src" ? "packages/engine/src/changed.ts" : "docs/changed.md"
	const slice = slices[l.trailer]
	const message = `Change.\n\n${Arr.join(
		Arr.map(slice.paths, (path) => `Neon-review: ${path}\n`),
		""
	)}`
	return Arr.join(
		[
			"set -euo pipefail",
			"git init -q --bare -b main hub.git",
			"git init -q --bare -b main origin.git",
			"git init -q -b main work",
			"cd work",
			"mkdir -p test/unit && echo held > test/unit/held.test.ts",
			"git add -A && git commit -q -m First.",
			"git remote add hub ../hub.git && git remote add origin ../origin.git",
			"git push -q hub main && git push -q origin main",
			`mkdir -p "$(dirname ${changed})" && echo changed > ${changed}`,
			`git add -A && git commit -q -m ${quoted(message)}`,
			"cd ..",
			...Arr.map(Rec.toEntries(slice.files), ([file, text]) => {
				const at = `.cache/grizzle/research/${file}`
				return `mkdir -p "$(dirname ${at})" && printf %s ${quoted(text)} > ${at}`
			})
		],
		"\n"
	)
}
