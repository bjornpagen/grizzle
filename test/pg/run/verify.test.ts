/**
 * The elected verifier against PostgreSQL 19 with pg_plan_advice (packages/run/src/run.ts verify, over NodeDb): on the
 * fixture's installation (packages/run/test/fixtures/web.install.sql), whose recorded plan-advice mode is set Off while
 * its sessions load pg_plan_advice (mode On), the first call's handshake starts the verifier, which plans each case as
 * its program call is planned (the login's prologue with the case's role and advice, then PREPARE and EXPLAIN EXECUTE)
 * and stores one verdict per case. Four cases of the titles read: its own advice NO_GATHER(g_0), which applies; advice
 * naming an index the relation lacks, which pg_plan_advice reports matched, inapplicable, failed; no advice; and a
 * read of an internal table the author's read role may not read.
 *
 * Oracle: the contract (program.ts PlanVerdict): Matched only for supplied advice pg_plan_advice reports applied,
 * AdviceInapplicable for advice it reports not applied, AdviceUnsupplied for none, PermissionDenied for 42501.
 *
 * Features: advice applied, advice inapplicable, advice unsupplied, permission denied.
 */

import { Deadline, json, kit, NodeDb, principal, read } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Duration, Effect, FileSystem, Layer, Option } from "effect"
import * as Pg from "pg"
import { author, titles, web } from "#run-fixtures/web.schema.g.js"

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

/** The installation's SQL file, beside the generated module it binds. */
const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

/** A connected session of the member's bootstrap superuser over its socket, in `database`. */
const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

/** The fixture's installation, built once per member by the bootstrap superuser over the member's socket. */
const installed = Template.database({
	declaredIn: import.meta,
	name: "web",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql)),
				(client) => Effect.promise(() => client.end())
			)
		})
})

type Situation =
	| "advice applied"
	| "advice inapplicable"
	| "advice unsupplied"
	| "permission denied"

/** The titles read's text and its PREPARE under `name`, as the fixture's own case states it. */
const titlesText =
	'SELECT g_0."title" FROM "qti"."Item" AS g_0 WHERE g_0."standard" = $1::"qti"."StandardId" ORDER BY g_0."id"'

/** The plan the compiler chose for the titles read: Item read by its standard's index, a bitmap scan, sorted by id. */
const titlesPlan = json.object([
	["Node Type", "Sort"],
	[
		"Plans",
		json.list([
			json.object([
				["Node Type", "Bitmap Heap Scan"],
				[
					"Plans",
					json.list([
						json.object([
							["Node Type", "Bitmap Index Scan"],
							["Index Name", "Item_standard"]
						])
					])
				]
			])
		])
	]
])

/** A case of the titles read under `name`, its advice `advice`, as the author's calls run it. */
const titlesCase = (name: string, advice: Parameters<typeof kit.verifyCase>[0]["advice"]) =>
	kit.verifyCase({
		statement: `s_${name}`,
		role: "r_qti_author",
		advice,
		prepare: `PREPARE v_${name}("qti"."StandardId") AS ${titlesText}`,
		explain: `EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v_${name}(E'S.1')`,
		expected: titlesPlan
	})

/** The four cases, by the verdict each must read: the fixture's own titles case (its advice NO_GATHER(g_0)) first. */
const cases = Object.freeze([
	...web.verifier.cases,
	titlesCase("inapplicable", { tag: "Advised", text: 'INDEX_SCAN(g_0 "qti"."no_such_index")' }),
	titlesCase("absent", { tag: "Unadvised" }),
	kit.verifyCase({
		statement: "s_denied",
		role: "r_qti_author",
		advice: { tag: "Advised", text: "NO_GATHER(g_0)" },
		prepare: 'PREPARE v_denied AS SELECT g_0.deployment FROM "__grizzle_qti".binding_lease AS g_0',
		explain: "EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v_denied",
		expected: json.object([["Node Type", "Seq Scan"]])
	})
])

/** The fixture's titles case's statement. */
const applied = "s_h5b2ac4eizfonkkiyhjq7neqedgjt5q4gfeohnhax6mdh4p2ghoa"

/** The login with the four cases for its verifier. */
const login = Object.freeze({ ...web, verifier: Object.freeze({ ...web.verifier, cases }) })

/** A recorded verdict: its statement, tag and notes. */
interface Recorded {
	readonly statement: string
	readonly verdict: string
	readonly notes: ReadonlyArray<string>
}

