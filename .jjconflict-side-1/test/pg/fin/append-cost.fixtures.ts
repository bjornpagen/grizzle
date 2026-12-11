/** What the property of append-cost.test.ts reads: its schema, its box and the measure of one append. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import type { Fixture } from "#bench/query/support/kit.ts"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openDb,
	type ProbeSession
} from "#bench/write/support/writes.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, natural, int8 } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	mutable,
	on,
	ordered,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { reportedOwnerOf } from "#test/support/substrate/errors.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { programWrites, writingWorld } from "#test/support/worlds.ts"

/** A sequence's owner, its count the slots of its lines. */
const Doc = relation("Doc", { doc: int8, lines: drawn(natural) }, ["doc"])

/**
 * A sequence's member at its drawn slot, keyed apart from its place, in a unit of its own, so a put at the line's key
 * moves it to another doc's end.
 */
const Line = relation("Line", { line: int8, doc: int8, at: drawn(natural), payload: int8 }, [
	"line"
])

/** A counted family's owner. */
const Group = relation("Group", { grp: int8, size: drawn(natural) }, ["grp"])

/** A counted family's member, a row of its own keyed by its group first, so it lies in its group's unit. */
const Tag = relation("Tag", { grp: int8, tag: int8, payload: int8 }, ["grp", "tag"])

/**
 * The box's schema: a sequence and a counted family, each of a mutable owner, the sequence's lines mutable too; each doc,
 * each line and each group with its tags one unit, at the key a write of its rows binds.
 */
const build = (name: string) =>
	schema(
		name,
		[Doc, Line, Group, Tag],
		[
			ordered(on(Line, "doc", "at"), fin(Doc, "lines")),
			counted(on(Tag, "grp"), fin(Group, "size")),
			mutable(Doc),
			mutable(Line),
			mutable(Group),
			unit("Doc", { doc: int8 }, "keyed"),
			unit("Line", { line: int8 }, "keyed"),
			unit("Group", { grp: int8 }, "keyed")
		]
	)

type Schema = ReturnType<typeof build>

/**
 * The family an append writes: a sequence's, its member a line another doc held, put at its new doc, which joins it
 * past the last (docs/schema.md "A change rewrites what it shifts"), since a sequence's members are inserted only nested under
 * an owner the write inserts; or a counted family's, its member inserted naming its stored owner.
 */
export const kinds = ["a sequence", "a counted family"] as const

type Kind = (typeof kinds)[number]

/** The sizes of the stored family an append measures at, each tenfold the one before. */
export const sizes = [10, 100, 1000, 10000] as const

/** A case: the family the append writes. */
interface Sketch {
	readonly kind: Kind
}

export const sketchGen: Gen<Sketch> = (source) => ({ kind: source.draw(element(kinds)) })

export type Feature = `an append to ${Kind}`

/** The owner and the member of a kind's family, by relation name. */
const tablesOf: Readonly<Record<Kind, { readonly owner: string; readonly member: string }>> = {
	"a sequence": { owner: "Doc", member: "Line" },
	"a counted family": { owner: "Group", member: "Tag" }
}

/** The ChangeSet storing owner 1 with its family of `n` members, and, for a sequence, doc 2 holding line `n`, the one the
 * append moves. */
const storedFamily = (s: Schema, kind: Kind, n: number) => {
	switch (kind) {
		case "a sequence":
			return ChangeSet.empty(s).insert(Doc, [
				{
					doc: 1n,
					lines: Arr.map(indices(n), (k) => ({ line: BigInt(k), payload: BigInt(k) }))
				},
				{ doc: 2n, lines: [{ line: BigInt(n), payload: BigInt(n) }] }
			])
		case "a counted family":
			return ChangeSet.empty(s)
				.insert(Group, [{ grp: 1n }])
				.insert(
					Tag,
					Arr.map(indices(n), (k) => ({ grp: 1n, tag: BigInt(k), payload: BigInt(k) }))
				)
	}
}

/** The ChangeSet appending one member to owner 1's stored family of `n`: line `n` put at doc 1, or tag `n` inserted. */
const appendOne = (s: Schema, kind: Kind, n: number) => {
	switch (kind) {
		case "a sequence":
			return ChangeSet.empty(s).put(Line, [{ line: BigInt(n), doc: 1n, payload: BigInt(n) }])
		case "a counted family":
			return ChangeSet.empty(s).insert(Tag, [{ grp: 1n, tag: BigInt(n), payload: BigInt(n) }])
	}
}

/** The installation's served appends, one of each kind: a sequence's put of a line and a counted family's insert of a tag. */
const appends = (s: Schema) => ({
	putLine: ChangeSet.empty(s).put(Line, []),
	insertTag: ChangeSet.empty(s).insert(Tag, [])
})

