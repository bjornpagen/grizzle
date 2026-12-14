/**
 * What the property of cross-installation.test.ts reads: three roots, the reads a construct over one makes of a level
 * beside, below or apart from its own, and the outcome each has.
 *
 * Home is one root: Home, which declares Item; HomeUp over it, the reader, which declares Up; and
 * HomeSide over Home beside HomeUp, which declares Side. Away is another root, declaring a relation of Item's name and
 * other fields; Twin another, named Home as Home is but declaring Away's Item, so only its content tells it from Home.
 * Each read is made by a construct of HomeUp's (a Path) of a level (a Where): Home, a level below the reader's;
 * HomeSide, a level of its root beside it; or Away or Twin, a level of another root.
 */

import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { type CompileError, crossings, type UnstatedSpelling } from "#compiler/core/errors.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Fn } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import {
	derived,
	fn,
	login,
	relation,
	role,
	rows,
	schema,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { ownedEntry } from "#compiler/schema/protocol.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

const Item = relation("Item", { id: int4 }, ["id"])
const Up = relation("Up", { id: int4 }, ["id"])
const Side = relation("Side", { id: int4 }, ["id"])
/** Away's relation of Item's name, of other fields: a value only its name makes Home's. */
const AwayItem = relation("Item", { id: int4, note: int4 }, ["id"])

const Home = schema("Home", [Item], [])
const HomeUp = schema.extend([Home], "HomeUp", [Up], [])
const HomeSide = schema.extend([Home], "HomeSide", [Side], [])
const Away = schema("Away", [AwayItem], [])
/** Another root of Home's name and other content: a root is told from another by its content, never its name. */
const Twin = schema("Home", [AwayItem], [])

/** The roots, by their names, as a refusal names them. */
export const reader = "Home"
export const away = "Away"

/** The root a Where of another root reads, by its name: Twin's is Home's. */
export const readName = (where: Apart): string => (where === "twin" ? reader : away)

/**
 * Where the level a construct of HomeUp's reads stands: below it, Home; beside it over its root, HomeSide; or in
 * another root, Away, or Twin, named as Home is.
 */
export const wheres = ["below", "beside", "away", "twin"] as const
export type Where = (typeof wheres)[number]

/** A Where of another root than HomeUp's. */
export type Apart = Extract<Where, "away" | "twin">

export const isApart = (where: Where): where is Apart => where === "away" || where === "twin"

/**
 * The ways a construct of one installation reads a level: each Crossing (core/errors.ts crossings), a declared function's
 * body qualifying a name by a schema (`schema`) or running SQL by EXECUTE (`dynamic`), and two that read a relation by
 * its name, a rule's match (`relation`) and a ChangeSet's member (`write`).
 */
export const paths = [...crossings, "schema", "dynamic", "relation", "write"] as const
export type Path = (typeof paths)[number]

export interface CrossCase {
	readonly path: Path
	readonly where: Where
}

export const crossGen: Gen<CrossCase> = (source) => ({
	path: source.draw(element(paths)),
	where: source.draw(element(wheres))
})

/** Every case's situation, its path and where its read stands. */
export const situationOf = (c: CrossCase): string => `${c.path} ${c.where}`
export const situations = Arr.flatMap(paths, (path) =>
	Arr.map(wheres, (where) => situationOf({ path, where }))
)

/**
 * The level each Where reads, its relation, and the schema and table a body names that relation by: Home's unqualified,
 * as a body reaches its own installation's relations (every schema an installation installs leads with its key, which
 * no level knows); every other qualified by its level's schema, which no body may name.
 */
const levels = {
	below: { level: Home, relation: Item, schema: "home", table: "item" },
	beside: { level: HomeSide, relation: Side, schema: "home_side", table: "home_side.side" },
	away: { level: Away, relation: AwayItem, schema: "away", table: "away.item" },
	twin: { level: Twin, relation: AwayItem, schema: "home", table: "home.item" }
} as const satisfies Readonly<
	Record<
		Where,
		{
			readonly level: AnySchema
			readonly relation: unknown
			readonly schema: string
			readonly table: string
		}
	>
>

