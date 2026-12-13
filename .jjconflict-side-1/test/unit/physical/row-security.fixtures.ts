/** What the properties of row-security.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { type AnyLogin, login, relation, schema } from "#compiler/public/schema.ts"
import { installationsOf } from "#compiler/schema/own.ts"
import { ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { loginDescOf, roleBuilder as role } from "#compiler/schema/world.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import type { EntryValue } from "#compiler/types/schema/world.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { owning } from "#test/support/policy.ts"
import { writesOf } from "#test/support/role-writes.ts"

/**
 * Row security in the fresh installation, over every way two roles write two tables: a table some role writes through
 * a query entry with a filter has row security, enabled after every policy on it, and each of its writers holds one
 * policy there, TRUE for a writer that holds every row of it (a whole entry, or a query entry whose filter is none) and
 * the entry's membership for a narrowing one, inline or through its filter function; a table no writer narrows has
 * neither row security nor a policy, whoever writes it and however, since every policy there would be TRUE and the
 * grants already decide. The roles share one login or sit in two, so a table's writers are judged across logins.
 *
 * The oracle is the rule restated over the case: which writes narrow is read from the case, never from the
 * installation. What PostgreSQL makes of the installed policies is the database suite's to judge.
 *
 * Features: tables without row security, written whole or by a filterless entry; tables under it, a whole writer or a
 * filterless entry holding TRUE, a filter function, two writers narrowing, and a table narrowed from one login and
 * written from another.
 */
const Shelf = relation("Shelf", { id: int4 }, ["id"])

const Note = relation("Note", { id: Id, shelf: int4 }, ["id"])

const Card = relation("Card", { id: Id, shelf: int4 }, ["id"])

const Library = schema("Library", [Shelf, Note, Card], [])

const owned = owning(Library)

const tables = ["Note", "Card"] as const

type Table = (typeof tables)[number]

const roleNames = ["clerk", "keeper"] as const

type RoleName = (typeof roleNames)[number]

/**
 * How a role writes a table: not at all; whole; through a query entry whose filter is none, which carries every field
 * of the table; through one whose filter fixes a field to a literal, which the policy reads inline; or through one whose
 * filter joins Shelf, which the policy reads through the role's filter function.
 */
const writes = ["none", "whole", "every row", "fixed", "joined"] as const

type Write = (typeof writes)[number]

type QueryWrite = Exclude<Write, "none" | "whole">

/** Whether a write narrows its table: a query entry with a filter. */
const narrowing: { readonly [W in Write]: boolean } = {
	none: false,
	whole: false,
	"every row": false,
	fixed: true,
	joined: true
}

/** Each table's query entry for each query write, by its name in the role. */
const queryEntries: {
	readonly [T in Table]: { readonly [W in QueryWrite]: readonly [string, EntryValue] }
} = {
	Note: {
		"every row": [
			"AllNotes",
			query(Library).rule((r) => {
				const { id, shelf } = v(Note, "note")
				return r.match(Note, { id, shelf }).find({ id, shelf })
			})
		],
		fixed: [
			"FirstShelfNotes",
			query(Library).rule((r) => {
				const { id } = v(Note, "note")
				return r.match(Note, { id, shelf: 1 }).find({ id })
			})
		],
		joined: [
			"ShelvedNotes",
			query(Library).rule((r) => {
				const { id, shelf } = v(Note, "note")
				return r.match(Note, { id, shelf }).match(Shelf, { id: shelf }).find({ id, shelf })
			})
		]
	},
	Card: {
		"every row": [
			"AllCards",
			query(Library).rule((r) => {
				const { id, shelf } = v(Card, "card")
				return r.match(Card, { id, shelf }).find({ id, shelf })
			})
		],
		fixed: [
			"FirstShelfCards",
			query(Library).rule((r) => {
				const { id } = v(Card, "card")
				return r.match(Card, { id, shelf: 1 }).find({ id })
			})
		],
		joined: [
			"ShelvedCards",
			query(Library).rule((r) => {
				const { id, shelf } = v(Card, "card")
				return r.match(Card, { id, shelf }).match(Shelf, { id: shelf }).find({ id, shelf })
			})
		]
	}
}