/** A Db of the installation's login, which serves its appends (openDb): a write it compiles now is ranked under their
 * lock order. */
const opened = (fx: Fixture<Schema>, s: Schema) =>
	openDb(fx, writingWorld(s, appends(s), [], fx.writes).server.roles.app)

/**
 * What one append cost: the pages it read of its family's tables and their indexes, the rows it read of them and the
 * rows it changed there; and how PostgreSQL answered a dangling member after it, a member written past the family's last
 * slot (Dangling).
 */
export interface Cost {
	readonly n: number
	readonly pages: number
	readonly ownersUpdated: number
	readonly membersUpdated: number
	readonly membersInserted: number
	readonly rows: number
	readonly dangling: Dangling
}

/**
 * How PostgreSQL answered a dangling member: committed, or refused by the constraint it reports, which serves the
 * family's own law or not (the installation's constraint map, ir/products.ts lawsOfConstraint), whatever kind of
 * native it is and whatever SQLSTATE it raises.
 */
type Dangling =
	| { readonly kind: "committed" }
	| { readonly kind: "refused"; readonly refusal: string; readonly servesTheFamily: boolean }

const danglingText = (d: Dangling): string =>
	d.kind === "committed"
		? "committed"
		: `refused by ${d.refusal}, ${d.servesTheFamily ? "" : "not "}serving the family's law`

export const costText = (c: Cost): string =>
	`${c.pages} pages and ${c.rows} rows read at ${c.n} members (owner rows updated ${c.ownersUpdated}, member rows updated ${c.membersUpdated}, inserted ${c.membersInserted}; a dangling member ${danglingText(c.dangling)})`

/**
 * The pages a session's transaction has fetched so far of the tables `owner` and `member` and every index on them, shared
 * hits and reads alike (pg_stat_get_xact_blocks_fetched), the rows it updated and inserted in each, and the rows it read
 * of both, those its sequential scans returned and its index scans fetched (pg_stat_get_xact_tuples_returned, _fetched):
 * what the backend counts and has not yet reported, its own statements' and the RI queries its foreign keys run in it
 * alike.
 */
export const readCost = (session: ProbeSession, owner: string, member: string) =>
	Effect.map(
		session.rows(
			"SELECT (SELECT COALESCE(pg_catalog.sum(pg_catalog.pg_stat_get_xact_blocks_fetched(c.oid)), 0) FROM pg_catalog.pg_class AS c WHERE c.oid IN ($1::pg_catalog.regclass, $2::pg_catalog.regclass) OR c.oid IN (SELECT i.indexrelid FROM pg_catalog.pg_index AS i WHERE i.indrelid IN ($1::pg_catalog.regclass, $2::pg_catalog.regclass)))::text, pg_catalog.pg_stat_get_xact_tuples_updated($1::pg_catalog.regclass)::text, pg_catalog.pg_stat_get_xact_tuples_updated($2::pg_catalog.regclass)::text, pg_catalog.pg_stat_get_xact_tuples_inserted($2::pg_catalog.regclass)::text, (pg_catalog.pg_stat_get_xact_tuples_returned($1::pg_catalog.regclass) + pg_catalog.pg_stat_get_xact_tuples_fetched($1::pg_catalog.regclass) + pg_catalog.pg_stat_get_xact_tuples_returned($2::pg_catalog.regclass) + pg_catalog.pg_stat_get_xact_tuples_fetched($2::pg_catalog.regclass))::text",
			[owner, member]
		),
		(rows) => {
			const [row] = rows
			const cell = (i: number): number => Number(row?.[i])
			return {
				pages: cell(0),
				ownersUpdated: cell(1),
				membersUpdated: cell(2),
				membersInserted: cell(3),
				rows: cell(4)
			}
		}
	)

/**
 * A direct writer's insert of a member past the last slot of owner 1's family of n + 1, as its owner: at slot n + 1,
 * naming itself its group's last, its successor its own slot, every other column as a member's; which the family's
 * natives refuse (the member at n names its own slot its successor, so the one at n + 1 has no predecessor that it
 * follows), at its statement for a sequence and at its COMMIT for a counted family.
 */
