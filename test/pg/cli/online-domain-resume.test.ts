/**
 * Live PostgreSQL 19 end-to-end verification of online enum-domain widening, exact-definition pre-final resume for
 * `CREATE DOMAIN` / `CREATE TYPE`, and the `GZ0934` resumability invariant:
 *
 * - `widened-enum-on-populated-table`: widens an `unorderedEnumeration` domain held by a populated live table alongside
 *   a new `g.sum` domain (`CREATE TYPE` + `CREATE DOMAIN`) and a new `-- grizzle: no-transaction` `CREATE INDEX
 *   CONCURRENTLY`; verifies zero `GZ010` empty-table guard, `grizzle check` green, and `grizzle migrate` validates the
 *   domain (`convalidated = true`) over existing rows without error.
 * - `half-applied-resume-exact-match`: pre-applies every pre-final file (`CREATE DOMAIN`, `CREATE TYPE`,
 *   `ALTER DOMAIN DROP/ADD NOT VALID`, `CREATE INDEX CONCURRENTLY`) with zero ledger rows (reproducing an interrupted
 *   online migration), then runs `grizzle migrate` and verifies exact-definition skip + full completion + all receipts.
 * - `half-applied-definition-mismatch-diverges`: alters an already-present pre-final domain's definition before retry
 *   and verifies `grizzle migrate` fails closed with `GZ0917` (`Diverged`) instead of silently skipping.
 * - `unresumable-folder-refused-by-migrate`: injects an unresumable SQL statement into a pre-final segment and verifies
 *   `grizzle check` stays green (it judges generated files alone) while `grizzle migrate` refuses `GZ0934`
 *   (`OnlineFolderUnresumable`) before it applies anything.
 *
 * Oracle: PostgreSQL 19 catalog (`pg_type`, `pg_constraint.convalidated`, `pg_index.indisvalid`,
 * `__grizzle__DomRes.generation`, `__grizzle__DomRes.migration_history`) and CLI exit codes (`0`, `GZ0917`, `GZ0934`).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, String as Str } from "effect"
import { noTransactionHeader, partitionOnlineFiles } from "#cli/apply.ts"
import { asSuperuser, client, dropRoles, grizzle, rows } from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind provisional
 * @owner the online domain widening and pre-final resume test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build of an empty database on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "online-domain-resume",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "DomRes"
const internals = `"__grizzle__${root}"`

const configText = `import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["dom-res.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
`

const schemaText = (phase: "v1" | "v2" | "v2_filled"): string => {
	const v2 = phase === "v2"
	const hasFilled = phase === "v2" || phase === "v2_filled"
	return `import * as g from "@bjornpagen/grizzle/schema"

export const KindEnum = g.unorderedEnumeration("KindEnum", ${
		v2 ? '["alpha", "beta", "gamma"]' : '["alpha", "beta"]'
	})
export const Session = g.claims("Session", { viewer: g.str.bytes(32) }, g.fromToken)
${
	v2
		? `
export const NoteState = g.unorderedEnumeration("NoteState", ["open", "done"])
export const NotePayloadKind = g.unorderedEnumeration("NotePayloadKind", ["none", "stated"])
export const NotePayload = g.sum(
	"NotePayload",
	NotePayloadKind,
	{
		none: {},
		stated: { seq: g.int8, note: g.str.bytes(64) }
	},
	{
		none: g.noCheck,
		stated: g.noCheck
	}
)
`
		: ""
}
export const Event = g.relation(
	"Event",
	{
		id: g.int8,
		kind: KindEnum.one,
		tag: g.str.bytes(32)
	},
	(r) => [r.id]
)
${
	v2
		? `
export const Note = g.relation(
	"Note",
	{
		id: g.int8,
		state: NoteState.one,
		payload: NotePayload
	},
	(r) => [r.id]
)
`
		: ""
}${
		hasFilled
			? `
export const EventTagMat = g.derivedRelationKeyed(
	"EventTagMat",
	(r) => {
		const { id, tag } = r.vars({ e: Event }).e
		return r.atom(Event, { id, tag }).project({ id, tag })
	},
	(r) => [r.id]
)

export const EventTagMatNonEmpty = g.denialConstraint("EventTagMatNonEmpty", g.hidden, (r) => {
	const { id, tag } = r.vars({ m: EventTagMat }).m
	return r
		.atom(EventTagMat, { id, tag })
		.select(g.eq(tag, g.str.bytes(32).of("")))
		.project({ id })
})
`
			: ""
	}
export const ${root} = g.schema("${root}", [Event${v2 ? ", Note" : ""}${hasFilled ? ", EventTagMat" : ""}], [Session${hasFilled ? ", EventTagMatNonEmpty" : ""}])

export const readEvents = g
	.query("readEvents", ${root})
	.scans(Event)
	.rule((r) => {
		const { id, kind, tag } = r.vars({ e: Event }).e
		return r
			.atom(Event, { id, kind, tag })
			.select(g.ne(tag, Session.claim.viewer))
			.project({ id, kind, tag })
	})
	.orderBy((h) => [g.asc(h.id)])
${
	hasFilled
		? `
export const readEventsByTag = g
	.query("readEventsByTag", ${root})
	.params({ tag: g.str.bytes(32) })
	.rule((r, p) => {
		const { id, kind } = r.vars({ e: Event }).e
		return r.atom(Event, { id, kind, tag: p.tag }).project({ id, kind })
	})
	.orderBy((h) => [g.asc(h.id)])

export const readEventTagMat = g
	.query("readEventTagMat", ${root})
	.params({ tag: g.str.bytes(32) })
	.rule((r, p) => {
		const { id } = r.vars({ m: EventTagMat }).m
		return r.atom(EventTagMat, { id, tag: p.tag }).project({ id })
	})
	.orderBy((h) => [g.asc(h.id)])
`
		: ""
}${
		v2
			? `
export const readNotes = g
	.query("readNotes", ${root})
	.scans(Note)
	.rule((r) => {
		const { id, state, payload } = r.vars({ n: Note }).n
		return r.atom(Note, { id, state, payload }).project({ id, state, payload })
	})
	.orderBy((h) => [g.asc(h.id)])
`
			: ""
	}
export const addEvents = g.updateProgram(
	"addEvents",
	${root},
	g.call,
	g
		.transition(${root})
		.params({ rows: g.tuplesOf(Event) })
		.changes((u, p) => [u.insert(Event, p.rows)]),
	[],
	[],
	() => []
)

export const app = g.principal(
	"app",
	${root},
	[Session],
	[readEvents${hasFilled ? ", readEventsByTag, readEventTagMat" : ""}${v2 ? ", readNotes" : ""}],
	[addEvents],
	[],
	[],
	[g.policy(Event, g.allTuples)${v2 ? ", g.policy(Note, g.allTuples)" : ""}${hasFilled ? ", g.policy(EventTagMat, g.allTuples)" : ""}],
	[],
	[]
)
${
	v2
		? `
export const reader = g.principal(
	"reader",
	${root},
	[Session],
	[readEvents],
	[],
	[],
	[],
	[g.policy(Event, g.allTuples)],
	[],
	[]
)
`
		: ""
}
export const dom_app = g.loginRole("dom_app", ${root}, [app${v2 ? ", reader" : ""}], 4, 10_000)
`
}

const runOk = Effect.fn("runOk")(function* (
	checkoutRoot: string,
	dir: string,
	argv: ReadonlyArray<string>,
	member: PgMember,
	database: string
) {
	const r = yield* grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
	assert.equal(r.status, 0, `${Arr.join(argv, " ")}: ${Arr.join(r.lines, "\n")}`)
	return r
})

const scenarioKinds = [
	"widened-enum-on-populated-table",
	"half-applied-resume-exact-match",
	"half-applied-filled-table-resume",
	"half-applied-definition-mismatch-diverges",
	"unresumable-folder-refused-by-migrate"
] as const

type ScenarioKind = (typeof scenarioKinds)[number]
const scenarioBox = finite<ScenarioKind>((source) => source.draw(element(scenarioKinds)))

export const onlineDomainWideningAndPreFinalResumeOnPg19 = property.exhaust(scenarioBox, {
	needs: { db: Database.fresh(empty), checkout: Checkout.dir },
	situations: [...scenarioKinds] satisfies ReadonlyArray<Reached<ScenarioKind>>,
	check:
		({ db, checkout }, c: Case<ScenarioKind>) =>
		(scenario) =>
			Effect.scoped(
				Effect.gen(function* () {
					c.note(scenario)
					const checkoutRoot = yield* checkout
					const { member, name: database } = yield* db
					const fs = yield* FileSystem.FileSystem
					const dir = yield* fs.makeTempDirectoryScoped({ prefix: `grizzle-dom-res-${scenario}-` })
					yield* Effect.addFinalizer(() => Effect.ignore(dropRoles(member, database, root)))
					yield* fs.symlink(`${checkoutRoot}/node_modules`, `${dir}/node_modules`)
					yield* fs.writeFileString(`${dir}/grizzle.config.ts`, configText)

					const q = (sql: string) => rows(member, database, sql)
					const execSql = (sql: string) =>
						client(member, database).pipe(
							Effect.flatMap((c) => Effect.promise(() => c.query(sql))),
							Effect.asVoid,
							Effect.scoped
						)
					const ok = (argv: ReadonlyArray<string>) =>
						runOk(checkoutRoot, dir, argv, member, database)
					const runRaw = (argv: ReadonlyArray<string>) =>
						grizzle(checkoutRoot, dir, argv, member, database, asSuperuser)
					const genCount = () => q(`SELECT count(*) FROM ${internals}.generation`)

					yield* fs.writeFileString(`${dir}/dom-res.schema.ts`, schemaText("v1"))
					yield* ok(["migrate", "new", "grizzle.config.ts", "v1"])
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])

					yield* q(`INSERT INTO "${root}"."Event" (id, kind, tag) VALUES (1, 0, 'a'), (2, 1, 'b')`)

					yield* fs.writeFileString(
						`${dir}/grizzle.config.ts`,
						`export default {\n\tmodules: ["dom-res.schema.ts"],\n\tplanAdvice: "off",\n\tinstaller: "managedAdministrator",\n\tretirements: [{ root: "${root}", ordinal: 0 }]\n}\n`
					)
					const isFilledPreFinal = scenario === "half-applied-filled-table-resume"
					yield* fs.writeFileString(
						`${dir}/dom-res.schema.ts`,
						schemaText(isFilledPreFinal ? "v2_filled" : "v2")
					)
					yield* ok(["migrate", "new", "grizzle.config.ts", "v2_widen"])
					yield* fs.writeFileString(
						`${dir}/grizzle.config.ts`,
						`export default {\n\tmodules: ["dom-res.schema.ts"],\n\tplanAdvice: "off",\n\tinstaller: "managedAdministrator",\n\tretirements: []\n}\n`
					)
					yield* ok(["generate", "grizzle.config.ts"])
					yield* ok(["check", "grizzle.config.ts"])

					const v2Dir = `${dir}/migrations/${root}/2_v2_widen`
					const names = Arr.sort(
						Arr.filter(yield* fs.readDirectory(v2Dir), Str.endsWith(".sql")),
						Order.String
					)
					const sqlFiles: Array<Readonly<{ readonly file: string; readonly text: string }>> = []
					for (const name of names) {
						sqlFiles.push({ file: name, text: yield* fs.readFileString(`${v2Dir}/${name}`) })
					}
					const allSql = Arr.join(
						Arr.map(sqlFiles, (f) => f.text),
						"\n"
					)
					assert.ok(
						!Str.includes("empty-table reshape refused")(allSql),
						`strictly widening enum domain must not emit GZ010 empty-table guard:\n${allSql}`
					)
					assert.ok(
						Str.includes(noTransactionHeader)(allSql),
						`v2 must include a -- grizzle: no-transaction concurrent index:\n${allSql}`
					)
					if (!isFilledPreFinal) {
						assert.ok(
							Str.includes('CREATE DOMAIN "DomRes"."NotePayload"')(allSql) &&
								Str.includes("CREATE TYPE")(allSql),
							`v2 must include both CREATE DOMAIN and CREATE TYPE in pre-final segment:\n${allSql}`
						)
						assert.ok(
							Str.includes("CREATE OR REPLACE FUNCTION")(allSql) &&
								Str.includes("SECURITY INVOKER")(allSql) &&
								Str.includes("REVOKE ALL ON FUNCTION")(allSql),
							`v2 must include multi-statement SECURITY INVOKER ReplaceFunction:\n${allSql}`
						)
					}
					assert.ok(
						Str.includes('CREATE TABLE "DomRes"."EventTagMat"')(allSql) &&
							Str.includes('INSERT INTO "DomRes"."EventTagMat"')(allSql),
						`v2 must include multi-statement FilledBy CREATE TABLE + INSERT INTO:\n${allSql}`
					)

					if (scenario === "widened-enum-on-populated-table") {
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(yield* genCount(), ["2"], "v2 applied cleanly over populated Event")
						const valid = yield* q(
							`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'KindEnum' AND c.contype = 'c'`
						)
						assert.deepEqual(valid, ["true"], "widened KindEnum constraint is validated")
						yield* q(`INSERT INTO "${root}"."Event" (id, kind, tag) VALUES (3, 2, 'c')`)
						const cnt = yield* q(`SELECT count(*) FROM "${root}"."Event"`)
						assert.deepEqual(cnt, ["3"], "existing rows kept and widened code 2 accepted")
						return
					}

					if (scenario === "unresumable-folder-refused-by-migrate") {
						yield* fs.writeFileString(`${v2Dir}/000.sql`, `SELECT 1 FROM "${root}"."Event";\n`)
						yield* ok(["check", "grizzle.config.ts"])
						const bad = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.ok(
							bad.status === 1 && Arr.some(bad.lines, Str.includes("GZ0934")),
							`grizzle migrate must refuse unresumable pre-final file with GZ0934: ${Arr.join(bad.lines, "\n")}`
						)
						assert.deepEqual(yield* genCount(), ["1"], "the refusal applies nothing of v2")
						return
					}

					const { preSegments } = partitionOnlineFiles(sqlFiles)
					if (isFilledPreFinal) {
						const preSql = Arr.join(
							Arr.flatMap(preSegments, (seg) =>
								seg.kind === "tx" ? Arr.map(seg.files, (f) => f.text) : [seg.file.text]
							),
							"\n"
						)
						assert.ok(
							Str.includes('CREATE TABLE "DomRes"."EventTagMat"')(preSql) &&
								Str.includes('INSERT INTO "DomRes"."EventTagMat"')(preSql),
							`v2_filled must place FilledBy EventTagMat CREATE TABLE + INSERT INTO in preSegments:\n${preSql}`
						)
					}
					let ranNoTx = false
					for (const seg of preSegments) {
						if (seg.kind === "noTx") {
							yield* execSql(Str.slice(noTransactionHeader.length)(seg.file.text))
							ranNoTx = true
							if (!isFilledPreFinal) {
								break
							}
							continue
						}
						for (const f of seg.files) {
							yield* execSql(f.text)
						}
					}
					assert.ok(ranNoTx, "expected at least one no-transaction segment in preSegments")
					assert.deepEqual(yield* genCount(), ["1"], "half-applied state has generation still at 1")

					if (isFilledPreFinal) {
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM "${root}"."EventTagMat"`),
							["2"],
							"pre-applied FilledBy EventTagMat populated both existing Event rows"
						)
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(
							yield* genCount(),
							["2"],
							"resume from half-applied FilledBy pre-final state completes cleanly to generation 2"
						)
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM "${root}"."EventTagMat"`),
							["2"],
							"EventTagMat rows preserved after half-applied PG19 resume"
						)
						const receipts = yield* q(
							`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '2_v2_widen'`
						)
						assert.deepEqual(
							receipts,
							[String(sqlFiles.length)],
							"every SQL file receipt recorded for resumed FilledBy folder"
						)
						return
					}

					if (scenario === "half-applied-resume-exact-match") {
						yield* ok(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
						assert.deepEqual(
							yield* genCount(),
							["2"],
							"resume from half-applied 001..no-tx state completes cleanly to generation 2"
						)
						const receipts = yield* q(
							`SELECT count(*) FROM ${internals}.migration_history WHERE folder = '2_v2_widen'`
						)
						assert.deepEqual(
							receipts,
							[String(sqlFiles.length)],
							"every SQL file receipt recorded for resumed folder"
						)
						const valid = yield* q(
							`SELECT c.convalidated::text FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'KindEnum' AND c.contype = 'c'`
						)
						assert.deepEqual(valid, ["true"], "widened KindEnum constraint validated after resume")
						assert.deepEqual(
							yield* q(`SELECT count(*) FROM "${root}"."EventTagMat"`),
							["2"],
							"EventTagMat rows populated after half-applied PG19 resume"
						)
						return
					}

					const noteStateChecks = yield* q(
						`SELECT c.conname FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_type t ON t.oid = c.contypid JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${root}' AND t.typname = 'NoteState' AND c.contype = 'c'`
					)
					const checkName = noteStateChecks[0]
					assert.ok(checkName !== undefined, "NoteState domain check constraint must exist")
					yield* q(`ALTER DOMAIN "${root}"."NoteState" DROP CONSTRAINT "${checkName}"`)
					yield* q(
						`ALTER DOMAIN "${root}"."NoteState" ADD CONSTRAINT "${checkName}" CHECK (VALUE = ANY (ARRAY[0, 1, 9]::int2[]))`
					)
					const diverged = yield* runRaw(["migrate", "grizzle.config.ts", "--lock-wait", "5"])
					assert.ok(
						diverged.status === 1 && Arr.some(diverged.lines, Str.includes("GZ0917")),
						`tampered pre-applied domain must fail closed GZ0917 (Diverged): ${Arr.join(diverged.lines, "\n")}`
					)
					assert.deepEqual(yield* genCount(), ["1"], "Diverged refusal leaves generation at 1")
				})
			),
	oracle: {
		kind: "specification",
		name: "Online enum-domain widening validates without GZ010, pre-final CREATE DOMAIN/TYPE resume verifies exact definition (Diverged on mismatch), and grizzle migrate refuses unresumable pre-final files (GZ0934) that grizzle check passes"
	},
	box: "(scenario: widened-enum-on-populated-table | half-applied-resume-exact-match | half-applied-filled-table-resume | half-applied-definition-mismatch-diverges | unresumable-folder-refused-by-migrate)",
	kept: [],
	kills: []
})
