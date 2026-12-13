/** What the property of refusal-overlay.test.ts reads: its schema, its space and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Cause, Effect, Formatter, String as Str } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb,
	type SentProgramStatement,
	type StagedQuery
} from "#bench/write/support/writes.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { Param } from "#compiler/core/wire.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { passCatalog } from "#compiler/program/refusal/catalog.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8, range } from "#compiler/public/fields.ts"
import { check, mutable, race, relation, schema, unit } from "#compiler/public/schema.ts"
import { assembled } from "#compiler/runtime/write/parted.ts"
import { ctesBefore, type Dml, type Select, type SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { changeSetOver, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import type { ArtifactStatement } from "#compiler/write/program/artifact.ts"
import { partedOf } from "#compiler/write/program/single.ts"
import { overlayPass, type PassStatement, passState } from "#compiler/write/refusal/overlay.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An item of a child, keyed by its child and id, mutable in the unit of its child; its n never below 0 (Counted). */
const Item = relation("Item", { child: int8, id: int8, n: int8 }, ["child", "id"])

/** A tag of a child's item: a pure set, its key its every field. */
const Tag = relation("Tag", { child: int8, id: int8, label: int8 }, ["child", "id", "label"])

/** The first value a key was given, raced: an insertion meeting any row at the key leaves it as it is. */
const First = relation("First", { child: int8, k: int8, v: int8 }, ["child", "k"])

/** A stay of a child: a range key, mutable in the unit of its child. */
const Stay = relation("Stay", { child: int8, during: range(int4), ref: int8 }, ["child", "during"])

const build = (name: string) =>
	schema(
		name,
		[Item, Tag, First, Stay],
		[
			unit("Child", { child: int8 }, "keyed"),
			mutable(Item),
			mutable(Stay),
			race(First),
			check("Counted", Item, (i) => Logic.ge(i.n, 0n))
		]
	)

/** The members a case's write may state, each a relation and an op: each at most once in a write. */
const memberKinds = [
	"insertItem",
	"putItem",
	"deleteItem",
	"insertTag",
	"insertFirst",
	"putStay"
] as const
type MemberKind = (typeof memberKinds)[number]

/** One row of a member, at child 1: its key's values and its value. */
interface Row {
	readonly key: bigint
	readonly value: bigint
}

/** A member of a case's write: its kind, its stratum, and its rows, perhaps none. */
interface Member {
	readonly kind: MemberKind
	readonly stratum: 0 | 1
	readonly rows: ReadonlyArray<Row>
}

interface OverlayCase {
	readonly stored: boolean
	readonly members: ReadonlyArray<Member>
}

const small = element([0n, 1n, 2n] as const)

const rowsGen: Gen<ReadonlyArray<Row>> = (s) =>
	Array.from({ length: s.draw(element([0, 1, 2] as const)) }, () => ({
		key: s.draw(small),
		value: s.draw(small)
	}))

/** Each member kind absent, or in the first or the second stratum, with its rows. */
export const overlayGen: Gen<OverlayCase> = (s) => ({
	stored: s.draw(element([false, true] as const)),
	members: Arr.flatMap(memberKinds, (kind): ReadonlyArray<Member> => {
		const at = s.draw(element(["absent", 0, 1] as const))
		return at === "absent" ? [] : [{ kind, stratum: at, rows: s.draw(rowsGen) }]
	})
})

export type OverlayFeature =
	| "an accepted write of one stratum"
	| "an accepted write of two strata"
	| "a raced insertion meeting a stored row of another value"
	| "a refused write"

/** The rows of a member, each key once, the first of a key kept, as facts of child 1. */
const factsOf = (member: Member): ReadonlyArray<Readonly<Record<string, unknown>>> => {
	const rows = Arr.dedupeWith(member.rows, (a, b) => a.key === b.key)
	switch (member.kind) {
		case "insertItem":
		case "putItem":
		case "deleteItem":
			return Arr.map(rows, (r) => ({ child: 1n, id: r.key, n: r.value }))
		case "insertTag":
			return Arr.map(rows, (r) => ({ child: 1n, id: r.key, label: r.value }))
		case "insertFirst":
			return Arr.map(rows, (r) => ({ child: 1n, k: r.key, v: r.value }))
		case "putStay":
			return Arr.map(rows, (r) => ({
				child: 1n,
				during: { start: Number(r.key) * 2, end: Number(r.key) * 2 + 4 },
				ref: r.value
			}))
	}
}

