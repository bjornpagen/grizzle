/** What the property of move-cost.test.ts reads: its schema, its shapes and each size's cost. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { rowsScannedAndPaired, rowsScannedAndPairedSlack } from "#bench/harness/explain.ts"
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
	mutable,
	on,
	ordered,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { programWrites } from "#test/support/worlds.ts"
import { writeAuditViolations } from "#test/support/write-audit.ts"

/** An owner of three families: its items and its books, counted, and its lines, a sequence. */
const Owner = relation(
	"Owner",
	{
		owner: int4,
		v: int8,
		items: drawn(natural),
		books: drawn(natural),
		lines: drawn(natural)
	},
	["owner"]
)

/** A counted family's member, copying its owner's v, keyed apart from its owner, so a put at its id moves it to
 * another owner's group, its copy refilled there. */
const Item = relation("Item", { id: int4, owner: int4, cv: accumulated(int8, 0n) }, ["id"])

/** A second owner of books, so a book is a member of two counted families at once. */
const Shelf = relation("Shelf", { shelf: int4, n: drawn(natural) }, ["shelf"])

/** A member of its owner's counted family and its shelf's, keyed apart from both, so a put at its key moves it to
 * another group of each. */
const Book = relation("Book", { book: int4, owner: int4, shelf: int4 }, ["book"])

/** A sequence's member at its drawn slot, keyed apart from its place, so a put at its key moves it to another owner's
 * end. */
const Line = relation("Line", { line: int4, owner: int4, at: drawn(natural) }, ["line"])

/**
 * The box's schema: owners counting their items, each item copying its owner's v; owners and shelves counting their
 * books; and owners ordering their lines; every relation mutable, each row one unit at its key, so a write binds the unit
 * of each row it names at that row's key.
 */
const build = (name: string) =>
	schema(
		name,
		[Owner, Item, Shelf, Book, Line],
		[
			counted(on(Item, "owner"), fin(Owner, "items")),
			contained(on(Item, "owner", "cv"), on(Owner, "owner", "v")),
			counted(on(Book, "owner"), fin(Owner, "books")),
			counted(on(Book, "shelf"), fin(Shelf, "n")),
			ordered(on(Line, "owner", "at"), fin(Owner, "lines")),
			mutable(Owner),
			mutable(Item),
			mutable(Shelf),
			mutable(Book),
			mutable(Line),
			unit("Owner", { owner: int4 }),
			unit("Item", { id: int4 }),
			unit("Shelf", { shelf: int4 }),
			unit("Book", { book: int4 }),
			unit("Line", { line: int4 })
		]
	)

type Schema = ReturnType<typeof build>

/**
 * The family whose members a case moves: items, a counted family whose members copy their owner's v; books, members of
 * two counted families at once, so the removals redraw two families of each book and the additions set the seams of
 * both, merged by one GROUP BY (write/family/keyset.ts mergedSources); or lines, a sequence, whose kept members past a
 * removed one are re-placed. Past the moves, each owner's items edited in place, no member appended: items deleted,
 * each group recounted by the removals alone (write/family/removals.ts recountOf); items put in place, each owner's
 * member 2 put at its own group beside the deletion, so the redraw reads the put rows over the drawn ones (removals.ts
 * overlaid); owners put, each owner's v put beside the deletion, so the redraw reads the put owner's v (removals.ts
 * redraw), the stratum's additions recount the put owners' groups (removals.ts deferringFacts), and a refill carries v
 * into every item of them (removals.ts refilled); and owners and items put, both puts at once, the refill's rows merged
 * with the put items'.
 */
const shapes = [
	"items moved",
	"books moved",
	"lines moved",
	"items deleted",
	"items put in place",
	"owners put",
	"owners and items put"
] as const

export type Shape = (typeof shapes)[number]

/** A case: its shape, and the smallest number of owners its law measures it at, n; 2n and 4n follow. */
interface Sketch {
	readonly shape: Shape
	readonly n: number
}

