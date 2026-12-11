/**
 * What outside-race.test.ts reads: a base whose claims race, its one role writing them through a query entry whose
 * filter reads its own membership beside the claim's holder, and the two schedules its properties run.
 *
 * The base: Member(grp, user), open in the unit over `grp`; Claim(k, grp, by, x), closed and raced (race(Claim): the
 * first insertion at a key holds it, a later one meets the row whatever it holds); Mark(e, by), closed. The context
 * Session carries the token's `sub`. The role `member` writes Claim only through its query entry Mine, the claims of
 * its own (`by` filled from `Session.sub`) in a group it is a member of (Member at `grp` and its `sub`), and inserts
 * Mark whole. A claim outside Mine is another member's, or one of a group the member left.
 *
 * Each schedule races a call through Mine against a rival that commits a claim at the call's key after the call's
 * precheck read the key free and before its INSERT's arbiter reaches it: the arbiter waits on the rival's uncommitted row
 * and meets it once the rival commits. Serially the rival came first, so the call's precheck finds the claim outside
 * Mine at the key and refuses the call on Claim's primary key law, witnessed by the key the call submitted
 * (docs/access.md "Writing through a role": "a key a row outside the world already holds is `refused` on that key, with
 * the key you submitted as its witness"; docs/errors-and-concurrency.md "Races": "A key held by a row outside the role's
 * query entry is never met, race or not").
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import {
	Array as Arr,
	Effect,
	Fiber,
	Formatter,
	Option,
	Record as Rec,
	String as Str
} from "effect"
import { quoteIdent, quoteString } from "#compiler/core/text.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { blockedBefore } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { checkStart, judged, runStep } from "#test/support/worlds/drive/index.ts"
import { unnoted } from "#test/support/worlds/drive/suite.ts"
import { type RacingWorld, realizeRace } from "#test/support/worlds/execute/index.ts"
import { hiddenTokens, initialState } from "#test/support/worlds/model/step.ts"
import { textDomain } from "#test/support/worlds/model/text.ts"
import {
	type Action,
	type BaseSpec,
	type EntrySpec,
	type FieldDomain,
	type HostFact,
	type HostState,
	type InstallSpec,
	installSpec,
	type ModelState,
	type Occurrence,
	type Term
} from "#test/support/worlds/model/types.ts"

const subject: FieldDomain = textDomain("^u_[a-z]{1,8}$", "u")
const uuid: FieldDomain = { kind: "uuid" }

/** The base (see the module's header). */
const raceBase: BaseSpec = {
	name: "Claims",
	closed: [],
	relations: [
		{
			name: "Member",
			fields: [
				{ name: "grp", domain: uuid },
				{ name: "user", domain: subject }
			],
			key: ["grp", "user"],
			mutability: "mutable"
		},
		{
			name: "Claim",
			fields: [
				{ name: "k", domain: uuid },
				{ name: "grp", domain: uuid },
				{ name: "by", domain: subject },
				{ name: "x", domain: { kind: "integer", bits: 32 } }
			],
			key: ["k"],
			mutability: "raced"
		},
		{
			name: "Mark",
			fields: [
				{ name: "e", domain: uuid },
				{ name: "by", domain: subject }
			],
			key: ["e"],
			mutability: "immutable"
		}
	],
	laws: [],
	contexts: [
		{ name: "Session", claim: { kind: "top-level" }, fields: [{ name: "sub", domain: subject }] }
	]
}

const variable = (name: string): Term => ({ kind: "var", name })
const of = (name: string, fields: Readonly<Record<string, Term>>): Occurrence => ({
	source: { kind: "ordinary", name },
	fields
})
const sub: Term = { kind: "context", context: "Session", field: "sub" }
const k = variable("k")
const grp = variable("grp")
const x = variable("x")

/** Mine: the claims of the member's own, in a group it is a member of. */
const mine: EntrySpec = {
	kind: "query",
	rules: [
		{
			matches: [of("Claim", { k, grp, by: sub, x }), of("Member", { grp, user: sub })],
			negations: [],
			comparisons: [],
			head: { k, grp, x }
		}
	]
}

/** The installation: the role `member` in the login `web` (see the module's header). */
export const raceInstall: InstallSpec = installSpec({
	base: raceBase,
	roles: [
		{
			name: "member",
			entries: { Mine: mine, Mark: { kind: "whole", relation: "Mark" } },
			write: ["Mine", "Mark"]
		}
	],
	logins: [{ name: "web", roles: ["member"] }]
})

/** The two members a schedule opens a Db for. */
export const ann = "u_ann"
export const dan = "u_dan"

/** A schedule's drawn values: the claim's key, its group, ann's and the rival's `x`, and the mark the rival's call waits on. */
export interface RaceCase {
	readonly k: string
	readonly grp: string
	readonly annX: number
	readonly rivalX: number
	readonly e: string
}