const danglingOf = (fx: Fixture<Schema>, kind: Kind, n: number): string => {
	const { member } = tablesOf[kind]
	const family = defined(
		Option.getOrUndefined(
			Arr.findFirst(fx.installed.installation.laws.families, (f) => f.member.name === member)
		),
		`the family of ${member}`
	)
	const slot = n + 1
	const next = quoteIdent(family.next)
	switch (kind) {
		case "a sequence":
			return `INSERT INTO ${fx.table(member)} (${fx.column(member, "line")}, ${fx.column(member, "doc")}, ${fx.column(member, "at")}, ${fx.column(member, "payload")}, ${next}) VALUES (${n + 1}, 1, ${slot}, 0, ${slot})`
		case "a counted family": {
			const index = family.shape.index
			if (index.kind !== "law") {
				throw new Error("a counted family's index is a law column")
			}
			return `INSERT INTO ${fx.table(member)} (${fx.column(member, "tag")}, ${fx.column(member, "grp")}, ${fx.column(member, "payload")}, ${quoteIdent(index.column)}, ${next}) VALUES (${n + 1}, 1, 0, ${slot}, ${slot})`
		}
	}
}

/**
 * PostgreSQL's answer to the dangling member of `kind` at `n` (danglingOf), sent as the bootstrap superuser: a server's
 * refusal is read by the constraint it reports, against the laws of the family's own law; any other failure, a session
 * or a harness one, fails the case as itself, never as the family's verdict.
 */
const danglingAnswer = (fx: Fixture<Schema>, kind: Kind, n: number) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const { member } = tablesOf[kind]
		const installation = fx.installed.installation
		const familyLaws = Arr.flatMap(installation.laws.theory.laws, (l) =>
			l.detail.kind === "family" && l.detail.family.member.name === member ? [l.id] : []
		)
		return yield* Effect.matchEffect(substrate.admin.query(danglingOf(fx, kind, n), []), {
			onSuccess: (): Effect.Effect<Dangling> => Effect.succeed({ kind: "committed" }),
			onFailure: (e) => {
				if (e.reason._tag !== "ServerError") {
					return Effect.fail(e)
				}
				const fields = e.reason.fields
				const owner = reportedOwnerOf(fields)
				const constraint = fields.constraint
				const laws =
					owner === undefined || constraint === undefined
						? undefined
						: lawsOfConstraint(installation.constraintToLaw, owner, constraint)
				return Effect.succeed<Dangling>({
					kind: "refused",
					refusal: `${fields.code} on ${constraint ?? "no constraint"}`,
					servesTheFamily: laws !== undefined && Arr.some(laws, (l) => Arr.contains(familyLaws, l))
				})
			}
		})
	})

/**
 * The cost of appending one member to a stored family of `n` of kind `kind`, on a fresh installation whose tables
 * autovacuum leaves alone, which serves each kind's append (appends), so its lock order ranks the locks an append
 * borrows, a sequence's owner under the moved line's own: the family stored through one Db, then the append through a Db of its own, whose session
 * reads none of the family's tables before it, so every page counted is the append's. The append's deferred checks are
 * fired before its COMMIT (SET CONSTRAINTS ALL IMMEDIATE), so they are counted too.
 */
export const costOf = (kind: Kind, n: number) =>
	Effect.scoped(
		Effect.gen(function* () {
			const declared: Schema = build("AppendCost")
			const fx = yield* installWrites(declared, "appendcost", {
				programs: appends(declared),
				writes: programWrites(declared, {
					stored: storedFamily(declared, kind, n),
					append: appendOne(declared, kind, n)
				}),
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const substrate = yield* Substrate
			yield* Effect.forEach(
				fx.tables,
				(table) =>
					substrate.admin.query(`ALTER TABLE ${table} SET (autovacuum_enabled = false)`, []),
				{ discard: true }
			)
			const stored = yield* Effect.scoped(
				Effect.gen(function* () {
					const db = yield* opened(fx, S)
					const observed = yield* observedChange(db, storedFamily(S, kind, n), attemptLabel, {
						kind: "none"
					})
					return (yield* observed.apply({})).value._tag
				})
			)
			assert.equal(stored, "accepted", `${kind} of ${n} members is stored`)
			const { owner, member } = tablesOf[kind]
			const readings: Array<Omit<Cost, "n" | "dangling">> = []
			const appended = yield* Effect.scoped(
				Effect.gen(function* () {
					const db = yield* opened(fx, S)
					const observed = yield* observedChange(db, appendOne(S, kind, n), attemptLabel, {
						kind: "probe",
						run: (session) =>
							Effect.gen(function* () {
								yield* session.rows("SET CONSTRAINTS ALL IMMEDIATE", [])
								const reading = yield* readCost(session, fx.table(owner), fx.table(member))
								readings.push(reading)
							})
					})
					return (yield* observed.apply({})).value
				})
			)
			assert.equal(
				appended._tag,
				"accepted",
				`the append to ${kind} of ${n} members: ${Formatter.format(appended)}`
			)
			const [reading, ...more] = readings
			assert.ok(
				reading !== undefined && more.length === 0,
				"the append is read once before its COMMIT"
			)
			const dangling = yield* danglingAnswer(fx, kind, n)
			return { n, ...reading, dangling } satisfies Cost
		})
	)
