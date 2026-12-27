/**
 * A role's admission on PostgreSQL 19, over lower-qti's gated golden (compiler/test/lower/golden/gated: staffItems
 * gated on Staff.role = "admin", adminItems reading a derived relation gated so, addItem a write gated on role in
 * {admin, editor}, myItems open): `R.admittedAll` answers every program the member serves in one round trip, and for
 * each role a caller may hold, a program is Refused there exactly when its own call is refused NotPermitted, so a door
 * listing the admitted programs lists exactly the calls that run.
 *
 * @unit the runtime's admission (packages/run/src/run.ts admittedAll) against its calls' gates (read's gate statement,
 *   write's function)
 * @scope one database of the test cluster, the gated golden's staff login
 */
import {
	admittedAll,
	Deadline,
	NodeDb,
	principal,
	read,
	type Verdict,
	write
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Record as Rec,
	Redacted,
	String as Str
} from "effect"
import * as Pg from "pg"
import {
	addItem,
	adminItems,
	myItems,
	staff,
	staffItems
} from "#lower-golden/gated/web.schema.g.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the gated golden installed and its staff login made callable.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the gated golden
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const ddlFile = new URL("../../../compiler/test/lower/golden/gated/web.ddl.sql", import.meta.url)
	.pathname

/**
 * The golden's DDL with each role created once per cluster (its roles are the cluster's, shared by every database of
 * it), then the installation ready under the staff login's contract, the login signing in by password.
 */
const installSql = (ddl: string): string => {
	const roles = Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) =>
			Str.startsWith("CREATE ROLE ")(line)
				? `DO $$ BEGIN ${line} EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
				: line
		),
		"\n"
	)
	const contract = `decode('${staff.contractId}', 'hex')`
	return `${roles}
INSERT INTO "__grizzle__NGates".installation VALUES (true, 'Off', ROW('ready', '{}', '{}')::"__grizzle__NGates".installation_lifecycle, 2);
INSERT INTO "__grizzle__NGates".contract VALUES (${contract});
INSERT INTO "__grizzle__NGates".accepted_contract VALUES (${contract});
INSERT INTO "__grizzle__NGates".contract_member VALUES (${contract}, '${staff.name}', ${contract});
INSERT INTO "__grizzle__NGates".cache_probe VALUES (true, 0);
ALTER ROLE "${staff.name}" PASSWORD 'staff';
`
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "gated-admitted",
	content: "compiler/test/lower/golden/gated/web.ddl.sql, its staff login's contract accepted",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const ddl = yield* Effect.orDie(fs.readFileString(ddlFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(installSql(ddl))),
				() => Effect.promise(() => client.end())
			)
		})
})

const within = Deadline.within(Duration.seconds(20))

const roles = ["admin", "editor", "viewer"] as const
type StaffRole = (typeof roles)[number]

/** A call's verdict as its own path answers it: Refused where it fails NotPermitted, Admitted where it answers. */
const callVerdict = <A, E extends { readonly _tag: string }, R>(
	call: Effect.Effect<A, E, R>
): Effect.Effect<Verdict, E, R> =>
	call.pipe(
		Effect.as<Verdict>({ tag: "Admitted" }),
		Effect.catchIf(
			(e): e is E => e._tag === "NotPermitted",
			() => Effect.succeed<Verdict>({ tag: "Refused" })
		)
	)

export const eachProgramsAdmissionIsItsCallsGate = property.exhaust(
	finite((source) => source.draw(element(roles))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(role: StaffRole) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const services = yield* Layer.build(
							NodeDb.layer({
								login: staff,
								reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
								credential: {
									tag: "Password",
									secret: () => Effect.succeed(Redacted.make("staff"))
								},
								host: { tag: "LongLived" },
								deploymentId: "d_admitted"
							})
						)
						const who = principal(staff.roles.member, {
							Org__id: "org_1",
							Session__sub: "user_1",
							Staff__role: role
						})
						const scenario = Effect.gen(function* () {
							const listed = yield* admittedAll(who).pipe(within)
							const calls: ReadonlyArray<readonly [string, Verdict]> = [
								["myItems", yield* callVerdict(read(myItems, {}, who).pipe(within))],
								["staffItems", yield* callVerdict(read(staffItems, {}, who).pipe(within))],
								["adminItems", yield* callVerdict(read(adminItems, {}, who).pipe(within))],
								[
									"addItem",
									yield* callVerdict(
										write(addItem, { items: [{ id: `item_${role}`, title: role }] }, who).pipe(
											within
										)
									)
								]
							]
							assert.deepEqual(
								Rec.fromEntries(listed),
								Rec.fromEntries(calls),
								`as ${role}, each program the member serves is admitted exactly where its call runs`
							)
						})
						yield* Effect.provide(scenario, services)
					})
				),
		oracle: {
			kind: "specification",
			name: "R.admittedAll's JSDoc: a program is Refused exactly when its call is refused NotPermitted"
		},
		box: "the member as admin, editor and viewer, over one open read, two gated reads (one inherited) and a gated write",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: "wire.bool(cell) ? admittedVerdict : refusedVerdict",
				replacement: "wire.bool(cell) ? refusedVerdict : admittedVerdict",
				why: "The list states the opposite of the calls: a door would list the programs its caller is refused."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					"const open = Arr.map(admission.open, (name) => [name, admittedVerdict] as const)",
				replacement:
					"const open = Arr.map(admission.open, (name) => [name, refusedVerdict] as const)",
				why: "An open program is listed refused though every caller's call runs."
			}
		]
	}
)
