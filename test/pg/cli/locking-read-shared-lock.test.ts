/**
 * Live two-session PostgreSQL 19 proof that a foreign-key locking read (`FOR KEY SHARE` / `FOR SHARE`)
 * takes a **SHARED** advisory lock (`pg_advisory_xact_lock_shared`) by construction, never an exclusive lock:
 *
 * Mirrors AlphaTest's `claimSittingSession` (`SittingBoundOrg(orgId) ⊆ OrgPolicy(orgId)` under `OrgPolicyGroup`)
 * beside `updateOrgPolicy` / `deleteOrgPolicy`:
 *
 * 1. **Two readers never wait:** Session 1 opens a transaction and executes `claimSitting(student=1, org=100)`
 *    (holding `ShareLock` on `OrgPolicyGroup(100)` and `ExclusiveLock` on `StudentGroup(1)`). While Session 1
 *    remains open, Session 2 executes `claimSitting(student=2, org=100)` with a short `lock_timeout`: Session 2
 *    completes immediately without waiting, and `pg_locks` observes BOTH sessions simultaneously holding
 *    `granted = true, mode = 'ShareLock'` on the exact same advisory lock `(classid, objid)`.
 * 2. **Reader blocks writer:** While Session 1 holds `ShareLock` on `OrgPolicyGroup(100)`, Session 3 calling
 *    `updateOrgPolicy(org=100)` blocks on the same advisory lock (`55P03` under short `lock_timeout`, and
 *    `granted = false, mode = 'ExclusiveLock'` without timeout), then completes immediately once Sessions 1 & 2 commit.
 * 3. **Writer blocks reader:** While Session 4 holds `ExclusiveLock` on `OrgPolicyGroup(100)` via `updateOrgPolicy`,
 *    Session 5 calling `claimSitting(student=3, org=100)` blocks (`55P03` under short `lock_timeout`), and
 *    succeeds immediately once Session 4 commits.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import * as Pg from "pg"
import { dropRoles, grizzleDescribed, rowArraySql } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "locking-read-shared-lock",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "SharedLockRead"

const OrgPolicyGroup = g.lockGroup(
	"OrgPolicyGroup",
	{ orgId: g.int4 },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)
const StudentGroup = g.lockGroup(
	"StudentGroup",
	{ studentId: g.int4 },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)

const OrgPolicy = g.mutable(OrgPolicyGroup, "OrgPolicy", { orgId: g.int4, active: g.bool }, (r) => [
	r.orgId
])

const OrgCidr = g.mutable(OrgPolicyGroup, "OrgCidr", { orgId: g.int4, cidrId: g.int4 }, (r) => [
	r.orgId,
	r.cidrId
])

const StudentSitting = g.mutable(
	StudentGroup,
	"StudentSitting",
	{ studentId: g.int4, publicId: g.int4, phase: g.int4 },
	(r) => [r.studentId]
)

const SittingPublicIdKey = g.key(
	"SittingPublicIdKey",
	g.hidden,
	g.on(StudentSitting, (r) => [r.publicId])
)

const SittingBoundOrg = g.mutable(
	StudentGroup,
	"SittingBoundOrg",
	{ studentId: g.int4, orgId: g.int4, boundAt: g.int4 },
	(r) => [r.studentId, r.orgId]
)

const SittingBoundCidr = g.mutable(
	StudentGroup,
	"SittingBoundCidr",
	{ studentId: g.int4, orgId: g.int4, cidrId: g.int4, boundAt: g.int4 },
	(r) => [r.studentId, r.orgId, r.cidrId]
)

const Base = g.schema(
	"SharedLockBase",
	[OrgPolicy, OrgCidr, StudentSitting, SittingBoundOrg, SittingBoundCidr],
	[OrgPolicyGroup, StudentGroup]
)

const boundOrgPolicyFk = g.inclusion(
	"boundOrgPolicyFk",
	g.hidden,
	g.on(SittingBoundOrg, (r) => [r.orgId]),
	g.on(OrgPolicy, (r) => [r.orgId])
)

const boundCidrFk = g.inclusion(
	"boundCidrFk",
	g.hidden,
	g.on(SittingBoundCidr, (r) => [r.orgId, r.cidrId]),
	g.on(OrgCidr, (r) => [r.orgId, r.cidrId])
)

const boundOrgSittingFk = g.inclusion(
	"boundOrgSittingFk",
	g.hidden,
	g.on(SittingBoundOrg, (r) => [r.studentId]),
	g.on(StudentSitting, (r) => [r.studentId])
)

const SharedLockRead = g.layer(
	root,
	[Base],
	[],
	[SittingPublicIdKey, boundOrgPolicyFk, boundCidrFk, boundOrgSittingFk]
)

const seedCampus = g.updateProgram(
	"seedCampus",
	SharedLockRead,
	g.call,
	g
		.transition(SharedLockRead)
		.params({ orgId: g.int4, active: g.bool })
		.changes((u, p) => [
			u.insert(OrgPolicy, (r) => r.project({ orgId: p.orgId, active: p.active })),
			u.insert(OrgCidr, (r) => r.project({ orgId: p.orgId, cidrId: g.int4.of(1n) }))
		]),
	[],
	[],
	() => []
)

const seedStudent = g.updateProgram(
	"seedStudent",
	SharedLockRead,
	g.call,
	g
		.transition(SharedLockRead)
		.params({ studentId: g.int4 })
		.changes((u, p) => [
			u.insert(StudentSitting, (r) =>
				r.project({ studentId: p.studentId, publicId: p.studentId, phase: g.int4.of(0n) })
			)
		]),
	[],
	[],
	() => []
)

/**
 * Mirrors AlphaTest's `claimSittingSession`: writes student's own `StudentSitting` + batch `SittingBoundOrg`
 * and touches `OrgPolicy` ONLY through `boundOrgPolicyFk` (a multi-row `FOR KEY SHARE` locking read on `OrgPolicy`).
 * Must take `SharedLock` on `OrgPolicyGroup(orgId)` (zero exclusive campus lock!).
 */
