/**
 * Every login's served writes are certified against every law over the relations they write, at any level of the
 * installation, by one certification: generate's and a compile from the snapshot alone (compileServed, as DbLayer.make
 * compiles a login) prove a login's ChangeSets over the one set of borrow facts the installation records
 * (program/isolation/borrows.ts BorrowFacts), every level's laws among them, so a login below a law is refused where a
 * login at its level is, and the two compiles of one login agree.
 *
 * The box, metis's D17 shapes (probes 2a' and 2b'): a ledger of sittings (Session), the items each shows (Shown) and
 * each step's outcome (Outcome), under a unit by its child or none; Serving above it, the tests it serves (ServedTest);
 * and Laws above that stating one law over a derived relation of the ledger: no item shown twice to a child across the
 * sittings of served tests (`key(on(Exposed, "child", "item"))`, Exposed the ledger's presentations joined to their
 * sittings' served tests), or every GATE outcome's step is a STOP's and every STOP's a GATE's (`mirrors` of GateRun and
 * StopRun, two selections of Outcome, a level below Laws, which reads each besides the mirrors through a copy of its
 * rows, so a table serves each where a unit holds it). One login, over the ledger or over Laws, whose one role inserts the law's
 * relation (Shown or Outcome) by one ChangeSet: listed in the workload generate compiles, compiled from the snapshot
 * alone over an installation generate drafted with the role a direct writer, or compiled from the snapshot alone over
 * an installation generate drafted with the role serving another ChangeSet, one inserting a Note alone, so the
 * installation records no served insert of the law's relation. It inserts the law's relation itself or through a query
 * entry of its role over it (Mine), and does so alone or beside a loader inserting it whole by a listed ChangeSet
 * (metis's Operator, which inserts InvalidationReason, ReinstatementReason, Person and Principal through query entries,
 * beside Loader inserting each whole).
 *
 * Oracle (specification): the key is broken by two calls each showing one item to one child in two sittings, each unseen
 * by the other, so an insert of Shown is refused (BorrowRefused, every fault the key's) exactly where no unit holds the
 * child's presentations, whatever level its login is over; an Outcome is never removed, so a GATE or a STOP inserted
 * alone is refused by the mirrors at its COMMIT where its partner is absent, and no insert needs a borrow: served. A
 * listed member compiles from the snapshot alone to generate's served file, and a refused one is refused alike. A
 * member whose write the installation records no served ChangeSet making, where a proof reads that write
 * (unrecordedRefused), is refused from the snapshot alone at its program (UnrecordedWrite, naming the relation and the
 * insert): every member generate proved, and this one, read the recorded writes, so a write beyond them would be
 * proved against writers no proof saw. One no proof reads the installation already holds, served: the mirrors' insert
 * of Outcome under the unit, an insert of Aside, which no law reads, and any insert the loader's makes already. A
 * write through the entry is a write of its target, as the target's own is: refused, served and recorded alike; the
 * loader's listed insert is refused at generate where the law refuses the writer's.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { compileServed } from "#adapter/public/compile.ts"
import { snapshotServedEntry } from "#adapter/served/compile.ts"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema, eachServedFile } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { writeRuntimeSnapshot } from "#compiler/deploy/snapshot/build.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { lawsOf } from "#compiler/program/laws.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	type AnyLogin,
	derived,
	key,
	login,
	mirrors,
	on,
	relation,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { defineConfig } from "#index.ts"
import { succeeded } from "#test/support/assert.ts"
import { joined, jsonOf } from "#test/support/chunked.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { writesOf } from "#test/support/role-writes.ts"
import { file } from "#test/support/unit/cli/served-borrowed.fixtures.ts"

const Session = relation("Session", { child: int4, stage: int4, test: int4 }, ["child", "stage"])
const Shown = relation("Shown", { child: int4, stage: int4, at: int4, item: int4 }, [
	"child",
	"stage",
	"at"
])
const Outcome = relation("Outcome", { child: int4, stage: int4, at: int4, variable: int4 }, [
	"child",
	"stage",
	"at",
	"variable"
])
const ServedTest = relation("ServedTest", { test: int4 }, ["test"])
const Note = relation("Note", { id: int4 }, ["id"])
const Aside = relation("Aside", { id: int4 }, ["id"])

/** The outcome variables GATE and STOP, by their codes. */
const gate = 1
const stop = 2

