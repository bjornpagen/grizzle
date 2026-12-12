/** What the property of closed-probe.test.ts reads: the installation each case migrates, its draft and what it holds. */

import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { fileSteps } from "#adapter/migrate/apply.ts"
import { identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { slotFile } from "#compiler/deploy/diff/plan.ts"
import { readMeta } from "#compiler/deploy/render/folder.ts"
import { reviewerProbeMarker, splitStatements } from "#compiler/deploy/render/markers.ts"
import { bool, int4, natural } from "#compiler/public/fields.ts"
import { contained, key, on, relation, schema, select } from "#compiler/public/schema.ts"
import { objectName } from "#compiler/sql/build.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import type { probeCases } from "#test/pg/migrate/closed-probe.dictionary.ts"
import { succeeded } from "#test/support/assert.ts"
import { generatedDraft, type Version } from "#test/support/install-migrate.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { fromSnapshot, noDeclarations } from "#test/support/migrate/kit.ts"
import { standingOfText, writtenAtDataStepSlot } from "#test/support/migrate/review.ts"
import { installFirst } from "#test/support/pg/closed/codes.fixtures.ts"
import { apply, noFurther, openMigrator } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

export type ProbeCase = (typeof probeCases)[number]

/** The parents each case's children reference, the children of each, and the parents no child references. */
const parents = 1_000
const children = 20
const unreferenced = 500

/** A version's change from the first: none; Note grown by a field whose value a placeholder asks, a data step; or a
 * relation added, which drafts no data step. */
type Change = "first" | "grown" | "added"

/**
 * A closed Parent, keyed by k, n beside it; Loose, keyed by its place alone, its live rows referencing Parent at k, a
 * foreign key no index of Loose leads with a referencing column of; Held, keyed by its id, its live rows referencing
 * Parent at (k, n) and keyed over (k, place), a key the law column of k leads; and Note, which no law reads.
 */
const versionOf = (name: string, change: Change): Version => {
	const Parent = relation("Parent", { k: int4, n: natural }, ["k"])
	const Loose = relation("Loose", { place: int4, k: int4, live: bool }, ["place"])
	const looseLive = select(Loose, (x) => x.live)
	const Held = relation("Held", { id: natural, k: int4, place: natural, n: natural, live: bool }, [
		"id"
	])
	const heldLive = select(Held, (x) => x.live)
	const Note =
		change === "grown"
			? relation("Note", { n: int4, tier: int4 }, ["n"])
			: relation("Note", { n: int4 }, ["n"])
	const added = change === "added" ? [relation("Extra", { e: int4 }, ["e"])] : []
	return {
		schema: schema(
			name,
			[Parent, Loose, Held, Note, ...added],
			[
				contained(on(looseLive, "k"), on(Parent, "k")),
				contained(on(heldLive, "k", "n"), on(Parent, "k", "n")),
				key(on(heldLive, "k", "place"))
			]
		),
		logins: []
	}
}

/** What a case's migration leaves: whether it applied, and the indexes of Loose and Held before and after it. */
export interface ProbeOutcome {
	readonly applied: string
	readonly before: ReadonlyArray<string>
	readonly after: ReadonlyArray<string>
}

/**
 * One case: the first version installed, Parent holding `parents` parents each referenced by `children` live rows of
 * Loose and of Held and `unreferenced` more no row references, every table analyzed; then the next version drafted and
 * migrated through the runner as the owner.
 *
 * - `a reviewer's statement deletes unreferenced parents`: Note grown by a placeholder's field, a data step under the
 *   guards of the closed relations lifted. The draft holds a reviewer probe over Loose alone, its build in structure and
 *   its drop in structure.constraints; a reviewer's DO block at the data-step slot deletes the unreferenced parents and
 *   raises unless the probe index was scanned once a deleted parent at least and neither Loose nor Held read whole.
 * - `the draft as drafted`: the same draft, no reviewer statement: the file stands as written, and the runner runs
 *   every statement of it but its reviewer-gated ones, the reviewer probes' build and drop among them.
 * - `a draft with no data step`: a relation added: the draft holds no reviewer probe.
 *
 * Each case's migration applies, and Loose and Held hold the indexes they held before it.
 */
export const probeCase = (c: ProbeCase) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("closed_probe", (name) => ({
			version: versionOf(name, "first")
		}))
		const table = (name: string) => printObjectName(m.names.relation(name))
		yield* m.owner.query(
			`INSERT INTO ${table("Parent")} (k, n) SELECT p, p FROM pg_catalog.generate_series(1, ${parents + unreferenced}) AS p`,
			[]
		)
		yield* m.owner.query(
			`INSERT INTO ${table("Loose")} (place, k, live) SELECT c, c % ${parents} + 1, true FROM pg_catalog.generate_series(1, ${parents * children}) AS c`,
			[]
		)
		yield* m.owner.query(
			`INSERT INTO ${table("Held")} (id, k, place, n, live) SELECT (p - 1) * ${children} + c, p, c, p, true FROM pg_catalog.generate_series(1, ${parents}) AS p, pg_catalog.generate_series(1, ${children}) AS c`,
			[]
		)
		yield* Effect.forEach(
			["Parent", "Loose", "Held"],
			(name) => m.owner.query(`ANALYZE ${table(name)}`, []),
			{ discard: true }
		)
		const indexes = Effect.map(
			m.owner.values(
				"SELECT c.relname::pg_catalog.text FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid WHERE i.indrelid = ANY (ARRAY[$1::pg_catalog.regclass, $2::pg_catalog.regclass]) ORDER BY 1",
				[table("Loose"), table("Held")]
			),
			(rows) => Arr.map(rows, (row) => String(row[0]))
		)
		const before = yield* indexes
		const next = yield* Effect.orDie(
			generatedDraft(
				{
					...versionOf(m.declared, c === "a draft with no data step" ? "added" : "grown"),
					declarations: noDeclarations
				},
				{
					installation: identity.schema(parsedSchemaName(m.declared)),
					previous: fromSnapshot(m.snapshot),
					step: m.folders.length
				},
				{ kind: "values", value: () => "'0'" }
			)
		)
		const probes = Arr.flatMap(next.generated.plan.steps, (s) =>
			s.draft.kind === "reviewerProbe" ? [{ slot: s.slot, statement: s.draft.statement }] : []
		)
		const builds = Arr.flatMap(probes, (p) =>
			p.statement.kind === "createIndex" ? [{ slot: p.slot, create: p.statement }] : []
		)
		const drops = Arr.flatMap(probes, (p) =>
			p.statement.kind === "dropIndex" ? [{ slot: p.slot, drop: p.statement }] : []
		)
		const folder = yield* Effect.gen(function* () {
			if (c === "a draft with no data step") {
				assert.deepEqual(probes, [], "a draft with no data step holds no reviewer probe")
				return next.folder
			}
			assert.deepEqual(
				Arr.map(builds, (b) => [b.slot, printObjectName(b.create.table)] as const),
				[["structure", table("Loose")]],
				"the draft builds one reviewer probe, over Loose, in structure: Held's key the law column of k leads serves its probe"
			)
			const build = defined(builds[0], "the probe's build").create
			const probe = printObjectName(objectName(build.table.schema, build.name))
			assert.deepEqual(
				Arr.map(drops, (d) => [d.slot, printObjectName(d.drop.name)] as const),
				[["structure.constraints", probe]],
				"the draft drops the probe again in structure.constraints"
			)
			assert.ok(
				Arr.every(probes, (p) => slotFile(p.slot).phase === "structure"),
				"every reviewer probe stands in Structure's file"
			)
			if (c === "the draft as drafted") {
				const meta = succeeded(readMeta(next.folder.metaText))
				const file = defined(
					Arr.findFirst(next.folder.files, (f) =>
						Arr.some(splitStatements(new ChunkView(f.text)), Str.includes(reviewerProbeMarker))
					).pipe(Option.getOrUndefined),
					"the draft's file holding its reviewer probes"
				)
				const statements = splitStatements(new ChunkView(file.text))
				const standing = standingOfText(meta, file)
				assert.ok(standing.kind === "asWritten", `${file.name} stands as drafted`)
				const marked = Arr.flatMap(statements, (st, i) =>
					Str.includes(reviewerProbeMarker)(st) ? [i] : []
				)
				assert.equal(marked.length, 2, "the file holds the probe's build and drop, each under its marker")
				assert.ok(
					Arr.every(marked, (i) => standing.gated.includes(i)),
					"the standing names the reviewer probes among its gated statements"
				)
				assert.ok(
					!Arr.some(
						fileSteps(standing, statements.length),
						(x) => x.kind === "statement" && marked.includes(x.index)
					),
					"the runner runs no reviewer probe of a file as drafted"
				)
				return next.folder
			}
			const scans = (relation: string) =>
				`pg_catalog.pg_stat_get_xact_numscans('${relation}'::pg_catalog.regclass)`
			const loose = table("Loose")
			const held = table("Held")
			const deleted = `DO $closed_probe$
DECLARE
	probed bigint := ${scans(probe)};
	loose bigint := ${scans(loose)};
	held bigint := ${scans(held)};
	deleted bigint;
BEGIN
	DELETE FROM ${table("Parent")} WHERE ${quoteIdent(m.names.column("Parent", "k"))} > ${parents};
	GET DIAGNOSTICS deleted = ROW_COUNT;
	IF deleted <> ${unreferenced} OR ${scans(probe)} - probed < deleted OR ${scans(loose)} <> loose OR ${scans(held)} <> held THEN
		RAISE EXCEPTION 'closed_probe: deleted % parents, the probe index scanned % times, Loose read whole % times, Held % times', deleted, ${scans(probe)} - probed, ${scans(loose)} - loose, ${scans(held)} - held;
	END IF;
END
$closed_probe$;`
			return writtenAtDataStepSlot(next.folder, [deleted])
		})
		const substrate = yield* Substrate
		const migrator = yield* openMigrator(substrate, m.ambientOwner.credentials)
		const outcome = yield* Effect.result(
			apply(migrator, { snapshot: next.snapshot, folders: [...m.folders, folder] }, noFurther)
		)
		const after = yield* indexes
		return {
			applied: outcome._tag === "Success" ? "applied" : outcome.failure.message,
			before,
			after
		} satisfies ProbeOutcome
	})
