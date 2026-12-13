/**
 * The credit fixtures' documents (credit.fixtures.ts): one founds a text of the sealed unit Texts, its row and its lines;
 * another writes an edition of a book's unit, of a text, flagged or not, which a document founding no such text leaves
 * an orphan its own call refuses (the edition's containment into Text, at its statement's end, where the shape states
 * one); and its call's input (`creditDocumentOf`). It imports no compiler module, since every ingest worker of a load loads it
 * through the facts module (credit.facts.ts).
 *
 * @module
 */

/** A document: a text founded with its lines, or an edition of a book's unit of a text. */
export type CreditDocument =
	| { readonly kind: "text"; readonly text: number; readonly lines: number }
	| {
			readonly kind: "edition"
			readonly book: number
			readonly n: number
			readonly text: number
			readonly flag: boolean
	  }

/** The rows a document's call inserts, of each relation the loader writes. */
interface CreditRows {
	readonly Edition: ReadonlyArray<{
		readonly book: number
		readonly n: bigint
		readonly text: number
		readonly flag: boolean
	}>
	readonly Text: ReadonlyArray<{ readonly text: number }>
	readonly TextLine: ReadonlyArray<{ readonly text: number; readonly line: number }>
}

/** The rows `d` inserts (CreditRows). */
const rowsOf = (d: CreditDocument): CreditRows =>
	d.kind === "text"
		? {
				Edition: [],
				Text: [{ text: d.text }],
				TextLine: Array.from({ length: d.lines }, (_, line) => ({ text: d.text, line }))
			}
		: {
				Edition: [{ book: d.book, n: BigInt(d.n), text: d.text, flag: d.flag }],
				Text: [],
				TextLine: []
			}

/** A document's call of `load`: its rows, and no parameter. */
export const creditDocumentOf = (d: CreditDocument) => ({ params: {}, facts: { insert: rowsOf(d) } })