/** The law Laws states: the key over Exposed, or the mirrors of GateRun and StopRun. */
const lawKinds = ["key", "mirrors"] as const
/** What holds the ledger's rows of one child: its unit, or none. */
const holdings = ["unit", "none"] as const
/** The level the writing login is over. */
const levels = ["ledger", "laws"] as const
/**
 * Where the writer's ChangeSet is compiled: in generate's workload; from the snapshot alone over a direct writer; or
 * from the snapshot alone over a writer generate served by another ChangeSet (`unrecorded`).
 */
const compiles = ["listed", "snapshot", "unrecorded"] as const
/** What the writer's ChangeSet inserts through: the law's relation itself, or a query entry of the role over it. */
const throughs = ["relation", "entry"] as const
/** Who writes the law's relation beside the writer: no one, or a loader inserting it whole by a listed ChangeSet. */
const besides = ["alone", "whole"] as const

interface CrossCase {
	readonly law: (typeof lawKinds)[number]
	readonly held: (typeof holdings)[number]
	readonly level: (typeof levels)[number]
	readonly compiled: (typeof compiles)[number]
	readonly through: (typeof throughs)[number]
	readonly beside: (typeof besides)[number]
}

type Feature =
	| "a login below the law"
	| "a login at the law's level"
	| "a member refused by the law"
	| "a member served"
	| "a member compiled from the snapshot alone"
	| "a listed member's served file from the snapshot alone"
	| "a write the installation records no served ChangeSet making"
	| "a write no proof reads, beyond the recorded ones, served"

const crossGen: Gen<CrossCase> = (source) => ({
	law: source.draw(element(lawKinds)),
	held: source.draw(element(holdings)),
	level: source.draw(element(levels)),
	compiled: source.draw(element(compiles)),
	through: source.draw(element(throughs)),
	beside: source.draw(element(besides))
})

/** The case's tower: the ledger, under the unit Child or none; Serving; and Laws, stating the case's law. */
const towerOf = (c: CrossCase) => {
	const Ledger = schema(
		"ledger",
		[Session, Shown, Outcome, Note, Aside],
		c.held === "unit" ? [unit("Child", { child: int4 }, "keyed")] : []
	)
	const Serving = schema.extend([Ledger], "serving", [ServedTest], [])
	const Exposed = derived(
		"Exposed",
		query(Serving).rule((r) => {
			const { child, stage, at, item } = v(Shown, "shown")
			const { test } = v(Session, "session")
			return r
				.match(Shown, { child, stage, at, item })
				.match(Session, { child, stage, test })
				.match(ServedTest, { test })
				.find({ child, stage, item })
		})
	)
	/** The steps of the outcomes of variable `code`. */
	const runsOf = (code: number) =>
		query(Serving).rule((r) => {
			const { child, stage, at, variable } = v(Outcome, "outcome")
			return r
				.match(Outcome, { child, stage, at, variable })
				.where(Logic.eq(variable, code))
				.find({ child, stage, at })
		})
	const GateRun = derived("GateRun", runsOf(gate))
	const StopRun = derived("StopRun", runsOf(stop))
	const Runs = schema.extend([Serving], "runs", [GateRun, StopRun], [])
	/** GateRun's and StopRun's rows as they are, a reader of each besides the mirrors, so a table serves each
	 * (analysis/derived/storage.ts DerivedReaders), live itself as a copy of them. */
	const GateSeen = derived(
		"GateSeen",
		query(Runs).rule((r) => {
			const { child, stage, at } = v(GateRun, "run")
			return r.match(GateRun, { child, stage, at }).find({ child, stage, at })
		})
	)
	const StopSeen = derived(
		"StopSeen",
		query(Runs).rule((r) => {
			const { child, stage, at } = v(StopRun, "run")
			return r.match(StopRun, { child, stage, at }).find({ child, stage, at })
		})
	)
	const Laws =
		c.law === "key"
			? schema.extend([Serving], "laws", [Exposed], [key(on(Exposed, "child", "item"))])
			: schema.extend(
					[Runs],
					"laws",
					[GateSeen, StopSeen],
					[mirrors(on(GateRun, "child", "stage", "at"), on(StopRun, "child", "stage", "at"))]
				)
	return { Ledger, Laws }
}

