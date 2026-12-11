/** What the properties of served-clocked.test.ts read: its spaces, models and helpers. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen, subarray } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema, eachServedFile } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { isRecord } from "#compiler/core/record.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { clockedMember, workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { domain, int4, int8 } from "#compiler/public/fields.ts"
import { param as queryParam, query, v } from "#compiler/public/query.ts"
import {
	contained,
	login,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import { servedFile } from "#compiler/served/json.ts"
import { defineConfig } from "#index.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { repoRoot } from "#test/support/files.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"

const instantKey = Symbol("Instant")
const Instant = domain(instantKey, "Instant", int8)

const Step = relation("Step", { id: int4 }, ["id"])

const Claim = relation("Claim", { step: int4, attempt: int4, at: Instant, ttl: int8 }, [
	"step",
	"attempt"
])

const Stamp = relation("Stamp", { at: Instant, key: int4 }, ["at", "key"])

const Wanted = relation("Wanted", { key: int4, due: Instant }, ["key"])

/**
 * The clock box: Step, Claim and Wanted outside every unit, and Stamp under the unit Moment at its instant, so a claim
 * borrows none, a stamp borrows Moment at the instant it is keyed by, `now`, which a clocked member reads from the
 * clock, and a range read of Wanted, rows of no one group, is refused.
 */
const Box = schema(
	"ClockBox",
	[Step, Claim, Stamp, Wanted],
	[contained(on(Claim, "step"), on(Step, "id")), unit("Moment", { at: Instant }, "keyed")]
)

/** The clock box's change programs, each reading `now` as an Instant. */
const changes = {
	/** A claim of a step's attempt, stamped with `now`. */
	claim: ChangeSet.empty(Box).insert(
		Claim,
		query(Box).rule((r) =>
			r.find({
				step: queryParam("step", int4),
				attempt: queryParam("attempt", int4),
				at: queryParam("now", Instant),
				ttl: queryParam("ttl", int8)
			})
		)
	),
	/** LEASE's reclaim: the next attempt, from a whole-key read of the expired one. */
	reclaim: ChangeSet.empty(Box).insert(
		Claim,
		query(Box).rule((r) => {
			const { step, attempt, at, ttl } = v(Claim, "held")
			return r
				.match(Claim, { step, attempt, at, ttl })
				.where(
					Logic.and([
						Logic.eq(step, queryParam("step", int4)),
						Logic.eq(attempt, queryParam("attempt", int4)),
						Logic.lt(Num.add(Type.base(at), ttl), Type.base(queryParam("now", Instant)))
					])
				)
				.find({ step, attempt: queryParam("next", int4), at: queryParam("now", Instant), ttl })
		})
	),
	/** A stamp keyed by its instant: a key one of whose fields is `now`. */
	stamp: ChangeSet.empty(Box).insert(
		Stamp,
		query(Box).rule((r) => r.find({ key: queryParam("key", int4), at: queryParam("now", Instant) }))
	),
	/**
	 * A wanted row from the stamp at its key and instant: a point read of Stamp at its whole key, which `now` binds one
	 * field of, so a reading the extractor did not read as a parameter would leave the key unbound.
	 */
	fromStamp: ChangeSet.empty(Box).insert(
		Wanted,
		query(Box).rule((r) => {
			const { key, at } = v(Stamp, "stamp")
			return r
				.match(Stamp, { key, at })
				.where(
					Logic.and([
						Logic.eq(key, queryParam("key", int4)),
						Logic.eq(at, queryParam("now", Instant))
					])
				)
				.find({ key, due: at })
		})
	),
	/** A stamp of every wanted key due at or before `now`: a range read. */
	due: ChangeSet.empty(Box).insert(
		Stamp,
		query(Box).rule((r) => {
			const { key, due } = v(Wanted, "wanted")
			return r
				.match(Wanted, { key, due })
				.where(Logic.le(due, queryParam("now", Instant)))
				.find({ key, at: queryParam("now", Instant) })
		})
	)
} as const

/** The clock box's reads: one of what is due at `now`, which a clock may bind, and two that read no clock. */
const reads = {
	dueNow: query(Box).rule((r) => {
		const { key, due } = v(Wanted, "wanted")
		return r
			.match(Wanted, { key, due })
			.where(Logic.le(due, queryParam("now", Instant)))
			.find({ key, due })
	}),
	wanted: query(Box).rule((r) => {
		const { key, due } = v(Wanted, "wanted")
		return r.match(Wanted, { key, due }).find({ key, due })
	}),
	stamps: query(Box).rule((r) => {
		const { key, at } = v(Stamp, "stamp")
		return r.match(Stamp, { key, at }).find({ key, at })
	})
} as const

type ChangeName = keyof typeof changes

type ReadName = keyof typeof reads

/** The programs a clock may bind: each that reads `now`. */
const clockable: ReadonlySet<string> = new Set<string>([...Rec.keys(changes), "dueNow"])

interface Case {
	readonly changes: Arr.NonEmptyReadonlyArray<ChangeName>
	readonly reads: ReadonlyArray<ReadName>
	readonly unit: "micros" | "millis"
}