/** A drawn uuid: a version-4 shape whose last group is a drawn number's hex. */
const uuidGen: Gen<string> = (source) =>
	`00000000-0000-4000-8000-${Str.padStart(12, "0")(source.draw(int(1, 2 ** 31 - 1)).toString(16))}`

/** A case: every key and group drawn, ann's `x` small, the rival's at least a million, no value of ann's. */
export const raceCaseGen: Gen<RaceCase> = (source) => ({
	k: source.draw(uuidGen),
	grp: source.draw(uuidGen),
	annX: source.draw(int(0, 9)),
	rivalX: source.draw(int(1_000_000, 9_999_999)),
	e: source.draw(uuidGen)
})

/** A member's Db opened with its token, on the current snapshot. */
const opened = (user: string): Action => ({
	kind: "open-db",
	role: { kind: "own", role: "member" },
	token: { kind: "live", payload: { sub: user } },
	snapshot: "current"
})

/** An insert through Mine, and the read-back of Mine beside it, by session `session`. */
const claimed = (session: number, fact: HostFact): Action => ({
	kind: "apply",
	session,
	strata: [[{ relation: "Mine", kind: "insert", facts: [fact] }]],
	reads: ["Mine"]
})

/** The SQL text of a value a raw statement writes: a uuid's or a text's literal, a number as it is. */
const sqlValue = (value: string | number): string =>
	typeof value === "number" ? String(value) : quoteString(value)

/** A raw INSERT of `fact` into `relation`'s table, as the owner writes it. */
const insertSql = (
	world: RacingWorld,
	relation: string,
	fact: Readonly<Record<string, string | number>>
): string => {
	const columns = defined(world.names.columns[relation], `${relation}'s columns`)
	const fields = Rec.keys(fact)
	return `INSERT INTO ${printObjectName(defined(world.names.tables[relation], `${relation}'s table`))} (${Arr.join(
		Arr.map(fields, (f) => quoteIdent(defined(columns[f], `${relation}.${f}`))),
		", "
	)}) VALUES (${Arr.join(
		Arr.map(fields, (f) => sqlValue(defined(fact[f], f))),
		", "
	)})`
}

/** A raw DELETE of `relation`'s rows equal to `fact` at its fields, as the owner writes it. */
const deleteSql = (
	world: RacingWorld,
	relation: string,
	fact: Readonly<Record<string, string | number>>
): string => {
	const columns = defined(world.names.columns[relation], `${relation}'s columns`)
	return `DELETE FROM ${printObjectName(defined(world.names.tables[relation], `${relation}'s table`))} WHERE ${Arr.join(
		Arr.map(
			Rec.keys(fact),
			(f) =>
				`${quoteIdent(defined(columns[f], `${relation}.${f}`))} = ${sqlValue(defined(fact[f], f))}`
		),
		" AND "
	)}`
}

/** `state` with its reality replaced by `reality`: what a write outside the model committed. */
const withReality = (state: ModelState, reality: HostState): ModelState => ({ ...state, reality })

/** The opened state of a schedule: the installation realized over `reality`, ann's Db opened, then dan's. */
const openedOver = (world: RacingWorld, reality: HostState) =>
	Effect.gen(function* () {
		yield* world.reset(reality)
		const start = yield* checkStart(world, initialState(raceInstall, world.names, reality))
		const a = yield* runStep(world, start, opened(ann), 0, unnoted)
		const d = yield* runStep(world, a.next, opened(dan), 1, unnoted)
		return d.next
	})

/** The login `web`'s PostgreSQL role, which every Db's backend is a session of. */
const webRole = (world: RacingWorld): string =>
	defined(world.names.logins["web"], "the login web's role")

/**
 * The owner's raw rival (outside-race.test.ts, the repeat): over Member holding (grp, ann), the owner's session deletes
 * that membership and inserts ann's own claim at `k`, equal to her request at every field, uncommitted; ann's call
 * inserts the claim through Mine, its precheck finding her a member and the key free, its INSERT's arbiter waiting on
 * the owner's row; the owner commits. The commits fix the one serial order, the owner's first (ann's first would have
 * refused the owner's insert at her key): there ann's claim lies outside Mine, her membership gone, and the stored
 * claim at `k` with it, so her call is refused and writes nothing, its witness her own key. Her precheck read her a
 * member, so the refusal her INSERT meets is the key's law (write/stored.ts outsideOf) where the serial precheck's is
 * outside the world: the schedule holds her call to either, the key's law naming Claim's primary key with her key
 * alone, and the stored state to the owner's commit; a value hidden from her world in what she is told is a leak.
 */
export const repeatRace = (c: RaceCase) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const world = yield* realizeRace(raceInstall, ordinarySession, 2)
		const membership = { grp: c.grp, user: ann }
		const claim = { k: c.k, grp: c.grp, by: ann, x: c.annX }
		const reality: HostState = new Map([
			["Member", [membership]],
			["Claim", []],
			["Mark", []]
		])
		const before = yield* openedOver(world, reality)
		const afterOwner = withReality(
			before,
			new Map([
				["Member", []],
				["Claim", [claim]],
				["Mark", []]
			])
		)
		const owner = yield* world.ownerSession
		yield* Effect.orDie(owner.query("BEGIN", []))
		yield* Effect.orDie(owner.query(deleteSql(world, "Member", membership), []))
		yield* Effect.orDie(owner.query(insertSql(world, "Claim", claim), []))
		const call = yield* Effect.forkChild(
			world.performed(claimed(0, { k: c.k, grp: c.grp, x: c.annX }), hiddenTokens(afterOwner, 0)),
			{ startImmediately: true }
		)
		yield* Effect.orDie(blockedBefore(s.awaitBlockedBy(owner.pid, webRole(world)), call))
		yield* Effect.orDie(owner.query("COMMIT", []))
		const { observation, because } = yield* Fiber.join(call)
		yield* checkStart(world, afterOwner)
		if (observation.kind === "outside-world") {
			return observation
		}
		if (observation.kind !== "invariant-rejected") {
			return assert.fail(
				`ann's call, after the owner committed her claim outside Mine at her key, answered ${Formatter.format(observation)} (${Arr.join(because, "; ")}), where serially it is refused and writes nothing`
			)
		}
		assert.deepEqual(
			{ law: observation.law, witness: observation.witness },
			{
				law: defined(world.names.primaryKeys["Claim"], "Claim's primary key law"),
				witness: { kind: "shown", keys: [{ k: c.k }] }
			},
			"ann's refusal: Claim's primary key, witnessed by the key she submitted"
		)
		return observation
	})

