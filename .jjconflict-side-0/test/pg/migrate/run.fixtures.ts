/** What the properties of run.test.ts read: the ledger's run, kept by migrate and by the runner's statements, and the
 * snapshot guard's verdicts over it. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { statementsFor } from "#adapter/migrate/ledger.ts"
import {
	identifierOf,
	identity,
	type InstallationKey,
	internalsSchema
} from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { customMigration } from "#compiler/deploy/render/generate.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { ambientOwner, ordinarySession } from "#test/support/ambient.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { draftVersion, noPlaceholders } from "#test/support/install-migrate.ts"
import { keyedSchema, parsedKey, parsedName } from "#test/support/kernel/naming.ts"
import {
	draftedAt,
	fromEmpty,
	noDeclarations,
	parsedMigrationName
} from "#test/support/migrate/kit.ts"
import { guardCall } from "#test/support/pg/migrate/ledger-reads.ts"
import { apply, noFurther, openMigrator, planned } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The custom folder a case applies over the installation, its one file: a concurrent index build and its drop, in a
 * no-transaction file, which leaves the snapshot's catalog and a Db at the snapshot before it runs across; or a data
 * step, which empties the run.
 */
const customs = ["an index built concurrently", "a data step"] as const
type Custom = (typeof customs)[number]

interface RunCase {
	readonly custom: Custom
}

export const caseGen: Gen<RunCase> = (s) => ({ custom: s.draw(element(customs)) })

export type Feature =
	| "a compatible custom folder kept its source in the run"
	| "a breaking custom folder emptied the run"

const R = relation("R", { id: int4, x: int4 }, ["id"])

/** A fingerprint the case's ledger states by hand, `digit` its every hex digit. */
const fingerprint = (digit: string): string => Str.repeat(64)(digit)

/** The ledger's run of `schema`, its targets' hex in order. */
const runRows = (schema: string) =>
	Effect.gen(function* () {
		const admin = (yield* Substrate).admin
		const rows = yield* admin.queryValues(
			`SELECT pg_catalog.encode(${quoteIdent(identifierOf(identity.ledgerRunTarget()))}, 'hex') FROM ${quoteIdent(schema)}.${quoteIdent(identifierOf(identity.ledgerRun()))} ORDER BY 1`,
			[]
		)
		return Arr.map(rows, ([t]) => String(t))
	})

/** The guard's verdict at `target`: admitted, or the SQLSTATE it refused with. */
const verdict = (key: InstallationKey, target: string) =>
	Effect.map(guardCall(key, target), (v) => (v.kind === "admitted" ? "admitted" : v.sqlstate))

/** The guard's verdicts at each of `targets`, in order. */
const verdicts = (key: InstallationKey, targets: ReadonlyArray<string>) =>
	Effect.forEach(targets, (t) => verdict(key, t))

