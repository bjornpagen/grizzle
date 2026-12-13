/**
 * Shelf, the bulk load's test schema (lane BULK-SET's stack: apply.test.ts's property, run.test.ts's runner mechanics),
 * its login `shelf`, its template, and its documents:
 * - `Book(book) → ordinal`, a book's key, written by its first edition, in the keyed unit Books, its ordinal a key of its
 *   own (a non-key UNIQUE, which documents may contend for);
 * - `Edition(book, n) → text, pages drawn`, a book's editions, gapless (`pred(n)` contained in its own key), each of a
 *   stated text (contained in Text);
 * - `Page(book, n, page) → words`, each edition's pages, a family counted by its `pages`, CHECKed to hold no negative
 *   count;
 * - `Text(text) → body` and `TextLine(text, line)`, the texts editions share and each text's lines, the sealed unit
 *   Texts: a text and its lines are founded by the first document that states them, two documents stating them exactly
 *   store them once, and a later document stating another body, or a line the founding did not state, is refused;
 * - `Source(source)` and `Citation(cite) → source, lead`, the sources editions cite, at most one lead citation of each
 *   source (a guarded non-key UNIQUE, `key(on(select(Citation, lead), "source"))`, which documents may contend for
 *   while many unled citations share a source), a containment of each citation's source in
 *   Source stated at the level above both (`<name>_1`), so its native FK is DEFERRABLE INITIALLY DEFERRED (laws/model
 *   plan.ts, a stated containment's deferral): a citation's source may come from a document after it in an apply, which
 *   the serial path, each document its own transaction, refuses at its COMMIT;
 * - `Stamp(book, n, at)`, each edition's load stamped by the database's clock (`at`, an instant no document states, in
 *   its primary key after the edition it orders; the unit Books' clock), contained in Edition;
 * - `Shelved(book)`, the books the loader may write editions of, which the owner fills before a load (`shelvingOf`):
 *   the loader writes editions through its entry `ShelvedEdition`, the editions of shelved books, whose write precheck
 *   refuses another book's;
 * - the stored derivation `Head(book, n, ordinal)`, each book's latest edition (the one no edition names as its `prior`,
 *   a generated n - 1) beside its book's ordinal, a join no key of the head reaches, so its upkeep is the unit form,
 *   keyed by its book apart from its primary key, as qti-pie's LiveEntry: a later edition
 *   moves its book's head, the refill removing the old row before it adds the new one at the same book; its key
 *   is a UNIQUE over its stored rows, which its law (a head's number is no negative, as every natural's) stores;
 * - the stored derivations `Read(book, n, body)`, each edition beside its text's body, judged to hold no body past 999,
 *   and `Uses(book, text, uses)`, each book's editions of each text counted, judged to hold none of more than two, a law
 *   no one document breaks alone. Books is so an upkeep unit.
 *
 * The login reads a book's editions (`editions`, answered, by the loader's entry, so a reader during a load sees what
 * it may), and its one write program inserts a document's facts, served twice: `load`, the loaded member the runner applies
 * documents through as the owner, and `once`, the same ChangeSet as a per-call member, the oracle's served path. A document is one edition (`Document`): its own facts,
 * the book's key where it is the first, the edition, its pages, its text, and any texts it states for later documents;
 * one may carry an injected fault (`Fault`), each refused by another law, or be an exact repeat of its book's document
 * before it. `documentOf` is its call's input.
 *
 * @module
 */
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto, Logic, Num, Type } from "#compiler/public/compute.ts"
import { bool, drawn, generated, instant, int4, int8, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	counted,
	derived,
	fin,
	key,
	login,
	on,
	pred,
	relation,
	role,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, loaded, workload } from "#compiler/public/workload.ts"
import { Sent } from "#test/pg/load/shelf-query.fixtures.ts"
import { longestBody, shelvedBooks } from "#test/pg/load/shelf.documents.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { Premise } from "#test/support/load/explain.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

const Book = relation("Book", { book: int4, ordinal: int4 }, ["book"])
const Edition = relation.generated(
	"Edition",
	{ book: int4, n: natural, text: int4, pages: drawn(natural) },
	["book", "n"],
	(e) => ({ prior: generated(int8, Type.cast(Num.sub(Type.base(e.n), 1n), int8)) })
)
const Page = relation("Page", { book: int4, n: natural, page: int4, words: int4 }, [
	"book",
	"n",
	"page"
])
const Text = relation("Text", { text: int4, body: int4 }, ["text"])
const TextLine = relation("TextLine", { text: int4, line: int4 }, ["text", "line"])
const Source = relation("Source", { source: int4 }, ["source"])
const Citation = relation("Citation", { cite: int4, source: int4, lead: bool }, ["cite"])
const Shelved = relation("Shelved", { book: int4 }, ["book"])
const Stamp = relation("Stamp", { book: int4, n: natural, at: instant }, ["book", "n", "at"])