/** The verifier plans each case as its program call and stores the verdict pg_plan_advice's feedback decides. */
export const theVerifierPlansEachCaseAsItsProgramCallAndStoresTheVerdictPgPlanAdvicesFeedbackDecides =
	property.exhaust(
		finite(() => "one verifier run"),
		{
			needs: { db: Database.fresh(installed) },
			situations: [
				"advice applied",
				"advice inapplicable",
				"advice unsupplied",
				"permission denied"
			] satisfies ReadonlyArray<Reached<Situation>>,
			check:
				({ db }, c: Case<Situation>) =>
				() =>
					Effect.scoped(
						Effect.gen(function* () {
							const clone = yield* db
							const member = clone.member
							const superuser = yield* Effect.acquireRelease(
								Effect.promise(() => superuserClient(member, clone.name)),
								(client) => Effect.promise(() => client.end())
							)
							yield* Effect.promise(() =>
								superuser.query(`UPDATE "__grizzle_qti".installation SET advice_mode = 'Off'`)
							)
							const connection: Pg.ClientConfig = {
								user: "l_qti_web",
								password: "web",
								database: clone.name,
								port: member.port,
								...(member.tls.kind === "tls"
									? { host: "localhost", ssl: { ca: member.tls.ca, servername: "localhost" } }
									: { host: member.socket })
							}
							const services = yield* Layer.build(
								NodeDb.layer({ login, connection, deploymentId: "d_test" })
							)
							yield* Effect.provideContext(
								read(titles, { standard: "S.1" }, principal(author, { sub: "user_1" })).pipe(
									Deadline.within(Duration.seconds(10)),
									Effect.orDie
								),
								services
							)
							const recorded = yield* awaitFact(
								Effect.promise(() =>
									superuser.query<[string, string, ReadonlyArray<string>]>({
										text: `SELECT statement, verdict, notes FROM "__grizzle_qti".plan_verdict WHERE mode = 'On' ORDER BY statement`,
										rowMode: "array"
									})
								).pipe(
									Effect.map((r): Option.Option<ReadonlyArray<Recorded>> =>
										r.rows.length === cases.length
											? Option.some(
													Arr.map(r.rows, ([statement, verdict, notes]) => ({
														statement,
														verdict,
														notes
													}))
												)
											: Option.none()
									)
								)
							)
							const by = new Map(Arr.map(recorded, (r) => [r.statement, r] as const))
							assert.deepEqual(
								by.get(applied),
								{
									statement: applied,
									verdict: "Matched",
									notes: ["NO_GATHER(g_0) /* matched */"]
								},
								"advice pg_plan_advice reports applied, under the compiler's plan, is Matched"
							)
							c.note("advice applied")
							assert.deepEqual(
								by.get("s_inapplicable"),
								{
									statement: "s_inapplicable",
									verdict: "AdviceInapplicable",
									notes: ["INDEX_SCAN(g_0 qti.no_such_index) /* matched, inapplicable, failed */"]
								},
								"advice naming an index the relation lacks is AdviceInapplicable"
							)
							c.note("advice inapplicable")
							assert.deepEqual(
								by.get("s_absent"),
								{ statement: "s_absent", verdict: "AdviceUnsupplied", notes: ["Unadvised"] },
								"no advice is AdviceUnsupplied, never Matched"
							)
							c.note("advice unsupplied")
							assert.equal(
								by.get("s_denied")?.verdict,
								"PermissionDenied",
								"a read the role may not make"
							)
							c.note("permission denied")
						})
					),
			oracle: {
				kind: "specification",
				name: "program.ts PlanVerdict: pg_plan_advice's feedback decides the advice, the role decides the reads"
			},
			box: "the one verifier run over the four cases",
			kept: [],
			kills: [
				{
					file: "packages/run/src/run.ts",
					original: "\t\t\t\tv.role,\n",
					replacement: "\t\t\t\tlogin.name,\n",
					why: "The case planned as the login, not the program call's read role: the lease's settings differ from the call's, and no case reads Matched (the verifier before this lane planned so)."
				},
				{
					file: "packages/run/src/run.ts",
					original: "\t\t\t\tadviceText(v.advice),\n",
					replacement: '\t\t\t\t"",\n',
					why: "The case planned with no advice where its program call sets the statement's: the lease's advice differs from the call's, and no advised case reads Matched (the verifier before this lane planned so)."
				},
				{
					file: "packages/run/src/run.ts",
					original: "\t\tyield* tried(() => c.utility(storeAdviceDetails))\n",
					replacement: "",
					why: "Without always_store_advice_details pg_plan_advice reports no feedback for an EXECUTE, so applied advice reads AdviceUnsupplied and inapplicable advice cannot be told from it."
				}
			]
		}
	)
