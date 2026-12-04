/** What the properties of carrier-keys.test.ts read: their schema, their shapes and each shape's plans. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option } from "effect"
import { planNodes, type PlanNode } from "#bench/harness/explain.ts"
import {
	attemptLabel,
	explainedChange,
	installWrites,
	observedChange,
	openFull
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, natural, int4, int8 } from "#compiler/public/fields.ts"
import {
	contained,
	counted,
	fin,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { carrierReads } from "#test/support/carrier-reads.ts"
import { programWrites } from "#test/support/worlds.ts"

/** An owner, keyed apart from its items' and Fixed's ids, so it lies in a unit of its own. */
const Owner = relation("Owner", { owner: int4, v: int8, n: drawn(natural) }, ["owner"])

const Item = relation("Item", { id: int4, owner: int4, cv: accumulated(int8, 0n) }, ["id"])

/**
 * A relation whose `w` is a candidate key, so its put deletes the facts it displaces and inserts its own, never updated
 * in place, where an UPDATE moving one fact's w to another's would raise 23505 at a lawful state (write/put/choose.ts
 * candidateKey).
 */
const Fixed = relation("Fixed", { id: int4, w: int4 }, ["id"])

/**
 * The box's schema: owners counting their items, each item copying its owner's v (a refill when the owner's v changes),
 * and the candidate-keyed Fixed beside them, each mutable: each owner one unit Owner at its key, each item and each
 * Fixed fact one unit Row at its id, so every write binds the unit of each row it names at that row's key.
 */
const build = (name: string) =>
	schema(
		name,
		[Owner, Item, Fixed],
		[
			counted(on(Item, "owner"), fin(Owner, "n")),
			contained(on(Item, "owner", "cv"), on(Owner, "owner", "v")),
			key(on(Fixed, "w")),
			mutable(Owner),
			mutable(Item),
			mutable(Fixed),
			unit("Owner", { owner: int4 }),
			unit("Row", { id: int4 })
		]
	)

type Schema = ReturnType<typeof build>

/** The relations of the box, every one a statement of a shape may read stored rows of. */
const boxRelations = ["Owner", "Item", "Fixed"] as const

/**
 * The shapes, each a write whose facts two or more of its statements read, so its program carries them in a carrier of
 * its own (write/program/slot-carriers.ts) that every one of those statements joins to a stored relation:
 *
 * - a candidate-keyed relation put: the displacing deletion (delete/exact.ts) and the insert;
 * - owners put: the UPDATE of the owners (put/statement.ts), their items refilled (family/removals.ts refill) and
 *   recounted (family/additions.ts);
 * - items moved: items deleted and others put into another owner's group, the removals statement's removed, touched,
 *   regrouped and re-placed members, its group reads and its writes (family/removals.ts), and the additions' recount;
 * - owners put and items deleted: the edited and refilled members' keyset of one removals statement.
 */
const shapes = [
	"a candidate-keyed relation put",
	"owners put",
	"items moved",
	"owners put and items deleted"
] as const

export type Shape = (typeof shapes)[number]

/** The keys a case's write names, the carrier's rows: one, and 4096, the larger of main's two sizes. */
const sizes = [1, 4096] as const

type Size = (typeof sizes)[number]

/**
 * The keys a case of the once-read property names (carrier-keys.test.ts
 * aWriteStatementReadsTheArrayOfTheKeysItHoldsAtMostOnceAtEachPlanNode): enough that a node reading the held keys'
 * array again at each held row reads it 256 times, each time its 256 keys, few enough that such a plan, quadratic in
 * the keys, ends in seconds and its case fails at its assertion, never at its run's budget.
 */
export const onceKeys = 256

/** A case: a shape, and the keys its write names, of those its property names. */
export interface Sketch<Keys extends Size | typeof onceKeys = Size | typeof onceKeys> {
	readonly shape: Shape
	readonly keys: Keys
}

export const sketchGen: Gen<Sketch<Size>> = (source) => ({
	shape: source.draw(element(shapes)),
	keys: source.draw(element(sizes))
})

export type Situation = `${Shape} at ${Size}`

export const situations: ReadonlyArray<Situation> = Arr.flatMap(shapes, (shape) =>
	Arr.map(sizes, (keys): Situation => `${shape} at ${keys}`)
)

/** A case of the once-read property: a shape, its write naming `onceKeys` keys. */
export const onceGen: Gen<Sketch<typeof onceKeys>> = (source) => ({
	shape: source.draw(element(shapes)),
	keys: onceKeys
})

export type OnceSituation = `${Shape} at ${typeof onceKeys}`