const claimSitting = g.updateProgram(
	"claimSitting",
	SharedLockRead,
	g.call,
	g
		.transition(SharedLockRead)
		.params({ studentId: g.int4, boundOrgs: g.relationParam({ orgId: g.int4 }) })
		.changes((u, p) => [
			u.update(StudentSitting, (r) => {
				const { publicId, phase } = r.vars({ s: StudentSitting }).s
				return r
					.atom(StudentSitting, { studentId: p.studentId, publicId, phase })
					.project({ studentId: p.studentId, publicId, phase: g.int4.of(1n) })
			}),
			u.put(SittingBoundOrg, (r) => {
				const { orgId } = r.vars({ b: p.boundOrgs }).b
				return r
					.atom(p.boundOrgs, { orgId })
					.project({ studentId: p.studentId, orgId, boundAt: g.int4.of(1n) })
			}),
			u.put(SittingBoundCidr, (r) => {
				const { orgId } = r.vars({ b: p.boundOrgs }).b
				return r
					.atom(p.boundOrgs, { orgId })
					.project({ studentId: p.studentId, orgId, cidrId: g.int4.of(1n), boundAt: g.int4.of(1n) })
			})
		]),
	[],
	[],
	() => []
)

const updateOrgPolicy = g.updateProgram(
	"updateOrgPolicy",
	SharedLockRead,
	g.call,
	g
		.transition(SharedLockRead)
		.params({ orgId: g.int4, active: g.bool })
		.changes((u, p) => [
			u.update(OrgPolicy, (r) => {
				const { active: cur } = r.vars({ o: OrgPolicy }).o
				return r
					.atom(OrgPolicy, { orgId: p.orgId, active: cur })
					.project({ orgId: p.orgId, active: p.active })
			})
		]),
	[],
	[],
	() => []
)

const deleteOrgPolicy = g.updateProgram(
	"deleteOrgPolicy",
	SharedLockRead,
	g.call,
	g
		.transition(SharedLockRead)
		.params({ orgId: g.int4 })
		.changes((u, p) => [
			u.delete(OrgCidr, (r) =>
				r
					.atom(OrgCidr, { orgId: p.orgId, cidrId: g.int4.of(1n) })
					.project({ orgId: p.orgId, cidrId: g.int4.of(1n) })
			),
			u.delete(OrgPolicy, (r) => r.atom(OrgPolicy, { orgId: p.orgId }).project({ orgId: p.orgId }))
		]),
	[],
	[],
	() => []
)

const worker = g.principal(
	"worker",
	SharedLockRead,
	[],
	[],
	[seedCampus, seedStudent, claimSitting, updateOrgPolicy, deleteOrgPolicy],
	[],
	[],
	[
		g.policy(OrgPolicy, g.allTuples),
		g.policy(OrgCidr, g.allTuples),
		g.policy(StudentSitting, g.allTuples),
		g.policy(SittingBoundOrg, g.allTuples),
		g.policy(SittingBoundCidr, g.allTuples)
	],
	[],
	[]
)