/** The most editions of one book one text may have: Uses' law. */
const mostUses = 2n

/** Shelf, its stored derivations and its login, `loader` inserting through its entries and `load` its one program. */
export const shelfAt = (name: string) => {
	const base = schema(
		name,
		[Book, Edition, Page, Text, TextLine, Source, Citation, Shelved, Sent, Stamp],
		[
			unit("Books", { book: int4 }),
			unit.sealed("Texts", { text: int4 }),
			counted(on(Page, "book", "n"), fin(Edition, "pages")),
			key(on(Book, "ordinal")),
			key(
				on(
					select(Citation, (c) => c.lead),
					"source"
				)
			),
			contained(on(Edition, "book"), on(Book, "book")),
			contained(on(Edition, "text"), on(Text, "text")),
			contained(on(TextLine, "text"), on(Text, "text")),
			contained(on(Edition, "book", pred("n")), on(Edition, "book", "n")),
			contained(on(Sent, "book", "n"), on(Edition, "book", "n")),
			contained(on(Stamp, "book", "n"), on(Edition, "book", "n")),
			check("Words_counted", Page, (p) => Logic.ge(p.words, 0))
		]
	)
	const Read = derived(
		"Read",
		query(base).rule((r) => {
			const { book, n, text } = v(Edition, "edition")
			const { body } = v(Text, "text")
			return r.match(Edition, { book, n, text }).match(Text, { text, body }).find({ book, n, body })
		})
	)
	const Uses = derived(
		"Uses",
		query(base).rule((r) => {
			const { book, n, text } = v(Edition, "edition")
			return r.match(Edition, { book, n, text }).find({ book, text, uses: r.count() })
		})
	)
	const Head = derived(
		"Head",
		query(base).rule((r) => {
			const { book, n } = v(Edition, "edition")
			const { ordinal } = v(Book, "book")
			return r
				.match(Edition, { book, n })
				.where(r.not(Edition, { book, prior: Type.base(n) }))
				.match(Book, { book, ordinal })
				.find({ book, n, ordinal })
		})
	)
	const full = schema.extend(
		[base],
		`${name}_1`,
		[Read, Uses, Head],
		[
			key(on(Head, "book")),
			check("Heads_numbered", Head, (h) => Logic.ge(h.n, 0n)),
			check("Short_bodies", Read, (r) => Logic.le(r.body, longestBody)),
			check("Few_uses", Uses, (u) => Logic.le(u.uses, mostUses)),
			contained(on(Citation, "source"), on(Source, "source"))
		]
	)
	const ShelvedEdition = query(full).rule((r) => {
		const { book, n, text } = v(Edition, "edition")
		return r.match(Edition, { book, n, text }).match(Shelved, { book }).find({ book, n, text })
	})
	const loader = role(
		full,
		"loader",
		{ Book, ShelvedEdition, Page, Text, TextLine, Source, Citation, Sent, Stamp },
		{
			writes: {
				Book: "insert",
				ShelvedEdition: "insert",
				Page: "insert",
				Text: "insert",
				TextLine: "insert",
				Source: "insert",
				Citation: "insert",
				Sent: "insert",
				Stamp: "insert"
			},
			contexts: [],
			scope: {}
		}
	)
	const load = ChangeSet.empty(loader)
		.insertAll({
			Book: [],
			ShelvedEdition: [],
			Page: [],
			Text: [],
			TextLine: [],
			Source: [],
			Citation: [],
			Stamp: []
		})
		.insert(
			Sent,
			query(loader).rule((r) => {
				const sends = r.relation("sends", { book: int4, n: natural, note: str.bytes(64) })
				const { book, n, note } = v(sends, "send")
				return r.match(sends, { book, n, note }).find({ book, n, note, sent: Crypto.sha256(note) })
			})
		)
	/**
	 * The login's reader, reading the books and editions Head is defined over, and a book's head as it reads it: the
	 * served program that keeps Head stored (analysis/derived/storage.ts: a derived relation no served program reaches
	 * is live, no table), so a load refills Head and deletes its dropped rows; served by a login of its own
	 * (`readers`), since a login serving a loaded member holds that member's role alone.
	 */
	const reader = role(full, "reader", { Book, Edition }, { writes: {}, contexts: [], scope: {} })
	const heads = query(reader).rule((r) => {
		const book = param("book", int4)
		const { n, ordinal } = v(Head, "head")
		return r.match(Head, { book, n, ordinal }).find({ book, n, ordinal })
	})
	const editions = query(loader).rule((r) => {
		const book = param("book", int4)
		const { n, text } = v(Edition, "edition")
		return r.match(loader.relations.ShelvedEdition, { book, n, text }).find({ book, n, text })
	})
	return {
		schema: full,
		Book,
		Edition,
		Page,
		Text,
		TextLine,
		Source,
		Citation,
		Shelved,
		Head,
		loader,
		login: login(full, "shelf", [loader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(loader, { editions: answered(editions), load: loaded(load), once: load })]
		}),
		readers: login(full, "shelfreaders", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(reader, { heads: answered(heads) })]
		})
	}
}