export const onceSituations: ReadonlyArray<OnceSituation> = Arr.map(
	shapes,
	(shape): OnceSituation => `${shape} at ${onceKeys}`
)

/**
 * The shapes whose write guards (write/borrow/statement.ts buildGuard), those that delete items: each reads a deleted
 * item's owner at the item's key and locks the owner's unit, a key a concurrent call that moves the item changes.
 */
const guardedShapes = [
	"items moved",
	"owners put and items deleted"
] as const satisfies ReadonlyArray<Shape>

type GuardedShape = (typeof guardedShapes)[number]

/** A case of the guard's property: a shape whose write guards, its write naming `onceKeys` keys. */
export const guardGen: Gen<Sketch<typeof onceKeys> & { readonly shape: GuardedShape }> = (
	source
) => ({
	shape: source.draw(element(guardedShapes)),
	keys: onceKeys
})

export type GuardSituation = `${GuardedShape} at ${typeof onceKeys}`

export const guardSituations: ReadonlyArray<GuardSituation> = Arr.map(
	guardedShapes,
	(shape): GuardSituation => `${shape} at ${onceKeys}`
)

/**
 * The owners stored before a case's write, twice the most keys it names, so a stored relation read whole is never the
 * cheaper read of the keys a write names, and each owner's items.
 */
const owners = 2 * 4096

const itemsPerOwner = 2

const itemOf = (owner: number, i: number) => ({ id: itemsPerOwner * owner + i, owner })

/** The stored state: every owner with its items, and a Fixed fact per owner, each of its own w. */
const seedOf = (s: Schema) =>
	ChangeSet.empty(s)
		.insert(
			Owner,
			Arr.map(indices(owners), (owner) => ({ owner, v: BigInt(owner) }))
		)
		.insert(
			Item,
			Arr.flatMap(indices(owners), (o) => Arr.map(indices(itemsPerOwner), (i) => itemOf(o, i)))
		)
		.insert(
			Fixed,
			Arr.map(indices(owners), (id) => ({ id, w: id }))
		)

/** The write of a case: its shape over the first `keys` owners, a moved item going to the owner `owners / 2` on. */
const writeOf = (s: Schema, sketch: Sketch) => {
	const named = indices(sketch.keys)
	const ownersPut = Arr.map(named, (owner) => ({ owner, v: BigInt(owner + 1) }))
	switch (sketch.shape) {
		case "a candidate-keyed relation put":
			return ChangeSet.empty(s).put(
				Fixed,
				Arr.map(named, (id) => ({ id, w: owners + id }))
			)
		case "owners put":
			return ChangeSet.empty(s).put(Owner, ownersPut)
		case "items moved":
			return ChangeSet.empty(s)
				.delete(
					Item,
					Arr.map(named, (o) => itemOf(o, 0))
				)
				.put(
					Item,
					Arr.map(named, (o) => ({ ...itemOf(o, 1), owner: o + owners / 2 }))
				)
		case "owners put and items deleted":
			return ChangeSet.empty(s)
				.put(Owner, ownersPut)
				.delete(
					Item,
					Arr.map(named, (o) => itemOf(o + owners / 2, 0))
				)
	}
}

/** The scans that read a stored relation through an index by their own index condition. */
const indexScans: ReadonlySet<string> = new Set(["Index Scan", "Index Only Scan"])

/** Whether a scan reads its stored rows by a key: an index scan by an index condition, a bitmap heap scan by its bitmap's,
 * or a TID scan, which reads only the tids it is given. */
const keyed = (n: PlanNode): boolean =>
	n.nodeType === "Tid Scan" ||
	(indexScans.has(n.nodeType) && Option.isSome(n.indexCond)) ||
	(n.nodeType === "Bitmap Heap Scan" &&
		Arr.every(
			Arr.filter([...planNodes(n)], (b) => b.nodeType === "Bitmap Index Scan"),
			(b) => Option.isSome(b.indexCond)
		))

/**
 * A condition that reads the array of the keys a write holds, as PostgreSQL 19 prints it:
 * `ANY ((InitPlan array_N).col1)`, the plan of the array sublink of write/probe.ts amongHeld, which reads nothing of its
 * level, at whichever operator the key's type compares at; a SubPlan's alike, its array computed again at each
 * evaluation.
 */
const heldArray = regex("ANY \\(\\((?:InitPlan|SubPlan) array_\\d+\\)")

/** The conditions a plan node evaluates at each of its loops: its index condition, recheck, filter and join filter. */
const conditionsOf = (n: PlanNode): ReadonlyArray<string> => [
	...Option.toArray(n.indexCond),
	...Option.toArray(n.recheckCond),
	...Option.toArray(n.filter),
	...(n.joinFilter.kind === "filter" ? [n.joinFilter.condition] : [])
]

