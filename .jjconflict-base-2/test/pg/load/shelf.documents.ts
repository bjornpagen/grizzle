/**
 * Shelf's documents (shelf.fixtures.ts): what a document is, the faults it may carry, and its call's input
 * (`documentOf`), its facts and its relation parameter `sends`'s rows. It imports no compiler module, since every ingest
 * worker of a load loads it through the facts module (shelf.facts.ts), and every worker shares one heap cage.
 *
 * @module
 */
import { Array as Arr } from "effect"

/** The most a stored body may be: Read's law (shelf.fixtures.ts). */
export const longestBody = 999

/** The books a case shelves: every book but the last a batch may draw. */
export const shelvedBooks = [1, 2, 3, 4] as const

/** The faults a document's sends may carry, each with the per-call refusal that meets it (see the header). */
export const sentFaults = ["note restated", "unedited send"] as const
export type SentFault = (typeof sentFaults)[number]

/**
 * The faults a document may carry, each refused by its own law:
 * - `negative words`: a page of negative words (the CHECK Words_counted, native);
 * - `text restated`: its text stated with another body (the sealed unit Texts' key, against the store or against an
 *   earlier document);
 * - `book restated`: a later edition states its book's key with another ordinal (the unit Books' key, against the store);
 * - `ordinal taken`: a book's first edition states the ordinal of the next book (`takenOrdinalOf`), a non-key UNIQUE
 *   (Book's key on ordinal): whichever of it and that book's first edition comes second, in the store, in an apply or
 *   in the serial order, is refused by that unique's law; a later edition of its kind states no Book;
 * - `lead claimed`: a later edition's citation of its book's source claims the lead, which the book's second edition
 *   holds (the guarded UNIQUE of Citation's lead citations): refused where that edition came first, in the store or
 *   its apply; every other citation of the source is unled and stands beside it;
 * - `uncontained text`: an edition of a text no document states (the containment into Text);
 * - `cited forward`: it cites a source of its own that only a later document of another book states, so the serial path
 *   refuses it at its COMMIT (the deferred FK into Source, its witness the documents before it);
 * - `text extended`: its text stated with its line 0 and a line 1 too: refused where another document founded the text
 *   (the sealed unit Texts: a new row at a founded key, against the store or an earlier document of its apply), stored
 *   where it founds the text itself;
 * - `long body`: an edition of a text of its own whose body is past the law (Read's law, a stored derivation's);
 * - `forward text`: an edition of a text of its own that only a later document of another book states, so the serial
 *   path refuses it (the containment into Text, its witness the documents before it).
 */
export const faults = [
	"negative words",
	"text restated",
	"book restated",
	"ordinal taken",
	"lead claimed",
	"uncontained text",
	"text extended",
	"cited forward",
	"long body",
	"forward text",
	...sentFaults
] as const
export type Fault = (typeof faults)[number]

/** One document: an edition of a book, its text, its page count, the texts it states for later documents, and its kind. */
export interface Document {
	readonly book: number
	readonly n: number
	readonly text: number
	readonly pages: number
	readonly states: ReadonlyArray<number>
	/** The sources it states for later documents, each a `cited forward` document's. */
	readonly sources: ReadonlyArray<number>
	readonly kind: "edition" | "repeat" | Fault
}

/** A book's ordinal, the one its first edition states; Book's ordinal is a key of its own (shelf.fixtures.ts). */
const ordinalOf = (book: number): number => book * 7

/** The most books a batch draws (apply.fixtures.ts): every shelved book and one not. */
const lastBook = shelvedBooks.length + 1

/** An `ordinal taken` document's ordinal: the next book's, the last book's taking the first's. */
const takenOrdinalOf = (book: number): number => ordinalOf(book === lastBook ? 1 : book + 1)

/** A book's source, which its first edition states and every later edition cites. */
const bookSourceOf = (book: number): number => 800 + book

/** A `cited forward` document's source: its book's own, stated only by a later document of another book. */
export const forwardSourceOf = (book: number): number => 700 + book

