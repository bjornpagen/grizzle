/** What derived-drive.test.ts reads: its schema in each variant, its served read, its load and its plan's law. */

import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { PlanNode } from "#bench/harness/explain.ts"
import type { BenchSession } from "#bench/harness/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { bool, closedId, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import type { StateLoad } from "#test/support/advice.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * Where the read finds its entries: a stored derived relation, qti-pie's LiveEntry (TIMEBACK-PERF); or Entry itself, at
 * a flag, beside a negation, or both, the controls.
 */
export const variants = [
	"a stored derived relation",
	"a base relation",
	"a base relation at a flag",
	"a base relation beside a negation",
	"a base relation at a flag beside a negation"
] as const

export type DriveVariant = (typeof variants)[number]

/** The entries an owner holds, of `rows`: one owner in `owners` holds each entry. */
const owners = 512

/** The rows Entry, Owner and Live are filled with: eight entries an owner. */
export const filledRows = 4096

/** The owner the read is called at, and the entries it holds. */
export const calledOwner = "o7"

export const ownersEntries = filledRows / owners

/**
 * The schema of `variant` under `name`, as qti-pie's timeback reads its entries by an owner: Entry keyed (id, kind, at),
 * Owner an owner fact per (id, kind, seq), Retired, and Live, each unretired entry, derived and stored under the unit
 * of (id, kind), whose proof states its key (at, id, kind) and whose table's primary key, led by its unit, is (id, kind,
 * at). The read matches Owner at the call's kind and owner, selective but no key of it, and the entries at that id
 * whose oseq is the owner fact's seq, finding the entries' fields alone, so the existence pass leaves Owner a test of
 * the entries (lower/optimize/existence) and its side drives the test (cte-policy semiJoinDriven) where the pairs bind a
 * prefix of the entries' key: one descent of Owner's (kind, owner) range, the entries probed at each of its rows.
 */
export const builtOf = (variant: DriveVariant) => (name: string) => {
	const Kind = closed.ordered("Kind", ["item", "test"])
	const keyed = { id: str.bytes(64), kind: closedId(Kind) } as const
	const Entry = relation("Entry", { ...keyed, at: natural, flag: bool, oseq: natural }, [
		"id",
		"kind",
		"at"
	])
	const Retired = relation("Retired", { ...keyed }, ["id", "kind"])
	const Owner = relation("Owner", { ...keyed, owner: str.bytes(64), seq: natural }, [
		"id",
		"kind",
		"seq"
	])
	const Base = schema(name, [Kind, Entry, Owner, Retired], [unit("K", keyed, "bulk")])
	const Live = derived(
		"Live",
		query(Base).rule((r) => {
			const e = v(Entry, "live")
			return r
				.match(Entry, { at: e.at, flag: e.flag, id: e.id, kind: e.kind, oseq: e.oseq })
				.where(r.not(Retired, { id: e.id, kind: e.kind }))
				.find({ at: e.at, flag: e.flag, id: e.id, kind: e.kind, oseq: e.oseq })
		})
	)
	const App = schema.extend([Base], `${name}_app`, [Live], [])
	const kind = param("kind", closedId(Kind))
	const owner = param("owner", str.bytes(64))
	const flagged = Str.includes("at a flag")(variant)
	const ofOwner = query(App).rule((r) => {
		const { at, id, oseq } = v(Entry, "e")
		const owned = r.match(Owner, { id, kind, owner, seq: oseq })
		const read =
			variant === "a stored derived relation"
				? owned.match(Live, { at, id, kind, oseq })
				: owned.match(Entry, flagged ? { at, flag: true, id, kind, oseq } : { at, id, kind, oseq })
		return (
			Str.includes("beside a negation")(variant) ? read.where(r.not(Retired, { id, kind })) : read
		).find({
			at,
			id
		})
	})
	return { schema: App, programs: { ofOwner } }
}

/** The installation of `variant`'s schema under `name`: its schema and the login serving its read. */
export const installationOf = (variant: DriveVariant) => (name: string) => {
	const built = builtOf(variant)(name)
	return { schema: built.schema, logins: [fullWorld(built.schema, built.programs, []).server] }
}

/** The served world and read of `variant`'s schema over its installation's declared name. */
export const servedOf = (variant: DriveVariant, name: string) => {
	const built = builtOf(variant)(name)
	return { world: fullWorld(built.schema, built.programs, []), programs: built.programs }
}

/** The table the read finds its entries in: Live's, stored, or Entry's. */
export const entriesOf = (variant: DriveVariant, installed: Installed): ObjectName =>
	installed.names.relation(variant === "a stored derived relation" ? "Live" : "Entry")

