/** What founding-needs.test.ts reads: its schema and template, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { finite, type FiniteSpace, subset } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { judgeStatementsOf } from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { listed, sameSet } from "#test/support/laws/dispatch.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A package's items, each by its place. */
const Item = relation("Item", { package: int4, item: int4 }, ["package", "item"])

/** A package's parts, each of the item at its place. */
const Part = relation("Part", { package: int4, item: int4, part: int4 }, [
	"package",
	"item",
	"part"
])

/** A package's tags, each of a kind, and its label, a text of no byte bound. */
const Tag = relation(
	"Tag",
	{ package: int4, tag: int4, kind: int4, label: str.regex("^.*$", "su") },
	["package", "tag"]
)

/** The three, each in the unit of its package, sealed: every row of a package written by the one write that founds it. */
const Content = schema(
	"FoundingNeeds",
	[Item, Part, Tag],
	[unit.sealed("Package", { package: int4 }, "keyed")]
)

/** Each item's parts: a join of Item and Part, which needs a row of each at a package to derive one there. */
const ItemPart = derived(
	"ItemPart",
	query(Content).rule((r) => {
		const { package: p, item, part } = v(Part, "part")
		return r
			.match(Item, { package: p, item })
			.match(Part, { package: p, item, part })
			.find({ package: p, item, part })
	})
)

/** Each item's place and each tag's, two rules, each of which needs a row of its own relation alone. */
const Placed = derived(
	"Placed",
	query(Content)
		.rule((r) => {
			const { package: p, item } = v(Item, "item")
			return r.match(Item, { package: p, item }).find({ package: p, place: item })
		})
		.rule((r) => {
			const { package: p, tag, kind } = v(Tag, "tag")
			return r.match(Tag, { package: p, tag, kind }).find({ package: p, place: tag })
		})
)

/** Each item no part has: a negation of Part, which needs no row of Part, only one of Item. */
const Bare = derived(
	"Bare",
	query(Content).rule((r) => {
		const { package: p, item } = v(Item, "item")
		return r
			.match(Item, { package: p, item })
			.where(r.not(Part, { package: p, item }))
			.find({ package: p, item })
	})
)

/** Each item beside each tag of kind 1: needs a row of Item and a row of Tag of kind 1, never one of another kind. */
const Marked = derived(
	"Marked",
	query(Content).rule((r) => {
		const { package: p, item } = v(Item, "item")
		const { tag, kind } = v(Tag, "tag")
		return r
			.match(Item, { package: p, item })
			.match(Tag, { package: p, tag, kind })
			.where(Logic.eq(kind, 1))
			.find({ package: p, item, tag })
	})
)

/**
 * Each item's place and each tag's, with the tag's label: two rules, each needing a row of its own holder, read live,
 * since its one key, its whole heading, holds a text of no byte bound, which no table's index entry holds (as qti-pie's
 * TableKeyText, a union of the map keys and the lookup values, is).
 */
const Places = derived(
	"Places",
	query(Content)
		.rule((r) => {
			const { package: p, item } = v(Item, "item")
			return r.match(Item, { package: p, item }).find({ package: p, place: item, label: "" })
		})
		.rule((r) => {
			const { package: p, tag, label } = v(Tag, "tag")
			return r.match(Tag, { package: p, tag, label }).find({ package: p, place: tag, label })
		})
)

/** Content with Places, which Through and PlacedPart read. */
const WithPlaces = schema.extend([Content], "FoundingNeeds_0", [Places], [])

/** Each package with a place, a match of Places: one need, met by a row of either of its rules' holders. */
const Through = derived(
	"Through",
	query(WithPlaces).rule((r) => {
		const { package: p, place } = v(Places, "place")
		return r.match(Places, { package: p, place }).find({ package: p })
	})
)

/** Each part at a place: a join of Part and Places, needing a row of Part and one of Item or of Tag. */
const PlacedPart = derived(
	"PlacedPart",
	query(WithPlaces).rule((r) => {
		const { package: p, item, part } = v(Part, "part")
		return r
			.match(Part, { package: p, item, part })
			.match(Places, { package: p, place: item })
			.find({ package: p, item, part })
	})
)