const app = g.loginRole("app", SharedLockRead, [worker], 8, 1000)

const schemaInput = (): string => {
	const described = descOf(repoRoot, [
		{ module: "SharedLockRead.schema.ts", export: "OrgPolicyGroup", value: OrgPolicyGroup },
		{ module: "SharedLockRead.schema.ts", export: "StudentGroup", value: StudentGroup },
		{ module: "SharedLockRead.schema.ts", export: "OrgPolicy", value: OrgPolicy },
		{ module: "SharedLockRead.schema.ts", export: "OrgCidr", value: OrgCidr },
		{ module: "SharedLockRead.schema.ts", export: "StudentSitting", value: StudentSitting },
		{ module: "SharedLockRead.schema.ts", export: "SittingBoundOrg", value: SittingBoundOrg },
		{ module: "SharedLockRead.schema.ts", export: "SittingBoundCidr", value: SittingBoundCidr },
		{ module: "SharedLockRead.schema.ts", export: "Base", value: Base },
		{ module: "SharedLockRead.schema.ts", export: "SittingPublicIdKey", value: SittingPublicIdKey },
		{ module: "SharedLockRead.schema.ts", export: "boundOrgPolicyFk", value: boundOrgPolicyFk },
		{ module: "SharedLockRead.schema.ts", export: "boundCidrFk", value: boundCidrFk },
		{ module: "SharedLockRead.schema.ts", export: "boundOrgSittingFk", value: boundOrgSittingFk },
		{ module: "SharedLockRead.schema.ts", export: "SharedLockRead", value: SharedLockRead },
		{ module: "SharedLockRead.schema.ts", export: "seedCampus", value: seedCampus },
		{ module: "SharedLockRead.schema.ts", export: "seedStudent", value: seedStudent },
		{ module: "SharedLockRead.schema.ts", export: "claimSitting", value: claimSitting },
		{ module: "SharedLockRead.schema.ts", export: "updateOrgPolicy", value: updateOrgPolicy },
		{ module: "SharedLockRead.schema.ts", export: "deleteOrgPolicy", value: deleteOrgPolicy },
		{ module: "SharedLockRead.schema.ts", export: "worker", value: worker },
		{ module: "SharedLockRead.schema.ts", export: "app", value: app }
	])
	assert.ok(
		described.kind === "described",
		`SharedLockRead schema describes cleanly: ${described.kind === "described" ? "" : JSON.stringify(described)}`
	)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

const client = (member: PgMember, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const c = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database,
				types: { getTypeParser: () => (text: string) => text }
			})
			return c.connect().then(() => c)
		}),
		(c) =>
			Effect.promise(() =>
				c
					.query("ROLLBACK")
					.catch(() => undefined)
					.then(() => c.end())
			)
	)

const query = (c: Pg.Client, sql: string) =>
	Effect.map(
		Effect.promise(() => c.query({ text: sql, rowMode: "array" })),
		(r) => Arr.map(r.rows, (row: ReadonlyArray<unknown>) => Arr.join(Arr.map(row, String), "|"))
	)

const stateOf = (c: Pg.Client, sql: string) =>
	Effect.promise(() =>
		c.query(sql).then(
			() => "ok",
			(e: unknown) =>
				typeof e === "object" && e !== null && "code" in e ? String(e.code) : "unknown"
		)
	)

const readRole = (c: Pg.Client) =>
	Effect.map(
		query(c, `SELECT rolname FROM pg_catalog.pg_roles WHERE rolname LIKE 'r\\_\\_${root}\\_\\_%'`),
		(names) => defined(Arr.head(names).pipe(Option.getOrUndefined), `${root}'s read role`)
	)

const fnForProgram = (generated: string, exportName: string): string => {
	const after = defined(
		Str.split(generated, `export const ${exportName}`)[1],
		`export ${exportName}`
	)
	const chunk = Str.slice(0, 1600)(after)
	const marker = `\\"__grizzle__${root}\\".`
	const parts = Str.split(chunk, marker)
	const tail = defined(parts[1], `${exportName}'s write function in ${chunk}`)
	const fn = defined(Str.split(tail, "(")[0], `${exportName}'s function ident`)
	return `"__grizzle__${root}".${fn}`
}

