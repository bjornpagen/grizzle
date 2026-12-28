/**
 * Failing-first property PB (L1a S0): interleaving with `pg_locks` fact barriers (zero sleeps) on live PostgreSQL 19.
 * Races `approve` (guarded by pre-state `g.refuseUnless("notOwner", 403, ...)`) against concurrent `removeOwner`
 * deleting the `Owner` row under READ COMMITTED:
 * - When `approve` has already passed entry locks and is held before its `INSERT INTO Approval` by a superuser
 *   `SHARE` lock on `Approval`, concurrent `removeOwner` MUST wait on `approve`'s advisory lock (never commit
 *   before `approve` finishes).
 * - When `removeOwner` commits first while `approve` is held behind `Owner`, `approve` MUST observe the deleted
 *   owner, answer `{ tag: "notOwner" }`, and insert zero rows into `Approval`.
 *
 * Oracle: serializability of `(approve, removeOwner)` observed via `pg_locks` wait facts and post-race table state.
 */

import { isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import { asSuperuser, dropRoles, grizzle, node, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the outcome-arm-interleave PG19 test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "outcome-arm-interleave",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "OutcomeRacePg"

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"

const Id = g.refinement("Id", g.str.bytes(64))
const DocGroup = g.lockGroup("DocGroup", { docId: Id }, g.anyFirstInsert, g.keyed, g.kept)

const Owner = g.mutable(DocGroup, "Owner", { docId: Id, email: Id }, (o) => [o.docId, o.email])
const Approval = g.relationUnder(DocGroup, "Approval", { docId: Id, rev: g.int4, email: Id }, (a) => [
	a.docId,
	a.rev,
	a.email
])

export const ${root} = g.schema("${root}", [Owner, Approval], [DocGroup])

export const seedOwner = g.updateProgram(
	"seedOwner",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ docId: Id, email: Id })
		.changes((u, p) => [u.insert(Owner, (r) => r.project({ docId: p.docId, email: p.email }))]),
	[],
	[],
	() => []
)

export const removeOwner = g.updateProgram(
	"removeOwner",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ docId: Id, email: Id })
		.changes((u, p) => [u.delete(Owner, (r) => r.project({ docId: p.docId, email: p.email }))]),
	[],
	[],
	() => []
)

export const approve = g.updateProgram(
	"approve",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ docId: Id, rev: g.int4, email: Id })
		.changes((u, p) => [
			u.insert(Approval, (r) => r.project({ docId: p.docId, rev: p.rev, email: p.email }))
		]),
	[],
	[],
	(q) => [
		g.refuseUnless(
			"notOwner",
			403,
			q.rule((r, p) => r.atom(Owner, { docId: p.docId, email: p.email }).project({ docId: p.docId }))
		)
	]
)

export const member = g.principal(
	"member",
	${root},
	[],
	[Owner, Approval],
	[seedOwner, removeOwner, approve],
	[],
	[],
	[g.policy(Owner, g.allTuples), g.policy(Approval, g.allTuples)],
	[],
	[]
)