/** A point of the box: how each role writes each table, and whether the roles sit in one login or two. */
interface Point {
	readonly writes: { readonly [R in RoleName]: { readonly [T in Table]: Write } }
	readonly logins: "one" | "two"
}

const writeGen: Gen<Write> = element(writes)

export const pointGen: Gen<Point> = (source) => {
	const roleWrites = (): { readonly [T in Table]: Write } => ({
		Note: source.draw(writeGen),
		Card: source.draw(writeGen)
	})
	const clerk = roleWrites()
	const keeper = roleWrites()
	return { writes: { clerk, keeper }, logins: source.draw(boolean) ? "two" : "one" }
}

/**
 * A role's value: Shelf whole, read, and each table it writes by the entry its write names. Its entries are drawn, so it
 * is built by the role builder's admission core, as a JavaScript caller builds one: the public signature types a
 * literal entry record.
 */
const roleOf = (name: RoleName, w: { readonly [T in Table]: Write }) => {
	const entries: Record<string, EntryValue> = { Shelf: Library.relations.Shelf }
	const written: Array<string> = []
	for (const t of tables) {
		const write = w[t]
		if (write === "none") {
			continue
		}
		if (write === "whole") {
			entries[t] = Library.relations[t]
			written.push(t)
			continue
		}
		const [entry, value] = queryEntries[t][write]
		entries[entry] = value
		written.push(entry)
	}
	return role(Library, name, entries, { writes: writesOf(written, []), contexts: [], scope: {} })
}

const loginsOf = (p: Point): ReadonlyArray<AnyLogin> => {
	const clerk = roleOf("clerk", p.writes.clerk)
	const keeper = roleOf("keeper", p.writes.keeper)
	return p.logins === "one"
		? [
				login(Library, "desk", [clerk, keeper], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: []
				})
			]
		: [
				login(Library, "desk", [clerk], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: []
				}),
				login(Library, "counter", [keeper], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: []
				})
			]
}

export const installationOf = (p: Point): Installation => {
	const logins = Arr.map(loginsOf(p), (l) =>
		succeeded(ownLogin(defined(loginDescOf(l), "a login built by login(...)")))
	)
	return succeeded(
		fixtureInstallation(
			owned,
			completeInstallOptions(
				owned,
				installationsOf(owned),
				logins,
				[],
				firstCodebook(rostersOf(owned)),
				"pinned"
			)
		)
	)
}

/** A policy as the rule judges it: its table, its role, and whether it admits every row to writes, narrows them, or
 * admits every row to reads alone (a whole read's, which no role of the box holds on a table it does not write). */
interface PolicyView {
	readonly table: Table
	readonly role: RoleName
	readonly holds: "every row" | "narrowed" | "every row read"
}

/** TRUE, the predicate of a policy that narrows nothing. */
const admitsEveryRow = (filter: Expr): boolean =>
	filter.kind === "literal" && filter.value.kind === "bool" && filter.value.value

/** What the installation's statements do with row security: the tables it enables it on, each with whether every
 * policy on that table comes before it, and its policies. */
