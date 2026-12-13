/**
 * The crossing a draft opens with (deploy/diff/relocate.ts) carries a record of a former layout to this grizzle's: an
 * installation's internals laid out in its root's schema (`rooted`) or in its internals schema (`prefixed`), each name
 * the internals schema now holds with no lead spelled under the lead `__` (core/identity.ts formerInternalName).
 *
 * - **Property:** each schema compiled, its target state's record (build.ts targetState, finishSnapshot) is restated in
 *   a former layout, then relocated against the target: the relocated record holds every object the target's record
 *   holds, under its ident, each with its statements; its statements move each object of the internals schema into it
 *   (rooted, after the internals schema's CREATE SCHEMA) and rename each to its name there, one ALTER ... RENAME TO an
 *   object; and the first file of the crossing carries the former ledger (deploy/ledger/ledger.ts carriesFormerLedger).
 *   A record of this grizzle's layout relocates nothing.
 * - **Oracle:** second implementation, the target's own record, against the one relocated from its former layout.
 * - **Space:** generated schemas (install.fixtures.ts generatedGen), each in either former layout.
 * - **Features:** a rooted record, a prefixed record.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, int, type Space } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import { formerInternalName } from "#compiler/core/identity.ts"
import { draftedStatements } from "#compiler/deploy/diff/plan.ts"
import { relocated } from "#compiler/deploy/diff/relocate.ts"
import { carriesFormerLedger, type FormerLedger } from "#compiler/deploy/ledger/ledger.ts"
import { splitFolderName } from "#compiler/deploy/ledger/ordinal.ts"
import { planMigration } from "#compiler/deploy/render/generate.ts"
import { finishSnapshot, targetState } from "#compiler/deploy/snapshot/build.ts"
import { installedState } from "#compiler/deploy/snapshot/read.ts"
import { transformRecorded } from "#compiler/deploy/snapshot/recorded.ts"
import type { DeploySnapshot, InstallationState } from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import {
	innerIdent,
	namedIdent,
	parseIdent,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { type AstHooks, identityHooks, transformStatements } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { servedOver } from "#test/support/compiled-served.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { atName } from "#test/support/kernel/naming.ts"
import {
	asDrafted,
	compile,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

/** What the property reaches: a record of each former layout. */
type Feature = "a rooted record" | "a prefixed record"

/** The features, each a former layout's record. */
const situations: ReadonlyArray<Feature> = ["a rooted record", "a prefixed record"]

/** A generated schema and the former layout its record is restated in, each half the cases. */
const space: Space<{ readonly desc: SchemaDesc; readonly layout: FormerLedger }> = (source) => ({
	desc: generatedGen(source),
	layout: source.draw(int(0, 1)) === 0 ? "rooted" : "prefixed"
})

/**
 * The test's model of a former layout's names: an object of the internals schema `internals` stands in `schema`, a name
 * of no lead under the lead, a name a former layout already led as it stands.
 */
const formerOf =
	(internals: string, schema: string) =>
	<Q extends ObjectName>(q: Q): Q =>
		q.schema === internals
			? { ...q, schema, name: Str.startsWith("__")(q.name) ? q.name : formerInternalName(q.name) }
			: q

/** `state`, a record of this grizzle's layout, restated in the former layout `layout` (formerOf). */
const inFormerLayout = (
	state: InstallationState,
	internals: string,
	root: string,
	layout: FormerLedger
): InstallationState => {
	const schema = layout === "rooted" ? root : internals
	const former = formerOf(internals, schema)
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q) => former(q),
		typeRef: (t) =>
			t.kind === "named" && t.schema === internals
				? { ...t, schema: installedTypes(schema), name: former(t).name }
				: t,
		functionRef: (f) => (f.schema === internals ? { ...f, ...former(f) } : f)
	}
	const ident = (id: string): string => {
		const g = parseIdent(id)
		if (!("schema" in g) || g.schema !== internals) {
			return id
		}
		return "relation" in g
			? innerIdent(g.kind, schema, former({ schema: internals, name: g.relation }).name, g.name)
			: qualifiedIdent(g.kind, schema, former({ schema: internals, name: g.name }).name)
	}
	const internalsIdent = namedIdent("schema", internals)
	return {
		...state,
		manifest: {
			...state.manifest,
			objects: Arr.flatMap(state.manifest.objects, (o) =>
				layout === "rooted" && o.ident === internalsIdent
					? []
					: [
							{
								...o,
								ident: ident(o.ident),
								ddl: transformRecorded(o.ddl, hooks),
								unnamed: Arr.map(o.unnamed, ident)
							}
						]
			),
			roleDefaults: Arr.map(state.manifest.roleDefaults, (g) => ({
				...g,
				setup: transformStatements(g.setup, hooks)
			})),
			publicRevokes: transformStatements(state.manifest.publicRevokes, hooks)
		}
	}
}

