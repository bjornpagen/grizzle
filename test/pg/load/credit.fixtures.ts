import { ChangeSet } from "#compiler/public/changeset.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	login,
	on,
	relation,
	role,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
/**
 * The credit fixtures (credit.dictionary.ts creditShapes, after test/unit/load/derive-credit.fixtures.ts): Edition(book,
 * n, text, flag) in the unit of its book, Text(text) and TextLine(text, line) under the sealed unit Texts, and Lines, a
 * stored relation of each edition's lines read the shape's way:
 *
 * - `negated`: each edition of a text with no line, its containment into Text stated;
 * - `selection-restricted`: each flagged edition's lines, its containment into Text stated of the flagged editions alone;
 * - `through a stored relation`: each book's texts (BookTexts, stored, a holder of Lines' unit) and their lines;
 * - `through an imported query`: the same, BookTexts a query Lines' definition imports.
 *
 * A login `credit` serves one loader writing Edition, Text and TextLine, its loaded member `load` and the same ChangeSet
 * per call, `once`; a login `serving` reads Lines (test/support/serving.ts readerLogin), which keeps it stored
 * (analysis/derived/storage.ts), each template claiming it stored (load/claims.ts), BookTexts beside it where the shape
 * stores it.
 *
 * @module
 */
import type { creditShapes } from "#test/pg/load/credit.dictionary.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { readerLogin } from "#test/support/serving.ts"

/** A shape of the credit fixtures (credit.dictionary.ts). */
export type CreditShape = (typeof creditShapes)[number]

const Edition = relation("Edition", { book: int4, n: natural, text: int4, flag: bool }, [
	"book",
	"n"
])
const Text = relation("Text", { text: int4 }, ["text"])
const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])

/** The base of every shape: the three relations, the two units and the shape's containment of Edition into Text. */
const baseOf = (name: string, shape: CreditShape) =>
	schema(
		name,
		[Edition, Text, TextLine],
		[
			unit("Books", { book: int4 }),
			unit.sealed("Texts", { text: int4 }),
			shape === "selection-restricted"
				? contained(
						on(
							select(Edition, (e) => e.flag),
							"text"
						),
						on(Text, "text")
					)
				: contained(on(Edition, "text"), on(Text, "text"))
		]
	)

/** Lines over `base`, read the shape's way, with the schema holding it (and BookTexts where the shape declares it). */
const linesOf = (name: string, shape: CreditShape) => {
	const base = baseOf(name, shape)
	switch (shape) {
		case "negated":
			return {
				top: schema.extend(
					[base],
					`${name}_1`,
					[
						derived(
							"Lines",
							query(base).rule((r) => {
								const { book, n, text } = v(Edition, "edition")
								return r
									.match(Edition, { book, n, text })
									.where(r.not(TextLine, { text }))
									.find({ book, n })
							})
						)
					],
					[]
				),
				stored: ["Lines"]
			}
		case "selection-restricted":
			return {
				top: schema.extend(
					[base],
					`${name}_1`,
					[
						derived(
							"Lines",
							query(base).rule((r) => {
								const { book, n, text } = v(Edition, "edition")
								const { line } = v(TextLine, "line")
								return r
									.match(Edition, { book, n, text, flag: true })
									.match(TextLine, { text, line })
									.find({ book, n, line })
							})
						)
					],
					[]
				),
				stored: ["Lines"]
			}
		case "through a stored relation":
		case "through an imported query": {
			const texts = query(base).rule((r) => {
				const { book, n, text } = v(Edition, "edition")
				return r.match(Edition, { book, n, text }).find({ book, text })
			})
			const BookTexts = derived("BookTexts", texts)
			const middle =
				shape === "through a stored relation"
					? schema.extend([base], `${name}_1`, [BookTexts], [])
					: base
			const read = shape === "through a stored relation" ? BookTexts : texts
			return {
				top: schema.extend(
					[middle],
					`${name}_2`,
					[
						derived(
							"Lines",
							query(middle).rule((r) => {
								const { book, text } = v(read, "texts")
								const { line } = v(TextLine, "line")
								return r
									.match(read, { book, text })
									.match(TextLine, { text, line })
									.find({ book, line })
							})
						)
					],
					[]
				),
				stored: shape === "through a stored relation" ? ["BookTexts", "Lines"] : ["Lines"]
			}
		}
	}
}

/** A credit fixture of `shape` named `name`: its schema, its relations, its loader's login and its reader's. */
export const creditAt = (name: string, shape: CreditShape) => {
	const { top, stored } = linesOf(name, shape)
	const loader = role(
		top,
		"loader",
		{ Edition, Text, TextLine },
		{ writes: { Edition: "insert", Text: "insert", TextLine: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insertAll({ Edition: [], Text: [], TextLine: [] })
	return {
		schema: top,
		Edition,
		Text,
		TextLine,
		stored,
		login: login(top, "credit", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(loader, { load: loaded(load), once: load })]
		}),
		readers: readerLogin(top, [top.relations.Lines])
	}
}

/** A credit fixture's template (migratedOnceTemplate), claiming each relation its shape stores (load/claims.ts). */
const creditTemplate = (shape: CreditShape, label: string) =>
	migratedOnceTemplate({
		declaredIn: import.meta,
		name: `credit ${shape}`,
		stored: linesOf("credit", shape).stored,
		options: {
			label,
			first: (name) => {
				const c = creditAt(name, shape)
				return { schema: c.schema, logins: [c.login, c.readers] }
			},
			later: [],
			apply: { kind: "noPlaceholders" },
			declared: () => noDeclarations
		}
	})

/** Each shape's template, by its shape. */
export const creditTemplates = {
	negated: creditTemplate("negated", "creditnegated"),
	"selection-restricted": creditTemplate("selection-restricted", "creditselected"),
	"through a stored relation": creditTemplate("through a stored relation", "creditstored"),
	"through an imported query": creditTemplate("through an imported query", "creditimported")
} as const satisfies Readonly<Record<CreditShape, unknown>>