/** An edition's citation's key, distinct for every book and edition below 100,000 (an int4). */
const citeOf = (d: Document): number => d.book * 100_000 + d.n

/** A text's body, the one every document stating it states. */
const bodyOf = (text: number): number => text * 10

/** A long text's key, a forward text's key: none of the shared texts', each a book's own. */
const longTextOf = (book: number): number => 500 + book
export const forwardTextOf = (book: number): number => 600 + book

/** The text an edition is of. */
export const textOf = (d: Document): number =>
	d.kind === "long body"
		? longTextOf(d.book)
		: d.kind === "forward text"
			? forwardTextOf(d.book)
			: d.kind === "uncontained text"
				? 999
				: d.text

/** The texts a document states, each with its body. */
export const statedTextsOf = (
	d: Document
): ReadonlyArray<{ readonly text: number; readonly body: number }> => [
	...(d.kind === "uncontained text" || d.kind === "forward text"
		? []
		: [
				{
					text: textOf(d),
					body:
						d.kind === "text restated"
							? bodyOf(d.text) + 1
							: d.kind === "long body"
								? longestBody + d.book
								: bodyOf(d.text)
				}
			]),
	...Arr.map(d.states, (text) => ({ text, body: bodyOf(text) }))
]

/** A document's facts, as its one call states them. */
export const factsOf = (d: Document) => ({
	Book:
		d.n === 0
			? [
					{
						book: d.book,
						ordinal: d.kind === "ordinal taken" ? takenOrdinalOf(d.book) : ordinalOf(d.book)
					}
				]
			: d.kind === "book restated"
				? [{ book: d.book, ordinal: ordinalOf(d.book) + 1 }]
				: [],
	ShelvedEdition: [{ book: d.book, n: BigInt(d.n), text: textOf(d) }],
	Page: Arr.map(Arr.take(Arr.range(0, 2), d.pages), (page) => ({
		book: d.book,
		n: BigInt(d.n),
		page,
		words: d.kind === "negative words" && page === 0 ? -1 : page * 3
	})),
	Source: [
		...(d.n === 0 ? [{ source: bookSourceOf(d.book) }] : []),
		...Arr.map(d.sources, (source) => ({ source }))
	],
	Citation:
		d.kind === "cited forward"
			? [{ cite: citeOf(d), source: forwardSourceOf(d.book), lead: false }]
			: d.n > 0
				? [
						{
							cite: citeOf(d),
							source: bookSourceOf(d.book),
							lead: d.n === 1 || d.kind === "lead claimed"
						}
					]
				: [],
	Stamp: [{ book: d.book, n: BigInt(d.n) }],
	Text: statedTextsOf(d),
	TextLine: Arr.flatMap(statedTextsOf(d), ({ text }) =>
		d.kind === "text extended" && text === d.text
			? [
					{ text, line: 0 },
					{ text, line: 1 }
				]
			: [{ text, line: 0 }]
	)
})

/** A document's call of `load`: its facts, and no parameter. */
export const documentOf = (d: Document) => ({
	params: { sends: sentRowsOf(d) },
	facts: { insert: factsOf(d) }
})

/** The note an edition's first document states, the one every exact repeat of it states. */
const noteOf = (book: number, n: number): string => `note ${book}.${n}`

/**
 * A document's rows of `sends` (its edition `book`, `n` and its kind, shelf.fixtures.ts Document): one send of its own
 * edition, its note the edition's; its edition with another note where it restates it; one of an edition past its
 * book's last where it sends an unedited edition.
 */
export const sentRowsOf = (d: {
	readonly book: number
	readonly n: number
	readonly kind: string
}): ReadonlyArray<{ readonly book: number; readonly n: bigint; readonly note: string }> =>
	d.kind === "note restated"
		? [{ book: d.book, n: BigInt(d.n), note: `${noteOf(d.book, d.n)} again` }]
		: d.kind === "unedited send"
			? [{ book: d.book, n: BigInt(d.n + 1_000), note: noteOf(d.book, d.n + 1_000) }]
			: [{ book: d.book, n: BigInt(d.n), note: noteOf(d.book, d.n) }]