export const sketchGen: Gen<Sketch> = (source) => ({
	shape: source.draw(element(shapes)),
	n: source.draw(element([128, 256]))
})

export const features: Arr.NonEmptyReadonlyArray<Shape> = shapes

/**
 * The owners stored before a case's write, eight times the most a write names, so a stored relation read whole is never
 * the cheaper read of the keys a write names, and the shelves beside them; each holds three members of each family a
 * shape moves (`perOwner`).
 */
const owners = 8192

/** Where an owner's moved member goes: to the owner as many on as half the owners, none of the write's sources. */
const half = owners / 2

const perOwner = 3

/** The key of an owner's member `i` of a family, every member's its own. */
const memberOf = (owner: number, i: number): number => perOwner * owner + i

/** The stored state of `shape`: every owner, and of the shape's family, every owner's three members, each book on the
 * shelf its owner's key names. */
const seedOf = (s: Schema, shape: Shape) => {
	const all = indices(owners)
	const membersOf = (o: number) => Arr.map(indices(perOwner), (i) => memberOf(o, i))
	const stored = ChangeSet.empty(s).insert(
		Owner,
		Arr.map(all, (owner) => ({
			owner,
			v: BigInt(owner),
			lines: shape === "lines moved" ? Arr.map(membersOf(owner), (line) => ({ line })) : []
		}))
	)
	switch (shape) {
		case "items moved":
		case "items deleted":
		case "items put in place":
		case "owners put":
		case "owners and items put":
			return stored.insert(
				Item,
				Arr.flatMap(all, (owner) => Arr.map(membersOf(owner), (id) => ({ id, owner })))
			)
		case "books moved":
			return stored
				.insert(
					Shelf,
					Arr.map(all, (shelf) => ({ shelf }))
				)
				.insert(
					Book,
					Arr.flatMap(all, (owner) =>
						Arr.map(membersOf(owner), (book) => ({ book, owner, shelf: owner }))
					)
				)
		case "lines moved":
			return stored
	}
}

/**
 * The write at `keys` owners, each of the first `keys`: an even owner's member 1 deleted, so its group ends at its
 * member 0, whose successor the removals set (write/family/written.ts seamUpdate); an odd owner's member 0, so its member
 * 1 is drawn again into slot 0 (write/family/removals.ts redraw); and each one's member 2 moved to the owner `half` on,
 * appended to its group there, and a book to that owner's shelf, whose last members' successors the additions set.
 */
const writeOf = (s: Schema, shape: Shape, keys: number) => {
	const named = indices(keys)
	const removed = (o: number): number => memberOf(o, o % 2 === 0 ? 1 : 0)
	const moved = (o: number): number => memberOf(o, 2)
	const kept = (o: number): number => memberOf(o, 2)
	switch (shape) {
		case "items moved":
			return ChangeSet.empty(s)
				.delete(
					Item,
					Arr.map(named, (owner) => ({ id: removed(owner), owner }))
				)
				.put(
					Item,
					Arr.map(named, (o) => ({ id: moved(o), owner: o + half }))
				)
		case "books moved":
			return ChangeSet.empty(s)
				.delete(
					Book,
					Arr.map(named, (owner) => ({ book: removed(owner), owner, shelf: owner }))
				)
				.put(
					Book,
					Arr.map(named, (o) => ({ book: moved(o), owner: o + half, shelf: o + half }))
				)
		case "lines moved":
			return ChangeSet.empty(s)
				.delete(
					Line,
					Arr.map(named, (owner) => ({ line: removed(owner), owner }))
				)
				.put(
					Line,
					Arr.map(named, (o) => ({ line: moved(o), owner: o + half }))
				)
		case "items deleted":
			return ChangeSet.empty(s).delete(
				Item,
				Arr.map(named, (owner) => ({ id: removed(owner), owner }))
			)
		case "items put in place":
			return ChangeSet.empty(s)
				.delete(
					Item,
					Arr.map(named, (owner) => ({ id: removed(owner), owner }))
				)
				.put(
					Item,
					Arr.map(named, (owner) => ({ id: kept(owner), owner }))
				)
		case "owners put":
			return ChangeSet.empty(s)
				.delete(
					Item,
					Arr.map(named, (owner) => ({ id: removed(owner), owner }))
				)
				.put(
					Owner,
					Arr.map(named, (owner) => ({ owner, v: BigInt(owner) + 1n }))
				)
		case "owners and items put":
			return ChangeSet.empty(s)
				.delete(
					Item,
					Arr.map(named, (owner) => ({ id: removed(owner), owner }))
				)
				.put(
					Item,
					Arr.map(named, (owner) => ({ id: kept(owner), owner }))
				)
				.put(
					Owner,
					Arr.map(named, (owner) => ({ owner, v: BigInt(owner) + 1n }))
				)
	}
}