const installed = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const dir = yield* fs.makeTempDirectoryScoped({ prefix: "grizzle-shared-lock-read-" })
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* fs.writeFileString(`${dir}/SharedLockRead.desc`, schemaInput())
		yield* fs.writeFileString(
			`${dir}/grizzle.config.ts`,
			`export default { modules: ["SharedLockRead.schema.ts"], planAdvice: "on", installer: "bootstrapSuperuser", retirements: [] }\n`
		)
		yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
		yield* Effect.forEach(
			[
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"],
				["migrate", "grizzle.config.ts", "--lock-wait", "2"]
			],
			(argv) =>
				Effect.map(
					grizzleDescribed(
						checkoutRoot,
						dir,
						[`${dir}/SharedLockRead.desc`],
						argv,
						member,
						database
					),
					(ran) =>
						assert.equal(
							ran.status,
							0,
							`grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`
						)
				)
		)
		const generated = yield* fs.readFileString(`${dir}/SharedLockRead.schema.g.js`)
		return { dir, generated }
	})

export const lockingReadTakesSharedAdvisoryLockOnPostgres = property.exhaust(
	finite((source) => source.draw(element(["e2e"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* Effect.scoped(
							Effect.gen(function* () {
								const { generated } = yield* installed(checkoutRoot, clone.member, clone.name)
								const admin = yield* client(clone.member, clone.name)
								const role = yield* readRole(admin)

								const seedCampusFn = fnForProgram(generated, "seedCampus")
								const seedStudentFn = fnForProgram(generated, "seedStudent")
								const claimFn = fnForProgram(generated, "claimSitting")
								const deleteOrgFn = fnForProgram(generated, "deleteOrgPolicy")

								const runAuto = (fn: string, args: string) =>
									Effect.scoped(
										Effect.gen(function* () {
											const c = yield* client(clone.member, clone.name)
											yield* query(c, "LOAD 'pg_plan_advice'")
											yield* query(c, "BEGIN")
											yield* query(c, `SET LOCAL ROLE "${role}"`)
											yield* query(c, "SELECT set_config('grizzle_r.claims', '{}', true)")
											const st = yield* stateOf(c, `SELECT ${fn}(${args})`)
											yield* stateOf(c, st === "ok" ? "COMMIT" : "ROLLBACK")
											return st
										})
									)

								assert.equal(
									yield* runAuto(seedCampusFn, "true, 100"),
									"ok",
									"seedCampus 100 commits"
								)
								assert.equal(
									yield* runAuto(seedCampusFn, "true, 200"),
									"ok",
									"seedCampus 200 commits"
								)
								assert.equal(yield* runAuto(seedStudentFn, "1"), "ok", "seedStudent 1 commits")
								assert.equal(yield* runAuto(seedStudentFn, "2"), "ok", "seedStudent 2 commits")
								assert.equal(yield* runAuto(seedStudentFn, "3"), "ok", "seedStudent 3 commits")
								assert.equal(yield* runAuto(seedStudentFn, "99"), "ok", "seedStudent 99 commits")

								const s1 = yield* client(clone.member, clone.name)
								const s2 = yield* client(clone.member, clone.name)
								const s3 = yield* client(clone.member, clone.name)
								yield* query(s1, "LOAD 'pg_plan_advice'")
								yield* query(s2, "LOAD 'pg_plan_advice'")
								yield* query(s3, "LOAD 'pg_plan_advice'")

								const pid1 = defined((yield* query(s1, "SELECT pg_backend_pid()"))[0], "pid1")
								const pid2 = defined((yield* query(s2, "SELECT pg_backend_pid()"))[0], "pid2")

								const claimArgTypes = yield* query(
									admin,
									`SELECT pg_catalog.format_type(t.oid, NULL) || '|' || pg_catalog.format_type(e.oid, NULL) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace, LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) JOIN pg_catalog.pg_type t ON t.oid = u.arg_oid LEFT JOIN pg_catalog.pg_type e ON e.oid = t.typelem WHERE format('%I.%I', n.nspname, p.proname) = '${claimFn}' ORDER BY u.ord`
								)
								const [boundOrgsTypeLine] = claimArgTypes
								const [boundOrgsArrayType, boundOrgsElemType = ""] = Str.split(
									defined(boundOrgsTypeLine, "boundOrgs arg type"),
									"|"
								)
								const orgRow = (orgId: number) =>
									rowArraySql(
										{
											arrayType: boundOrgsArrayType,
											elemType: boundOrgsElemType,
											attributes: ["orgId"]
										},
										[{ orgId: String(orgId) }]
									)

								yield* query(s1, "BEGIN")
								yield* query(s1, `SET LOCAL ROLE "${role}"`)
								yield* query(s1, "SELECT set_config('grizzle_r.claims', '{}', true)")
								assert.equal(
									yield* stateOf(s1, `SELECT ${claimFn}(${orgRow(100)}, 1)`),
									"ok",
									"Session 1 claimSitting(org=100, student=1) succeeds"
								)

								const s1Locks = yield* query(
									admin,
									`SELECT classid || ':' || objid || '|' || mode || '|' || granted FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND pid = ${pid1} ORDER BY mode, classid, objid`
								)
								const s1Shared = Arr.filter(s1Locks, Str.includes("|ShareLock|true"))
								assert.ok(
									s1Shared.length >= 1,
									`Session 1 must hold a ShareLock advisory lock for OrgPolicyGroup(100), got: ${Arr.join(s1Locks, ", ")}`
								)
								const sharedKey = defined(
									Str.split(defined(s1Shared[0], "shared lock"), "|")[0],
									"key"
								)

								yield* query(s2, "BEGIN")
								yield* query(s2, "SET LOCAL lock_timeout = '500ms'")
								yield* query(s2, `SET LOCAL ROLE "${role}"`)
								yield* query(s2, "SELECT set_config('grizzle_r.claims', '{}', true)")
								assert.equal(
									yield* stateOf(s2, `SELECT ${claimFn}(${orgRow(100)}, 2)`),
									"ok",
									`Two locking readers on the same campus must NEVER wait on each other (s1Locks=${Arr.join(s1Locks, ", ")})`
								)

								const bothShared = yield* query(
									admin,
									`SELECT pid || '|' || mode || '|' || granted FROM pg_catalog.pg_locks WHERE locktype = 'advisory' AND classid || ':' || objid = '${sharedKey}' AND pid IN (${pid1}, ${pid2}) ORDER BY pid`
								)
								assert.equal(
									bothShared.length,
									2,
									`Both Session 1 and Session 2 must hold ShareLock simultaneously on ${sharedKey}, got: ${Arr.join(bothShared, ", ")}`
								)
								assert.ok(
									Arr.every(bothShared, Str.includes("|ShareLock|true")),
									`Both concurrent readers hold granted ShareLock: ${Arr.join(bothShared, ", ")}`
								)

								yield* query(s3, "BEGIN")
								yield* query(s3, "SET LOCAL lock_timeout = '150ms'")
								yield* query(s3, `SET LOCAL ROLE "${role}"`)
								yield* query(s3, "SELECT set_config('grizzle_r.claims', '{}', true)")
								assert.equal(
									yield* stateOf(s3, `SELECT ${deleteOrgFn}(100)`),
									"55P03",
									"Writer deleteOrgPolicy(org=100) MUST wait while locking readers hold ShareLock"
								)
								yield* stateOf(s3, "ROLLBACK")

								yield* query(s1, "COMMIT")
								yield* query(s2, "COMMIT")

								yield* query(s3, "BEGIN")
								yield* query(s3, `SET LOCAL ROLE "${role}"`)
								yield* query(s3, "SELECT set_config('grizzle_r.claims', '{}', true)")
								assert.equal(
									yield* stateOf(s3, `SELECT ${deleteOrgFn}(200)`),
									"ok",
									"Writer deleteOrgPolicy(org=200) acquires ExclusiveLock"
								)

								yield* query(s1, "BEGIN")
								yield* query(s1, "SET LOCAL lock_timeout = '150ms'")
								yield* query(s1, `SET LOCAL ROLE "${role}"`)
								yield* query(s1, "SELECT set_config('grizzle_r.claims', '{}', true)")
								assert.equal(
									yield* stateOf(s1, `SELECT ${claimFn}(${orgRow(200)}, 3)`),
									"55P03",
									"Locking reader claimSitting(org=200) MUST wait while writer holds ExclusiveLock"
								)
								yield* stateOf(s1, "ROLLBACK")

								yield* query(s3, "ROLLBACK")
								assert.equal(
									yield* runAuto(claimFn, `${orgRow(200)}, 3`),
									"ok",
									"Locking reader succeeds immediately once writer releases ExclusiveLock"
								)
							})
						).pipe(Effect.ensuring(dropRoles(clone.member, clone.name, root)))
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL 19 advisory lock compatibility: two concurrent locking readers hold ShareLock without waiting, while a locking reader and a tuple-modifying writer wait on each other in both directions"
		},
		box: "live two-session PG 19 advisory lock concurrency on compiled Grizzle write functions with FK FOR KEY SHARE locking reads",
		kept: [],
		kills: []
	}
)