/**
 * A read of the locks a guard's borrow statement recorded, the settings of write/borrow/statement.ts borrowedSettings,
 * as a statement's text prints it, `"pg_catalog"."current_setting"('grizzle.__borrowed'…`, and as PostgreSQL 19 prints a
 * condition calling it, `current_setting('grizzle.__borrowed'::text)`, either setting: a call that parses the setting's
 * text into its array again at each evaluation.
 */
const recordedLocks = regex("current_setting\"?\\('grizzle\\.__borrowed")

/**
 * What a case's write planned: every scan of a stored relation of the box that reads no key; every node run more than
 * once whose own conditions read the held keys' array (`heldArray`), so it reads the array's every element again at each
 * of its loops, a btree scan sorting and deduplicating it again at each rescan (nbtutils.c _bt_preprocess_array_keys);
 * every node whose own conditions, its hash's and merge's among them, read the locks a borrow statement recorded
 * (`recordedLocks`), so it parses them again at each row it tests; each named by its statement, node and relation; how
 * many of its statements read a carrier (test/support/carrier-reads.ts); and how many read the recorded locks, its
 * guards (write/borrow/statement.ts buildGuard).
 */
interface Planned {
	readonly unkeyed: ReadonlyArray<string>
	readonly rescanned: ReadonlyArray<string>
	readonly parsed: ReadonlyArray<string>
	readonly carriers: number
	readonly guards: number
}

/**
 * A case's write on a fresh installation holding the stored state: its statements each run under EXPLAIN ANALYZE in its
 * place, its carriers filled as the call fills them (bench/write/support/writes.ts explainedChange), every scan of a box
 * relation that reads no key, every node that reads the held keys' array at more than one loop, and every node that
 * parses the recorded locks in its conditions.
 */
export const plannedOf = (sketch: Sketch) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared = build("CarrierKeys")
			const fx = yield* installWrites(declared, "carrierkeys", {
				programs: {},
				writes: programWrites(declared, {
					seed: seedOf(declared),
					write: writeOf(declared, sketch)
				}),
				logins: () => []
			})
			const s = build(fx.installed.declared)
			const db = yield* openFull(fx, s)
			const seeded = yield* (yield* observedChange(db, seedOf(s), attemptLabel, {
				kind: "none"
			})).apply({})
			assert.equal(seeded.value.kind, "accepted", "the stored state is written")
			const names = new Map(Arr.map(boxRelations, (r) => [fx.relationName(r), r] as const))
			const plans = yield* explainedChange(db, writeOf(s, sketch), {})
			assert.ok(plans.length > 0, "the write runs a statement")
			const unkeyed = Arr.flatMap(plans, (p, i) =>
				Arr.flatMap([...planNodes(p.plan)], (n) =>
					Option.match(n.relation, {
						onNone: () => [],
						onSome: (table) => {
							const r = names.get(table)
							return r === undefined ||
								Option.isSome(n.operation) ||
								n.nodeType === "Bitmap Index Scan" ||
								keyed(n)
								? []
								: [`statement ${i}: ${n.nodeType} of ${r}`]
						}
					})
				)
			)
			const rescanned = Arr.flatMap(plans, (p, i) =>
				Arr.flatMap([...planNodes(p.plan)], (n) =>
					n.actualLoops > 1 && Arr.some(conditionsOf(n), (cond) => heldArray.test(cond))
						? [
								`statement ${i}: ${n.nodeType}${Option.match(n.relation, {
									onNone: () => "",
									onSome: (table) => ` of ${names.get(table) ?? table}`
								})} at ${n.actualLoops} loops`
							]
						: []
				)
			)
			const parsed = Arr.flatMap(plans, (p, i) =>
				Arr.flatMap([...planNodes(p.plan)], (n) =>
					Arr.some(
						[...conditionsOf(n), ...Option.toArray(n.hashCond), ...Option.toArray(n.mergeCond)],
						(cond) => recordedLocks.test(cond)
					)
						? [
								`statement ${i}: ${n.nodeType}${Option.match(n.relation, {
									onNone: () => "",
									onSome: (table) => ` of ${names.get(table) ?? table}`
								})} at ${n.actualLoops} loops of ${n.actualRows} rows`
							]
						: []
				)
			)
			const written = yield* observedChange(db, writeOf(s, sketch), attemptLabel, { kind: "none" })
			const carriers = Arr.filter(written.statements, (st) => carrierReads(st.ast).size > 0).length
			const guards = Arr.filter(written.statements, (st) => recordedLocks.test(st.sql)).length
			return { unkeyed, rescanned, parsed, carriers, guards } satisfies Planned
		})
	)