const FoundingNeeds = schema.extend(
	[WithPlaces],
	"FoundingNeeds_1",
	[ItemPart, Placed, Bare, Marked, Through, PlacedPart],
	[]
)

/** FoundingNeeds installed through its first migration, with no login. */
export const foundingNeedsTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "founding needs",
	content: { schema: "FoundingNeeds", logins: [] },
	versions: [{ schema: FoundingNeeds, declarations: noDeclarations }],
	options: {
		label: "founding_needs",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/**
 * The rows a founding write of package 1 may write: item 1; a part of item 1 and a part of item 2, which no item may
 * hold; a tag of kind 1 and one of kind 0.
 */
const writes = [
	"item",
	"part of the item",
	"part of no item",
	"tag of kind 1",
	"tag of kind 0"
] as const
type Write = (typeof writes)[number]

/** A case: the rows the founding write writes, at least one. */
export const foundingNeedsGen: FiniteSpace<ReadonlyArray<Write>> = finite(
	subset(writes, { min: 1, max: writes.length })
)

export type FoundingNeedsFeature =
	| "an upkeep not called, a holder its every rule needs written by none"
	| "an upkeep not called, its holder's rows none its rule admits"
	| "an upkeep called whose join finds no row"
	| "a rule of two met by its own holder alone"
	| "a union a rule matches met by one rule's holder alone"

/** The INSERT of `w`'s row. */
const statementOf = (installed: Installed, w: Write): string => {
	const names = namesOf(installed)
	switch (w) {
		case "item":
			return `INSERT INTO ${names.table(Item)} (package, item) VALUES (1, 1)`
		case "part of the item":
			return `INSERT INTO ${names.table(Part)} (package, item, part) VALUES (1, 1, 1)`
		case "part of no item":
			return `INSERT INTO ${names.table(Part)} (package, item, part) VALUES (1, 2, 1)`
		case "tag of kind 1":
			return `INSERT INTO ${names.table(Tag)} (package, tag, kind, label) VALUES (1, 11, 1, 'a')`
		case "tag of kind 0":
			return `INSERT INTO ${names.table(Tag)} (package, tag, kind, label) VALUES (1, 10, 0, 'b')`
	}
}

/**
 * Each stored relation, its rows over the written ones (the definition, restated), each a row's text as
 * `storedRows` reads it, and whether its upkeep needs to run: some rule of its definition meets, for each relation it
 * matches, a row the write wrote that the rule's conditions on that row admit. A negation needs nothing.
 */
const specified = (
	w: ReadonlySet<Write>
): ReadonlyArray<{
	readonly relation:
		| typeof ItemPart
		| typeof Placed
		| typeof Bare
		| typeof Marked
		| typeof Through
		| typeof PlacedPart
	readonly rows: ReadonlyArray<string>
	readonly needed: boolean
}> => {
	const item = w.has("item")
	const parts = w.has("part of the item") || w.has("part of no item")
	const tags = w.has("tag of kind 1") || w.has("tag of kind 0")
	const places = [
		...(item ? ["(1,1)"] : []),
		...(w.has("tag of kind 0") ? ["(1,10)"] : []),
		...(w.has("tag of kind 1") ? ["(1,11)"] : [])
	]
	return [
		{
			relation: ItemPart,
			rows: item && w.has("part of the item") ? ["(1,1,1)"] : [],
			needed: item && parts
		},
		{ relation: Placed, rows: places, needed: item || tags },
		{
			relation: Bare,
			rows: item && !w.has("part of the item") ? ["(1,1)"] : [],
			needed: item
		},
		{
			relation: Marked,
			rows: item && w.has("tag of kind 1") ? ["(1,1,11)"] : [],
			needed: item && w.has("tag of kind 1")
		},
		{ relation: Through, rows: item || tags ? ["(1)"] : [], needed: item || tags },
		{
			relation: PlacedPart,
			rows: item && w.has("part of the item") ? ["(1,1,1)"] : [],
			needed: parts && (item || tags)
		}
	]
}

/** The stored tables of `tables` the session holds ROW EXCLUSIVE on, which an INSERT takes on its table as it starts. */
const writtenTables = (session: RawSession, tables: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const held = new Set<string>()
		for (const table of tables) {
			const [[locks] = []] = yield* session.values(
				`SELECT EXISTS (SELECT FROM pg_catalog.pg_locks WHERE pid = pg_catalog.pg_backend_pid() AND locktype = 'relation' AND mode = 'RowExclusiveLock' AND relation = ${quoteString(table)}::pg_catalog.regclass)`,
				[]
			)
			if (locks === true) {
				held.add(table)
			}
		}
		return held
	})