/** The ids of `rel`'s facts, a query over `level`. */
const idsOver = (level: unknown, rel: unknown): unknown =>
	queryOver(level).rule((r: RuleValue) => {
		const { id } = varsOver(rel, "row")
		return r.match(rel, { id }).find({ id })
	})

/** The ids a Where's level holds, a query over it. */
const idsAt = (where: Where): unknown => idsOver(levels[where].level, levels[where].relation)

/** A role over `level` holding every relation of it whole, reading nothing it writes. */
const readerOf = (level: AnySchema) =>
	role(level, "reader", wholeEntriesOf(level), { writes: {}, contexts: [], scope: {} })

/** The rows every rows argument of `pair` passes. */
const Ids = rows({ id: int4 })

/** A function of two rows arguments, its first's ids. */
const pair = fn("pair", {
	calls: [],
	args: { a0: Ids, a1: Ids },
	returns: Ids,
	volatility: "immutable",
	nullInput: "called",
	language: "sql",
	body: fn.body`SELECT p.id FROM unnest(a0) AS p`
})

/** A function of HomeUp's of the PL/pgSQL body `text`, returning an int8. */
const peekOf = (text: string) =>
	fn("peek", {
		calls: [],
		args: {},
		returns: int8,
		volatility: "stable",
		nullInput: "called",
		language: "plpgsql",
		body: fn.body(trusted<TemplateStringsArray>([text]))
	})

/** HomeUp declaring `peek` of the body `text` beside its relation, owned as an installation owns it. */
export const ownedPeek = (text: string): Result.Result<unknown, CompileError> =>
	Result.flatMap(
		catchCompileError(() => schema.extend([Home], "HomeUp", [Up, peekOf(text)], [])),
		(level): Result.Result<unknown, CompileError> =>
			ownedEntry(level, "schema")?.content.owned() ?? defect("schema.extend builds a schema")
	)

/** A body counting `table`'s rows, by its own text or run by EXECUTE. */
const countOf = (table: string, dynamic: boolean): string =>
	dynamic
		? `DECLARE n int8; BEGIN EXECUTE 'SELECT count(*) FROM ${table}' INTO n; RETURN n; END`
		: `BEGIN RETURN (SELECT count(*) FROM ${table}); END`

/**
 * A body that spells `by` (core/errors.ts UnstatedSpelling), reading Away's Item through it: SQL its text does not state
 * or names its pinned search_path does not resolve.
 */
export const spelledBody = (by: UnstatedSpelling): string => {
	switch (by) {
		case "EXECUTE":
			return countOf("away.item", true)
		case "DO":
			return "BEGIN DO $q$ BEGIN PERFORM 1 FROM away.item; END $q$; RETURN 1; END"
		case "CREATE":
			return "BEGIN CREATE TEMP TABLE seen AS SELECT 1; RETURN 1; END"
		case "search_path":
			return "BEGIN PERFORM pg_catalog.set_config('search_path', 'away', true); RETURN (SELECT count(*) FROM item); END"
		case "UESCAPE":
			return "BEGIN RETURN (SELECT count(*) FROM U&\"away\" UESCAPE '!'.item); END"
	}
}

/**
 * The construct of HomeUp's that reads `where`'s level by `path`, run to where its read is judged: built, a rule's
 * match of a relation and the match of a query below compiled too (its read of a relation is judged by the schema's
 * declarations, which the check reads), a body owned as its installation owns it.
 */
export const readOf = (path: Path, where: Where): Result.Result<unknown, CompileError> => {
	switch (path) {
		case "schema":
			return ownedPeek(countOf(levels[where].table, false))
		case "dynamic":
			return ownedPeek(countOf(levels[where].table, true))
		case "match":
		case "relation":
			return Result.flatMap(
				catchCompileError(() => built(path, where)),
				(query) => compileTemplate(query, undefined, testCompile)
			)
		case "base":
		case "attachment":
		case "binding":
		case "rows":
		case "member":
		case "union":
		case "over":
		case "workload":
		case "derived":
		case "login":
		case "write":
			return catchCompileError(() => built(path, where))
	}
}

