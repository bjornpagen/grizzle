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

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, int, type Space } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str } from "effect"
import { catchRefusal } from "#compiler/core/canonical.ts"
import { contentDigest, formerInternalName } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { manifestUnderRoles } from "#compiler/deploy/diff/declared.ts"
import { draftedStatements } from "#compiler/deploy/diff/plan.ts"
import { relocated } from "#compiler/deploy/diff/relocate.ts"
import type { InPlaceRenames } from "#compiler/deploy/diff/renamed.ts"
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
import { check, derived, relation, schema } from "#compiler/public/schema.ts"
import { nameKey, type ObjectName, type SqlStatement } from "#compiler/sql/ast.ts"
import {
	col as sqlColumn,
	provedSelect,
	table as sqlTable,
	target as sqlTarget
} from "#compiler/sql/build.ts"
import { wholeViewAlias } from "#compiler/sql/naming.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { type AstHooks, identityHooks, transformStatements } from "#compiler/sql/transform.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { servedOver } from "#test/support/compiled-served.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { atKey } from "#test/support/kernel/naming.ts"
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

/** A crossing that renames nothing in place. */
const noRenames: InPlaceRenames = { schemas: new Map(), wholeViews: new Map(), roles: new Map() }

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

/** `state`, a record of this grizzle's layout, restated in the former layout `layout` (formerOf): the judge's marker's
 * trigger too, which a former layout named by the judge's led name (`__judge`, as grizzle 2248ec04's record holds it). */