/**
 * The raced rival (outside-race.test.ts, the met row): over Member holding (grp, ann) and (grp, dan), the owner's session
 * inserts the mark `e`, uncommitted; dan's call inserts his claim at `k` through Mine, then the mark `e` in a stratum
 * after it, which waits on the owner's row; ann's call inserts her claim at `k` through Mine, its precheck finding the
 * key free, its INSERT's arbiter waiting on dan's uncommitted claim; the owner rolls back, so dan's call commits, its
 * claim the first at `k`, and ann's arbiter meets it. Serially dan came first, his call accepted, and ann's precheck
 * refuses hers on Claim's key law: dan's claim, `by` dan, lies outside her Mine. The model judges dan's call in the
 * state before both and ann's in the state dan's leaves, every value of dan's claim hidden from ann, so a value of it
 * in her rows, read-backs, witness or error is a leak (drive/index.ts judged).
 */
export const metRace = (c: RaceCase) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const world = yield* realizeRace(raceInstall, ordinarySession, 2)
		const reality: HostState = new Map([
			[
				"Member",
				[
					{ grp: c.grp, user: ann },
					{ grp: c.grp, user: dan }
				]
			],
			["Claim", []],
			["Mark", []]
		])
		const before = yield* openedOver(world, reality)
		const rivalClaim = { k: c.k, grp: c.grp, x: c.rivalX }
		const rival: Action = {
			kind: "apply",
			session: 1,
			strata: [
				[{ relation: "Mine", kind: "insert", facts: [rivalClaim] }],
				[{ relation: "Mark", kind: "insert", facts: [{ e: c.e, by: dan }] }]
			],
			reads: []
		}
		const afterRival = withReality(
			before,
			new Map([
				["Member", reality.get("Member") ?? []],
				["Claim", [{ ...rivalClaim, by: dan }]],
				["Mark", [{ e: c.e, by: dan }]]
			])
		)
		const owner = yield* world.ownerSession
		yield* Effect.orDie(owner.query("BEGIN", []))
		yield* Effect.orDie(owner.query(insertSql(world, "Mark", { e: c.e, by: dan }), []))
		const rivalCall = yield* Effect.forkChild(judged(world, before, rival, 2), {
			startImmediately: true
		})
		yield* Effect.orDie(blockedBefore(s.awaitBlockedBy(owner.pid, webRole(world)), rivalCall))
		const rivalBackend = yield* world.backend(1)
		const rivalPid = defined(
			Option.getOrUndefined(rivalBackend),
			"dan's backend, which his waiting call holds"
		)
		const call = yield* Effect.forkChild(
			judged(world, afterRival, claimed(0, { k: c.k, grp: c.grp, x: c.annX }), 3),
			{ startImmediately: true }
		)
		yield* Effect.orDie(blockedBefore(s.awaitBlockedBy(rivalPid, webRole(world)), call))
		yield* Effect.orDie(owner.query("ROLLBACK", []))
		const rivalStepped = yield* Fiber.join(rivalCall)
		const stepped = yield* Fiber.join(call)
		yield* checkStart(world, stepped.next)
		return { rival: rivalStepped.observation, call: stepped.observation }
	})
