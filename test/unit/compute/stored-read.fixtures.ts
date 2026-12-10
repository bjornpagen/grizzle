/** What stored-read.test.ts reads: a relation of an unbounded regex-refined text, and reads of it in a query. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Text } from "#compiler/public/compute.ts"
import { int8 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

/** A text of a pattern that bounds no length, which no str.bytes bounds: what its domain's CHECK reads by `~`. */
const Word = str.regex("^[a-z]+$")

const Held = relation("StoredRead", { n: int8, x: Word }, ["n"])

const Reads = schema("StoredReads", [Held], [])

/** What a read reads: the stored field itself, or a text computed from it, its ASCII lowercase. */
export type StoredSubject = "the stored field" | "its ASCII lowercase"

/** A read of a subject in a query's head: a regex match of it, or its translation. */
interface StoredReadCase {
	readonly subject: StoredSubject
	readonly read: "a match" | "a translation"
}

export const storedReadGen: Gen<StoredReadCase> = element<StoredReadCase>([
	{ subject: "the stored field", read: "a match" },
	{ subject: "the stored field", read: "a translation" },
	{ subject: "its ASCII lowercase", read: "a match" },
	{ subject: "its ASCII lowercase", read: "a translation" }
])

/** Whether `read` compiles. */
const compiles = (read: Parameters<typeof compileTemplate>[0]): boolean =>
	compileTemplate(read, undefined, testCompile).ok

/** Each case's query, its subject one term: the stored field or its ASCII lowercase, matched or translated. */
const caseQueries = {
	"the stored field/a match": () =>
		query(Reads).rule((r) => {
			const { n, x } = v(Held, "held")
			return r
				.match(Held, { n, x })
				.where(Text.matches(x, Text.pattern("^a")))
				.find({ n })
		}),
	"the stored field/a translation": () =>
		query(Reads).rule((r) => {
			const { x } = v(Held, "held")
			return r.match(Held, { n: param("n", int8), x }).find({ read: Text.translate(x, "a", "b") })
		}),
	"its ASCII lowercase/a match": () =>
		query(Reads).rule((r) => {
			const { n, x } = v(Held, "held")
			return r
				.match(Held, { n, x })
				.where(Text.matches(Text.lowerAscii(x), Text.pattern("^a")))
				.find({ n })
		}),
	"its ASCII lowercase/a translation": () =>
		query(Reads).rule((r) => {
			const { x } = v(Held, "held")
			return r
				.match(Held, { n: param("n", int8), x })
				.find({ read: Text.translate(Text.lowerAscii(x), "a", "b") })
		})
} as const

/** Whether a query heading the case's read of its subject compiles. */
export const storedReadCompiles = (c: StoredReadCase): boolean =>
	compiles(caseQueries[`${c.subject}/${c.read}`]())