const inFormerLayout = (
	state: InstallationState,
	internals: string,
	root: string,
	layout: FormerLedger
): InstallationState => {
	const schema = layout === "rooted" ? root : internals
	const former = formerOf(internals, schema)
	/** A whole view's alias of each table of the internals schema (sql/naming.ts wholeViewAlias) under its former name,
	 * as a former layout's whole view read it. */
	const aliases = new Map(
		Arr.flatMap(state.manifest.objects, (o) => {
			const g = parseIdent(o.ident)
			return g.kind === "table" && "schema" in g && g.schema === internals
				? [
						[
							String(wholeViewAlias({ schema: internals, name: g.name })),
							String(wholeViewAlias(former({ schema: internals, name: g.name })))
						] as const
					]
				: []
		})
	)
	const hooks: AstHooks = {
		...identityHooks,
		objectName: (q) => former(q),
		typeRef: (t) =>
			t.kind === "named" && t.schema === internals
				? { ...t, schema: installedTypes(schema), name: former(t).name }
				: t,
		functionRef: (f) => (f.schema === internals ? { ...f, ...former(f) } : f),
		fromSource: (source) => {
			const to = source.kind === "table" ? aliases.get(source.alias) : undefined
			return source.kind === "table" && to !== undefined ? { ...source, alias: to } : source
		},
		expr: (e) => {
			const to = e.kind === "column" && e.table !== undefined ? aliases.get(e.table) : undefined
			return e.kind === "column" && to !== undefined ? { ...e, table: to } : e
		}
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
	/** Each stored derived relation whose table stands in the internals schema, identified by its former name. */
	const internalTables = new Set(
		Arr.flatMap(state.manifest.objects, (o) => {
			const g = parseIdent(o.ident)
			return g.kind === "table" && "schema" in g && g.schema === internals ? [g.name] : []
		})
	)
	return {
		...state,
		theory: {
			...state.theory,
			relations: Rec.map(state.theory.relations, (r) =>
				r.kind === "derived" && internalTables.has(r.ident)
					? { ...r, ident: former({ schema: internals, name: r.ident }).name as typeof r.ident }
					: r
			)
		},
		manifest: {
			...state.manifest,
			objects: Arr.flatMap(state.manifest.objects, (o) =>
				layout === "rooted" && o.ident === internalsIdent
					? []
					: [
							{
								...o,
								ident: ident(o.ident),
								ddl: Arr.map(transformRecorded(o.ddl, hooks), (s) =>
									s.kind === "createConstraintTrigger" &&
									Arr.some(
										o.ddl,
										(d) => d.kind === "createJudgeMarker" && d.table.schema === internals
									) &&
									!Str.startsWith("__")(s.name)
										? { ...s, name: formerInternalName(s.name) }
										: s
								),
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
						schema: atKey("relocate"),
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
					const root = installation.names.key
					assert.deepEqual(
						(({ carried, restated }) => [...carried, ...restated])(
							relocated(state, content, internals, noRenames)
						),
						[],
						"a record of this grizzle's layout relocates nothing"
					)
					const carried = relocated(
						inFormerLayout(state, internals, root, layout),
						content,
						internals,
						noRenames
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
					assert.deepEqual(
						carried.previous.theory.relations,
						state.theory.relations,
						"each stored derived relation whose table the crossing renames is the target's, identified by its table's new name"
					)
					const internal = Arr.filter(
						Arr.map(state.manifest.objects, (o) => o.ident),
						carriedIn(internals)
					)
					const statements = [...carried.carried, ...carried.restated]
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
					"\t\t\ttheory: { ...previous.theory, relations: carriedRelations(previous, target, tableNames) },\n",
				replacement: "",
				why: "A stored derived relation whose table the crossing renames keeps its former identity: the diff after the crossing reads its meaning gone, drops its table and every whole view over it, and builds them again (QTI's ten views, live_owner's OID lost)."
			},
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original:
					"\t\t\trename: name === g.name ? [] : [renameOf(o, kind, { schema: internals, name: g.name }, name)]\n",
				replacement: "\t\t\trename: []\n",
				why: "A carried object keeps its former name: every object of the internals schema stands under the lead its former layout gave it, and the draft after drops and creates it, its rows lost."
			}
		]
	})

/** How the target names a stored derived relation's table its record named under the former lead: the name of no
 * lead, or a hashed name whose stem the target spells otherwise before the same digest (`__stored_<d>` then,
 * `stored_<stem>_<d>` now, V1-LAYOUT). */
type StoredNaming = "its name kept" | "a stem before its digest"

/** A whole view over a stored derived relation's table of the internals schema, its record restated in the rooted
 * layout, where its table and its alias stand under the former lead, and the target names the table as the record did
 * or under another stem before its digest: the table is carried to the name the target's record of its relation gives,
 * paired by the relation both records hold, never by a name. */
export const aWholeViewOverACarriedTableIsTheTargetsOwnOnceRelocated = property.exhaust(
	finite((source): StoredNaming =>
		source.draw(element(["its name kept", "a stem before its digest"] as const))
	),
	{
		box: "Item(id, weight, step), a rule over Steep judged, the served login holding Item whole; a stored table of the internals schema and its whole view standing in for a stored derived relation's; the record restated in the rooted layout, its table named as the target names it or under another stem before one digest",
		needs: {},
		situations: ["its name kept", "a stem before its digest"] satisfies ReadonlyArray<
			Reached<StoredNaming>
		>,
		check: (_, c: Case<StoredNaming>) => (naming) =>
			Effect.sync(() => {
				c.note(naming)
				const Item = relation("Item", { id: int4, weight: int4, step: int4 }, ["id"])
				const base = schema("Steeped", [Item], [])
				const Steep = derived(
					"Steep",
					query(base).rule((r) => {
						const { id, weight, step } = v(Item, "item")
						return r
							.match(Item, { id, weight, step })
							.where(Logic.ge(weight, step))
							.find({ id, weight })
					})
				)
				const s = schema.extend(
					[base],
					"Steeped_1",
					[Steep],
					[check("Steep_weighed", Steep, (d) => Logic.ge(d.weight, 0))]
				)
				const weighed = query(s).rule((r) => {
					const { weight } = v(Steep, "steep")
					return r.match(Steep, { id: param("id", int4), weight }).find({ weight })
				})
				const installation = compile(s, {
					...asDrafted,
					...servedOver(s, { weighed }),
					schema: atKey("relocate")
				})
				const internals = installation.names.schema
				const compiled = succeeded(
					targetState({ installation, checks: lawChecks(installation) }),
					"the installation's content"
				)
				const compiledState = installedState(succeeded(finishSnapshot(compiled), "the snapshot"))
				/**
				 * A stored table of the internals schema and its whole view, as a stored derived relation's stand (QTI's
				 * `stored_<digest>` and its views, live_owner's among them): the sealed sessions' table restated as
				 * `stored_steep`, and Item's whole view restated over it, read under its alias (sql/naming.ts wholeViewAlias).
				 */
				const item = Arr.findFirst(compiled.manifest.objects, (o) =>
					Arr.some(o.ddl, (st) => st.kind === "createView" && st.name.name === "item")
				).pipe(Option.getOrUndefined)
				const sessions = Arr.findFirst(
					compiled.manifest.objects,
					(o) => o.kind === "sessions"
				).pipe(Option.getOrUndefined)
				const [itemView] = item?.ddl ?? []
				const [sessionsTable] = sessions?.ddl ?? []
				if (
					item === undefined ||
					sessions === undefined ||
					itemView?.kind !== "createView" ||
					sessionsTable?.kind !== "createTable"
				) {
					return assert.fail(
						"the installation holds Item's whole view and the sealed sessions' table"
					)
				}
				/** The stored table's name in the target, and in the record before the crossing: one name, or one
				 * digest under two stems (core/identity.ts contentDigest, a hashed name's digest). */
				const digest = contentDigest("view(steep)")
				const stored: ObjectName = {
					schema: internals,
					name: naming === "its name kept" ? `stored_${digest}` : `stored_steep_${digest}`
				}
				const recorded: ObjectName = {
					...stored,
					name: naming === "its name kept" ? stored.name : `stored_${digest}`
				}
				const itemTable = Arr.findFirst(compiled.manifest.objects, (o) => o.kind === "table").pipe(
					Option.getOrUndefined
				)
				const [itemCreate] = itemTable?.ddl ?? []
				if (itemCreate?.kind !== "createTable") {
					return assert.fail("the installation holds Item's table")
				}
				const itemAlias = String(wholeViewAlias(itemCreate.table))
				/** The stand-in under the table's name `table`, its whole view named as the target names it. */
				const standInAt = (table: ObjectName): AstHooks => {
					const alias = String(wholeViewAlias(table))
					return {
						...identityHooks,
						objectName: (q) =>
							nameKey(q) === nameKey(sessionsTable.table) ||
							nameKey(q) === nameKey(itemCreate.table)
								? table
								: nameKey(q) === nameKey(itemView.name)
									? { ...q, name: stored.name }
									: q,
						fromSource: (src) =>
							src.kind === "table" && src.alias === itemAlias ? { ...src, alias } : src,
						expr: (e) => (e.kind === "column" && e.table === itemAlias ? { ...e, table: alias } : e)
					}
				}
				const standIn = standInAt(stored)
				const recordedStandIn = standInAt(recorded)
				const viewIdent = qualifiedIdent("view", itemView.name.schema, stored.name)
				const tableIdent = qualifiedIdent("table", internals, stored.name)
				/** Steep, the stored derived relation the stand-in table stores, identified by its table's name, in the
				 * record by the name it installed it under: the record's relation is the target's, its meaning one digest
				 * whatever the layout. */
				const steepAt = (table: ObjectName) =>
					({
						kind: "derived",
						ident: table.name,
						meaning: "steep"
					}) as unknown as (typeof compiled.theory.relations)[string]
				const steep = steepAt(stored)
				/**
				 * A capture on the stored table (physical/ddl/rules.ts heldCapture), its twin a function of the internals
				 * schema the crossing carries: the crossing drops it where its table stands once carried, under the
				 * table's name after its move and rename, and creates the target's.
				 */
				const twin = Arr.findFirst(compiled.manifest.objects, (o) => {
					const [f] = o.ddl
					return f?.kind === "createFunction" && f.name.schema === internals
				}).pipe(
					Option.flatMap((o) => Option.fromNullishOr(o.ddl[0])),
					Option.getOrUndefined
				)
				if (twin?.kind !== "createFunction") {
					return assert.fail("the installation holds a function of its internals schema")
				}
				const captureAt = (table: ObjectName) => ({
					...sessions,
					kind: "lawTrigger" as const,
					ident: innerIdent("trigger", internals, table.name, "capture_steep"),
					ddl: [
						{
							kind: "createTransitionTrigger" as const,
							name: "capture_steep",
							table,
							event: "insert" as const,
							function: twin.name,
							twin: { kind: "twin" as const, function: twin.name }
						}
					],
					unnamed: []
				})
				const content = {
					...compiled,
					theory: {
						...compiled.theory,
						relations: { ...compiled.theory.relations, SteepStored: steep }
					},
					manifest: {
						...compiled.manifest,
						objects: [
							...compiled.manifest.objects,
							{ ...sessions, ident: tableIdent, ddl: transformStatements(sessions.ddl, standIn) },
							{ ...item, ident: viewIdent, ddl: transformStatements(item.ddl, standIn) },
							captureAt(stored)
						]
					}
				}
				const recordOf = (ident: string, to: string, hooks: AstHooks) => {
					const o = defined(
						Arr.findFirst(compiledState.manifest.objects, (x) => x.ident === ident).pipe(
							Option.getOrUndefined
						),
						ident
					)
					return { ...o, ident: to, ddl: transformRecorded(o.ddl, hooks), unnamed: [] }
				}
				/** The target's own record of the whole view, which the relocated record's must equal. */
				const targetView = recordOf(item.ident, viewIdent, standIn)
				/** The record before the crossing, of this grizzle's layout but the stored table under its recorded name,
				 * the former lead given by inFormerLayout: its relation identified by that name. */
				const state: InstallationState = {
					...compiledState,
					theory: {
						...compiledState.theory,
						relations: {
							...compiledState.theory.relations,
							SteepStored: steepAt(recorded)
						}
					},
					manifest: {
						...compiledState.manifest,
						objects: [
							...compiledState.manifest.objects,
							recordOf(
								sessions.ident,
								qualifiedIdent("table", internals, recorded.name),
								recordedStandIn
							),
							recordOf(item.ident, viewIdent, recordedStandIn),
							captureAt(recorded) as unknown as InstallationState["manifest"]["objects"][number]
						]
					}
				}
				const overInternals = Arr.filter(content.manifest.objects, (o) => o.ident === viewIdent)
				const carried = relocated(
					inFormerLayout(state, internals, installation.names.key, "rooted"),
					content,
					internals,
					noRenames
				)
				const marker = Arr.findFirst(state.manifest.objects, (o) => o.kind === "judgeMarker").pipe(
					Option.getOrUndefined
				)
				if (marker === undefined) {
					return assert.fail("the target holds the judge's marker, its rule over Steep judged")
				}
				assert.deepEqual(
					Arr.findFirst(carried.previous.manifest.objects, (o) => o.ident === marker.ident).pipe(
						Option.getOrUndefined
					)?.ddl,
					marker.ddl,
					"the judge's marker, its trigger under the former name `__judge` in the rooted record, is the target's once relocated"
				)
				assert.ok(
					Arr.some(
						carried.carried,
						(st) =>
							st.kind === "rename" &&
							st.object === "TABLE" &&
							st.name.name === formerInternalName(recorded.name) &&
							st.to === stored.name
					),
					`the crossing renames the stored table ${formerInternalName(recorded.name)} to the target's ${stored.name}, its OID and rows kept`
				)
				assert.ok(
					Arr.some(
						carried.restated,
						(st) =>
							st.kind === "dropTrigger" &&
							st.name === "capture_steep" &&
							nameKey(st.table) === nameKey(stored)
					),
					`the crossing drops the stored table's capture on ${stored.name}, where the table stands once carried, never under its former name`
				)
				assert.ok(
					Arr.some(
						carried.restated,
						(st) =>
							st.kind === "dropTrigger" && st.table.name === "judge_marker" && st.name === "__judge"
					) &&
						Arr.every(
							[...carried.carried, ...carried.restated],
							(st) => !(st.kind === "drop" && (st.object === "TABLE" || st.object === "VIEW"))
						),
					"the crossing drops the marker's trigger by its former name and no table or view"
				)
				assert.deepEqual(
					carried.previous.theory.relations["SteepStored"],
					content.theory.relations["SteepStored"],
					"the stored derived relation whose table the crossing renames is the target's, so the diff after it keeps its table and every view over it"
				)
				for (const view of overInternals) {
					const got = Arr.findFirst(
						carried.previous.manifest.objects,
						(o) => o.ident === view.ident
					).pipe(Option.getOrUndefined)
					assert.deepEqual(
						got?.ddl,
						targetView.ddl,
						`${view.ident} reads its carried table under the alias its new name gives, as the target's does, so the folder after the crossing drafts no statement of it`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the target's own record of the whole view, against the one relocated from the rooted layout"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original: "\t\t\t\t\taliases.set(wholeViewAlias(from), wholeViewAlias(to))\n",
				replacement: "",
				why: "A whole view over a carried table keeps the alias its former name gave (`__STORED_…`): the diff after the crossing drops it and creates it again, its OID lost (QTI's live_owner among ten)."
			},
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original: '\t\tconst stored = kind === "table" ? storedPairs.get(g.name) : undefined\n',
				replacement: "\t\tconst stored = undefined\n",
				why: "A stored table whose stem the target spells otherwise is matched by name alone: no name the target holds is its own, so it is not carried, and the diff after the crossing drops it and its views and builds them again, its rows and OIDs lost (V1-LAYOUT's stemmed stored tables)."
			},
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original: '\t\t\t\ttable: nameAfter(at("relation", create.table)),\n',
				replacement: "\t\t\t\ttable: nameAfter(create.table),\n",
				why: "A capture on a carried table is dropped under the table's name before the crossing moved and renamed it: 42P01, the crossing refused (a98971ef finding 3)."
			}
		]
	}
)

/** How the target types a stored derived relation's table a record of a format before typed stored columns holds by its
 * definition alone: by builtins CREATE TABLE AS gives, or with a domain it never gives. */
type StoredTyping = "builtins alone" | "a domain"

/**
 * A stored derived relation's table recorded by its definition alone (deploy/snapshot/recorded.ts CrossedStoredTable),
 * as a format before typed stored columns (e40af629) recorded it: where the target's columns are each a type CREATE
 * TABLE AS gives a column (a builtin, no typmod, its default collation), the relocated record holds it as the target
 * does, its typed columns, so the folder after the crossing drafts no statement of it or of a view over it; where one is
 * a domain, the crossing is refused CrossingRecreates `untyped`, naming the table, since PostgreSQL retypes no column
 * under a view.
 */
export const aStoredTableCreatedByItsDefinitionIsCarriedWhereItsColumnsAreProvablyTheTargets =
	property.exhaust(
		finite((source): StoredTyping => source.draw(element(["builtins alone", "a domain"] as const))),
		{
			box: "Item(id, weight, step); a stored table `steep` of Item's columns, its record its definition alone, the target typing it by int4 alone or its id by a domain",
			needs: {},
			situations: ["builtins alone", "a domain"],
			check: (_, c: Case<StoredTyping>) => (typing: StoredTyping) =>
				Effect.sync(() => {
					c.note(typing)
					const Item = relation("Item", { id: int4, weight: int4, step: int4 }, ["id"])
					const installation = compile(schema("Stored", [Item], []), {
						...asDrafted,
						schema: atKey("relocate")
					})
					const compiled = succeeded(
						targetState({ installation, checks: lawChecks(installation) }),
						"the installation's content"
					)
					const state = installedState(succeeded(finishSnapshot(compiled), "the snapshot"))
					const item = Arr.findFirst(compiled.manifest.objects, (o) => o.kind === "table").pipe(
						Option.getOrUndefined
					)
					const [create] = item?.ddl ?? []
					if (item === undefined || create?.kind !== "createTable") {
						return assert.fail("the installation holds Item's table")
					}
					const name: ObjectName = { schema: create.table.schema, name: "steep" }
					const query = provedSelect(
						"keyed",
						Arr.map(create.columns, (col) => sqlTarget(sqlColumn("ITEM", col.name))),
						[sqlTable(create.table.schema, create.table.name, "ITEM")],
						[]
					)
					const keyed = {
						kind: "alterTable" as const,
						table: name,
						actions: [
							{
								kind: "addConstraint" as const,
								constraint: { ...create.primaryKey, name: "steep_pk" },
								notValid: false
							}
						] as const
					}
					const columnType = (col: string): TypeRef =>
						typing === "a domain" && col === "id"
							? {
									kind: "named",
									schema: installedTypes(installation.names.schema),
									name: "item_id",
									typmod: [],
									array: false
								}
							: { kind: "builtin", name: "integer", array: false }
					const ident = qualifiedIdent("table", name.schema, name.name)
					const target = {
						...compiled,
						manifest: {
							...compiled.manifest,
							objects: [
								...compiled.manifest.objects,
								{
									...item,
									kind: "storedTable" as const,
									ident,
									ddl: [
										{
											kind: "createStoredTable" as const,
											name,
											columns: Arr.map(create.columns, (col) => ({
												name: col.name,
												type: columnType(col.name),
												collation: "default" as const
											})),
											query
										},
										keyed
									]
								}
							]
						}
					}
					const previous: InstallationState = {
						...state,
						manifest: {
							...state.manifest,
							objects: [
								...state.manifest.objects,
								{
									kind: "storedTable",
									ident,
									ddl: [{ kind: "crossedStoredTable", name, query }, keyed] as const,
									unnamed: []
								} satisfies InstallationState["manifest"]["objects"][number]
							]
						}
					}
					const carried = catchRefusal(() =>
						relocated(previous, target, installation.names.schema, noRenames)
					)
					if (typing === "a domain") {
						assert.deepEqual(
							carried.ok
								? ["carried"]
								: carried.error.reason._tag === "CrossingRecreates"
									? [
											carried.error.reason.object,
											carried.error.reason.name,
											carried.error.reason.arm
										]
									: [carried.error.reason._tag],
							["table", `${name.schema}.${name.name}`, "untyped"],
							"a stored table the target types by a domain is refused CrossingRecreates `untyped`, naming it"
						)
						return
					}
					assert.ok(carried.ok, "a stored table of builtin columns is carried")
					if (carried.ok) {
						const got = Arr.findFirst(
							carried.value.previous.manifest.objects,
							(o) => o.ident === ident
						).pipe(Option.getOrUndefined)
						assert.deepEqual<unknown>(
							got?.ddl[0],
							{
								kind: "storedTableShape",
								name,
								columns: Arr.map(create.columns, (col) => ({
									name: col.name,
									type: columnType(col.name),
									collation: "default" as const
								}))
							},
							"the stored table recorded by its typed columns, as the target records it"
						)
					}
				}),
			oracle: {
				kind: "specification",
				name: "CREATE TABLE AS types a column by its builtin alone; PostgreSQL retypes no column under a view"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/relocate.ts",
					original: "\tconst previous = typedStoredTables(original, target)\n",
					replacement: "\tconst previous = original\n",
					why: "A stored table recorded by its definition alone stays so: the folder after the crossing drops it and creates it again, and every view over it (95f9bdfb's Steep)."
				}
			]
		}
	)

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
					const root = installation.names.key
					const rooted: DeploySnapshot = {
						...first.snapshot,
						...inFormerLayout(installedState(first.snapshot), internals, root, "rooted"),
						levels: first.snapshot.levels
					}
					const planned = succeeded(
						planMigration({
							previous: rooted,
							installation,
							declared: noDeclarations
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
					/** The roles the target grants USAGE on the internals schema. */
					const targetContent = succeeded(
						targetState({ installation, checks: lawChecks(installation) }),
						"the target's content"
					)
					const targetUsage = Arr.flatMap(targetContent.manifest.objects, (o) =>
						Arr.flatMap(o.ddl, (s) => usage(s, internals))
					)
					const heldRoles = new Set(
						Arr.flatMap(rooted.manifest.objects, (o) => {
							const g = parseIdent(o.ident)
							return g.kind === "role" ? [g.name] : []
						})
					)
					assertThat(
						Arr.flatMap(crossingStatements, (s) => usage(s, internals)),
						multisetOf<string>(Arr.dedupe(Arr.filter(targetUsage, (r) => heldRoles.has(r)))),
						"the crossing grants USAGE on the internals schema to each role the target grants it to that the record holds, once"
					)
					/** A role the record holds, holding the login's privileges, its USAGE on the levels' schemas among them, that
					 * the target retires: the login's role and privileges restated under its name. */
					const [login] = Rec.values(rooted.logins)
					const retired = "relocate__retired"
					const loginObjects = Arr.filter(rooted.manifest.objects, (o) => {
						const g = parseIdent(o.ident)
						return (g.kind === "role" || g.kind === "privileges") && g.name === login
					})
					const withRetired: DeploySnapshot = {
						...rooted,
						manifest: {
							...rooted.manifest,
							objects: [
								...rooted.manifest.objects,
								...manifestUnderRoles(
									{ ...rooted.manifest, objects: loginObjects },
									new Map([[defined(login, "a login of the record"), retired]])
								).objects
							]
						}
					}
					/** The relocation alone: the crossing refuses the retired role's undeclared drop after it (renamed.ts
					 * refuseRecreation), which is no concern of its grants. */
					const retiring = relocated(
						installedState(withRetired),
						targetContent,
						internals,
						noRenames
					)
					const retiringUsage = Arr.flatMap([...retiring.carried, ...retiring.restated], (s) =>
						usage(s, internals)
					)
					assert.ok(
						Arr.isReadonlyArrayNonEmpty(retiringUsage),
						"the crossing grants USAGE on the internals schema it creates to the target's roles"
					)
					assert.ok(
						!Arr.contains(retiringUsage, retired),
						`a role the target retires, though it held USAGE where carried objects stood, is granted no USAGE on the internals schema: ${Arr.join(retiringUsage, ", ")}`
					)
					/** The record with every role under a name the target does not hold, as a record before its roles' renames: the
					 * crossing grants USAGE to each by its target name, after the renames (`restated`), and the statements before
					 * the renames (`carried`) name no role the record does not hold. */
					const formerRoles = new Map(Arr.map([...heldRoles], (r) => [r, `former_${r}`] as const))
					const renamedRecord = relocated(
						{
							...installedState(rooted),
							manifest: manifestUnderRoles(installedState(rooted).manifest, formerRoles)
						},
						targetContent,
						internals,
						{
							...noRenames,
							roles: new Map(Arr.map([...formerRoles], ([r, former]) => [former, r] as const))
						}
					)
					assertThat(
						Arr.flatMap(renamedRecord.restated, (s) => usage(s, internals)),
						multisetOf<string>(Arr.dedupe(Arr.filter(targetUsage, (r) => heldRoles.has(r)))),
						"a role the crossing renames is granted USAGE by its target name, after the renames"
					)
					const carriedText = Arr.map(renamedRecord.carried, printStatement)
					assert.deepEqual(
						Arr.filter([...heldRoles], (r) =>
							Arr.some(carriedText, (t) => Str.includes(`"${r}"`)(t) || Str.includes(` ${r}`)(t))
						),
						[],
						"no statement before the renames names a role by its target name"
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
					original: "\t\t\twas.name === target.name\n",
					replacement: "\t\t\ttrue\n",
					why: "The judge's marker's trigger keeps its former name `__judge`: the diff after the crossing reads the marker as changed, drops its table and creates it again (CrossingRecreates on grizzle 2248ec04's record, QTI's start)."
				},
				{
					file: "packages/engine/src/deploy/diff/relocate.ts",
					original:
						"\treturn new Set([...held].filter((role) => granted.has(roles.get(role) ?? role)))\n",
					replacement: "\treturn new Set([...held].filter((role) => granted.has(role)))\n",
					why: "A role the crossing renames after its grants is matched by its old name against the target's new one and granted nothing: QTI's crossing (every role renamed, timeback_lists__reader to qti__reader) creates its internals schema with no USAGE on it, and every login's Db meets 42501 until the next folder grants it."
				},
				{
					file: "packages/engine/src/deploy/diff/relocate.ts",
					original:
						"\tconst usageTo: ReadonlySet<string> = creates ? internalsUsage(previous, target, internals, roles) : new Set()\n",
					replacement:
						'\tconst usageTo: ReadonlySet<string> = creates ? new Set(previous.manifest.objects.flatMap((o) => { const g = parseIdent(o.ident); return g.kind === "role" ? [g.name] : [] })) : new Set()\n',
					why: "Every role the record holds gets USAGE on the whole internals schema, a role the target retires among them, from the crossing's commit until the next folder revokes it, and for good where that folder never runs."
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
