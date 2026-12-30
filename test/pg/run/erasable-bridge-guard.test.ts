/**
 * Live PostgreSQL 19 end-to-end property verification of `g.erasableLink` (secondary-key bridge admission for
 * `g.scopeThrough` mapping relations) and `g.eraseGuard` (declarative pre-delete refusal guards):
 *
 * Compiles a multi-layer TypeScript schema (`Identity` + `App`) using `g.erasable`, `g.scopeThrough`,
 * `g.erasableLink`, and two `g.eraseGuard`s (a `g.select`-filtered mutable base guard `studentExemptionActive` and a
 * derived antijoin guard `proctoringEvidenceHold` over `ProctoringEvidenceHold ▷ RevokedEvidenceHold`), installs it
 * on stock PostgreSQL 19 with `planAdvice: "on"`, and searches over randomly generated multi-student populations:
 *
 * 1. Erasing an unguarded student (with 0, 1, or multiple `ClerkAccount` bridge rows and `Submission` rows) commits
 *    cleanly, deletes every row of that student across BOTH `StudentUnit` tables AND `ClerkAccount` (0 residual PII,
 *    0 FK violations), drops `myProfile` (`g.scopeThrough`) to 0 rows for every unlinked Clerk account, leaves every
 *    bystander student completely untouched, and is idempotent on a second erase call.
 * 2. Erasing a student with an active `StudentExemption` (`active = true`) or an active `ProctoringEvidenceHold`
 *    (unrevoked row in `ActiveEvidenceHold`) fails with a typed `Refused` error naming the exact blocking constraint
 *    (`"constraint BridgeApp.studentExemptionActive"` or `"constraint BridgeApp.proctoringEvidenceHold"`) and
 *    confirmed violating key `{ studentId }`, rolling back cleanly and leaving 100% of rows across every table
 *    byte-identical.
 * 3. Revoking the blocking guard(s) (setting/deleting `StudentExemption` and/or inserting `RevokedEvidenceHold`) then
 *    allows `eraseStudentUnit(studentId)` to succeed, erasing 100% of that student's rows across all tables.
 *
 * Oracle: pure relational model of every table's rows, blocking predicate semantics, and `g.scopeThrough` visibility.
 */