export const walk = (c: RunCase, note: (feature: Feature) => void) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: "run" })
		const key = parsedKey(name)
		const installation = keyedSchema(key, name)
		const pgSchema = identifierOf(installation)
		const ownerLogin = yield* ambientOwner(ordinarySession, [pgSchema])
		const migrator = yield* openMigrator(substrate, ownerLogin.credentials)
		const draft = yield* draftVersion(
			{ schema: schema(name, [R], []), declarations: noDeclarations },
			{ key, previous: fromEmpty, step: 0 },
			{ extensions: [], compile: fixtureInstallation, review: noPlaceholders }
		)
		yield* apply(migrator, { snapshot: draft.snapshot, folders: [draft.folder] }, noFurther).pipe(
			Effect.orDie
		)
		const a = draft.snapshot.fingerprint
		const observed1 = yield* runRows(internalsSchema(key))
		assert.deepEqual(observed1, [], "the first folder leaves the run empty")
		/** The custom folder over A: migrate derives its step from its one file and keeps the run by it. */
		const table = `${quoteIdent(pgSchema)}.${quoteIdent(identifierOf(identity.table(parsedName("R"))))}`
		const [column] = yield* substrate.admin.queryValues(
			`SELECT attname FROM pg_catalog.pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum DESC LIMIT 1`,
			[table]
		)
		const text =
			c.custom === "an index built concurrently"
				? `-- grizzle: no-transaction\nCREATE INDEX CONCURRENTLY "r_run_ix" ON ${table} (${quoteIdent(String(column?.[0]))});\nDROP INDEX CONCURRENTLY IF EXISTS ${quoteIdent(pgSchema)}."r_run_ix";\n`
				: "SELECT 1;\n"
		const custom = succeeded(
			customMigration({
				snapshot: draft.snapshot,
				name: parsedMigrationName("custom"),
				ordinal: draftedAt(1)
			})
		)
		const withCustom = {
			snapshot: draft.snapshot,
			folders: [
				draft.folder,
				{
					name: custom.name,
					metaText: custom.metaText,
					files: [{ name: "01-step.sql", text: chunked(text) }]
				}
			]
		}
		const before = yield* planned(migrator, withCustom).pipe(Effect.orDie)
		assert.deepEqual(
			before,
			{
				kind: "folders",
				count: 1,
				from: a,
				to: a,
				step:
					c.custom === "an index built concurrently"
						? { kind: "compatible" }
						: {
								kind: "breaking",
								folder: custom.name,
								file: "01-step.sql",
								statement: 1,
								class: "data"
							}
			},
			"the plan states the pending folder's step before anything runs"
		)
		const report = yield* apply(migrator, withCustom, noFurther).pipe(Effect.orDie)
		const after = yield* planned(migrator, withCustom).pipe(Effect.orDie)
		assert.deepEqual(after, { kind: "none", at: a }, "nothing to apply once it ran")
		const [applied] = report.applied
		if (c.custom === "an index built concurrently") {
			assert.deepEqual(applied?.step, { kind: "compatible" }, "an index build is compatible")
			const observed2 = yield* runRows(internalsSchema(key))
			assert.deepEqual(observed2, [a], "a compatible folder keeps its source")
			note("a compatible custom folder kept its source in the run")
		} else {
			assert.deepEqual(
				applied?.step,
				{ kind: "breaking", file: "01-step.sql", statement: 1, class: "data" },
				"a data step is breaking"
			)
			const observed3 = yield* runRows(internalsSchema(key))
			assert.deepEqual(observed3, [], "a breaking folder empties the run")
			note("a breaking custom folder emptied the run")
		}
		const stopping = succeeded(
			customMigration({
				snapshot: draft.snapshot,
				name: parsedMigrationName("stopping"),
				ordinal: draftedAt(2)
			})
		)
		const stopped = {
			...withCustom,
			folders: [
				...withCustom.folders,
				{
					name: stopping.name,
					metaText: stopping.metaText,
					files: [
						{ name: "01-step.sql", text: chunked("SELECT 1;\n") },
						{ name: "02-step.sql", text: chunked("SELECT 1 / 0;\n") }
					]
				}
			]
		}
		yield* Effect.flip(apply(migrator, stopped, noFurther))
		const unresolved = yield* Effect.flip(planned(migrator, withCustom))
		assert.equal(
			unresolved.reason._tag,
			"AppliedEdited",
			"the plan refuses a ledger stopped within a folder the directory no longer holds, never nothing to apply"
		)
		yield* apply(
			migrator,
			{
				...stopped,
				folders: [
					...withCustom.folders,
					{
						name: stopping.name,
						metaText: stopping.metaText,
						files: [
							{ name: "01-step.sql", text: chunked("SELECT 1;\n") },
							{ name: "02-step.sql", text: chunked("SELECT 2;\n") }
						]
					}
				]
			},
			noFurther
		).pipe(Effect.orDie)
		/**
		 * The runner's own statements over folders the ledger states by hand, A to B to C compatible, C to D breaking, D
		 * to E compatible, then a folder started breaking and redrafted compatible: each transaction the runner sends
		 * recording a row of a folder, the run before the head, and the guard's verdict at every target after it.
		 */
		const statements = succeeded(statementsFor(key))
		const b = fingerprint("b")
		const cc = fingerprint("c")
		const d = fingerprint("d")
		const e = fingerprint("e")
		const f = fingerprint("f")
		const z = fingerprint("9")
		let n = 1
		const record = (
			source: string,
			target: string,
			step: "compatible" | "breaking",
			recorded: number
		) => {
			const folder = `2099010100000${n}_hand`
			const row =
				recorded === 0
					? [
							{
								sql: statements.recordFolder.text,
								params: statements.recordFolder.bind<string>({
									folder,
									source,
									target,
									files: "1",
									meta: z,
									started: "0"
								})
							}
						]
					: []
			const run =
				step === "compatible"
					? { sql: statements.extendRun.text, params: [] }
					: { sql: statements.resetRun.text, params: [] }
			const head = {
				sql: statements.recordHead.text,
				params: statements.recordHead.bind<string>({
					folder,
					target,
					recorded: String(recorded),
					files: "1"
				})
			}
			return Effect.gen(function* () {
				const admin = substrate.admin
				yield* admin.queryValues("BEGIN", [])
				for (const s of [...row, run, head]) {
					yield* admin.queryValues(s.sql, s.params)
				}
				yield* admin.queryValues("COMMIT", [])
			})
		}
		const migrating = sqlstates.grizzleMigrating
		const migrated = sqlstates.grizzleMigrated
		const ran = c.custom === "an index built concurrently" ? [a] : []
		yield* record(a, b, "compatible", 0)
		const observed4 = yield* verdicts(key, [a, b, z])
		assert.deepEqual(
			observed4,
			["admitted", migrating, migrating],
			"a compatible folder running admits its source alone"
		)
		yield* record(a, b, "compatible", 1)
		n += 1
		const observed5 = yield* verdicts(key, [a, b, z])
		assert.deepEqual(
			observed5,
			["admitted", "admitted", migrated],
			"a compatible folder complete admits its source and its target"
		)
		yield* record(b, cc, "compatible", 0)
		yield* record(b, cc, "compatible", 1)
		n += 1
		const observed6 = yield* runRows(internalsSchema(key))
		assert.deepEqual(new Set(observed6), new Set([...ran, a, b]), "the run")
		const observed7 = yield* verdicts(key, [a, b, cc])
		assert.deepEqual(
			observed7,
			["admitted", "admitted", "admitted"],
			"two compatible folders admit the whole run"
		)
		yield* record(cc, d, "breaking", 0)
		const observed8 = yield* verdicts(key, [a, b, cc, d])
		assert.deepEqual(
			observed8,
			[migrating, migrating, migrating, migrating],
			"a breaking folder running refuses every Db"
		)
		yield* record(cc, d, "breaking", 1)
		n += 1
		const observed9 = yield* verdicts(key, [a, b, cc, d])
		assert.deepEqual(
			observed9,
			[migrated, migrated, migrated, "admitted"],
			"a breaking folder complete admits its target alone"
		)
		yield* record(d, e, "compatible", 0)
		yield* record(d, e, "compatible", 1)
		n += 1
		const observed10 = yield* verdicts(key, [cc, d, e])
		assert.deepEqual(
			observed10,
			[migrated, "admitted", "admitted"],
			"the run starts again after a breaking folder"
		)
		yield* record(e, f, "breaking", 0)
		yield* substrate.admin.queryValues(statements.extendRun.text, [])
		const observed11 = yield* verdicts(key, [d, e, f])
		assert.deepEqual(
			observed11,
			[migrating, migrating, migrating],
			"a redraft never admits what an earlier draft of its folder may have broken"
		)
	})