/** The rows of a stored relation's table, each as its row's text. */
const storedRows = (session: RawSession, table: string) =>
	Effect.map(session.values(`SELECT r::text FROM ${table} AS r`, []), (rows) =>
		Arr.map(rows, ([text]) => String(text))
	)

/**
 * One case: package 1 founded by a transaction of the drawn rows, the judge run by SET CONSTRAINTS ALL IMMEDIATE, then
 * the stored tables the transaction wrote read by their locks and each stored relation's rows, and the transaction
 * rolled back. Every stored relation holds its definition's rows; and the judge writes exactly the stored tables whose
 * upkeep is needed (`specified`): a founded unit's holders hold only the rows its founding write wrote, so an upkeep
 * none of whose rules meets a written row of each relation it matches finds no row, and is never called.
 */
export const runFounding = (
	installed: Installed,
	session: RawSession,
	drawn: ReadonlyArray<Write>,
	c: Case<FoundingNeedsFeature>
) =>
	Effect.gen(function* () {
		const names = namesOf(installed)
		const upkept = new Set(
			Arr.flatMap(judgeStatementsOf(installed.installation), (s) =>
				s.kind === "upkeep" ? [s.relation] : []
			)
		)
		assert.equal(
			installed.installation.checked.holding(Places.name)?.kind,
			"live",
			"Places is read live: its key holds a text of no byte bound"
		)
		const expected = specified(new Set(drawn))
		for (const e of expected) {
			assert.ok(upkept.has(e.relation.name), `${e.relation.name} is stored, upkept by the judge`)
		}
		const tables = Arr.map(expected, (e) => names.table(e.relation))
		yield* session.begin
		for (const w of drawn) {
			yield* session.query(statementOf(installed, w), [])
		}
		yield* session.query("SET CONSTRAINTS ALL IMMEDIATE", [])
		const written = yield* writtenTables(session, tables)
		const where = `the founding of ${Formatter.format(drawn)}`
		for (const e of expected) {
			const rows = yield* storedRows(session, names.table(e.relation))
			assertThat(rows, setOf(e.rows), `${where}: ${e.relation.name} holds its definition's rows`)
			if (e.needed && !Arr.isReadonlyArrayNonEmpty(e.rows)) {
				c.note("an upkeep called whose join finds no row")
			}
		}
		const needed = new Set(
			Arr.flatMap(expected, (e) => (e.needed ? [names.table(e.relation)] : []))
		)
		assert.ok(
			sameSet(written, needed),
			`${where}: the judge writes exactly the stored tables whose upkeep a rule's holders' written rows need, ${listed(needed)}, not ${listed(written)}`
		)
		yield* session.rollback
		const w = new Set(drawn)
		if (!w.has("item") && (w.has("part of the item") || w.has("part of no item"))) {
			c.note("an upkeep not called, a holder its every rule needs written by none")
		}
		if (w.has("item") && w.has("tag of kind 0") && !w.has("tag of kind 1")) {
			c.note("an upkeep not called, its holder's rows none its rule admits")
		}
		if (!w.has("item") && (w.has("tag of kind 0") || w.has("tag of kind 1"))) {
			c.note("a rule of two met by its own holder alone")
		}
		if (w.has("item") !== (w.has("tag of kind 0") || w.has("tag of kind 1"))) {
			c.note("a union a rule matches met by one rule's holder alone")
		}
	})