/** Shelf installed by its one migration, cloned for each need of a case. */
export const shelfTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "load apply",
	stored: ["Head", "Read", "Uses"],
	live: [],
	options: {
		label: "shelf",
		first: (name) => {
			const s = shelfAt(name)
			return { schema: s.schema, logins: [s.login, s.readers] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

/** The owner's statement that shelves `shelvedBooks`, run on each side before its load. */
export const shelvingOf = (installed: Installed): string => {
	const names = namesOf(installed)
	const s = shelfAt(installed.declared)
	return `INSERT INTO ${names.table(s.Shelved)} (${names.column(s.Shelved, "book")}) VALUES ${Arr.join(
		Arr.map(shelvedBooks, (b) => `(${b})`),
		", "
	)}`
}

/**
 * Twice PostgreSQL's crossover with advice absent, in bytes of its relation's file: the pages past which a DELETE of a
 * stored relation's rows by a join would read it whole (~10 * random_page_cost pages, L2's ruling, 13 Dec; item 206),
 * as its server measures pages (block_size) and prices a random one (random_page_cost).
 */
const pastCrossover =
	"2 * pg_catalog.ceil(10 * pg_catalog.current_setting('random_page_cost')::float8) * pg_catalog.current_setting('block_size')::int8"

/**
 * The owner's statement that grows Head's store past the crossover (pastCrossover): rows of negative books, which no
 * document names, each its own head, added one at a time until its file holds that many bytes. Run in the planning
 * transaction and rolled back with it, so a plan of the load file meets a store of a real installation's size, never
 * analysed, its pages its file's.
 */
export const headSizingOf = (installed: Installed): string => {
	const names = namesOf(installed)
	const s = shelfAt(installed.declared)
	const head = names.table(s.Head)
	const [book, n, ordinal] = [
		names.column(s.Head, "book"),
		names.column(s.Head, "n"),
		names.column(s.Head, "ordinal")
	]
	return `DO $sizing$ DECLARE b int4 := 0; BEGIN WHILE pg_catalog.pg_relation_size('${head}'::pg_catalog.regclass) < ${pastCrossover} LOOP b := b - 1; INSERT INTO ${head} (${book}, ${n}, ${ordinal}) VALUES (b, 0, b); END LOOP; END $sizing$`
}

/**
 * Head's store never analysed: its pg_class.reltuples below zero, which PostgreSQL reads as never vacuumed and so plans
 * a store of fewer than 10 pages as 10 (PostgreSQL 19, src/backend/access/table/tableam.c 771-774,
 * table_block_relation_estimate_size), outside the residue band of an analysed relation under about 3 pages
 * (docs/limits.md).
 */
export const headNeverAnalysed = (installed: Installed): Premise => {
	const head = namesOf(installed).table(shelfAt(installed.declared).Head)
	return {
		name: "Head's store is never analysed (reltuples < 0), so PostgreSQL plans it as at least 10 pages",
		sql: `SELECT c.reltuples < 0 FROM pg_catalog.pg_class AS c WHERE c.oid = '${head}'::pg_catalog.regclass`
	}
}

/** Head's store past the crossover (pastCrossover), its file's size, which a never-analysed store is planned by. */
export const headPastCrossover = (installed: Installed): Premise => {
	const head = namesOf(installed).table(shelfAt(installed.declared).Head)
	return {
		name: "Head's store holds twice ceil(10 * random_page_cost) pages",
		sql: `SELECT pg_catalog.pg_relation_size('${head}'::pg_catalog.regclass) >= ${pastCrossover}`
	}
}

/**
 * The owner's statement that grows Page's store past the crossover (pastCrossover) as Head's sizing does Head's: pages
 * of one edition of a negative book, which no document names, added one at a time, each its family's next (its index and
 * its next index the counted family's columns, found by their prefixes, as the installation names them), every
 * reference among them deferred to a COMMIT the planning transaction never reaches. Its three unique keys share the
 * prefix (book, n), so a plan of it at its real size shows which one a read by a whole key seeks.
 */
export const pageSizingOf = (installed: Installed): string => {
	const names = namesOf(installed)
	const s = shelfAt(installed.declared)
	const page = names.table(s.Page)
	const [book, n, at, words] = [
		names.column(s.Page, "book"),
		names.column(s.Page, "n"),
		names.column(s.Page, "page"),
		names.column(s.Page, "words")
	]
	const family = (prefix: string) =>
		`(SELECT pg_catalog.quote_ident(a.attname) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = '${page}'::pg_catalog.regclass AND a.attname LIKE '${prefix}%' AND a.attgenerated = '')`
	return `DO $sizing$ DECLARE i int4 := 0; BEGIN WHILE pg_catalog.pg_relation_size('${page}'::pg_catalog.regclass) < ${pastCrossover} LOOP EXECUTE pg_catalog.format('INSERT INTO ${page} (${book}, ${n}, ${at}, ${words}, %s, %s) VALUES (-1, 0, $1, 0, $1, $1 + 1)', ${family("\\_\\_index\\_pages\\_")}, ${family("\\_\\_next\\_pages\\_")}) USING i; i := i + 1; END LOOP; END $sizing$`
}

/** Page's store never analysed (headNeverAnalysed's premise, of Page). */
export const pageNeverAnalysed = (installed: Installed): Premise => {
	const page = namesOf(installed).table(shelfAt(installed.declared).Page)
	return {
		name: "Page's store is never analysed (reltuples < 0)",
		sql: `SELECT c.reltuples < 0 FROM pg_catalog.pg_class AS c WHERE c.oid = '${page}'::pg_catalog.regclass`
	}
}

/** Page's store past the crossover (pastCrossover), its file's size. */
export const pagePastCrossover = (installed: Installed): Premise => {
	const page = namesOf(installed).table(shelfAt(installed.declared).Page)
	return {
		name: "Page's store holds twice ceil(10 * random_page_cost) pages",
		sql: `SELECT pg_catalog.pg_relation_size('${page}'::pg_catalog.regclass) >= ${pastCrossover}`
	}
}

/** The owner's ANALYZE of Page, its statistics as autoanalyze would gather them, in the planning transaction. */
export const pageAnalysedOf = (installed: Installed): string =>
	`ANALYZE ${namesOf(installed).table(shelfAt(installed.declared).Page)}`

/** Page analysed: its pg_class.reltuples above zero. */
export const pageAnalysed = (installed: Installed): Premise => {
	const page = namesOf(installed).table(shelfAt(installed.declared).Page)
	return {
		name: "Page's store is analysed (reltuples > 0)",
		sql: `SELECT c.reltuples > 0 FROM pg_catalog.pg_class AS c WHERE c.oid = '${page}'::pg_catalog.regclass`
	}
}

/**
 * The planner's estimate of Page's rows at one (book, n) above one row: its rows over the distinct values of book times
 * those of n (pg_stats n_distinct, a negative one a fraction of the rows), the estimate a generic plan's two equalities
 * give, so the prefix's index prices above the whole key's unique one (selfuncs.c 8042-8048 against 7505-7509).
 */
export const pagePrefixPastOneRow = (installed: Installed): Premise => {
	const page = namesOf(installed).table(shelfAt(installed.declared).Page)
	const distinct = (column: string) =>
		`(SELECT CASE WHEN t.n_distinct < 0 THEN -t.n_distinct * c.reltuples ELSE t.n_distinct END FROM pg_catalog.pg_stats AS t WHERE t.schemaname = n.nspname AND t.tablename = c.relname AND t.attname = '${column}')`
	return {
		name: "the planner estimates more than one of Page's rows at one (book, n)",
		sql: `SELECT c.reltuples / (${distinct("book")} * ${distinct("n")}) > 1 FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.oid = '${page}'::pg_catalog.regclass`
	}
}