import {
	isArray,
	isObject,
	type Json,
	jsonNumber,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { aimed, array, boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option } from "effect"
import * as Pg from "pg"
import { asSuperuser, grizzle, node } from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the erasable bridge and guard PG19 property test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The CPU budget for compiling and installing the bridge-and-guard schema once per worker.
 *
 * @limitKind provisional
 * @owner the erasable bridge and guard PG19 property test (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one compile + migrate install of BridgeApp per test worker
 * @guards a stalled compile or migrate holds a worker without bound
 */
const workerInstallBudgetMillis = 60_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "erasable-bridge-guard",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const schemaSource = `import * as g from "@bjornpagen/grizzle/schema"

const StudentId = g.refinement("StudentId", g.str.bytes(64))
const ClerkId = g.refinement("ClerkId", g.str.bytes(64))

export const StudentUnit = g.lockGroup(
	"StudentUnit",
	{ studentId: StudentId },
	g.anyFirstInsert,
	g.keyed,
	g.erasable("StudentId", "ferpaEraser")
)
const ClerkIdentity = g.lockGroup(
	"ClerkIdentity",
	{ clerkId: ClerkId },
	g.anyFirstInsert,
	g.keyed,
	g.kept
)
const StudentSession = g.claims("StudentSession", { sub: ClerkId }, g.fromToken)

const Student = g.mutable(
	StudentUnit,
	"Student",
	{ studentId: StudentId, name: g.str.bytes(64) },
	(s) => [s.studentId]
)

export const BridgeIdentity = g.schema(
	"BridgeIdentity",
	[Student],
	[StudentUnit, ClerkIdentity, StudentSession]
)

const Submission = g.mutable(
	StudentUnit,
	"Submission",
	{ studentId: StudentId, subId: g.str.bytes(64), score: g.int4 },
	(s) => [s.studentId, s.subId]
)
const ClerkAccount = g.mutable(
	ClerkIdentity,
	"ClerkAccount",
	{ clerkId: ClerkId, studentId: StudentId },
	(a) => [a.clerkId]
)
const StudentExemption = g.mutable(
	StudentUnit,
	"StudentExemption",
	{ studentId: StudentId, exemptionId: g.str.bytes(64), active: g.bool },
	(e) => [e.studentId, e.exemptionId]
)
const ProctoringEvidenceHold = g.relationUnder(
	StudentUnit,
	"ProctoringEvidenceHold",
	{ studentId: StudentId, holdId: g.str.bytes(64) },
	(h) => [h.studentId, h.holdId]
)
const RevokedEvidenceHold = g.relationUnder(
	StudentUnit,
	"RevokedEvidenceHold",
	{ studentId: StudentId, holdId: g.str.bytes(64) },
	(h) => [h.studentId, h.holdId]
)
const ActiveEvidenceHold = g.derivedRelation("ActiveEvidenceHold", (r) => {
	const { h } = r.vars({ h: ProctoringEvidenceHold })
	return r
		.atom(ProctoringEvidenceHold, { studentId: h.studentId, holdId: h.holdId })
		.select(r.antijoin(RevokedEvidenceHold, { studentId: h.studentId, holdId: h.holdId }))
		.project({ studentId: h.studentId, holdId: h.holdId })
})

const submissionStudent = g.inclusion(
	"submissionStudent",
	g.hidden,
	g.on(Submission, (s) => [s.studentId]),
	g.on(Student, (s) => [s.studentId])
)
const clerkAccountStudent = g.inclusion(
	"clerkAccountStudent",
	g.hidden,
	g.on(ClerkAccount, (a) => [a.studentId]),
	g.on(Student, (s) => [s.studentId])
)
const clerkAccountLink = g.erasableLink(
	"clerkAccountLink",
	StudentUnit,
	ClerkAccount,
	(a) => [a.studentId]
)
const studentExemptionActive = g.eraseGuard(
	"studentExemptionActive",
	g.disclosed,
	StudentUnit,
	g.on(
		g.select(StudentExemption, (e) => g.eq(e.active, g.bool.of(true))),
		(e) => [e.studentId]
	)
)
const proctoringEvidenceHold = g.eraseGuard(
	"proctoringEvidenceHold",
	g.disclosed,
	StudentUnit,
	g.on(ActiveEvidenceHold, (h) => [h.studentId])
)

export const BridgeApp = g.layer(
	"BridgeApp",
	[BridgeIdentity],
	[Submission, ClerkAccount, StudentExemption, ProctoringEvidenceHold, RevokedEvidenceHold, ActiveEvidenceHold],
	[submissionStudent, clerkAccountStudent, clerkAccountLink, studentExemptionActive, proctoringEvidenceHold]
)

export const upsertStudent = g.updateProgram(
	"upsertStudent",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ studentId: StudentId, name: g.str.bytes(64) })
		.changes((u, p) => [
			u.put(Student, (r) => r.project({ studentId: p.studentId, name: p.name }))
		]),
	[],
	[],
	() => []
)

export const upsertSubmission = g.updateProgram(
	"upsertSubmission",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ studentId: StudentId, subId: g.str.bytes(64), score: g.int4 })
		.changes((u, p) => [
			u.put(Submission, (r) =>
				r.project({ studentId: p.studentId, subId: p.subId, score: p.score })
			)
		]),
	[],
	[],
	() => []
)

export const upsertClerkAccount = g.updateProgram(
	"upsertClerkAccount",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ clerkId: ClerkId, studentId: StudentId })
		.changes((u, p) => [
			u.put(ClerkAccount, (r) => r.project({ clerkId: p.clerkId, studentId: p.studentId }))
		]),
	[],
	[],
	() => []
)

export const upsertExemption = g.updateProgram(
	"upsertExemption",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ studentId: StudentId, exemptionId: g.str.bytes(64), active: g.bool })
		.changes((u, p) => [
			u.put(StudentExemption, (r) =>
				r.project({ studentId: p.studentId, exemptionId: p.exemptionId, active: p.active })
			)
		]),
	[],
	[],
	() => []
)

export const deleteExemption = g.updateProgram(
	"deleteExemption",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ studentId: StudentId, exemptionId: g.str.bytes(64) })
		.changes((u, p) => [
			u.delete(StudentExemption, (r) =>
				r.project({ studentId: p.studentId, exemptionId: p.exemptionId })
			)
		]),
	[],
	[],
	() => []
)

export const placeHold = g.updateProgram(
	"placeHold",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ studentId: StudentId, holdId: g.str.bytes(64) })
		.changes((u, p) => [
			u.insert(ProctoringEvidenceHold, (r) =>
				r.project({ studentId: p.studentId, holdId: p.holdId })
			)
		]),
	[],
	[],
	() => []
)

export const revokeHold = g.updateProgram(
	"revokeHold",
	BridgeApp,
	g.call,
	g
		.transition(BridgeApp)
		.params({ studentId: StudentId, holdId: g.str.bytes(64) })
		.changes((u, p) => [
			u.insert(RevokedEvidenceHold, (r) =>
				r.project({ studentId: p.studentId, holdId: p.holdId })
			)
		]),
	[],
	[],
	() => []
)

export const myProfile = g
	.query("myProfile", BridgeApp)
	.rule((r) => {
		const { a, s } = r.vars({ a: ClerkAccount, s: Student })
		return r
			.atom(ClerkAccount, { clerkId: StudentSession.claim.sub, studentId: a.studentId })
			.atom(Student, { studentId: a.studentId, name: s.name })
			.project({ studentId: a.studentId, name: s.name })
	})

export const admin = g.principal(
	"admin",
	BridgeApp,
	[],
	[],
	[
		upsertStudent,
		upsertSubmission,
		upsertClerkAccount,
		upsertExemption,
		deleteExemption,
		placeHold,
		revokeHold
	],
	[],
	[],
	[
		g.policy(Student, g.allTuples),
		g.policy(Submission, g.allTuples),
		g.policy(ClerkAccount, g.allTuples),
		g.policy(StudentExemption, g.allTuples),
		g.policy(ProctoringEvidenceHold, g.allTuples),
		g.policy(RevokedEvidenceHold, g.allTuples)
	],
	[],
	[]
)

export const student = g.principal(
	"student",
	BridgeApp,
	[StudentSession],
	[myProfile],
	[],
	[],
	[ClerkAccount],
	[],
	[
		g.scopeThrough(StudentId, StudentSession, "sub", ClerkAccount, (a) => [
			a.clerkId,
			a.studentId
		])
	],
	[]
)

export const ferpaEraser = g.principal(
	"ferpaEraser",
	BridgeApp,
	[],
	[],
	[],
	[],
	[],
	[],
	[],
	[]
)

export const appLogin = g.loginRole(
	"appLogin",
	BridgeApp,
	[admin, student, ferpaEraser],
	16,
	15_000
)
`

const runnerProgram = (checkoutRoot: string) =>
	Arr.join(
		[
			`import { Duration, Effect, Layer } from "effect"`,
			`import pg from "pg"`,
			`import * as R from "${checkoutRoot}/packages/run/src/index.ts"`,
			`import * as M from "./bridge.schema.g.js"`,
			`const spec = JSON.parse(process.argv[1])`,
			`const reach = { tag: "Socket", directory: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE }`,
			`const layer = R.NodeDb.layer({ login: M.appLogin, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "erasable-bridge-guard" })`,
			`const adminWho = R.principal(M.appLogin.roles.admin, {})`,
			`const eraserWho = R.principal(M.appLogin.roles.ferpaEraser, {})`,
			`const runEff = (op) => Effect.runPromise(Effect.result(op).pipe(R.Deadline.within(Duration.seconds(15)), Effect.provide(layer)))`,
			`const must = async (op, label) => { const r = await runEff(op); if (r._tag !== "Success") throw new Error(label + ": " + String(r.failure?._tag ?? r._tag) + " " + String(r.failure?.message ?? "")); return r.success }`,
			`const admin = new pg.Client()`,
			`await admin.connect()`,
			`const snapshotAll = async () => ({`,
			`  students: (await admin.query('SELECT "studentId", "name" FROM "BridgeIdentity"."Student" ORDER BY "studentId"')).rows,`,
			`  submissions: (await admin.query('SELECT "studentId", "subId", "score"::int AS score FROM "BridgeApp"."Submission" ORDER BY "studentId", "subId"')).rows,`,
			`  clerks: (await admin.query('SELECT "clerkId", "studentId" FROM "BridgeApp"."ClerkAccount" ORDER BY "clerkId"')).rows,`,
			`  exemptions: (await admin.query('SELECT "studentId", "exemptionId", "active" FROM "BridgeApp"."StudentExemption" ORDER BY "studentId", "exemptionId"')).rows,`,
			`  holds: (await admin.query('SELECT "studentId", "holdId" FROM "BridgeApp"."ProctoringEvidenceHold" ORDER BY "studentId", "holdId"')).rows,`,
			`  revoked: (await admin.query('SELECT "studentId", "holdId" FROM "BridgeApp"."RevokedEvidenceHold" ORDER BY "studentId", "holdId"')).rows`,
			`})`,
			`for (const st of spec.students) {`,
			`  await must(R.write(M.upsertStudent, { studentId: st.studentId, name: st.name }, adminWho), "upsertStudent")`,
			`  for (const ck of st.clerkIds) await must(R.write(M.upsertClerkAccount, { clerkId: ck, studentId: st.studentId }, adminWho), "upsertClerkAccount")`,
			`  for (const sub of st.submissions) await must(R.write(M.upsertSubmission, { studentId: st.studentId, subId: sub.subId, score: sub.score }, adminWho), "upsertSubmission")`,
			`  for (const ex of st.exemptions) await must(R.write(M.upsertExemption, { studentId: st.studentId, exemptionId: ex.exemptionId, active: ex.active }, adminWho), "upsertExemption")`,
			`  for (const h of st.holds) {`,
			`    await must(R.write(M.placeHold, { studentId: st.studentId, holdId: h.holdId }, adminWho), "placeHold")`,
			`    if (h.initiallyRevoked) await must(R.write(M.revokeHold, { studentId: st.studentId, holdId: h.holdId }, adminWho), "revokeHold")`,
			`  }`,
			`}`,
			`const target = spec.students[0]`,
			`const bystander = spec.students.length > 1 ? spec.students[1] : null`,
			`const beforeTargetProfile = target.clerkIds.length > 0 ? await must(R.read(M.myProfile, {}, R.principal(M.appLogin.roles.student, { StudentSession__sub: target.clerkIds[0] })), "beforeProfile") : []`,
			`const beforeSnap = await snapshotAll()`,
			`const firstTry = await runEff(R.write(M.eraseStudentUnit, { studentId: target.studentId }, eraserWho))`,
			`const firstOutcome = firstTry._tag === "Success" ? { tag: "Success" } : firstTry.failure._tag === "Refused" ? { tag: "Refused", constraint: firstTry.failure.constraint, violating: firstTry.failure.violating.tag === "Confirmed" ? firstTry.failure.violating.rows.map((r) => r.key.studentId) : [] } : { tag: "Other", err: String(firstTry.failure._tag) }`,
			`const afterFirstSnap = await snapshotAll()`,
			`let secondOutcome = null`,
			`let afterRevokeSnap = null`,
			`if (firstOutcome.tag === "Refused") {`,
			`  for (const ex of target.exemptions) {`,
			`    if (ex.active) {`,
			`      if (spec.deactivateExemption) await must(R.write(M.upsertExemption, { studentId: target.studentId, exemptionId: ex.exemptionId, active: false }, adminWho), "deactivateExemption")`,
			`      else await must(R.write(M.deleteExemption, { studentId: target.studentId, exemptionId: ex.exemptionId }, adminWho), "deleteExemption")`,
			`    }`,
			`  }`,
			`  for (const h of target.holds) {`,
			`    if (!h.initiallyRevoked) await must(R.write(M.revokeHold, { studentId: target.studentId, holdId: h.holdId }, adminWho), "revokeHoldAfter")`,
			`  }`,
			`  const secondTry = await runEff(R.write(M.eraseStudentUnit, { studentId: target.studentId }, eraserWho))`,
			`  secondOutcome = secondTry._tag === "Success" ? { tag: "Success" } : { tag: "Failed", err: String(secondTry.failure._tag) }`,
			`  afterRevokeSnap = await snapshotAll()`,
			`}`,
			`const repeatTry = await runEff(R.write(M.eraseStudentUnit, { studentId: target.studentId }, eraserWho))`,
			`const repeatOutcome = repeatTry._tag === "Success" ? { tag: "Success" } : { tag: "Failed", err: String(repeatTry.failure._tag) }`,
			`const finalSnap = await snapshotAll()`,
			`const afterTargetProfiles = []`,
			`for (const ck of target.clerkIds) {`,
			`  const rows = await must(R.read(M.myProfile, {}, R.principal(M.appLogin.roles.student, { StudentSession__sub: ck })), "afterProfile")`,
			`  afterTargetProfiles.push(rows.length)`,
			`}`,
			`const afterBystanderProfile = bystander !== null && bystander.clerkIds.length > 0 ? await must(R.read(M.myProfile, {}, R.principal(M.appLogin.roles.student, { StudentSession__sub: bystander.clerkIds[0] })), "bystanderProfile") : []`,
			`await admin.end()`,
			`console.log(JSON.stringify({ beforeTargetProfileLen: beforeTargetProfile.length, beforeSnap, firstOutcome, afterFirstSnap, secondOutcome, afterRevokeSnap, repeatOutcome, finalSnap, afterTargetProfiles, afterBystanderProfileLen: afterBystanderProfile.length }))`
		],
		"\n"
	)

interface SubmissionSpec {
	readonly subId: string
	readonly score: number
}

interface ExemptionSpec {
	readonly exemptionId: string
	readonly active: boolean
}

interface HoldSpec {
	readonly holdId: string
	readonly initiallyRevoked: boolean
}

interface StudentSpec {
	readonly studentId: string
	readonly name: string
	readonly clerkIds: ReadonlyArray<string>
	readonly submissions: ReadonlyArray<SubmissionSpec>
	readonly exemptions: ReadonlyArray<ExemptionSpec>
	readonly holds: ReadonlyArray<HoldSpec>
}

interface EraseScenario {
	readonly students: readonly [StudentSpec, ...ReadonlyArray<StudentSpec>]
	readonly deactivateExemption: boolean
}

type EraseSituation =
	| "unguarded student with zero bridge rows"
	| "unguarded student with one bridge row"
	| "unguarded student with multiple bridge rows"
	| "blocked by active exemption then unblocked by deactivating"
	| "blocked by active exemption then unblocked by deleting"
	| "blocked by active evidence hold then unblocked by revoking"
	| "blocked by both guards then unblocked after clearing both"
	| "inactive exemption and already-revoked hold allow immediate erase"
	| "bystander student preserved across target erase"

const drawStudent =
	(
		idx: number,
		clerkCountGen: Gen<number>,
		exemptionGen: Gen<ReadonlyArray<ExemptionSpec>>,
		holdGen: Gen<ReadonlyArray<HoldSpec>>
	): Gen<StudentSpec> =>
	(source) => {
		const clerkCount = source.draw(clerkCountGen)
		const subCount = source.draw(int(0, 3))
		return {
			studentId: `stu_${idx}`,
			name: `Student ${idx}`,
			clerkIds: Array.from({ length: clerkCount }, (_, k) => `clerk_${idx}_${k}`),
			submissions: Array.from({ length: subCount }, (_, k) => ({
				subId: `sub_${idx}_${k}`,
				score: source.draw(int(0, 100))
			})),
			exemptions: source.draw(exemptionGen),
			holds: source.draw(holdGen)
		}
	}

const randomExemptions =
	(idx: number): Gen<ReadonlyArray<ExemptionSpec>> =>
	(source) => {
		const flags = source.draw(array(boolean, { min: 0, max: 2 }))
		return Arr.map(flags, (active, k) => ({ exemptionId: `ex_${idx}_${k}`, active }))
	}

const randomHolds =
	(idx: number): Gen<ReadonlyArray<HoldSpec>> =>
	(source) => {
		const flags = source.draw(array(boolean, { min: 0, max: 2 }))
		return Arr.map(flags, (initiallyRevoked, k) => ({
			holdId: `hold_${idx}_${k}`,
			initiallyRevoked
		}))
	}

const scenarioWith =
	(
		clerkCountGen: Gen<number>,
		targetExemptions: Gen<ReadonlyArray<ExemptionSpec>>,
		targetHolds: Gen<ReadonlyArray<HoldSpec>>,
		bystanderCountGen: Gen<number>,
		deactivateGen: Gen<boolean>
	): Gen<EraseScenario> =>
	(source) => {
		const target = source.draw(drawStudent(0, clerkCountGen, targetExemptions, targetHolds))
		const extraCount = source.draw(bystanderCountGen)
		const bystanders = Array.from({ length: extraCount }, (_, i) =>
			source.draw(drawStudent(i + 1, int(0, 2), randomExemptions(i + 1), randomHolds(i + 1)))
		)
		return {
			students: [target, ...bystanders],
			deactivateExemption: source.draw(deactivateGen)
		}
	}

const scenarioGen: Gen<EraseScenario> = scenarioWith(
	int(0, 3),
	randomExemptions(0),
	randomHolds(0),
	int(0, 2),
	boolean
)

const fixed =
	<A>(value: A): Gen<A> =>
	() =>
		value

const aimedScenarios = aimed<EraseScenario, EraseSituation>(scenarioGen, {
	"unguarded student with zero bridge rows": scenarioWith(
		int(0, 0),
		fixed<ReadonlyArray<ExemptionSpec>>([]),
		fixed<ReadonlyArray<HoldSpec>>([]),
		int(0, 1),
		boolean
	),
	"unguarded student with one bridge row": scenarioWith(
		int(1, 1),
		fixed<ReadonlyArray<ExemptionSpec>>([]),
		fixed<ReadonlyArray<HoldSpec>>([]),
		int(1, 1),
		boolean
	),
	"unguarded student with multiple bridge rows": scenarioWith(
		int(2, 3),
		fixed<ReadonlyArray<ExemptionSpec>>([]),
		fixed<ReadonlyArray<HoldSpec>>([]),
		int(1, 1),
		boolean
	),
	"blocked by active exemption then unblocked by deactivating": scenarioWith(
		int(1, 2),
		fixed<ReadonlyArray<ExemptionSpec>>([{ exemptionId: "ex_0_0", active: true }]),
		fixed<ReadonlyArray<HoldSpec>>([]),
		int(1, 1),
		fixed(true)
	),
	"blocked by active exemption then unblocked by deleting": scenarioWith(
		int(1, 2),
		fixed<ReadonlyArray<ExemptionSpec>>([{ exemptionId: "ex_0_0", active: true }]),
		fixed<ReadonlyArray<HoldSpec>>([]),
		int(1, 1),
		fixed(false)
	),
	"blocked by active evidence hold then unblocked by revoking": scenarioWith(
		int(1, 2),
		fixed<ReadonlyArray<ExemptionSpec>>([]),
		fixed<ReadonlyArray<HoldSpec>>([{ holdId: "hold_0_0", initiallyRevoked: false }]),
		int(1, 1),
		boolean
	),
	"blocked by both guards then unblocked after clearing both": scenarioWith(
		int(1, 2),
		fixed<ReadonlyArray<ExemptionSpec>>([{ exemptionId: "ex_0_0", active: true }]),
		fixed<ReadonlyArray<HoldSpec>>([{ holdId: "hold_0_0", initiallyRevoked: false }]),
		int(1, 1),
		boolean
	),
	"inactive exemption and already-revoked hold allow immediate erase": scenarioWith(
		int(1, 2),
		fixed<ReadonlyArray<ExemptionSpec>>([{ exemptionId: "ex_0_0", active: false }]),
		fixed<ReadonlyArray<HoldSpec>>([{ holdId: "hold_0_0", initiallyRevoked: true }]),
		int(1, 1),
		boolean
	),
	"bystander student preserved across target erase": scenarioWith(
		int(1, 2),
		fixed<ReadonlyArray<ExemptionSpec>>([]),
		fixed<ReadonlyArray<HoldSpec>>([]),
		int(1, 2),
		boolean
	)
})

interface WorkerProject {
	readonly dir: string
	readonly checkoutRoot: string
	readonly member: TemplateDatabase["member"]
	readonly database: string
}

const resetSql = Arr.join(
	rowsEmptied([
		'"BridgeApp"."ClerkAccount"',
		'"BridgeApp"."Submission"',
		'"BridgeApp"."StudentExemption"',
		'"BridgeApp"."ProctoringEvidenceHold"',
		'"BridgeApp"."RevokedEvidenceHold"',
		'"BridgeIdentity"."Student"',
		'"__grizzle__BridgeApp".plan_verdict',
		'"__grizzle__BridgeApp".binding_lease'
	]),
	";\n"
)

const workerNeedKey = `test/pg/run/erasable-bridge-guard.test.ts#installed ${empty.key}`

const workerProject: DatabaseNeed<WorkerProject> = {
	key: workerNeedKey,
	template: empty,
	budget: workerInstallBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const checkoutRoot = repoRoot
			const fs = yield* FileSystem.FileSystem
			const opened = yield* empty.open
			const clone = yield* opened.clone
			const dir = yield* Effect.orDie(
				fs.makeTempDirectoryScoped({ prefix: "grizzle-erasable-bridge-" })
			)
			yield* Effect.orDie(fs.writeFileString(`${dir}/bridge.schema.ts`, schemaSource))
			yield* Effect.orDie(
				fs.writeFileString(
					`${dir}/grizzle.config.ts`,
					Arr.join(
						[
							`import type * as gConfig from "@bjornpagen/grizzle"`,
							`export default { modules: ["bridge.schema.ts"], planAdvice: "on", installer: "bootstrapSuperuser", retirements: [] } satisfies gConfig.Config`
						],
						"\n"
					)
				)
			)
			yield* Effect.orDie(fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`))
			const run = (argv: ReadonlyArray<string>) =>
				grizzle(checkoutRoot, dir, argv, clone.member, clone.name, asSuperuser)
			const drafted = yield* Effect.orDie(run(["migrate", "new", "grizzle.config.ts", "init"]))
			if (drafted.status !== 0) {
				return yield* NeedFailed.make({
					need: workerNeedKey,
					message: `migrate new failed: ${Arr.join(drafted.lines, "; ")}`
				})
			}
			const generated = yield* Effect.orDie(run(["generate", "grizzle.config.ts"]))
			if (generated.status !== 0) {
				return yield* NeedFailed.make({
					need: workerNeedKey,
					message: `generate failed: ${Arr.join(generated.lines, "; ")}`
				})
			}
			const applied = yield* Effect.orDie(run(["migrate", "grizzle.config.ts", "--lock-wait", "2"]))
			if (applied.status !== 0) {
				return yield* NeedFailed.make({
					need: workerNeedKey,
					message: `migrate failed: ${Arr.join(applied.lines, "; ")}`
				})
			}
			const admin = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => {
						const client = new Pg.Client({
							host: clone.member.socket,
							port: clone.member.port,
							user: bootstrapSuperuser(),
							database: clone.name
						})
						return client.connect().then(() => client)
					},
					catch: (cause) =>
						NeedFailed.make({
							need: workerNeedKey,
							message: `admin connect failed: ${String(cause)}`
						})
				}),
				(client) => Effect.ignore(Effect.promise(() => client.end()))
			)
			const reset = Effect.tryPromise({
				try: () => admin.query(resetSql),
				catch: (cause) =>
					NeedFailed.make({ need: workerNeedKey, message: `reset failed: ${String(cause)}` })
			}).pipe(Effect.asVoid)
			return {
				session: { dir, checkoutRoot, member: clone.member, database: clone.name },
				reset
			}
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

const jsonOf = (text: string, what: string): Json => {
	const read = readJson(text)
	return read.tag === "Read" ? read.value : assert.fail(`${what} is no JSON: ${text}`)
}

const at = (value: Json, ...path: ReadonlyArray<string | number>): Json =>
	Arr.reduce(path, value, (v, key) =>
		typeof key === "number"
			? isArray(v)
				? (v.items[key] ?? false)
				: false
			: isObject(v)
				? (v.members.get(key) ?? false)
				: false
	)

const expectedSnapshot = (students: ReadonlyArray<StudentSpec>): Json =>
	jsonOf(
		JSON.stringify({
			students: Arr.map(students, (s) => ({ studentId: s.studentId, name: s.name })),
			submissions: Arr.flatMap(students, (s) =>
				Arr.map(s.submissions, (sub) => ({
					studentId: s.studentId,
					subId: sub.subId,
					score: sub.score
				}))
			),
			clerks: Arr.flatMap(students, (s) =>
				Arr.map(s.clerkIds, (clerkId) => ({ clerkId, studentId: s.studentId }))
			),
			exemptions: Arr.flatMap(students, (s) =>
				Arr.map(s.exemptions, (ex) => ({
					studentId: s.studentId,
					exemptionId: ex.exemptionId,
					active: ex.active
				}))
			),
			holds: Arr.flatMap(students, (s) =>
				Arr.map(s.holds, (h) => ({ studentId: s.studentId, holdId: h.holdId }))
			),
			revoked: Arr.flatMap(students, (s) =>
				Arr.flatMap(s.holds, (h) =>
					h.initiallyRevoked ? [{ studentId: s.studentId, holdId: h.holdId }] : []
				)
			)
		}),
		"expectedSnapshot"
	)

export const erasableBridgeAndGuardsHoldOnPg19 = property.explore(aimedScenarios, {
	needs: { project: workerProject },
	check:
		({ project }, note: Case<EraseSituation>) =>
		(scenario: EraseScenario) =>
			Effect.gen(function* () {
				const env = yield* project
				const target = scenario.students[0]
				const bystanders = Arr.drop(scenario.students, 1)
				const hasActiveExemption = Arr.some(target.exemptions, (e) => e.active)
				const hasActiveHold = Arr.some(target.holds, (h) => !h.initiallyRevoked)
				const hasInactiveExemption = Arr.some(target.exemptions, (e) => !e.active)
				const hasRevokedHold = Arr.some(target.holds, (h) => h.initiallyRevoked)
				const blocked = hasActiveExemption || hasActiveHold

				if (!blocked && target.clerkIds.length === 0) {
					note.note("unguarded student with zero bridge rows")
				}
				if (!blocked && target.clerkIds.length === 1) {
					note.note("unguarded student with one bridge row")
				}
				if (!blocked && target.clerkIds.length >= 2) {
					note.note("unguarded student with multiple bridge rows")
				}
				if (hasActiveExemption && !hasActiveHold && scenario.deactivateExemption) {
					note.note("blocked by active exemption then unblocked by deactivating")
				}
				if (hasActiveExemption && !hasActiveHold && !scenario.deactivateExemption) {
					note.note("blocked by active exemption then unblocked by deleting")
				}
				if (!hasActiveExemption && hasActiveHold) {
					note.note("blocked by active evidence hold then unblocked by revoking")
				}
				if (hasActiveExemption && hasActiveHold) {
					note.note("blocked by both guards then unblocked after clearing both")
				}
				if (!blocked && hasInactiveExemption && hasRevokedHold) {
					note.note("inactive exemption and already-revoked hold allow immediate erase")
				}
				if (bystanders.length > 0) {
					note.note("bystander student preserved across target erase")
				}

				const answered = yield* node(
					env.dir,
					runnerProgram(env.checkoutRoot),
					[JSON.stringify(scenario)],
					env.member,
					env.database,
					asSuperuser
				)
				assert.equal(answered.status, 0, `runner failed: ${Arr.join(answered.lines, "; ")}`)
				const result = jsonOf(
					Option.getOrElse(Arr.last(answered.lines), () => ""),
					"runner output"
				)

				assert.deepEqual(
					at(result, "beforeTargetProfileLen"),
					jsonNumber(String(target.clerkIds.length > 0 ? 1 : 0)),
					"g.scopeThrough query reads target student before erase"
				)

				const wantBefore = expectedSnapshot(scenario.students)
				const wantAfterErase = expectedSnapshot(bystanders)
				assert.equal(
					writeJson(at(result, "beforeSnap")),
					writeJson(wantBefore),
					"initial database matches scenario"
				)

				if (blocked) {
					assert.equal(
						at(result, "firstOutcome", "tag"),
						"Refused",
						"erase with active guard must refuse"
					)
					const allowedConstraints = [
						...(hasActiveExemption ? ["constraint BridgeApp.studentExemptionActive"] : []),
						...(hasActiveHold ? ["constraint BridgeApp.proctoringEvidenceHold"] : [])
					]
					const gotConstraint = at(result, "firstOutcome", "constraint")
					assert.ok(
						typeof gotConstraint === "string" && Arr.contains(allowedConstraints, gotConstraint),
						`expected refusal in ${JSON.stringify(allowedConstraints)}, got ${writeJson(gotConstraint)}`
					)
					assert.equal(
						writeJson(at(result, "firstOutcome", "violating")),
						writeJson(jsonOf(JSON.stringify([target.studentId]), "violating")),
						"refusal confirms exact blocked studentId"
					)
					assert.equal(
						writeJson(at(result, "afterFirstSnap")),
						writeJson(wantBefore),
						"refused erase leaves 100% of rows across every table untouched"
					)
					assert.equal(
						at(result, "secondOutcome", "tag"),
						"Success",
						"erase succeeds once blocking guard rows are revoked"
					)
					assert.equal(
						writeJson(at(result, "afterRevokeSnap")),
						writeJson(wantAfterErase),
						"post-revocation erase removes all target rows (including ClerkAccount) and preserves bystanders"
					)
				} else {
					assert.equal(at(result, "firstOutcome", "tag"), "Success", "unguarded erase must succeed")
					assert.equal(
						writeJson(at(result, "afterFirstSnap")),
						writeJson(wantAfterErase),
						"unguarded erase deletes StudentUnit tables AND ClerkAccount rows with 0 residual PII and preserves bystanders"
					)
				}

				assert.equal(
					at(result, "repeatOutcome", "tag"),
					"Success",
					"second erase call is idempotent"
				)
				assert.equal(
					writeJson(at(result, "finalSnap")),
					writeJson(wantAfterErase),
					"final database holds only bystander rows"
				)
				assert.equal(
					writeJson(at(result, "afterTargetProfiles")),
					writeJson(jsonOf(JSON.stringify(Arr.map(target.clerkIds, () => 0)), "zeroProfiles")),
					"g.scopeThrough query returns 0 rows for every unlinked Clerk account after erase"
				)
				const firstBystander = Arr.head(bystanders)
				if (Option.isSome(firstBystander) && firstBystander.value.clerkIds.length > 0) {
					assert.deepEqual(
						at(result, "afterBystanderProfileLen"),
						jsonNumber("1"),
						"bystander g.scopeThrough query still reads bystander after target erase"
					)
				}
			}),
	oracle: {
		kind: "specification",
		name: "pure relational model of StudentUnit, ClerkAccount erasable link, eraseGuards, and g.scopeThrough visibility"
	},
	kept: [],
	kills: [
		{
			file: "packages/schema/src/schema.ts",
			original: 'kind: "eraseGuard",',
			replacement: 'kind: "firstWriterWinsKey",',
			why: "Lowering eraseGuard with the wrong rule kind breaks pre-delete guard compilation and refusal enforcement."
		}
	]
})