/** The law's refusal, by the oracle: the key's where no unit holds a child's presentations; the mirrors' never. */
const refusedByLaw = (c: CrossCase): boolean => c.law === "key" && c.held === "none"

/**
 * Whether a proof reads how another call inserts the law's relation, so an insert of it the installation records no
 * served ChangeSet making is UnrecordedWrite: the key's insert of Shown, which exposes a presentation the key's
 * triggers read; the mirrors' insert of Outcome where no unit holds a child's outcomes, whose triggers read Outcome;
 * never where the unit holds them, GateRun and StopRun then stored relations the judge's upkeep keeps under it, whose
 * laws read their holders' borrows, not how Outcome is inserted.
 */
const unrecordedRefused = (c: CrossCase): boolean => c.law === "key" || c.held === "none"

/** The laws of the faults a borrow refusal names, a fault of another kind by its kind. */
const faultLaws = (error: CompileError): ReadonlyArray<string> => {
	const reason = error.reason
	if (reason._tag !== "BorrowRefused") {
		return [`a ${reason._tag}`]
	}
	return Arr.flatMap(reason.refused, ({ faults }) =>
		Arr.map(faults, (f) => (f.kind === "law" ? f.law : `a ${f.kind} fault`))
	)
}

/**
 * Every login's served writes are certified against every law over the relations they write, at any level, and its
 * compile from the snapshot alone is generate's.
 */