/** What one size's write cost: the rows its statements read and paired, each statement's, and the times PostgreSQL had
 * analyzed its tables when the write began. */
export interface Cost {
	readonly keys: number
	readonly read: number
	/** How far `read` may stand from the rows the write's statements truly read and paired (rowsScannedAndPairedSlack). */
	readonly slack: number
	readonly statements: ReadonlyArray<number>
	readonly analyzed: number
}

export const costText = (c: Cost): string =>
	`${c.read} ± ${c.slack} rows read and paired at ${c.keys} owners (by statement: ${Arr.join(
		Arr.map(c.statements, String),
		", "
	)})`

/**
 * The cost of the write of `shape` at `keys` owners on a fresh installation holding the shape's stored state, whose
 * tables autovacuum leaves alone, each statement run under EXPLAIN ANALYZE in its place, its carriers filled as the call
 * fills them (bench/write/support/writes.ts explainedChange), every statement passing the structural audit.
 */
export const costOf = (shape: Shape, keys: number) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared = build("MoveCost")
			const fx = yield* installWrites(declared, "movecost", {
				programs: {},
				writes: programWrites(declared, {
					seed: seedOf(declared, shape),
					write: writeOf(declared, shape, keys)
				}),
				logins: () => []
			})
			const s = build(fx.installed.declared)
			const substrate = yield* Substrate
			yield* Effect.forEach(
				fx.tables,
				(table) =>
					substrate.admin.query(`ALTER TABLE ${table} SET (autovacuum_enabled = false)`, []),
				{ discard: true }
			)
			const db = yield* openFull(fx, s)
			const seeded = yield* (yield* observedChange(db, seedOf(s, shape), attemptLabel, {
				kind: "none"
			})).apply({})
			assert.equal(seeded.value.kind, "accepted", `${shape}: the stored state is written`)
			const write = writeOf(s, shape, keys)
			const analyzed = yield* substrate.admin.queryValues(
				`SELECT coalesce(sum(analyze_count + autoanalyze_count), 0)::text FROM pg_catalog.pg_stat_user_tables WHERE relid IN (${Arr.join(
					Arr.map(fx.tables, (table) => `'${table}'::pg_catalog.regclass`),
					", "
				)})`,
				[]
			)
			const plans = yield* explainedChange(db, write, {})
			assert.ok(plans.length > 0, `${shape} at ${keys} owners runs a statement`)
			const violations = yield* writeAuditViolations(db, write)
			assert.deepEqual(violations, [], "every statement of the write passes the structural audit")
			const statements = Arr.map(plans, (p) => rowsScannedAndPaired(p.plan))
			return {
				keys,
				read: Arr.reduce(statements, 0, (sum, r) => sum + r),
				slack: Arr.reduce(plans, 0, (sum, p) => sum + rowsScannedAndPairedSlack(p.plan)),
				statements,
				analyzed: Number(analyzed[0]?.[0])
			} satisfies Cost
		})
	)
