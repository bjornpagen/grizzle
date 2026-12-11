/** What the property of copied-reads.test.ts reads: its schema, its box, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	attemptLabel,
	installWrites,
	observedChange,
	openFull,
	type OpenedDb
} from "#bench/write/support/writes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { accumulated, drawn, int8, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	counted,
	fin,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import type { ParamMap } from "#compiler/types/core/phantom.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A team by its id, its color, which each of its players copies, and the count of its players. */
const Team = relation("Team", { id: int8, color: int8, size: drawn(natural) }, ["id"])

/** A player of a team by its id, holding its team's color: a change of the team's rewrites it (ir/copies.ts). */
const Player = relation("Player", { id: int8, team: int8, color: accumulated(int8, 0n) }, ["id"])

/**
 * A sheet a call writes: each player it reads, with the color it reads. A stratum orders the actions no key orders by
 * relation (write/frontend/schedule.ts canonicalActionOrder), so Roster's statement runs before Team's, Uniform's
 * after it.
 */
const Roster = relation("Roster", { id: int8, color: int8 }, ["id"])
const Uniform = relation("Uniform", { id: int8, color: int8 }, ["id"])

/**
 * Team, Player and the two sheets, all mutable, each under the unit of its id: the players counted into their team's
 * size, riding its axis with its color.
 */
const build = (name: string) =>
	schema(
		name,
		[Team, Player, Roster, Uniform],
		[
			counted(on(Player, "team"), fin(Team, "size")),
			contained(on(Player, "team", "color"), on(Team, "id", "color")),
			unit("Row", { id: int8 }, "keyed"),
			mutable(Team),
			mutable(Player),
			mutable(Roster),
			mutable(Uniform)
		]
	)

type Schema = ReturnType<typeof build>

/**
 * A case: how the call's put of the teams is given, an array of facts or a query of a relation parameter's, the reader
 * then carried wherever it runs; and which sheet the call writes, Uniform, whose statement runs after the put's, or
 * Roster, whose runs before it.
 */
interface CopiedCase {
	readonly teams: "an array" | "a query"
	readonly sheet: "after the put" | "before the put"
}

export const copiedGen: Gen<CopiedCase> = (s) => ({
	teams: s.draw(element(["an array", "a query"] as const)),
	sheet: s.draw(element(["after the put", "before the put"] as const))
})

export const copiedSituations = ["an array", "a query", "after the put", "before the put"] as const

/** A fact of Team as a put states it. */
interface TeamFact {
	readonly id: bigint
	readonly color: bigint
}

/** The stored teams: team 1 of color 5, team 2 of color 6. */
const storedTeams: ReadonlyArray<TeamFact> = [
	{ id: 1n, color: 5n },
	{ id: 2n, color: 6n }
]

/** A player as stored: its id and its team. */
interface PlayerFact {
	readonly id: bigint
	readonly team: bigint
}

/** The stored players: 10 and 11 of team 1, 20 of team 2. */
const storedPlayers: ReadonlyArray<PlayerFact> = [
	{ id: 10n, team: 1n },
	{ id: 11n, team: 1n },
	{ id: 20n, team: 2n }
]

/** The teams the call puts: team 1 recolored 7, rewriting its players' copies, and team 3 afresh, of color 8. */
const putTeams: ReadonlyArray<TeamFact> = [
	{ id: 1n, color: 7n },
	{ id: 3n, color: 8n }
]

/** The sheet a case writes, by its name. */
const sheetOf = (c: CopiedCase): string => (c.sheet === "after the put" ? "Uniform" : "Roster")

/**
 * The ChangeSet of a case: the put of the teams and the insertion of its sheet, each player a relation parameter picks
 * with its color, so every read of a unit's rows binds its key.
 */
const changeOf = (S: Schema, c: CopiedCase) => {
	const teams =
		c.teams === "an array"
			? putTeams
			: query(S).rule((r) => {
					const given = r.relation("given", { id: int8, color: int8 })
					const { id, color } = v(given, "team")
					return r.match(given, { id, color }).find({ id, color })
				})
	const players = query(S).rule((r) => {
		const picked = r.relation("picked", { id: int8 })
		const { id, color } = v(Player, "player")
		return r.match(picked, { id }).match(Player, { id, color }).find({ id, color })
	})
	const put = ChangeSet.empty(S).put(Team, teams)
	return c.sheet === "after the put" ? put.insert(Uniform, players) : put.insert(Roster, players)
}

/** A ChangeSet applied with `params`, accepted. */
const applied = (db: OpenedDb, changes: unknown, params: ParamMap, what: string) =>
	Effect.gen(function* () {
		const observed = yield* observedChange(db, changes, attemptLabel, { kind: "none" })
		const outcome = yield* observed.apply(params)
		assert.equal(outcome.value._tag, "accepted", `${what} is accepted`)
	})

/**
 * One case on a fresh installation: the teams and players stored, then the case's ChangeSet applied once. Every action
 * of a stratum reads the state before it (docs/reads-and-writes.md "Writes"), so the sheet holds each player with the
 * color it had before the call, wherever its statement runs; and the put leaves Team holding the teams put and the one
 * it states not, each its count of players, and Player each player with its team's color as the call leaves it.
 */
export const runCopied = (c: CopiedCase) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fx = yield* installWrites(build("CopiedReads"), "copiedreads", {
				programs: {},
				writes: { Team: "write", Player: "write", Roster: "write", Uniform: "write" },
				logins: () => []
			})
			const S: Schema = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			yield* applied(
				db,
				ChangeSet.empty(S).insert(Team, storedTeams).insert(Player, storedPlayers),
				{},
				"the stored teams and players"
			)
			const picked = Arr.map(storedPlayers, (p) => ({ id: p.id }))
			yield* applied(
				db,
				changeOf(S, c),
				c.teams === "an array" ? { picked } : { picked, given: putTeams },
				"the put of the teams beside the sheet"
			)
			const sheet = sheetOf(c)
			const substrate = yield* Substrate
			const rows = (relation: string, columns: string) =>
				substrate.admin.queryValues(`SELECT ${columns} FROM ${fx.table(relation)} ORDER BY id`, [])
			const sheetRows = yield* rows(sheet, "id::text, color::text")
			const teamRows = yield* rows("Team", "id::text, color::text, size::text")
			const playerRows = yield* rows("Player", "id::text, team::text, color::text")
			assert.deepEqual(
				sheetRows,
				[
					["10", "5"],
					["11", "5"],
					["20", "6"]
				],
				`${sheet}, ${c.sheet}, the teams put as ${c.teams}: each player with the color it had before the call`
			)
			assert.deepEqual(
				teamRows,
				[
					["1", "7", "2"],
					["2", "6", "1"],
					["3", "8", "0"]
				],
				"Team holds the teams put and the one the put states not, each its count of players"
			)
			assert.deepEqual(
				playerRows,
				Arr.map(storedPlayers, (p) => [String(p.id), String(p.team), p.team === 1n ? "7" : "6"]),
				"Player holds each player with its team's color as the call leaves it, team 1's rewritten"
			)
		})
	)