export const everyLoginsWritesAreCertifiedAgainstEveryLawOverTheRelationsTheyWriteAtAnyLevelAndItsCompileFromTheSnapshotAloneIsGenerates =
	property.exhaust(finite(crossGen), {
		needs: {},
		situations: [
			"a login below the law",
			"a login at the law's level",
			"a member refused by the law",
			"a member served",
			"a member compiled from the snapshot alone",
			"a listed member's served file from the snapshot alone",
			"a write the installation records no served ChangeSet making",
			"a write no proof reads, beyond the recorded ones, served"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (c) =>
			Effect.gen(function* () {
				const { Ledger, Laws } = towerOf(c)
				const base = c.level === "ledger" ? Ledger : Laws
				notes.note(c.level === "ledger" ? "a login below the law" : "a login at the law's level")
				const written = c.law === "key" ? Shown : Outcome
				/** Every row of the law's relation, as a query entry of the writer. */
				const mine =
					c.law === "key"
						? query(base).rule((r) => {
								const { child, stage, at, item } = v(Shown, "mine")
								return r.match(Shown, { child, stage, at, item }).find({ child, stage, at, item })
							})
						: query(base).rule((r) => {
								const { child, stage, at, variable } = v(Outcome, "mine")
								return r
									.match(Outcome, { child, stage, at, variable })
									.find({ child, stage, at, variable })
							})
				const writer = role(
					base,
					"writer",
					{ ...wholeEntriesOf(base), Mine: mine },
					{
						writes: writesOf(
							[c.through === "entry" ? "Mine" : written.name, Note.name, Aside.name],
							[]
						),
						contexts: [],
						scope: {}
					}
				)
				const programs = [
					workload(writer, {
						add: ChangeSet.empty(writer).insert(
							c.through === "entry" ? writer.relations.Mine : written,
							[]
						)
					})
				]
				const loader = role(base, "loader", wholeEntriesOf(base), {
					writes: { [written.name]: "insert" },
					contexts: [],
					scope: {}
				})
				const load = workload(loader, { load: ChangeSet.empty(loader).insert(written, []) })
				const note = workload(writer, { note: ChangeSet.empty(writer).insert(Note, []) })
				/** The login generate drafts: the writer's listed member, its Note alone, or none, and the loader's beside it. */
				const app: AnyLogin =
					c.beside === "whole"
						? c.compiled === "listed"
							? login(base, "app", [writer, loader], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [...programs, load]
								})
							: c.compiled === "unrecorded"
								? login(base, "app", [writer, loader], {
										connections: 1000,
										sla: { millis: 600_000 },
										workload: [note, load]
									})
								: login(base, "app", [writer, loader], {
										connections: 1000,
										sla: { millis: 600_000 },
										workload: [load]
									})
						: c.compiled === "listed"
							? login(base, "app", [writer], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: programs
								})
							: c.compiled === "unrecorded"
								? login(base, "app", [writer], {
										connections: 1000,
										sla: { millis: 600_000 },
										workload: [note]
									})
								: login(base, "app", [writer], {
										connections: 1000,
										sla: { millis: 600_000 },
										workload: []
									})
				const config = yield* Effect.flatMap(
					resolveConfig(
						defineConfig({
							installations: () => Promise.resolve({ schemas: [Laws], logins: [app] }),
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
				const compiled = yield* Effect.fromResult(compileSchema(configured))
				const drafted = yield* Effect.result(
					draftSchema(
						compiled,
						emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
						[],
						noDeclarations,
						silentPhases
					)
				)
				const refused = refusedByLaw(c)
				/** Generate refuses a member the law refuses: the writer's where it is listed, the loader's beside it. */
				const generateRefuses = refused && (c.compiled === "listed" || c.beside === "whole")
				const keyLaws: ReadonlyArray<string> = Arr.flatMap(lawsOf(Laws), ({ law, id }) =>
					law.kind === "key" && law.side.relation === "Exposed" ? [id] : []
				)
				const where = `${c.law} with ${c.held} holding, by a login over ${c.level}, ${c.compiled}, through the ${c.through}, ${c.beside}`
				if (Result.isFailure(drafted)) {
					const reason = drafted.failure.reason
					assert.ok(
						generateRefuses && reason._tag === "DraftRefused",
						`${where}: drafted, not ${drafted.failure.message}`
					)
					for (const law of faultLaws(reason.error)) {
						assert.ok(keyLaws.includes(law), `${where}: generate refuses by the key, not ${law}`)
					}
					notes.note("a member refused by the law")
					return
				}
				assert.ok(!generateRefuses, `${where}: generate refuses the member`)
				const draft = drafted.success
				const snapshot = jsonOf(succeeded(writeRuntimeSnapshot(draft), "snapshot.json"))
				const alone = yield* Effect.result(compileServed(app, snapshot, programs))
				if (c.compiled !== "listed") {
					notes.note("a member compiled from the snapshot alone")
				}
				if (c.compiled === "unrecorded") {
					const aside = yield* Effect.result(
						compileServed(app, snapshot, [
							workload(writer, { aside: ChangeSet.empty(writer).insert(Aside, []) })
						])
					)
					assert.ok(
						Result.isSuccess(aside),
						`${where}: an insert of Aside, which no law reads, served from the snapshot alone, not ${Result.isFailure(aside) ? Formatter.format(aside.failure) : ""}`
					)
					notes.note("a write no proof reads, beyond the recorded ones, served")
				}
				if (c.compiled === "unrecorded" && c.beside === "alone" && unrecordedRefused(c)) {
					assert.deepEqual(
						Result.isFailure(alone) ? alone.failure : "served",
						{
							place: { kind: "program", role: "writer", program: "add" },
							error: {
								_tag: "UnrecordedWrite",
								login: "app",
								relations: [{ relation: written.name, writes: [{ kind: "insert" }] }]
							}
						},
						`${where}: refused at its program, its insert of ${written.name} one the installation records no served ChangeSet making`
					)
					notes.note("a write the installation records no served ChangeSet making")
					return
				}
				if (Result.isFailure(alone)) {
					const error = alone.failure.error
					assert.ok(
						refused && error._tag === "CompileError",
						`${where}: served from the snapshot alone, not ${Formatter.format(alone.failure)}`
					)
					for (const law of faultLaws(error)) {
						assert.ok(
							keyLaws.includes(law),
							`${where}: refused from the snapshot alone by the key, not ${law}`
						)
					}
					notes.note("a member refused by the law")
					return
				}
				assert.ok(!refused, `${where}: served from the snapshot alone, where the law refuses it`)
				notes.note("a member served")
				const served = draft.served
				if (c.compiled === "listed" && served.kind === "logins") {
					const entries = yield* eachServedFile(
						compiled,
						draft,
						served,
						silentPhases,
						Effect.succeed
					)
					const entry = yield* snapshotServedEntry(
						defined(compiled.logins[0], "the login"),
						snapshot
					)
					assert.equal(
						joined(entry.text),
						joined(defined(entries[0], "the planned file of the login").text),
						`${where}: its served file from the snapshot alone is generate's`
					)
					notes.note("a listed member's served file from the snapshot alone")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the key over Exposed refuses an insert of Shown exactly where no unit holds a child's presentations, the mirrors no insert of Outcome, whatever level the login is over, generate and the snapshot alike"
		},
		box: "the key or the mirrors, the ledger under a unit by child or none, a login over the ledger or over Laws, its member listed or compiled from the snapshot alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original:
					"\trelations: f.relations.map((r) => ({ name: r.name, facts: relationFactsForm(r.facts) })),\n",
				replacement: "\trelations: [],\n",
				why: "A snapshot that records no relation's borrow facts: a compile from it alone proves a ledger login's insert of Shown over no law, and serves the insert the key over Exposed refuses at generate, as a compile over the login's level alone did."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original: "\t\t\t\t\ttriggerLaws: r.facts.triggerLaws.map((t): TriggerLaw => ({\n",
				replacement:
					"\t\t\t\t\ttriggerLaws: ([] as ReadonlyArray<RecordedTriggerLaw>).map((t): TriggerLaw => ({\n",
				why: "An installation whose relations hold no law their triggers discharge: every compile proves an insert of Shown over no key above it, and serves what no unit holds."
			},
			{
				file: "packages/grizzle/src/adapter/served/compile.ts",
				original: "\t\t\t\t\trecordedChanges(\n",
				replacement: "\t\t\t\t\t(() => ({ ok: true, value: undefined }) as const)(\n",
				why: "A compile from the snapshot alone that admits every ChangeSet's writes: the key's insert of Shown, which the installation records no served ChangeSet making, is proved over a Shown no other call inserts and served, though two such calls break the key."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\treturn witnesses.some((needs) =>\n",
				replacement: "\t\treturn [w].length > 0 || witnesses.some((needs) =>\n",
				why: "Every write a served relation's recorded writes lack refused, whether or not a proof reads it: an insert of Aside, which no law reads, is refused from the snapshot alone, though the installation with it added is, to every proof, the installation generate proved."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\tif (by.kind === "direct") {\n\t\treturn []\n',
				replacement: '\tif (by.kind === "direct") {\n\t\treturn writes\n',
				why: "A relation a role writes by direct SQL held to no write: a ChangeSet of a direct writer compiled from the snapshot alone is refused, though every proof read its relation as written by any write at all."
			},
			{
				file: "packages/engine/src/program/isolation/borrows.ts",
				original:
					'\t\t\t: { relation: writtenBy(write), deletion: write.kind === "whole" ? "whole" : "rows" }\n',
				replacement:
					'\t\t\t: { relation: write.name, deletion: write.kind === "whole" ? "whole" : "rows" }\n',
				why: "A write through a query entry recorded under the entry's name, which no table bears: the installation's writes of Shown hold no insert though the listed member inserts it through Mine, so generate proves the key's other presentation unexposed and serves an insert two calls of which break the key."
			}
		]
	})
