/**
 * What derive-credit.test.ts reads: a shelf of editions in a book's unit, each of a text whose lines stand under a sealed
 * unit, and a stored relation over both read each way a load's refill credits it (load/derive.ts Credit), compiled, its
 * refills derived and the stored relations a load credits per document (perDocumentRelations).
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { deriveSourceOf, perDocumentRelations, setRefills } from "#compiler/load/derive.ts"
import type { Twin } from "#compiler/load/types.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { contained, counted, fin, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { derivedBuilder } from "#compiler/schema/relation.ts"
import { objectName, types } from "#compiler/sql/build.ts"
import { type FixtureSchema, fixtureInstallation } from "#test/support/compile.ts"
import { ownedInput } from "#test/support/policy.ts"

/** How the stored relation reads a text's lines (TextLine, under the sealed unit Texts) beside its book's editions. */
export type CreditRead =
	| "on its containment"
	| "on its deferred containment"
	| "negated"
	| "through a stored relation"
	| "on no containment"

const Text = relation("Text", { text: int4 }, ["text"])
const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])

/**
 * What a load over a case's installation derives (`refillsOver`): its refills' count, and the stored relations it
 * credits per document, by name.
 */
export interface Credited {
	readonly refills: number
	readonly perDocument: ReadonlyArray<string>
}

/** The refills of an installation of `top` over a load inserting Edition, Text and TextLine, derived when called. */
const refillsOver = (top: FixtureSchema): Result.Result<() => Credited, CompileError> =>
	Result.flatMap(ownedInput(top), (owned) =>
		Result.map(
			fixtureInstallation(owned, installOptions(owned, "pinned")),
			(installation) => (): Credited => {
				const twin = (name: string): Twin => ({
					table: objectName("pg_temp", `twin_${name}`),
					key: [
						{
							name: installation.names.column(name, name === "Edition" ? "book" : "text"),
							type: types.integer
						}
					]
				})
				const source = deriveSourceOf(installation)
				return {
					refills: setRefills(source, {
						twins: new Map(
							Arr.map(["Edition", "Text", "TextLine"], (name) => [name, twin(name)] as const)
						),
						delta: (relation) => objectName("pg_temp", `delta_${relation}`),
						staged: (relation) => objectName("pg_temp", `staged_${relation}`),
						admits: () => () => []
					}).length,
					perDocument: Arr.map(perDocumentRelations(source), (p) => p.relation)
				}
			}
		)
	)

/**
 * Edition(book, n, text) in the unit of its book, Text(text) and TextLine(text, line) under the sealed unit Texts,
 * Edition's text within Text's where the case reads on a containment; and Lines, stored, each edition's lines read as the
 * case says.
 */
const plain = (
	read: Exclude<CreditRead, "on its deferred containment" | "through a stored relation">
) => {
	const Edition = relation("Edition", { book: int4, n: natural, text: int4 }, ["book", "n"])
	const base = schema(
		"Credit",
		[Edition, Text, TextLine],
		[
			unit("Books", { book: int4 }),
			unit.sealed("Texts", { text: int4 }),
			...(read === "on no containment" ? [] : [contained(on(Edition, "text"), on(Text, "text"))])
		]
	)
	const lines = queryOver(base).rule((r: RuleValue) => {
		const { book, n, text } = varsOver(Edition, "e")
		const { line } = varsOver(TextLine, "l")
		const edition = r.match(Edition, { book, n, text })
		return read === "negated"
			? edition.where(r.not(TextLine, { text })).find({ book, n })
			: edition.match(TextLine, { text, line }).find({ book, n, line })
	})
	return schema.extend([base], "CreditTop", [derivedBuilder("Lines", lines, [])], [])
}

/**
 * Shelf's shape (test/pg/load/shelf.fixtures.ts Read): each edition owning a counted family of pages, Edition's text and
 * TextLine's within Text's, so its containment is deferred to COMMIT; and Lines reading each edition's lines on it.
 */
const shelf = () => {
	const Edition = relation(
		"Edition",
		{ book: int4, n: natural, text: int4, pages: drawn(natural) },
		["book", "n"]
	)
	const Page = relation("Page", { book: int4, n: natural, page: int4 }, ["book", "n", "page"])
	const base = schema(
		"Credit",
		[Edition, Page, Text, TextLine],
		[
			unit("Books", { book: int4 }),
			unit.sealed("Texts", { text: int4 }),
			counted(on(Page, "book", "n"), fin(Edition, "pages")),
			contained(on(Edition, "text"), on(Text, "text")),
			contained(on(TextLine, "text"), on(Text, "text"))
		]
	)
	const lines = queryOver(base).rule((r: RuleValue) => {
		const { book, n, text } = varsOver(Edition, "e")
		const { line } = varsOver(TextLine, "l")
		return r
			.match(Edition, { book, n, text })
			.match(TextLine, { text, line })
			.find({ book, n, line })
	})
	return schema.extend([base], "CreditTop", [derivedBuilder("Lines", lines, [])], [])
}

/**
 * Each book's texts (BookTexts, stored, no copy of Edition, its key (book, n) not delivered) and Lines reading each
 * text's lines through it: a stored relation of Lines' unit, a holder of it, whose containment into Text the schema
 * composes through BookTexts' definition, so Lines is credited by its unit.
 */
const throughStored = () => {
	const Edition = relation("Edition", { book: int4, n: natural, text: int4 }, ["book", "n"])
	const base = schema(
		"Credit",
		[Edition, Text, TextLine],
		[
			unit("Books", { book: int4 }),
			unit.sealed("Texts", { text: int4 }),
			contained(on(Edition, "text"), on(Text, "text"))
		]
	)
	const texts = derivedBuilder(
		"BookTexts",
		queryOver(base).rule((r: RuleValue) => {
			const { book, n, text } = varsOver(Edition, "e")
			return r.match(Edition, { book, n, text }).find({ book, text })
		}),
		[]
	)
	const middle = schema.extend([base], "CreditMiddle", [texts], [])
	const lines = queryOver(middle).rule((r: RuleValue) => {
		const { book, text } = varsOver(texts, "t")
		const { line } = varsOver(TextLine, "l")
		return r.match(texts, { book, text }).match(TextLine, { text, line }).find({ book, line })
	})
	return schema.extend([middle], "CreditTop", [derivedBuilder("Lines", lines, [])], [])
}

/** The case's installation's refills and its per-document credits (`refillsOver`). */
export const refillsOf = (read: CreditRead): Result.Result<() => Credited, CompileError> =>
	read === "on its deferred containment"
		? refillsOver(shelf())
		: read === "through a stored relation"
			? refillsOver(throughStored())
			: refillsOver(plain(read))