/** What the construct of HomeUp's that reads `where`'s level by `path` builds. */
const built = (path: Path, where: Where): unknown => {
	const { level, relation: rel, table } = levels[where]
	switch (path) {
		case "base":
			return schema.extend(trusted<never>([HomeUp, level]), "Top", [], [])
		case "match":
			return queryOver(HomeUp).rule((r: RuleValue) => {
				const read = idsAt(where)
				const { id } = varsOver(read, "read")
				return r.match(read, { id }).find({ id })
			})
		case "attachment":
			return queryOver(HomeUp)
				.rule((r: RuleValue) => {
					const { id } = varsOver(Up, "up")
					return r.match(Up, { id }).find({ id })
				})
				.attach(
					"read",
					(parent: Readonly<Record<string, unknown>>) =>
						queryOver(level).rule((r: RuleValue) => {
							const { id } = varsOver(rel, "row")
							return r.match(rel, { id }).match(rel, { id: parent["id"] }).find({ id })
						}),
					"array"
				)
		case "binding":
			return trusted<{ readonly bind: (bindings: object) => unknown }>(
				queryOver(HomeUp).rule((r: RuleValue) => {
					const ids = trusted<RuleValue & { relation: (n: string, h: object) => unknown }>(
						r
					).relation("ids", { id: int4 })
					const { id } = varsOver(ids, "bound")
					return r.match(ids, { id }).match(Up, { id }).find({ id })
				})
			).bind({ ids: idsAt(where) })
		case "rows":
			return Fn.rows(pair, trusted<never>({ a0: idsOver(HomeUp, Up), a1: idsAt(where) }))
		case "member":
			return ChangeSet.empty(HomeUp).insert(Up, trusted<never>(idsAt(where)))
		case "union":
			return ChangeSet.union(ChangeSet.empty(HomeUp), trusted<never>(ChangeSet.empty(level)))
		case "over":
			return ChangeSet.over(HomeUp, trusted<never>(ChangeSet.empty(level)))
		case "workload":
			return workload(readerOf(HomeUp), trusted<never>({ read: idsAt(where) }))
		case "derived":
			return schema.extend(
				[HomeUp],
				"Top",
				trusted<never>([derived("Seen", trusted<never>(idsAt(where)))]),
				[]
			)
		case "login":
			return login(HomeUp, "app", trusted<never>([readerOf(level)]), {
				connections: 1,
				sla: { millis: 1000 },
				workload: []
			})
		case "schema":
		case "dynamic":
			return defect(`a body's read is owned, not built: ${table}`)
		case "relation":
			return queryOver(HomeUp).rule((r: RuleValue) => {
				const { id } = varsOver(rel, "row")
				return r.match(rel, { id }).find({ id })
			})
		case "write":
			return ChangeSet.empty(HomeUp).insert(trusted<never>(rel), trusted<never>([]))
	}
}

/**
 * The outcome of a read: refused as RootsApart, naming both roots, wherever a construct over one root reads a level of
 * another, of another name or of the same name and other content; refused as BodyReach for a body's qualification by
 * any schema but pg_catalog, and its EXECUTE, wherever its SQL reads, a body naming its own relation unqualified owned;
 * a relation read by a name the reader declares another relation under, refused as no relation of its schema. A read of
 * a level below the reader's builds, but a base below another (an antichain's) and a login's role, which is over the
 * login's own level; bases beside one another build. Any other read is refused, never as RootsApart.
 */
export type Outcome =
	| { readonly kind: "cross" }
	| { readonly kind: "builds" }
	| { readonly kind: "refused" }

export const outcomeOf = (c: CrossCase): Outcome["kind"] => {
	switch (c.path) {
		case "dynamic":
			return "cross"
		case "schema":
			return c.where === "below" ? "builds" : "cross"
		case "relation":
		case "write":
			return c.where === "below" ? "builds" : "refused"
		case "base":
			return isApart(c.where) ? "cross" : c.where === "beside" ? "builds" : "refused"
		case "login":
			return isApart(c.where) ? "cross" : "refused"
		case "match":
		case "attachment":
		case "binding":
		case "rows":
		case "member":
		case "union":
		case "over":
		case "workload":
		case "derived":
			return isApart(c.where) ? "cross" : c.where === "below" ? "builds" : "refused"
	}
}

/** The schema a body of HomeUp qualifies a name by where it reads `where`'s table. */
export const qualifierOf = (where: Where): string => levels[where].schema