/** One stratum's ChangeSet over `value`: each of its members. */
const stratumOf = (
	value: ReturnType<typeof build>,
	members: ReadonlyArray<Member>
): ChangeSetValue =>
	Arr.reduce(members, changeSetOver.empty(value), (cs, member) => {
		const facts = factsOf(member)
		switch (member.kind) {
			case "insertItem":
				return cs.insert(Item, facts)
			case "putItem":
				return cs.put(Item, facts)
			case "deleteItem":
				return cs.delete(Item, facts)
			case "insertTag":
				return cs.insert(Tag, facts)
			case "insertFirst":
				return cs.insert(First, facts)
			case "putStay":
				return cs.put(Stay, facts)
		}
	})

/** The stored state a case starts from: children 1 and 2, items 0 and 1, a tag, a first value, a stay. */
const seed = (value: ReturnType<typeof build>): ChangeSetValue =>
	changeSetOver
		.empty(value)
		.insert(
			Item,
			Arr.flatMap([1n, 2n], (child) => [
				{ child, id: 0n, n: 1n },
				{ child, id: 1n, n: 2n }
			])
		)
		.insert(Tag, [{ child: 1n, id: 0n, label: 0n }])
		.insert(First, [{ child: 1n, k: 0n, v: 0n }])
		.insert(Stay, [{ child: 1n, during: { start: 0, end: 4 }, ref: 0n }])

/** A statement of the program as the pass reads it: every one a query or a write of rows. */
const dmlOf = (statement: SqlStatement): Dml =>
	statement.kind === "select" ||
	statement.kind === "insert" ||
	statement.kind === "update" ||
	statement.kind === "delete" ||
	statement.kind === "merge"
		? statement
		: assert.fail(
				`a statement of a write's flight is a query or a write of rows: ${statement.kind}`
			)

/** A text the flight may send of a statement of the program, the statement as the pass reads that text, and the slot
 * each placeholder of the text holds. */
interface SentForm {
	readonly statement: PassStatement
	readonly slots: ReadonlyArray<WriteParamSlot>
}

/** Every subset of `items`, each in order. */
const subsets = <A>(items: ReadonlyArray<A>): ReadonlyArray<ReadonlyArray<A>> => {
	const none: ReadonlyArray<ReadonlyArray<A>> = [[]]
	return Arr.reduce(items, none, (acc, item) => [...acc, ...Arr.map(acc, (s) => [...s, item])])
}

/**
 * The texts a statement of the program is sent as, each with the statement as the pass reads it: a whole statement's
 * one text; a single statement's text of each set of its parts, its CTEs those of its leading units and those parts,
 * as the flight sends the parts whose inputs hold a fact (runtime/write/parted.ts sentUnits), its riding read-backs'
 * none, since the pass reads no read-back.
 */
const formsOf = (s: ArtifactStatement): ReadonlyArray<readonly [string, SentForm]> => {
	switch (s.kind) {
		case "whole":
			return [
				[
					s.spec.sql,
					{ statement: { ast: dmlOf(s.ast), slots: s.spec.paramSlots }, slots: s.spec.paramSlots }
				]
			]
		case "parted": {
			const parted = partedOf(s.ast, s.bound, s.spec.paramSlots, s.units)
			const leading = s.units.leading.length
			const parts = s.units.parts.length
			return Arr.flatMap(subsets(Array.from({ length: parts }, (_, at) => at)), (chosen) => {
				if (chosen.length === 0) {
					return []
				}
				const units = Arr.filter(
					parted.units,
					(_, at) => at < leading || at >= leading + parts || chosen.includes(at - leading)
				)
				const kept = new Set([
					...Arr.flatMap(s.units.leading, (u) => u.ctes),
					...Arr.flatMap(chosen, (at) => s.units.parts[at]?.ctes ?? [])
				])
				const ast: Select =
					s.ast.with.kind === "ctes"
						? {
								...s.ast,
								with: ctesBefore(
									Arr.filter(s.ast.with.ctes, (c) => kept.has(c.name)),
									{ kind: "none" }
								)
							}
						: s.ast
				const sent = assembled(
					Arr.isReadonlyArrayNonEmpty(units) ? units : assert.fail("a sent statement holds a unit")
				)
				return [
					[sent.text, { statement: { ast, slots: s.spec.paramSlots }, slots: sent.params }] as const
				]
			})
		}
	}
}

/** Rows a query answered, each its one cell as text. */
const textsOf = (rows: ReadonlyArray<ReadonlyArray<unknown>>): ReadonlyArray<string> =>
	Arr.map(rows, (row) =>
		Arr.join(
			Arr.map(row, (cell) => (typeof cell === "string" ? cell : Formatter.format(cell))),
			""
		)
	)

/** What the pass found of one table the write writes: its rows as JSON texts, or why it could not run. */
type Found =
	| { readonly kind: "rows"; readonly table: string; readonly rows: ReadonlyArray<string> }
	| { readonly kind: "failed"; readonly why: string }

