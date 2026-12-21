/**
 * A unique index's violation is a write's refusal, named, on PostgreSQL 19, over lower-qti's hierarchy golden
 * (compiler/test/lower/golden/hierarchy: Outline, Blueprint's outline tree, whose slots' partial unique index
 * Outline__Outline_tree__key holds no two siblings at one position). The insert skips every conflict and checks each
 * unique index beside the key after it, so a second child at a stored child's position is Refused for
 * "unique constraint Standards.Outline_tree", its violating row the second child's key, never an unclassified fault;
 * the call writes nothing.
 *
 * @unit the runtime's refusal of a write (packages/run/src/run.ts) against the generated module's refusals, which
 *   name every unique index of the relations a write inserts into (Check.Catalogue.uniqueIndexesOf)
 * @scope one database of the test cluster, the hierarchy golden's loader login
 */
import { Deadline, NodeDb, principal, write } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Duration, Effect, FileSystem, Layer, Redacted, String as Str } from "effect"
import * as Pg from "pg"
import { loadOutline, standards_loader_app } from "#lower-golden/hierarchy/standards.schema.g.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the hierarchy golden installed and its loader login made callable.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the hierarchy golden
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const ddlFile = new URL(
	"../../../compiler/test/lower/golden/hierarchy/standards.ddl.sql",
	import.meta.url
).pathname

/** The golden's DDL, each role created once per cluster, the installation ready under the loader login's contract. */
const installSql = (ddl: string): string => {
	const roles = Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) =>
			Str.startsWith("CREATE ROLE ")(line)
				? `DO $$ BEGIN ${line} EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
				: line
		),
		"\n"
	)
	const contract = `decode('${standards_loader_app.contractId}', 'hex')`
	return `${roles}
INSERT INTO "__grizzle__Standards".installation VALUES (true, 'ready', 'Off');
INSERT INTO "__grizzle__Standards".contract VALUES (${contract});
INSERT INTO "__grizzle__Standards".accepted_contract VALUES (${contract});
INSERT INTO "__grizzle__Standards".contract_member VALUES (${contract}, '${standards_loader_app.name}', ${contract});
INSERT INTO "__grizzle__Standards".cache_probe VALUES (true, 0);
ALTER ROLE "${standards_loader_app.name}" PASSWORD 'loader';
`
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "hierarchy-unique-refusal",
	content:
		"compiler/test/lower/golden/hierarchy/standards.ddl.sql, its loader login's contract accepted",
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

const framework = "00000000-0000-4000-8000-000000000001"
const standard = (n: number): string =>
	`00000000-0000-4000-8000-${Str.padStart(12, "0")(String(n))}`

/** An outline row of `framework`: its start, its parent's start, its position, its interval's end and its standard. */
const row = (start: bigint, parent: bigint, at: bigint, end: bigint, std: number) => ({
	at,
	end,
	framework,
	parent,
	release: "v1.17.0" as const,
	standard: standard(std),
	start
})

export const aSiblingAtAStoredSiblingsPositionIsRefusedByItsUniqueIndex = property.exhaust(
	finite(() => "slot twice" as const),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const services = yield* Layer.build(
							NodeDb.layer({
								login: standards_loader_app,
								reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
								credential: {
									tag: "Password",
									secret: () => Effect.succeed(Redacted.make("loader"))
								},
								host: { tag: "LongLived" },
								deploymentId: "d_unique_refusal"
							})
						)
						const who = principal(standards_loader_app.roles.standardsLoader, {})
						const scenario = Effect.gen(function* () {
							yield* write(
								loadOutline,
								{ outlineRows: [row(0n, 0n, 0n, 2n, 1), row(1n, 0n, 0n, 2n, 11)] },
								who
							).pipe(within)
							const e = yield* Effect.flip(
								write(loadOutline, { outlineRows: [row(2n, 0n, 0n, 3n, 12)] }, who).pipe(within)
							)
							assert.equal(e._tag, "Refused", "refused as a refusal of the program, never a fault")
							if (e._tag !== "Refused") {
								return
							}
							assert.equal(
								e.constraint,
								"unique constraint Standards.Outline_tree",
								"by the slots' unique index"
							)
							assert.equal(e.violating.tag, "Confirmed", "its violating rows are confirmed")
							if (e.violating.tag === "Confirmed") {
								assert.deepEqual(
									Arr.map(e.violating.rows, (r) => r.key),
									[{ framework, release: "v1.17.0", start: 2n }],
									"its violating row the second child's key"
								)
							}
						})
						yield* Effect.provide(scenario, services)
					})
				),
		oracle: {
			kind: "specification",
			name: "Lower.Program.refusalsOf: every unique index an insert can meet is a refusal of the write, 23505 under its name"
		},
		box: "the slot-twice write of Blueprint's outline tree",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/hierarchy/standards.schema.g.ts",
				original: 'sqlstate: "23505", constraint: "Outline__Outline_tree__key"',
				replacement: 'sqlstate: "23505", constraint: "Outline__Outline_tree__slots"',
				why: "A unique index the refusal table misnames: its violation reaches the caller as an unclassified fault."
			}
		]
	}
)
