/** What restricted-share.test.ts reads: its schema, its box and the statements of a case's write. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { Fn, Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param, query, type Rule, v } from "#compiler/public/query.ts"
import { fn, relation, row, rows, schema } from "#compiler/public/schema.ts"
import {
	type Cte,
	type CteBody,
	isSetBody,
	type SqlStatement,
	ctesOfWith
} from "#compiler/sql/ast.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { everyCallCount } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { sentJoins, sentQueries, storedReads } from "#test/support/sent.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

const A = rows({ k: int8, v: int8 })

/** machine: four rows arguments of (k, v), and one row of two fields of rows of (k, v). */
const machine = fn("machine", {
	calls: [],
	args: { in0: A, in1: A, in2: A, in3: A },
	returns: row(rows({ a0: A, a1: A })),
	volatility: "immutable",
	nullInput: "called",
	language: "sql",
	body: fn.body`SELECT NULL`
})

/**
 * A session's items and the ones done, every item's tags and each tag's label, the content no value of a write
 * restricts, as edullm's ledger's attributes hold every item's response declarations, and two relations the members
 * write.
 */
const Item = relation("Item", { session: int4, k: int8, v: int8 }, ["session", "k"])
const Done = relation("Done", { session: int4, k: int8 }, ["session", "k"])
const Tag = relation("Tag", { k: int8, t: int4 }, ["k", "t"])
const Label = relation("Label", { t: int4, name: int4 }, ["t"])
const fields = { session: int4, k: int8, v: int8 } as const
const Out0 = relation("Out0", fields, ["session", "k", "v"])
const Out1 = relation("Out1", fields, ["session", "k", "v"])

const Restricted = schema("RestrictedShare", [Item, Done, Tag, Label, Out0, Out1, machine], [])

/** The sessions a write reads, a relation parameter each query binds to its own. */
const sessions = { session: int4 } as const

/** A query's binding of `sittings` to the sessions of the rule `r` reads it in: each import of it a copy of its own. */
const bySession = (r: Rule<typeof Restricted>) => ({
	sittings: r.relation("sittings", sessions)
})

/**
 * The open items of the call's sessions, a join the write's sessions restrict: each argument's import a copy, and the
 * second member's, one carried part of the statement, as the ledger's gradable runs are.
 */
const open = query(Restricted).rule((r) => {
	const { session } = v(r.relation("sittings", sessions), "s")
	const { k, v: x } = v(Item, "item")
	return r
		.match(r.relation("sittings", sessions), { session })
		.match(Item, { session, k, v: x })
		.where(r.not(Done, { session, k }))
		.find({ session, k, v: x })
})

/** Every item's labels: a join of Tag and Label, which no value of the write restricts. */
const labelled = query(Restricted).rule((r) => {
	const { k, t } = v(Tag, "tag")
	const { name } = v(Label, "label")
	return r.match(Tag, { k, t }).match(Label, { t, name }).find({ k, name })
})

/**
 * How each argument reads the labels: joined to the open items by the item, or alone, beside no carried part, each item
 * at least the argument's index.
 */
export type Content = "by the open items" | "alone"

/** How many of the call's four arguments read the labels; the others are empty. */
type Reading = 1 | 2 | 4

interface Box {
	readonly content: Content
	readonly reading: Reading
}

export const boxGen: Gen<Box> = element<Box>(
	Arr.flatMap(["by the open items", "alone"] as const, (content) =>
		Arr.map([1, 2, 4] as const, (reading) => ({ content, reading }))
	)
)

/** The `j`-th argument over the open items: those at least j, each joined to its labels by the item. */
const argumentByOpen = (j: number) =>
	query(Restricted).rule((r) => {
		const p = open.bind(bySession(r))
		const { session, k, v: x } = v(p, "p")
		const { name } = v(labelled, "l")
		return r
			.match(p, { session, k, v: x })
			.match(labelled, { k, name })
			.where(Logic.ge(x, BigInt(j)))
			.find({ k, v: x })
	})

/** The `j`-th argument over the labels alone: every labelled item at least j. */
const argumentAlone = (j: number) =>
	query(Restricted).rule((r) => {
		const { k, name } = v(labelled, "l")
		return r
			.match(labelled, { k, name })
			.where(Logic.ge(k, BigInt(j)))
			.find({ k, v: k })
	})

/** No rows of (k, v): an argument that reads nothing. */
const none = query(Restricted).rule((r) => r.where(Logic.or([])).find({ k: 0n, v: 0n }))

/** A member writing the call's first field, its first `reading` arguments reading the labels, for its sessions. */
const callMember = (box: Box) =>
	query(Restricted).rule((r) => {
		const argument = (j: number) => {
			if (j >= box.reading) {
				return none
			}
			switch (box.content) {
				case "by the open items":
					return argumentByOpen(j).bind(bySession(r))
				case "alone":
					return argumentAlone(j)
			}
		}
		const read = Fn.row(machine, {
			in0: argument(0),
			in1: argument(1),
			in2: argument(2),
			in3: argument(3)
		}).a0
		const { session } = v(r.relation("sittings", sessions), "s")
		const { k, v: x } = v(read, "out")
		return r
			.match(r.relation("sittings", sessions), { session })
			.match(read, { k, v: x })
			.find({ session, k, v: x })
	})

