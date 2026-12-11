/** What the property of refusal-laws.test.ts reads: its schema, its space and each case's run. */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Cause, Effect, String as Str } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb,
	type SentProgramStatement
} from "#bench/write/support/writes.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { definedLawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { passCatalog } from "#compiler/program/refusal/catalog.ts"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int4, int8, range } from "#compiler/public/fields.ts"
import {
	check,
	contained,
	key,
	mutable,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { changeSetOver, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import { brokenLaws, refusalLaws } from "#compiler/write/refusal/laws.ts"
import { overlayPass, passState } from "#compiler/write/refusal/overlay.ts"
import { formsOf, type SentForm } from "#test/pg/write/refusal-overlay/refusal-overlay.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const scoreKey = Symbol("Score")
/** A score: a declared domain of the numbers 0 to 4. */
const Score = domain(scoreKey, "Score", int8, (x) => Logic.between(x, 0n, 4n))

/** An item of a child, keyed by its child and id, mutable in the unit of its child: its n a Score, its code unique in
 * its child and never above 2 (Low). */
const Item = relation("Item", { child: int8, id: int8, n: Score, code: int8 }, ["child", "id"])

/** A tag of a child's item: a pure set, its item an item of its child (Tagged). */
const Tag = relation("Tag", { child: int8, id: int8, label: int8 }, ["child", "id", "label"])

/** A stay of a child: a range key, mutable in the unit of its child, its ref an item of its child whose n is above 1
 * (Hosted). */
const Stay = relation("Stay", { child: int8, during: range(int4), ref: int8 }, ["child", "during"])

const build = (name: string) =>
	schema(
		name,
		[Item, Tag, Stay],
		[
			unit("Child", { child: int8 }, "keyed"),
			mutable(Item),
			mutable(Stay),
			mutable(Tag),
			check("Low", Item, (i) => Logic.le(i.code, 2n)),
			key(on(Item, "child", "code")),
			contained(on(Tag, "child", "id"), on(Item, "child", "id")),
			contained(
				on(Stay, "child", "ref"),
				on(
					select(Item, (i) => Logic.gt(i.n, 1n)),
					"child",
					"id"
				)
			)
		]
	)

/** The members a case's write may state, each a relation and an op: each at most once in a write. */
const memberKinds = [
	"insertItem",
	"putItem",
	"deleteItem",
	"insertTag",
	"deleteTag",
	"putStay",
	"deleteStay"
] as const
type MemberKind = (typeof memberKinds)[number]

/** One row of a member, at child 1: its key's values and its values. */
interface Row {
	readonly key: bigint
	readonly value: bigint
	readonly other: bigint
}

/** A member of a case's write: its kind, its stratum, and its rows, perhaps none. */
interface Member {
	readonly kind: MemberKind
	readonly stratum: 0 | 1
	readonly rows: ReadonlyArray<Row>
}

interface LawsCase {
	readonly members: ReadonlyArray<Member>
}

const small = element([0n, 1n, 2n, 3n] as const)
const score = element([0n, 1n, 2n, 3n, 5n] as const)

const rowsGen: Gen<ReadonlyArray<Row>> = (s) =>
	Array.from({ length: s.draw(element([0, 1, 2] as const)) }, () => ({
		key: s.draw(small),
		value: s.draw(score),
		other: s.draw(small)
	}))

/** Each member kind absent, or in the first or the second stratum, with its rows. */
export const lawsGen: Gen<LawsCase> = (s) => ({
	members: Arr.flatMap(memberKinds, (kind): ReadonlyArray<Member> => {
		const at = s.draw(
			weighted<"absent" | 0 | 1>([
				[2, constant("absent")],
				[1, constant(0)],
				[1, constant(1)]
			])
		)
		return at === "absent" ? [] : [{ kind, stratum: at, rows: s.draw(rowsGen) }]
	})
})

export type LawsFeature =
	| "an accepted write"
	| "a refused write naming one law"
	| "a refused write naming several laws"
	| "a refused write naming no law"

/** The rows of a member, each key once, the first of a key kept, as facts of child 1. */
const factsOf = (member: Member): ReadonlyArray<Readonly<Record<string, unknown>>> => {
	const rows = Arr.dedupeWith(member.rows, (a, b) => a.key === b.key)
	switch (member.kind) {
		case "insertItem":
		case "putItem":
		case "deleteItem":
			return Arr.map(rows, (r) => ({ child: 1n, id: r.key, n: r.value, code: r.other }))
		case "insertTag":
		case "deleteTag":
			return Arr.map(rows, (r) => ({ child: 1n, id: r.key, label: r.other }))
		case "putStay":
		case "deleteStay":
			return Arr.map(rows, (r) => ({
				child: 1n,
				during: { start: Number(r.key) * 2, end: Number(r.key) * 2 + 3 },
				ref: r.other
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
			case "deleteTag":
				return cs.delete(Tag, facts)
			case "putStay":
				return cs.put(Stay, facts)
			case "deleteStay":
				return cs.delete(Stay, facts)
		}
	})

/** The stored state every case starts from, lawful: children 1 and 2, items 0 to 2, tags of items 0 and 1, a stay
 * hosted by item 2. */
const seed = (value: ReturnType<typeof build>): ChangeSetValue =>
	changeSetOver
		.empty(value)
		.insert(
			Item,
			Arr.flatMap([1n, 2n], (child) => [
				{ child, id: 0n, n: 1n, code: 0n },
				{ child, id: 1n, n: 2n, code: 1n },
				{ child, id: 2n, n: 3n, code: 2n }
			])
		)
		.insert(Tag, [
			{ child: 1n, id: 0n, label: 0n },
			{ child: 1n, id: 1n, label: 1n }
		])
		.insert(Stay, [{ child: 1n, during: { start: 0, end: 3 }, ref: 2n }])

/** The laws one query of the pass found broken, by id, or why it could not run. */
type Found =
	| {
			readonly kind: "laws"
			readonly engine: ReadonlyArray<string>
			readonly oracle: ReadonlyArray<string>
	  }
	| { readonly kind: "failed"; readonly why: string }

export const runLaws = (c: LawsCase, noteReached: (f: LawsFeature) => void) =>
	Effect.scoped(
		Effect.gen(function* () {
			const first = Arr.filter(c.members, (m) => m.stratum === 0)
			const second = Arr.filter(c.members, (m) => m.stratum === 1)
			if (first.length === 0) {
				return
			}
			const fx = yield* installWrites(build("RefusalLaws"), "refusallaws", {
				programs: {},
				writes: { Item: "write", Tag: "write", Stay: "write" },
				logins: () => []
			})
			const value = build(fx.installed.declared)
			const db: OpenedDb = yield* openFull(fx, value)
			const substrate = yield* Substrate
			const seeded = yield* observedChange(db, seed(value), attemptLabel, { kind: "none" })
			assert.equal((yield* seeded.apply({})).value._tag, "accepted", "the stored state is written")
			const write =
				second.length === 0
					? stratumOf(value, first)
					: changeSetOver.sequence(stratumOf(value, first), stratumOf(value, second))
			const artifacts = db.role.artifacts
			const catalog = passCatalog(artifacts)
			const laws = refusalLaws(artifacts.laws, artifacts.names, definedLawChecks(artifacts))
			const displays = new Map(
				Arr.map(artifacts.laws.theory.laws, (law): readonly [string, string] => [
					law.id,
					law.named.display
				])
			)
			const found: Array<Found> = []
			const forms = new Map<string, SentForm>()
			const run = (sent: ReadonlyArray<SentProgramStatement>) =>
				Effect.gen(function* () {
					const values = new Map<string, unknown>()
					const [head, ...rest] = Arr.flatMap(sent, (s) => {
						const form = forms.get(s.sql)
						if (form === undefined) {
							return []
						}
						for (const [at, slot] of form.slots.entries()) {
							values.set(canonicalTextOf(slot), s.params[at])
						}
						return [form.statement]
					})
					if (head === undefined) {
						return
					}
					const pass = overlayPass([head, ...rest], catalog)
					const params = Arr.map(pass.slots, (slot) =>
						values.has(canonicalTextOf(slot))
							? values.get(canonicalTextOf(slot))
							: assert.fail(`the flight binds the slot ${canonicalTextOf(slot)}`)
					)
					const engine = yield* substrate.admin.queryValues(
						printStatement(brokenLaws(pass, laws)),
						params
					)
					const state = new Map<string, Rows>()
					for (const relation of relations) {
						const written = Arr.findFirst([...pass.states.keys()], (key) =>
							Str.endsWith(`"${pass.states.get(key)?.table.name.name ?? ""}"`)(fx.table(relation))
						)
						const source =
							written._tag === "None"
								? fx.table(relation)
								: `(${printStatement(passState(pass, written.value))})`
						const rows = yield* substrate.admin.queryValues(
							`SELECT ${Arr.join(
								Arr.map(columnsRead[relation], (c) => `(${c})::text`),
								", "
							)} FROM ${source} AS __x`,
							written._tag === "None" ? [] : params
						)
						state.set(
							relation,
							Arr.map(rows, (row) => Arr.map(row, (cell) => BigInt(String(cell))))
						)
					}
					const oracle = Arr.filter([...displays.keys()], (law) =>
						statedLawBroken(defined(displays.get(law), "a law's display"), state)
					)
					found.push({
						kind: "laws",
						engine: Arr.map(engine, (row) => displays.get(String(row[0])) ?? String(row[0])),
						oracle: Arr.map(oracle, (law) => defined(displays.get(law), "a law's display"))
					})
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
			/** The pass of the flight that carries the write's statements: the last, as each attempt's is. */
			const last = found.at(-1)
			if (last === undefined) {
				return
			}
			if (last.kind === "failed") {
				return assert.fail(`the pass failed: ${last.why}`)
			}
			assertThat(
				last.engine,
				multisetOf(last.oracle),
				"the pass names exactly the laws the final state breaks"
			)
			if (outcome.value._tag === "accepted") {
				assert.deepEqual(last.engine, [], "an accepted write breaks no law")
				noteReached("an accepted write")
				return
			}
			noteReached(
				last.engine.length === 0
					? "a refused write naming no law"
					: last.engine.length === 1
						? "a refused write naming one law"
						: "a refused write naming several laws"
			)
		})
	)

/** The relations of the fixture, every one a write may write. */
const relations = ["Item", "Tag", "Stay"] as const

/** A relation's state as the oracle reads it: each distinct row once, its values in `columnsRead`'s order. */
type Rows = ReadonlyArray<ReadonlyArray<bigint>>

/** What the oracle reads of each relation's rows, in order: a stay's range by its bounds, half-open as int4range's
 * canonical form holds them. */
const columnsRead = {
	Item: ["__x.child", "__x.id", "__x.n", "__x.code"],
	Tag: ["__x.child", "__x.id", "__x.label"],
	Stay: ["__x.child", "lower(__x.during)", "upper(__x.during)", "__x.ref"]
} as const satisfies Record<(typeof relations)[number], ReadonlyArray<string>>

/** A row's value at `at`. */
const at = (row: Rows[number], i: number): bigint =>
	defined(row[i], `the oracle's column ${String(i)}`)

/** Two distinct rows of `rows` (the state holds each distinct row once) that `clash` holds of. */
const anyPair = (rows: Rows, clash: (a: Rows[number], b: Rows[number]) => boolean): boolean =>
	Arr.some(rows, (a, i) => Arr.some(rows, (b, j) => i < j && clash(a, b)))

/**
 * Whether the state breaks the law the schema states under `display`, judged from the statement alone: the oracle.
 * Each row holds its columnsRead: Item child 0, id 1, n 2, code 3; Tag child 0, id 1; Stay child 0, lower 1, upper 2,
 * ref 3.
 * The state holds each distinct row once, so two rows of it differ in some field.
 */
const statedLawBroken = (display: string, state: ReadonlyMap<string, Rows>): boolean => {
	const rows = (relation: (typeof relations)[number]): Rows =>
		defined(state.get(relation), `the state of ${relation}`)
	const item = rows("Item")
	switch (display) {
		case "primary key Item(child, id)":
			return anyPair(item, (a, b) => at(a, 0) === at(b, 0) && at(a, 1) === at(b, 1))
		case "key Item(child, code)":
			return anyPair(item, (a, b) => at(a, 0) === at(b, 0) && at(a, 3) === at(b, 3))
		case "check Low of Item":
			return Arr.some(item, (i) => at(i, 3) > 2n)
		case "domain Score":
			return Arr.some(item, (i) => at(i, 2) < 0n || at(i, 2) > 4n)
		case "primary key Tag(child, id, label)":
		case "domain natural":
			return false
		case "Tag(child, id) in Item(child, id)":
			return Arr.some(
				rows("Tag"),
				(t) => !Arr.some(item, (i) => at(i, 0) === at(t, 0) && at(i, 1) === at(t, 1))
			)
		case "key Stay(child, during)":
			return anyPair(
				rows("Stay"),
				(a, b) => at(a, 0) === at(b, 0) && at(a, 1) < at(b, 2) && at(b, 1) < at(a, 2)
			)
		case "Stay(child, ref) in Item(child, id) where Logic.gt(n, 1n)":
			return Arr.some(
				rows("Stay"),
				(s) =>
					!Arr.some(item, (i) => at(i, 0) === at(s, 0) && at(i, 1) === at(s, 3) && at(i, 2) > 1n)
			)
		default:
			return assert.fail(`the oracle states the law ${display}`)
	}
}