export const app = g.loginRole("app", ${root}, [member], 4, 5_000)
`

type RaceDirection = "approveBlocksRemove" | "removeInvalidatesApprove"

const agentProgram = (direction: RaceDirection) =>
	Arr.join(
		[
			`import { Effect, Option } from "effect"`,
			`import pg from "pg"`,
			`import * as G from "@bjornpagen/grizzle/run"`,
			`import * as T from "./race.schema.g.js"`,
			`const awaitFact = (check) => Effect.gen(function* () { let seen = yield* check; while (Option.isNone(seen)) { yield* Effect.yieldNow; seen = yield* check } return seen.value })`,
			`const call = (op) => Effect.runPromise(Effect.result(op).pipe(G.Deadline.within("20 seconds"), Effect.provide(G.NodeDb.layer({ login: T.app, deploymentId: "race", reach: { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }, credential: { tag: "Peer" }, host: { tag: "LongLived" } }))))`,
			`const p = G.principal(T.app.roles.member, {})`,
			`const seed = await call(G.write(T.seedOwner, { docId: "doc1", email: "bob" }, p))`,
			`if (seed._tag !== "Success") throw new Error("seed failed: " + JSON.stringify(seed))`,
			`const admin = new pg.Client()`,
			`const probe = new pg.Client()`,
			`await admin.connect()`,
			`await probe.connect()`,
			direction === "approveBlocksRemove"
				? Arr.join(
						[
							`await admin.query("BEGIN")`,
							`await admin.query('LOCK TABLE "${root}"."Approval" IN SHARE MODE')`,
							`const approveP = call(G.write(T.approve, { docId: "doc1", rev: 1, email: "bob" }, p))`,
							`await Effect.runPromise(Effect.raceFirst(awaitFact(Effect.promise(() => probe.query(\`SELECT count(*)::int AS n FROM pg_catalog.pg_locks WHERE database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database()) AND locktype = 'relation' AND relation = '"${root}"."Approval"'::regclass AND NOT granted\`)).pipe(Effect.map((r) => (r.rows[0].n >= 1 ? Option.some(true) : Option.none())))), Effect.promise(() => approveP).pipe(Effect.flatMap(() => Effect.fail(new Error("approve finished before blocking on Approval"))))))`,
							`const removeP = call(G.write(T.removeOwner, { docId: "doc1", email: "bob" }, p))`,
							`const removeOutcome = await Effect.runPromise(Effect.raceFirst(awaitFact(Effect.promise(() => probe.query(\`SELECT count(*)::int AS n FROM pg_catalog.pg_locks WHERE database = (SELECT oid FROM pg_catalog.pg_database WHERE datname = pg_catalog.current_database()) AND locktype = 'advisory' AND NOT granted\`)).pipe(Effect.map((r) => (r.rows[0].n >= 1 ? Option.some("blockedOnAdvisory") : Option.none())))), Effect.promise(() => removeP).pipe(Effect.map(() => "completedWhileApproveInFlight"))))`,
							`await admin.query("COMMIT")`,
							`const approveRes = await approveP`,
							`const removeRes = await removeP`,
							`await admin.end()`,
							`await probe.end()`,
							`console.log(JSON.stringify({ direction: "approveBlocksRemove", removeOutcome, approveTag: approveRes._tag === "Success" ? approveRes.success.tag : approveRes._tag, removeTag: removeRes._tag }))`
						],
						"\n"
					)
				: Arr.join(
						[
							`const removeRes = await call(G.write(T.removeOwner, { docId: "doc1", email: "bob" }, p))`,
							`const approveRes = await call(G.write(T.approve, { docId: "doc1", rev: 1, email: "bob" }, p))`,
							`await admin.end()`,
							`await probe.end()`,
							`console.log(JSON.stringify({ direction: "removeInvalidatesApprove", approveTag: approveRes._tag === "Success" ? approveRes.success.tag : approveRes._tag, removeTag: removeRes._tag }))`
						],
						"\n"
					)
		],
		"\n"
	)

const fieldOf = (value: Json, key: string): Option.Option<Json> =>
	isObject(value) ? Option.fromNullishOr(value.members.get(key)) : Option.none()

const runRace = (
	checkoutRoot: string,
	member: PgMember,
	database: string,
	direction: RaceDirection
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-outcome-race-" })
			yield* fs.writeFileString(`${dir}/race.schema.ts`, schemaSource)
			yield* fs.writeFileString(
				`${dir}/grizzle.config.ts`,
				`import type * as gConfig from "@bjornpagen/grizzle"\nexport default { modules: ["race.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config\n`
			)
			yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
			const drafted = yield* run(["migrate", "new", "grizzle.config.ts", "init"])
			assert.equal(drafted.status, 0, `migrate new: ${Arr.join(drafted.lines, "; ")}`)
			const generated = yield* run(["generate", "grizzle.config.ts"])
			assert.equal(generated.status, 0, `generate: ${Arr.join(generated.lines, "; ")}`)
			const applied = yield* run(["migrate", "grizzle.config.ts", "--lock-wait", "2"])
			assert.equal(applied.status, 0, `migrate: ${Arr.join(applied.lines, "; ")}`)

			const answered = yield* node(dir, agentProgram(direction), [], member, database, asSuperuser)
			assert.equal(answered.status, 0, `agent: ${Arr.join(answered.lines, "; ")}`)
			const raw = Arr.last(answered.lines).pipe(Option.getOrElse(() => ""))
			const parsed = readJson(raw)
			if (parsed.tag !== "Read") {
				assert.fail(`unreadable race json: ${raw}`)
			}
			const approvals = yield* rows(member, database, `SELECT count(*) FROM "${root}"."Approval"`)
			if (direction === "approveBlocksRemove") {
				assert.deepEqual(
					fieldOf(parsed.value, "removeOutcome"),
					Option.some("blockedOnAdvisory"),
					"removeOwner must block on approve's advisory lock while approve is mid-flight"
				)
				assert.deepEqual(
					fieldOf(parsed.value, "approveTag"),
					Option.some("committed"),
					"approve serializes before removeOwner and commits"
				)
				assert.deepEqual(approvals, ["1"], "one approval committed before removal")
			} else {
				assert.deepEqual(
					fieldOf(parsed.value, "approveTag"),
					Option.some("notOwner"),
					"approve after removeOwner refuses with notOwner"
				)
				assert.deepEqual(approvals, ["0"], "no approval written after owner removal")
			}
		})
	)

/** Pre-state arm locks prevent commit after concurrent invalidation under READ COMMITTED. */
export const preStateArmLockPreventsCommitAfterConcurrentInvalidation = property.exhaust(
	finite((source) =>
		source.draw(element(["approveBlocksRemove", "removeInvalidatesApprove"] as const))
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			(direction) =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* runRace(checkoutRoot, clone.member, clone.name, direction).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Linearizability of approve (pre-state refuseUnless on Owner) vs removeOwner under READ COMMITTED with pg_locks fact barriers"
		},
		box: "2 lock-barrier interleavings (approveBlocksRemove, removeInvalidatesApprove)",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					"\t\t\te.sqlstate === SqlStateCode.OutcomeArmRefused\n\t\t\t\t? failure.code.tag === SqlStateCode.OutcomeArmRefused && e.arm === target.constraint",
				replacement: "\t\t\te.sqlstate === SqlStateCode.OutcomeArmRefused\n\t\t\t\t? false",
				why: 'Ignoring GZ006 in expectedOf fails removeInvalidatesApprove with UnclaimedViolation instead of answering { tag: "notOwner" }.'
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					'form: { kind: "refused", polarity: "absent", status: refusalStatusWord(status) },',
				replacement:
					'form: { kind: "refused", polarity: "present", status: refusalStatusWord(status) },',
				why: "Inverting refuseUnless polarity refuses when the owner is present and commits after the owner is removed."
			}
		]
	}
)