/** A member writing the open items of its sessions: with the call's arguments, the second statement reading them. */
const openMember = query(Restricted).rule((r) => {
	const p = open.bind(bySession(r))
	const { session, k, v: x } = v(p, "open")
	return r.match(p, { session, k, v: x }).find({ session, k, v: x })
})

/** The session the call names: the write's `sittings`. */
const named = query(Restricted).rule((r) => r.find({ session: param("session", int4) }))

const reality = writeOver(succeeded(testArtifacts(Restricted, testCompile)))

/** A statement the case's write sends: the statement as bound (write/program/artifact.ts ArtifactStatement `bound`), and its text, its parts assembled. */
interface Sent {
	readonly bound: SqlStatement
	readonly text: string
}

/** The case's write compiled. */
const compiledOf = (box: Box) =>
	succeeded(
		compileWrite(
			checking(Restricted),
			descOf(
				ChangeSet.empty(Restricted)
					.insert(Out0, callMember(box))
					.insert(Out1, openMember)
					.bind({ sittings: named })
			),
			reality
		),
		"the case's write compiles"
	)

/** Each statement of the case's write's flight. */
export const statementsOf = (box: Box): ReadonlyArray<Sent> =>
	Arr.map(compiledOf(box).artifact.statements, (s) => ({ bound: s.bound, text: s.spec.sql }))

/**
 * The case's write compiled, counted: the statements it sends, each of its flight's and the call of the count-holding
 * function over the tables it writes, which a loader's call sends first where its installation holds counts
 * (write/program/compile.ts HeldCounts `tables`); the statements it prints (sql/emit.ts printedOf, the printer's one
 * door, the print of each bound statement, emitText's and emitSelect's alike); and the statements its single statement
 * composes as parts, which nothing prints (unprintedText), every call of the module counted (kernel/calls.ts
 * everyCallCount).
 */
export const printsOf = (box: Box) =>
	Effect.map(
		everyCallCount(
			Effect.sync(() => compiledOf(box)),
			(file) => file === "packages/engine/src/sql/emit.ts"
		),
		([compiled, counts]) => {
			const callsOf = (name: string): number =>
				Arr.reduce(
					Arr.filter([...counts], ([key]) => Str.endsWith(` ${name}`)(key)),
					0,
					(n, [, k]) => n + k
				)
			const held: number = compiled.counts.kind === "tables" ? 1 : 0
			return {
				sent: compiled.artifact.statements.length + held,
				prints: callsOf("printedOf"),
				composed: callsOf("unprintedText")
			}
		}
	)

/** How many times `node` reads `table` of the schema. */
export const scans = (node: SqlStatement | CteBody, table: "tag" | "item"): number =>
	storedReads(node, table)

/**
 * Whether `query` holds a key set: a MATERIALIZED CTE of its own, at any depth, of a set core (sql/ast.ts isSetBody),
 * each key once, through DISTINCT or as its source's rows are where they prove the keys (conservative/keys.ts
 * keySetCore).
 */
const holdsKeySet = (query: CteBody): boolean =>
	Arr.some(
		Arr.flatMap(sentQueries(query), (q) => ctesOfWith(q.with)),
		(cte) =>
			cte.materialized === "MATERIALIZED" &&
			cte.query.kind === "select" &&
			cte.query.body.kind === "core" &&
			isSetBody(cte.query.body)
	)

/**
 * Whether `query` reads Tag LATERAL, per row of what precedes it in a join chain: a cross join's LATERAL source that
 * reads Tag at its own level, a derived table whose first FROM item reads it (sql/bind.ts, each level's FROM one chain),
 * or a probe of it; never the probe of Label per row of Tag inside it.
 */
const readsTagLaterally = (query: CteBody): boolean =>
	Arr.some(sentJoins(query), (chain) =>
		Arr.some(chain.steps, (step) => {
			if (step.kind !== "cross") {
				return false
			}
			const lateral = step.source
			if (lateral.kind === "probe") {
				return lateral.table.name === "tag"
			}
			if (
				lateral.kind !== "derived" ||
				lateral.lateral === false ||
				lateral.query.body.kind !== "core"
			) {
				return false
			}
			const [first] = lateral.query.body.from
			const read = first?.kind === "joins" ? first.first : first
			return read?.kind === "read" && read.table.name === "tag"
		})
	)

/** The WITH a statement opens with: its CTEs, the parts of a write's single statement among them; none for another. */
const ctesOf = (statement: SqlStatement): ReadonlyArray<Cte> =>
	statement.kind === "select" ||
	statement.kind === "insert" ||
	statement.kind === "update" ||
	statement.kind === "delete" ||
	statement.kind === "merge"
		? ctesOfWith(statement.with)
		: []

/**
 * The parts of `statements` that hold the labels once restricted: each CTE of a statement's WITH that reads Tag and
 * Item none, its name, and whether it reads its rows LATERAL per key of its key set, a CTE of its own of each key once
 * that reads its readers' keys from their parts.
 */
export const labelParts = (
	statements: ReadonlyArray<Sent>
): ReadonlyArray<{ readonly name: string; readonly keptByKeys: boolean }> =>
	Arr.flatMap(statements, (s) =>
		Arr.flatMap(ctesOf(s.bound), (cte) =>
			scans(cte.query, "tag") > 0 && scans(cte.query, "item") === 0
				? [{ name: cte.name, keptByKeys: holdsKeySet(cte.query) && readsTagLaterally(cte.query) }]
				: []
		)
	)