const changeNames: Arr.NonEmptyReadonlyArray<ChangeName> = [
	"claim",
	"reclaim",
	"stamp",
	"fromStamp",
	"due"
]

const readNames: ReadonlyArray<ReadName> = ["dueNow", "wanted", "stamps"]

export const caseGen: Gen<Case> = (source) => {
	const first = source.draw(element(changeNames))
	const rest = Arr.filter(source.draw(subarray(changeNames)), (c) => c !== first)
	return {
		changes: [first, ...rest],
		reads: source.draw(subarray(readNames)),
		unit: source.draw(element(["micros", "millis"] as const))
	}
}

export type Feature =
	| "a member that borrows a lock"
	| "a member that borrows none"
	| "a member the borrow rules refuse"
	| "the reclaim, clocked"
	| "a key bound to the reading"
	| "a range read of what is due"
	| "a whole key read by the reading"
	| "a clocked read of a relation no live read reads"
	| "a clocked read beside a live read of its relation"

const file = `${repoRoot}app/grizzle.config.ts`

/** The programs of a case, each clocked where `clocked` holds and it reads `now`. */
const programsOf = (c: Case, clocked: boolean): Readonly<Record<string, unknown>> => {
	const chosen: ReadonlyArray<readonly [string, unknown]> = [
		...Arr.map(c.changes, (name) => [name, changes[name]] as const),
		...Arr.map(c.reads, (name) => [name, reads[name]] as const)
	]
	return Rec.fromEntries(
		Arr.map(
			chosen,
			([name, program]) =>
				[
					name,
					clocked && clockable.has(name) ? clockedMember(program, { now: c.unit }) : program
				] as const
		)
	)
}

/**
 * One compile of a case's programs: each change member's proof, its borrows and its faults, by its name
 * (test/support/change-login.ts compiledMembers); and the draft generate makes of them, its served file and the
 * snapshot's live tables, or none where generate refuses a member (BorrowRefused), the refusal as text.
 */
export const compiled = (c: Case, clocked: boolean) =>
	Effect.gen(function* () {
		const worker = role(Box, "worker", wholeEntriesOf(Box), {
			writes: { Step: "insert", Claim: "insert", Stamp: "insert", Wanted: "insert" },
			contexts: [],
			scope: {}
		})
		const app = login(Box, "app", [worker], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(Box, programsOf(c, clocked))]
		})
		const proofs = Rec.fromEntries(
			Arr.map(
				compiledMembers(changeLogin(app)),
				(m) =>
					[
						m.member,
						{ borrows: m.entry.compiled.locks.borrows, faults: m.entry.compiled.locks.faults }
					] as const
			)
		)
		const config = yield* Effect.flatMap(
			resolveConfig(
				defineConfig({
					installations: () => Promise.resolve({ schemas: [Box], logins: [app] }),
					migrations: "migrations",
					rolePrefixBytes: 0,
					planAdvice: "pinned",
					connection: Effect.succeed(offlineOwner)
				}),
				file
			),
			loadedConfig
		)
		const configured = defined(config.schemas[0], "the configured schema")
		const schemaCompiled = yield* Effect.fromResult(compileSchema(configured))
		const drafted = yield* Effect.result(
			draftSchema(
				schemaCompiled,
				emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
				[],
				noDeclarations,
				silentPhases
			)
		)
		if (Result.isFailure(drafted)) {
			const reason = drafted.failure.reason
			assert.ok(
				reason._tag === "DraftRefused" && reason.error.reason._tag === "BorrowRefused",
				`the draft is served or refused by the borrow rules, not ${drafted.failure.message}`
			)
			return { proofs, draft: { kind: "refused", message: drafted.failure.message } } as const
		}
		const draft = drafted.success
		const served = draft.served
		assert.ok(served.kind === "logins", "a schema with a login plans its logins")
		const entries = yield* eachServedFile(
			schemaCompiled,
			draft,
			served,
			silentPhases,
			Effect.succeed
		)
		const entry = defined(
			Option.getOrUndefined(Arr.findFirst(entries, (e) => e.login === "app")),
			"the served file of login app"
		)
		return {
			proofs,
			draft: {
				kind: "served",
				text: entry.text,
				file: succeeded(servedFile(jsonOf(entry.text)), "the served file"),
				live: new Set(
					draft.snapshot.live.kind === "reads"
						? Arr.map(draft.snapshot.live.tables, (t) => t.relation)
						: []
				)
			}
		} as const
	})

/** The members of the served file's one role, by name. */
export const membersOf = (served: ServedFile) =>
	new Map(
		Arr.map(defined(served.roles[0], "the served role worker").members, (m) => [m.name, m] as const)
	)

/**
 * The placeholders a served file's statements bind to the parameter `param`, counted over its JSON value: every form
 * parameter that names it.
 */
export const placeholdersOf = (value: unknown, param: string): number =>
	Arr.isArray(value)
		? Arr.reduce(value, 0, (n, v) => n + placeholdersOf(v, param))
		: isRecord(value)
			? Arr.reduce(
					Rec.values(value),
					"placeholder" in value && value["param"] === param ? 1 : 0,
					(n, v) => n + placeholdersOf(v, param)
				)
			: 0
