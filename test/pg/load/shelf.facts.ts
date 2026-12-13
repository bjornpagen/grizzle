import { Array as Arr, Number as Num, Option, String as Str } from "effect"
/**
 * The facts module every load of Shelf names (adapter/load/bind.ts FactsOf, imported by each ingest worker): a
 * document's text is its Shelf Document's fields joined by `|`, its stated texts and its sources each by `,`
 * (`textOfDocument`), read back into its call's input as shelf.fixtures.ts documentOf states it, so a load's documents
 * are exactly the per-call path's.
 */
import type { LoadDocuments } from "#adapter/load/run.ts"
import { type Document, documentOf, faults } from "#test/pg/load/shelf.documents.ts"

/** The text a load carries of `d`. */
export const textOfDocument = (d: Document): string =>
	Arr.join(
		[
			String(d.book),
			String(d.n),
			String(d.text),
			String(d.pages),
			d.kind,
			Arr.join(Arr.map(d.states, String), ","),
			Arr.join(Arr.map(d.sources, String), ",")
		],
		"|"
	)

/** The kinds a document's text may name. */
const kinds: ReadonlyArray<Document["kind"]> = ["edition", "repeat", ...faults]

/** A number field of a document's text. */
const numberOf = (field: string | undefined): number => Option.getOrThrow(Num.parse(field ?? ""))

/** A list field of a document's text, its numbers joined by `,`. */
const numbersOf = (field: string | undefined): ReadonlyArray<number> =>
	field === undefined || field === "" ? [] : Arr.map(Str.split(field, ","), numberOf)

/** One document's text read into its call's input (FactsOf). */
export const facts = (text: string) => {
	const [book, n, of, pages, kind, states, sources] = Str.split(text, "|")
	return documentOf({
		book: numberOf(book),
		n: numberOf(n),
		text: numberOf(of),
		pages: numberOf(pages),
		kind: Option.getOrThrow(Arr.findFirst(kinds, (k) => k === kind)),
		states: numbersOf(states),
		sources: numbersOf(sources)
	})
}

/** This module's facts reader as a load takes it: its `facts`, and its specifier, which each ingest child imports. */
export const shelfFacts: LoadDocuments["facts"] = { specifier: import.meta.url, read: facts }
