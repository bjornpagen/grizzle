/**
 * What derive-credit.test.ts reads: a shelf of editions in a book's unit, each of a text whose lines stand under a sealed
 * unit, and a stored relation over both read each way a load's refill credits it (load/derive.ts Credit), compiled: where
 * the installation holds Lines, its refills derived, and the stored relations a load credits per document
 * (perDocumentRelations).
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr } from "effect"
import type { DerivedHolding } from "#compiler/analysis/derived/storage.ts"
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
import { assertExercises } from "#test/support/load/claims.ts"
import { ownedInput } from "#test/support/policy.ts"

/** How the stored relation reads a text's lines (TextLine, under the sealed unit Texts) beside its book's editions. */
export type CreditRead =
	| "on its containment"
	| "on its deferred containment"
	| "negated"
	| "on no containment"

const Text = relation("Text", { text: int4 }, ["text"])
const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])

/**
 * A case's installation: where it holds Lines (analysis/derived/storage.ts); its refills, derived when called; and the
 * stored relations a load over it credits per document, by name (load/derive.ts perDocumentRelations).
 */
export interface Credited {
	readonly lines: DerivedHolding
	readonly refills: () => number
	readonly perDocument: () => ReadonlyArray<string>
}

/**
 * The installation of `top` over a load inserting Edition, Text and TextLine (Credited), held to store each relation of
 * `stored` (claims.ts assertExercises) before its refills are derived: a case that reads TextLine on a containment
 * claims Lines stored, so storage inference leaving it live is refused by name rather than deriving no refill.
 */
const refillsOver = (
	top: FixtureSchema,
	stored: ReadonlyArray<string>
): Result.Result<Credited, CompileError> =>
	Result.flatMap(ownedInput(top), (owned) =>
		Result.map(fixtureInstallation(owned, installOptions(owned, "pinned")), (installation) => ({
			lines: defined(installation.checked.holding("Lines"), "the installation's holding of Lines"),
			refills: () => {
				assertExercises(installation, { fixture: "derive-credit", stored, live: [] })
				const twin = (name: string): Twin => ({
					table: objectName("pg_temp", `twin_${name}`),
					key: [
						{
							name: installation.names.column(name, name === "Edition" ? "book" : "text"),
							type: types.integer
						}
					]
				})
				return setRefills(deriveSourceOf(installation), {
					twins: new Map(
						Arr.map(["Edition", "Text", "TextLine"], (name) => [name, twin(name)] as const)
					),
					delta: (relation) => objectName("pg_temp", `delta_${relation}`),
					staged: (relation) => objectName("pg_temp", `staged_${relation}`),
					admits: () => () => []
				}).length
			},
			perDocument: () =>
				Arr.map(perDocumentRelations(deriveSourceOf(installation)), (p) => p.relation)
		}))
	)

/**
 * Edition(book, n, text) in the unit of its book, Text(text) and TextLine(text, line) under the sealed unit Texts,
 * Edition's text within Text's where the case reads on a containment; and Lines, stored, each edition's lines read as the
 * case says.
 */
const plain = (read: Exclude<CreditRead, "on its deferred containment">) => {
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

/** The case's installation (`refillsOver`), each case claiming stored the relations it stores. */
export const refillsOf = (read: CreditRead): Result.Result<Credited, CompileError> =>
	read === "on its deferred containment"
		? refillsOver(shelf(), ["Lines"])
		: refillsOver(plain(read), read === "on no containment" ? [] : ["Lines"])