/** Whether the graph identity `id` names a schema object the crossing carries in the internals schema `internals`: a
 * table, a function, a type or a domain there. */
const carriedIn =
	(internals: string) =>
	(id: string): boolean => {
		const g = parseIdent(id)
		return (
			"schema" in g &&
			!("relation" in g) &&
			g.schema === internals &&
			(g.kind === "table" || g.kind === "function" || g.kind === "type" || g.kind === "domain")
		)
	}

/** A record of a former layout relocates to the target's own record, moving and renaming each internal object once. */
export const aRecordOfAFormerLayoutRelocatesToTheTargetsOwnRecordMovingAndRenamingEachInternalObjectOnce =
	property.explore(space, {
		needs: {},
		situations,
		budget: { floor: 10, steered: situations.length },
		check:
			(_, c: Case<Feature>) =>
			({ desc, layout }) =>
				Effect.sync(() => {
					c.note(layout === "rooted" ? "a rooted record" : "a prefixed record")
					const installation = compile(desc, {
						schema: atName("relocate"),
						logins: [],
						extensions: [],
						codes: firstCodes
					})
					const content = succeeded(
						targetState({ installation, checks: lawChecks(installation) }),
						"the installation's content"
					)
					const state = installedState(succeeded(finishSnapshot(content), "the snapshot"))
					const internals = installation.names.schema
					const root = installation.names.root
					assert.deepEqual(
						relocated(state, content, internals).statements,
						[],
						"a record of this grizzle's layout relocates nothing"
					)
					const carried = relocated(
						inFormerLayout(state, internals, root, layout),
						content,
						internals
					)
					const byIdent = Order.mapInput(Order.String, (o: { readonly ident: string }) => o.ident)
					const got = Arr.sort(carried.previous.manifest.objects, byIdent)
					const want = Arr.sort(state.manifest.objects, byIdent)
					assert.deepEqual(
						Arr.map(got, (o) => o.ident),
						Arr.map(want, (o) => o.ident),
						"the relocated record holds every object of the target's record, under its ident"
					)
					for (const [o, w] of Arr.zip(got, want)) {
						assert.deepEqual(o.ddl, w.ddl, `${o.ident} holds the target's statements`)
					}
					const internal = Arr.filter(
						Arr.map(state.manifest.objects, (o) => o.ident),
						carriedIn(internals)
					)
					const statements = carried.statements
					assert.equal(
						Arr.filter(statements, (s) => s.kind === "rename").length,
						internal.length,
						"each object of the internals schema renamed once"
					)
					assert.equal(
						Arr.filter(statements, (s) => s.kind === "setSchema").length,
						layout === "rooted" ? internal.length : 0,
						"each object a rooted record holds in its root's schema moved once, a prefixed record's none"
					)
					assert.equal(
						Arr.some(statements, (s) => s.kind === "createSchema"),
						layout === "rooted",
						"the internals schema created where the record holds none"
					)
					assert.ok(
						carriesFormerLedger(root, Arr.map(statements, printStatement)),
						"the crossing carries the former ledger"
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "the target's own record, against the one relocated from its former layout"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original:
					"\t\t\trename: name === g.name ? [] : [renameOf(o, kind, { schema: internals, name: g.name }, name)]\n",
				replacement: "\t\t\trename: []\n",
				why: "A carried object keeps its former name: every object of the internals schema stands under the lead its former layout gave it, and the draft after drops and creates it, its rows lost."
			}
		]
	})

/** The box of the crossing's split: T read by its id first; then also by its b, which builds T's index of b
 * concurrently, outside a transaction, T a relation that may hold rows. */
const splitServing = (version: "first" | "second") => {
	const T = relation("T", { id: int4, b: int4 }, ["id"])
	const base = schema("Crossing", [T], [])
	const byId = query(base).rule((r) => {
		const { id } = v(T, "t")
		return r.match(T, { id }).find({ id })
	})
	const byB = query(base).rule((r) => {
		const { id, b } = v(T, "t")
		return r
			.match(T, { id, b })
			.where(Logic.eq(b, param("b", int4)))
			.find({ id })
	})
	return {
		schema: base,
		over: { ...asDrafted, ...servedOver(base, version === "first" ? { byId } : { byId, byB }) }
	}
}

/** A draft from a rooted record whose diff builds an index outside a transaction: two folders, the crossing first. */
export const aDraftThatRelocatesAndBuildsAnIndexIsTwoFoldersTheCrossingAllTransactional =
	property.exhaust(
		finite((source) => source.draw(element(["a rooted record"] as const))),
		{
			box: "T(id, b), read by its id, then by its b too; its first snapshot restated in the rooted layout",
			needs: {},
			situations: [],
			check: () => () =>
				Effect.sync(() => {
					const was = splitServing("first")
					const first = succeeded(
						generate({
							installation: compile(was.schema, was.over),
							name: "first",
							ordinal: draftedAt(1),
							previous: fromEmpty,
							declared: noDeclarations
						}),
						"the first draft"
					)
					const now = splitServing("second")
					const installation = compile(now.schema, now.over)
					const internals = installation.names.schema
					const root = installation.names.root
					const rooted: DeploySnapshot = {
						...first.snapshot,
						...inFormerLayout(installedState(first.snapshot), internals, root, "rooted"),
						levels: first.snapshot.levels
					}
					const planned = succeeded(
						planMigration({
							previous: rooted,
							installation,
							declared: noDeclarations,
							abandoned: []
						}),
						"the plan"
					)
					if (planned.crossing.kind !== "crossing") {
						return assert.fail("a rooted record drafts a crossing")
					}
					const crossingFiles = Arr.map(planned.crossing.folder.files, (a) => a.file)
					assert.ok(
						Arr.isReadonlyArrayNonEmpty(crossingFiles) &&
							Arr.every(crossingFiles, (f) => f.transaction),
						`the crossing's every file is transactional: ${Arr.join(
							Arr.map(crossingFiles, (f) => f.name),
							", "
						)}`
					)
					assert.ok(
						Arr.some(planned.files, (a) => !a.file.transaction),
						"the draft after the crossing builds T's index outside a transaction"
					)
					const crossingStatements = Arr.flatMap(planned.crossing.folder.plan.steps, (s) =>
						draftedStatements(s.draft)
					)
					const after = Arr.flatMap(planned.plan.steps, (s) => draftedStatements(s.draft))
					assert.ok(
						Arr.every(after, (s) => s.kind !== "setSchema" && s.kind !== "createSchema") &&
							!Arr.some(
								after,
								(s) =>
									s.kind === "rename" &&
									typeof s.name !== "string" &&
									s.name.schema === internals &&
									Str.startsWith("__")(s.name.name)
							),
						"the folder after the crossing relocates nothing"
					)
					assert.ok(
						carriesFormerLedger(root, Arr.map(crossingStatements, printStatement)),
						"the crossing carries the former ledger"
					)
					const usage = (s: SqlStatement, schemaName: string): ReadonlyArray<string> =>
						s.kind === "grant" &&
						s.on.kind === "SCHEMA" &&
						s.on.names.includes(schemaName) &&
						s.privileges.includes("USAGE")
							? Arr.map(s.to, (g) => (g.kind === "role" ? g.name : "PUBLIC"))
							: []
					const heldOnRoot = Arr.flatMap(rooted.manifest.objects, (o) =>
						o.kind === "privileges"
							? Arr.flatMap(o.ddl, (s) => (s.kind === "grant" ? usage(s, root) : []))
							: []
					)
					assert.ok(heldOnRoot.length > 0, "a login holds USAGE on the root's schema")
					assertThat(
						Arr.flatMap(crossingStatements, (s) => usage(s, internals)),
						multisetOf<string>(heldOnRoot),
						"the crossing grants USAGE on the internals schema to each grantee that held it on the root's"
					)
					const g = succeeded(
						generate({
							installation,
							name: "second",
							ordinal: draftedAt(2),
							previous: fromSnapshot(rooted),
							declared: noDeclarations
						}),
						"the second draft"
					)
					if (g.crossing.kind !== "crossing") {
						return assert.fail("generate writes the crossing's folder")
					}
					const crossingMeta = g.crossing.folder.meta
					const folderMeta = g.folder.meta
					assert.ok(
						crossingMeta.source === rooted.fingerprint &&
							crossingMeta.target === folderMeta.source &&
							folderMeta.target === g.snapshot.fingerprint &&
							crossingMeta.target !== rooted.fingerprint,
						"the crossing goes from the record to its own target, the next folder's source, which goes to the snapshot"
					)
					assert.deepEqual(
						[
							splitFolderName(g.crossing.folder.name)?.ordinal,
							splitFolderName(g.folder.name)?.ordinal
						],
						[draftedAt(2), draftedAt(3)],
						"the crossing takes the draft's ordinal, the folder after it the next"
					)
				}),
			oracle: {
				kind: "specification",
				name: "a crossing is a folder of its own, every file transactional, the rest of the diff the next folder's"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/render/generate.ts",
					original: "\t\t\t\trenames: applied.statements,\n",
					replacement: "\t\t\t\trenames: [...relocation.statements, ...applied.statements],\n",
					why: "The relocation runs again in the folder after the crossing, beside its index builds: a crossing outside one transaction, and objects moved twice."
				},
				{
					file: "packages/engine/src/deploy/diff/relocate.ts",
					original:
						"\t\t\t...[...restated.values()].flatMap((c) => [c.replace, ...c.create]),\n\t\t\t...grants\n",
					replacement: "\t\t\t...[...restated.values()].flatMap((c) => [c.replace, ...c.create])\n",
					why: "The crossing commits the internals schema with no USAGE on it: a login's Db meets 42501 until the next folder grants it, a refusal no retry can read as not yet."
				}
			]
		}
	)