export const runOverlay = (c: OverlayCase, noteReached: (f: OverlayFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const first = Arr.filter(c.members, (m) => m.stratum === 0)
			const second = Arr.filter(c.members, (m) => m.stratum === 1)
			if (first.length === 0) {
				return
			}
			const fx = yield* installWrites(build("RefusalOverlay"), "refusaloverlay", {
				programs: {},
				writes: { Item: "write", Tag: "insert", First: "insert", Stay: "write" },
				logins: () => []
			})
			const value = build(fx.installed.declared)
			const db: OpenedDb = yield* openFull(fx, value)
			const substrate = yield* Substrate
			if (c.stored) {
				const seeded = yield* observedChange(db, seed(value), attemptLabel, { kind: "none" })
				const outcome = yield* seeded.apply({})
				assert.equal(outcome.value._tag, "accepted", "the stored state is written")
			}
			const write =
				second.length === 0
					? stratumOf(value, first)
					: changeSetOver.sequence(stratumOf(value, first), stratumOf(value, second))
			const catalog = passCatalog(db.role.artifacts)
			const found: Array<Found> = []
			const forms = new Map<string, SentForm>()
			const run = (sent: ReadonlyArray<SentProgramStatement>, staged: StagedQuery) =>
				Effect.gen(function* () {
					const values = new Map<string, Param>()
					/** The program's statements the flight carries, its frame's aside. */
					const [head, ...rest] = Arr.flatMap(sent, (s) => {
						const form = forms.get(s.sql)
						if (form === undefined) {
							return []
						}
						for (const [at, slot] of form.slots.entries()) {
							values.set(
								canonicalTextOf(slot),
								s.params[at] ??
									assert.fail(`the flight binds placeholder ${at + 1} of its statement`)
							)
						}
						return [form.statement]
					})
					if (head === undefined) {
						return
					}
					const pass = yield* Effect.try({
						try: () => overlayPass([head, ...rest], catalog),
						catch: (e) =>
							`${String(e)}\n${Arr.join(
								Arr.map([head, ...rest], (st) => printStatement(st.ast)),
								"\n----\n"
							)}`
					})
					const params = Arr.map(
						pass.slots,
						(slot) =>
							values.get(canonicalTextOf(slot)) ??
							assert.fail(`the flight binds the slot ${canonicalTextOf(slot)}`)
					)
					for (const relation of relations) {
						const written = Arr.findFirst([...pass.states.keys()], (key) =>
							Str.endsWith(`"${pass.states.get(key)?.table.name.name ?? ""}"`)(fx.table(relation))
						)
						/** A table no statement writes holds, by the pass, the rows it holds now. */
						const rows =
							written._tag === "None"
								? yield* substrate.admin.queryValues(storedRows(fx.table(relation)), [])
								: yield* staged(
										`SELECT pg_catalog.to_jsonb(__x)::text FROM (${printStatement(passState(pass, written.value))}) AS __x`,
										params
									)
						found.push({ kind: "rows", table: relation, rows: textsOf(rows) })
					}
				}).pipe(
					Effect.catchCause((cause) =>
						Effect.sync(() => void found.push({ kind: "failed", why: Cause.pretty(cause) }))
					)
				)
			const observed = yield* observedChange(db, write, attemptLabel, { kind: "beforeFlight", run })
			for (const s of observed.statements) {
				for (const [text, form] of formsOf(s.artifact)) {
					forms.set(text, form)
				}
			}
			const outcome = yield* observed.apply({})
			if (outcome.value._tag !== "accepted") {
				noteReached("a refused write")
				return
			}
			assert.ok(found.length > 0, "the pass ran before the write's flight")
			for (const f of found) {
				if (f.kind === "failed") {
					return assert.fail(`the pass failed: ${f.why}`)
				}
				const stored = yield* substrate.admin.queryValues(storedRows(fx.table(f.table)), [])
				assertThat(
					f.rows,
					multisetOf(textsOf(stored)),
					`${f.table}: the pass leaves the rows the write stores`
				)
			}
			noteReached(
				second.length === 0 ? "an accepted write of one stratum" : "an accepted write of two strata"
			)
			if (
				c.stored &&
				Arr.some(
					c.members,
					(m) => m.kind === "insertFirst" && Arr.some(m.rows, (r) => r.key === 0n && r.value !== 0n)
				)
			) {
				noteReached("a raced insertion meeting a stored row of another value")
			}
		})
	)

/** The relations of the fixture, every one a write may write. */
const relations = ["Item", "Tag", "First", "Stay"] as const

/** The rows a table holds as the pass's state of it reads them: each row as JSON, one copy of each. */
const storedRows = (table: string): string =>
	`SELECT pg_catalog.to_jsonb(__x)::text FROM (SELECT __t.*, 1::bigint AS __copies FROM ${table} AS __t) AS __x`
