/**
 * The facts module every load of the credit fixtures names (adapter/load/bind.ts FactsOf): a document's text is its
 * fields joined by `|` (`textOfCredit`), read back into its call's input as credit.documents.ts creditDocumentOf states it.
 */
import { Number as Num, Option, String as Str } from "effect"
import type { LoadDocuments } from "#adapter/load/run.ts"
import { type CreditDocument, creditDocumentOf } from "#test/pg/load/credit.documents.ts"

/** The text a load carries of `d`. */
export const textOfCredit = (d: CreditDocument): string =>
	d.kind === "text"
		? `text|${d.text}|${d.lines}`
		: `edition|${d.book}|${d.n}|${d.text}|${d.flag ? "flagged" : "plain"}`

/** A field of a document's text as its number. */
const numberOf = (field: string | undefined): number => Option.getOrThrow(Num.parse(field ?? ""))

/** One document's text read back (`textOfCredit`'s inverse). */
const creditOfText = (text: string): CreditDocument => {
	const [kind, ...fields] = Str.split(text, "|")
	return kind === "text"
		? { kind: "text", text: numberOf(fields[0]), lines: numberOf(fields[1]) }
		: {
				kind: "edition",
				book: numberOf(fields[0]),
				n: numberOf(fields[1]),
				text: numberOf(fields[2]),
				flag: fields[3] === "flagged"
			}
}

/** One document's text read into its call's input (FactsOf). */
export const facts = (text: string) => creditDocumentOf(creditOfText(text))

/** This module's facts reader as a load takes it: its `facts`, and its specifier, which each ingest child imports. */
export const creditFacts: LoadDocuments["facts"] = { specifier: import.meta.url, read: facts }