/**
 * The rows of the case, `filledRows` entries of the kind item, none retired, each with its owner fact, one of `owners`
 * owners holding each: Entry's, Owner's, and where `variant` stores Live, its table's, Live's rows Entry's, as its upkeep would leave them, each
 * written in place as the load's rolled-back transaction never reaches the COMMIT its upkeep runs at.
 */
export const entriesLoad = (
	session: BenchSession,
	installed: Installed,
	variant: DriveVariant
): StateLoad => {
	const table = (r: string) => printObjectName(installed.names.relation(r))
	const columns = (r: string, fs: ReadonlyArray<string>) =>
		Arr.join(
			Arr.map(fs, (f) => quoteIdent(installed.names.column(r, f))),
			", "
		)
	const entry = (r: "Entry" | "Live", from: number, to: number) =>
		`INSERT INTO ${table(r)} (${columns(r, ["id", "kind", "at", "flag", "oseq"])}) SELECT 'e' || g, 0, g, true, 0 FROM pg_catalog.generate_series(${from - 1}, ${to - 1}) AS g`
	/** Entry, and Live's table where the variant stores Live; a variant that reads Entry alone holds no such table. */
	const entryTables: Arr.NonEmptyReadonlyArray<"Entry" | "Live"> =
		variant === "a stored derived relation" ? ["Entry", "Live"] : ["Entry"]
	return {
		tables: [table("Owner"), ...Arr.map(entryTables, table)],
		units: filledRows,
		load: (from, to) =>
			Effect.forEach(
				[
					...Arr.map(entryTables, (r) => entry(r, from, to)),
					`INSERT INTO ${table("Owner")} (${columns("Owner", ["id", "kind", "owner", "seq"])}) SELECT 'e' || g, 0, 'o' || g % ${owners}, 0 FROM pg_catalog.generate_series(${from - 1}, ${to - 1}) AS g`
				],
				(sql) => session.values(sql, []),
				{ discard: true }
			)
	}
}

/** Every node of `plan`, outermost first, a subquery's and an initial plan's among them. */
const nodesOf = (plan: PlanNode): ReadonlyArray<PlanNode> => [
	plan,
	...Arr.flatMap(plan.children, nodesOf)
]

/** The nodes of `plan` that read `table`. */
const readsOf = (plan: PlanNode, table: ObjectName): ReadonlyArray<PlanNode> =>
	Arr.filter(
		nodesOf(plan),
		(n) => Option.contains(n.relation, table.name) && Option.contains(n.schema, table.schema)
	)

/**
 * Whether a read of a table seeks by `column`: an index scan's condition binds it, or a bitmap heap scan's recheck,
 * its bitmap index scan's condition.
 */
const seeksBy = (read: PlanNode, column: string): boolean =>
	read.indexCond.pipe(
		Option.orElse(() => read.recheckCond),
		Option.exists(Str.includes(column))
	)

/** A plan's nodes by type, each with its loops, outermost first. */
export const shownOf = (plan: PlanNode): string =>
	`${plan.nodeType}${Option.match(plan.relation, { onNone: () => "", onSome: (r) => ` ${r}` })} x${plan.actualLoops}${
		plan.children.length === 0 ? "" : ` [${Arr.join(Arr.map(plan.children, shownOf), ", ")}]`
	}`

/**
 * The law of the read's plan: Owner is read once, one index range at its owner (an index scan's, or a bitmap's), and the entries are read only at the
 * id of each of its rows, an index probe per row of the owner's, never by a scan of their kind, and only the owner's
 * entries come back. Every way it is broken, none where it holds.
 */
export const ownerDrives = (
	plan: PlanNode,
	owner: ObjectName,
	ownerColumn: string,
	entries: ObjectName,
	idColumn: string
): ReadonlyArray<string> => {
	const shown = shownOf(plan)
	const ownerReads = readsOf(plan, owner)
	const entryReads = readsOf(plan, entries)
	const problems: Array<string> = []
	if (
		ownerReads.length !== 1 ||
		!Arr.every(ownerReads, (n) => n.actualLoops === 1 && seeksBy(n, ownerColumn))
	) {
		problems.push(`Owner is not read once by an index range at its owner: ${shown}`)
	}
	if (
		!Arr.isReadonlyArrayNonEmpty(entryReads) ||
		!Arr.every(entryReads, (n) => n.actualLoops === ownersEntries && seeksBy(n, idColumn))
	) {
		problems.push(
			`the entries are not probed at the id of each of the owner's ${ownersEntries} rows: ${shown}`
		)
	}
	if (plan.actualRows * plan.actualLoops !== ownersEntries) {
		problems.push(
			`the read returns ${plan.actualRows * plan.actualLoops} rows, not the owner's ${ownersEntries}: ${shown}`
		)
	}
	return problems
}