export const observed = (
	i: Installation
): {
	readonly secured: ReadonlyArray<{ readonly table: Table; readonly afterPolicies: boolean }>
	readonly policies: ReadonlyArray<PolicyView>
} => {
	const tableOf = new Map<string, Table>(
		Arr.map(tables, (t) => [i.names.relation(t).name, t] as const)
	)
	const roleOf = new Map(
		Arr.flatMap(i.worlds, (l) =>
			Arr.flatMap(l.roles, (r) =>
				Arr.flatMap(roleNames, (n) => (n === r.name ? [[r.role, n] as const] : []))
			)
		)
	)
	const policies: Array<PolicyView & { readonly at: number }> = []
	const enabled: Array<{ readonly table: Table; readonly at: number }> = []
	for (const [at, s] of i.statements.entries()) {
		if (s.kind === "createPolicy") {
			policies.push({
				table: defined(tableOf.get(s.table.name), "a policy on a written table"),
				role: defined(roleOf.get(s.role), "a policy of a declared role"),
				holds:
					s.admits.kind === "reads"
						? "every row read"
						: admitsEveryRow(s.admits.filter)
							? "every row"
							: "narrowed",
				at
			})
		} else if (
			s.kind === "alterTable" &&
			Arr.some(s.actions, (a) => a.kind === "enableRowSecurity")
		) {
			enabled.push({ table: defined(tableOf.get(s.table.name), "a written table"), at })
		}
	}
	return {
		secured: Arr.map(enabled, (e) => ({
			table: e.table,
			afterPolicies: Arr.every(policies, (p) => p.table !== e.table || p.at < e.at)
		})),
		policies: Arr.map(policies, ({ table, role, holds }) => ({ table, role, holds }))
	}
}

/** The rule: row security on exactly the tables some role narrows, and there one policy per writer. */
export const expected = (
	p: Point
): {
	readonly secured: ReadonlyArray<Table>
	readonly policies: ReadonlyArray<PolicyView>
} => {
	const secured = Arr.filter(tables, (t) => Arr.some(roleNames, (r) => narrowing[p.writes[r][t]]))
	return {
		secured,
		policies: Arr.flatMap(secured, (table) =>
			Arr.flatMap(roleNames, (role): ReadonlyArray<PolicyView> => {
				const write = p.writes[role][table]
				return write === "none"
					? []
					: [{ table, role, holds: narrowing[write] ? "narrowed" : "every row" }]
			})
		)
	}
}

export type RowSecurityFeature =
	| "a table written whole by every writer, without row security"
	| "a table a filterless query entry writes, without row security"
	| "a table under row security a whole writer holds TRUE on"
	| "a table under row security a filterless query entry holds TRUE on"
	| "a table under row security through a filter function"
	| "a table two writers narrow"
	| "a table narrowed from one login and written from another"

export const features: Arr.NonEmptyReadonlyArray<RowSecurityFeature> = [
	"a table written whole by every writer, without row security",
	"a table a filterless query entry writes, without row security",
	"a table under row security a whole writer holds TRUE on",
	"a table under row security a filterless query entry holds TRUE on",
	"a table under row security through a filter function",
	"a table two writers narrow",
	"a table narrowed from one login and written from another"
]

export const notesOf = (p: Point): ReadonlyArray<RowSecurityFeature> =>
	Arr.flatMap(tables, (t): ReadonlyArray<RowSecurityFeature> => {
		const ws = Arr.map(roleNames, (r) => p.writes[r][t])
		const narrowed = Arr.some(ws, (w) => narrowing[w])
		const writers = Arr.filter(ws, (w) => w !== "none")
		if (!narrowed) {
			return [
				...(writers.length > 0 && Arr.every(writers, (w) => w === "whole")
					? ["a table written whole by every writer, without row security" as const]
					: []),
				...(Arr.some(ws, (w) => w === "every row")
					? ["a table a filterless query entry writes, without row security" as const]
					: [])
			]
		}
		return [
			...(Arr.some(ws, (w) => w === "whole")
				? ["a table under row security a whole writer holds TRUE on" as const]
				: []),
			...(Arr.some(ws, (w) => w === "every row")
				? ["a table under row security a filterless query entry holds TRUE on" as const]
				: []),
			...(Arr.some(ws, (w) => w === "joined")
				? ["a table under row security through a filter function" as const]
				: []),
			...(Arr.every(ws, (w) => narrowing[w]) ? ["a table two writers narrow" as const] : []),
			...(p.logins === "two" && writers.length === roleNames.length
				? ["a table narrowed from one login and written from another" as const]
				: [])
		]
	})
