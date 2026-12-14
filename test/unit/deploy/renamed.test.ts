/**
 * The crossing to installation keys carries an installation by renaming in place (deploy/diff/renamed.ts), never by
 * dropping and creating: refuseRecreation refuses a crossing that drops a schema, a table, a view or a role its record
 * holds, and a folder after it that drops one no declaration ends; and renamedInPlace reads the record as the database
 * stands once its schemas are renamed.
 *
 * - **Property (refusal):** over one relation X of an installation keyed `qti`, its level's table moved to another
 *   schema as a drop and a create (the level change `qti.x` to `qti_content.x` drafted without a rename), in the
 *   crossing or in the folder after it, its drop declared or not: refused, CrossingRecreates naming the table, in the
 *   crossing whatever is declared, after it exactly where the drop of X is undeclared.
 * - **Property (rename):** each generated schema's record, each level's schema and each schema of whole views renamed
 *   to a fresh name: the record renamedInPlace leaves is the record with every occurrence of each old schema name, as a
 *   name or as an identity's schema, replaced by its new one; its statements are one ALTER SCHEMA ... RENAME TO a
 *   schema, levels first.
 * - **Oracle:** specification (refusal); second implementation, a replacement over the record's JSON text (rename).
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Space } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { parseDeclaredName } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { type Declarations, draftedStatements } from "#compiler/deploy/diff/plan.ts"
import { planMigration } from "#compiler/deploy/render/generate.ts"
import { refuseRecreation, renamedInPlace } from "#compiler/deploy/diff/renamed.ts"
import { finishSnapshot, targetState } from "#compiler/deploy/snapshot/build.ts"
import { installedState } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot, InstallationState } from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { parseIdent, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { atKey } from "#test/support/kernel/naming.ts"
import {
	compile,
	draftedAt,
	fromEmpty,
	generate,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

/** The record a schema compiles to at the key `key`, as a committed snapshot of it reads. */
const recordOf = (desc: Parameters<typeof compile>[0], key: string): InstallationState => {
	const installation = compile(desc, {
		schema: atKey(key),
		logins: [],
		extensions: [],
		codes: firstCodes
	})
	const content = succeeded(
		targetState({ installation, checks: lawChecks(installation) }),
		"the installation's content"
	)
	return installedState(succeeded(finishSnapshot(content), "the snapshot"))
}

/** Where a drop and a create of X's table run, and whether X's drop is declared. */
type Moved = { readonly where: "crossing" | "next"; readonly declared: boolean }

type RefusalFeature = "in the crossing" | "after it, undeclared" | "after it, declared"

const loc = SourceLoc("the crossing to installation keys", [])

/** A drop and a create moving X's table out of its level's schema refuse the crossing, and the folder after it where
 * X's drop is undeclared. */
export const aDropAndACreateOfAHeldTableRefuseTheCrossingAndAnUndeclaredDropAfterIt = property.exhaust(
	finite(
		(source): Moved => ({
			where: source.draw(element(["crossing", "next"] as const)),
			declared: source.draw(element([false, true] as const))
		})
	),
	{
		box: "X(id) keyed `qti`: its table dropped from its level's schema and created in `qti_content`, in the crossing or after it, X's drop declared or not",
		needs: {},
		situations: ["in the crossing", "after it, undeclared", "after it, declared"],
		check:
			(_, c: Case<RefusalFeature>) =>
			({ where, declared }: Moved) =>
				Effect.sync(() => {
					c.note(
						where === "crossing"
							? "in the crossing"
							: declared
								? "after it, declared"
								: "after it, undeclared"
					)
					const X = relation("X", { id: int4 }, ["id"])
					const record = recordOf(schema("Qti", [X], []), "qti")
					const x = record.theory.relations["X"]
					const table = Arr.flatMap(record.manifest.objects, (o) => {
						const [s] = o.ddl
						return s?.kind === "createTable" && x !== undefined && s.table.name === x.ident ? [s] : []
					})
					const [create] = table
					if (create === undefined) {
						return assert.fail("the record holds X's table")
					}
					const moved: ReadonlyArray<SqlStatement> = [
						{ kind: "drop", object: "TABLE", name: create.table, ifExists: false },
						{ ...create, table: { schema: "qti_content", name: create.table.name } }
					]
					const declarations: Declarations = {
						renames: [],
						drops: declared
							? [{ kind: "relation", relation: succeeded(parseDeclaredName("X"), "X") }]
							: [],
						writes: []
					}
					const refused = refuseRecreation(
						loc,
						where === "crossing" ? moved : [],
						where === "crossing" ? [] : moved,
						record,
						record,
						declarations
					)
					const name = `${create.table.schema}.${create.table.name}`
					if (where === "next" && declared) {
						assert.ok(refused.ok, "a declared drop of X after the crossing is the draft's to make")
						return
					}
					assert.ok(!refused.ok, `the drop of ${name} is refused`)
					if (!refused.ok) {
						const e = refused.error.reason
						assert.deepEqual(
							e._tag === "CrossingRecreates" ? [e.object, e.name, e.arm] : [e._tag],
							["table", name, "recreated"],
							"refused as CrossingRecreates naming the table, recreated"
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "a crossing drops nothing its record holds; the folder after it drops only what a declaration ends"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/renamed.ts",
				original: "\treturn Result.flatMap(first(crossing, next, original, new Set()), () =>\n",
				replacement:
					"\treturn Result.flatMap(first(crossing, next, original, declaredDropIdents(original, declarations)), () =>\n",
				why: "A declared drop passes in the crossing itself: the crossing, which carries an installation in place, drops X's table and its rows."
			},
			{
				file: "packages/engine/src/deploy/diff/renamed.ts",
				original: "\t\tfirst(next, [], crossed, declaredDropIdents(crossed, declarations))\n",
				replacement: "\t\tfirst([], [], crossed, declaredDropIdents(crossed, declarations))\n",
				why: "The folder after the crossing drops X's table undeclared, the level change drafted as a drop and a create, its rows lost."
			}
		]
	}
)

/** What a drop and a create after the crossing rebuild: a table grizzle makes in the internals schema (as a judge's log
 * of a former layout was), whose rows no migration draws again; or a view, its definition alone. */
type Rebuilt = "a grizzle table" | "a retired grizzle table" | "a view"

/** A drop and a create of a table grizzle makes are refused after the crossing as a declared table's are: its rows are
 * state no migration draws again, removed by hand; a view's are the diff's to make. */
export const aGrizzleTableIsStateAndAViewIsRebuiltAfterTheCrossing = property.exhaust(
	finite((source): Rebuilt =>
		source.draw(element(["a grizzle table", "a retired grizzle table", "a view"] as const))
	),
	{
		box: "X(id) keyed `qti`: a table of its internals schema dropped and created again, or a view `steep` dropped",
		needs: {},
		situations: ["a grizzle table", "a retired grizzle table", "a view"],
		check:
			(_, c: Case<Rebuilt>) =>
			(rebuilt: Rebuilt) =>
				Effect.sync(() => {
					c.note(rebuilt)
					const X = relation("X", { id: int4 }, ["id"])
					const record = recordOf(schema("Qti", [X], []), "qti")
					const internal = Arr.flatMap(record.manifest.objects, (o) => {
						const [st] = o.ddl
						return st?.kind === "createTable" && Str.startsWith("__grizzle_")(st.table.schema)
							? [st]
							: []
					})
					const [create] = internal
					if (create === undefined) {
						return assert.fail("the record holds a table grizzle makes in its internals schema")
					}
					const table = create.table
					const dropped: SqlStatement = { kind: "drop", object: "TABLE", name: table, ifExists: false }
					const moved: ReadonlyArray<SqlStatement> =
						rebuilt === "a grizzle table"
							? [dropped, create]
							: rebuilt === "a retired grizzle table"
								? [dropped]
								: [
									{
										kind: "drop",
										object: "VIEW",
										name: { schema: table.schema, name: "steep" },
										ifExists: false
									}
								]
					const noDeclarations: Declarations = { renames: [], drops: [], writes: [] }
					const refused = refuseRecreation(loc, [], moved, record, record, noDeclarations)
					if (rebuilt === "a view") {
						assert.ok(refused.ok, "a view dropped after the crossing loses nothing and is not refused")
						return
					}
					assert.ok(!refused.ok, `${rebuilt}, dropped after the crossing, is refused`)
					if (!refused.ok) {
						const e = refused.error.reason
						assert.deepEqual(
							e._tag === "CrossingRecreates" ? [e.object, e.name, e.arm] : [e._tag],
							[
								"table",
								`${table.schema}.${table.name}`,
								rebuilt === "a retired grizzle table" ? "retired" : "recreated"
							],
							"refused as CrossingRecreates naming the table and its arm: recreated where created again, retired where the target holds nothing to carry it to"
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "every schema, role and table but a stored derived relation's holds state the crossing keeps; a view does not"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/renamed.ts",
				original:
					"\t\t\t\treturn Result.err(crossingRecreates(at, d.object, d.name, again ? \"recreated\" : \"retired\"))\n",
				replacement:
					"\t\t\t\treturn Result.err(crossingRecreates(at, d.object, d.name, \"recreated\"))\n",
				why: "A retired judge log is refused as recreated: its fix sends the operator to declare a name the target has nowhere, never to remove it by hand at the old pin."
			},
			{
				file: "packages/engine/src/deploy/diff/renamed.ts",
				original:
					"\t\t\treturn g.kind === \"schema\" || g.kind === \"role\" || (g.kind === \"table\" && o.kind !== \"storedTable\")\n",
				replacement: "\t\t\treturn g.kind === \"schema\" || g.kind === \"role\"\n",
				why: "A table grizzle makes is no state: a judge's log of a former layout, which this grizzle no longer installs, is dropped after the crossing unseen, its history lost (95f9bdfb's judge log)."
			}
		]
	}
)

/** How a retired table's drop is stated: undeclared, or declared (`--drop !<schema>.<table>`). */
type RetiredDrop = "undeclared" | "declared"

/**
 * A retired table, one grizzle made that the target no longer holds (as 95f9bdfb's judge log), is dropped only where a
 * declaration names it, and its drop runs behind the guard that it holds no row: undeclared, the crossing's next folder
 * dropping it is refused CrossingRecreates `retired`; declared, refuseRecreation lets that drop through, and the folder
 * the draft writes drops it by the block that drops it only where it holds no row (sql/ast.ts DropRetiredTable).
 */
export const aRetiredTableIsDroppedOnlyDeclaredAndBehindItsEmptinessGuard = property.exhaust(
	finite((source): RetiredDrop => source.draw(element(["undeclared", "declared"] as const))),
	{
		box: "X(id) keyed `qti`, its record holding beside it a table of its internals schema the target no longer holds",
		needs: {},
		situations: ["undeclared", "declared"],
		check:
			(_, c: Case<RetiredDrop>) =>
			(stated: RetiredDrop) =>
				Effect.sync(() => {
					c.note(stated)
					const X = relation("X", { id: int4 }, ["id"])
					const installation = compile(schema("Qti", [X], []), {
						schema: atKey("qti"),
						logins: [],
						extensions: [],
						codes: firstCodes
					})
					const first = succeeded(
						generate({
							installation,
							name: "first",
							ordinal: draftedAt(1),
							previous: fromEmpty,
							declared: noDeclarations
						}),
						"the first draft"
					)
					const sessions = Arr.findFirst(
						first.snapshot.manifest.objects,
						(o) => o.kind === "sessions"
					).pipe(Option.getOrUndefined)
					const [create] = sessions?.ddl ?? []
					if (sessions === undefined || create?.kind !== "createTable") {
						return assert.fail("the record holds the sealed sessions' table")
					}
					const retired: ObjectName = { schema: create.table.schema, name: "judge_log_old" }
					const retiredObject = {
						...sessions,
						ident: qualifiedIdent("table", retired.schema, retired.name),
						ddl: [{ ...create, table: retired }, ...sessions.ddl.slice(1)]
					}
					const previous: DeploySnapshot = {
						...first.snapshot,
						manifest: {
							...first.snapshot.manifest,
							objects: [...first.snapshot.manifest.objects, retiredObject]
						}
					}
					const declarations: Declarations = {
						renames: [],
						drops: stated === "declared" ? [{ kind: "retired", schema: retired.schema, table: retired.name }] : [],
						writes: []
					}
					const drafted = succeeded(
						planMigration({ previous, installation, declared: declarations }),
						"the draft that drops the retired table"
					)
					const statements = Arr.flatMap(drafted.plan.steps, (st) => draftedStatements(st.draft))
					const record = installedState(previous)
					const refused = refuseRecreation(loc, [], statements, record, record, declarations)
					if (stated === "undeclared") {
						assert.ok(!refused.ok, "an undeclared drop of the retired table is refused")
						if (!refused.ok) {
							const e = refused.error.reason
							assert.deepEqual(
								e._tag === "CrossingRecreates" ? [e.object, e.name, e.arm] : [e._tag],
								["table", `${retired.schema}.${retired.name}`, "retired"],
								"refused CrossingRecreates `retired` naming the table"
							)
						}
						return
					}
					assert.ok(refused.ok, "a declared drop of the retired table is let through")
					assert.deepEqual(
						Arr.filter(
							statements,
							(st) =>
								(st.kind === "drop" || st.kind === "dropRetiredTable") &&
								Str.includes(retired.name)(printStatement(st))
						),
						[{ kind: "dropRetiredTable", table: retired }],
						"the retired table is dropped once, by the block that drops it only where it holds no row"
					)
				}),
		oracle: {
			kind: "specification",
			name: "a retired table is dropped only where declared, and only behind its emptiness guard"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\t\tthis.retired().has(qualifiedIdent(\"table\", table.schema, table.name))\n",
				replacement: "\t\t\t\t\tfalse\n",
				why: "A declared retired table is dropped by a plain DROP TABLE: a judge's log still holding history is dropped with it, its rows lost."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "\t\t\t\tif (retiredHeld(previous).has(ident)) {\n\t\t\t\t\tout.add(ident)\n",
				replacement: "\t\t\t\tif (false) {\n\t\t\t\t\tout.add(ident)\n",
				why: "A declared drop of a retired table is refused all the same: the operator who emptied it has no way to retire it."
			}
		]
	}
)

/** Each generated schema's record, its levels' schemas and schemas of whole views each renamed to a fresh name. */
const renamingSpace: Space<SchemaDesc> = (source) => generatedGen(source)

/** The schema names of `record` a rename may move: its levels' and its schemas of whole views. */
const renamable = (record: InstallationState): {
	readonly levels: ReadonlyArray<string>
	readonly wholeViews: ReadonlyArray<string>
} => {
	const levels = Arr.dedupe(Arr.map(record.levels, (l) => String(l.schema)))
	const wholeViews = Arr.dedupe(
		Arr.flatMap(record.manifest.objects, (o) => {
			const g = parseIdent(o.ident)
			return o.kind === "view" && "schema" in g && !levels.includes(g.schema) ? [g.schema] : []
		})
	)
	return { levels, wholeViews }
}

/** The test's model of a rename: every string of `value`, plain data, that is an old name, an identity of one
 * (`<kind>:<old>`), or that holds an identity's schema part `:<old>.`, with the new one in its place; every array and
 * record walked but a recorded function's reach, which names what its body's text names, a text PostgreSQL carries no
 * rename into (deploy/snapshot/recorded.ts transformRecorded). */
const replaced = (value: unknown, renames: ReadonlyMap<string, string>): unknown => {
	if (typeof value === "string") {
		const whole = renames.get(value)
		const [kind, part, ...more] = Str.split(value, ":")
		const named = part !== undefined && more.length === 0 ? renames.get(part) : undefined
		return whole !== undefined
			? whole
			: named !== undefined
				? `${kind}:${named}`
			: Arr.reduce([...renames], value, (text, [from, to]) =>
					Str.replaceAll(`:${from}.`, `:${to}.`)(text)
				)
	}
	if (Arr.isArray(value)) {
		return Arr.map(value, (v: unknown) => replaced(v, renames))
	}
	if (typeof value === "object" && value !== null) {
		return Rec.map(value as Record<string, unknown>, (v, k) => (k === "reach" ? v : replaced(v, renames)))
	}
	return value
}

/** A record renamed in place is the record with every name it renames replaced. */
export const aRecordRenamedInPlaceIsTheRecordWithEachRenamedSchemaReplaced = property.explore(
	renamingSpace,
	{
		needs: {},
		situations: [],
		budget: { floor: 10, steered: 0 },
		check: () => (desc) =>
			Effect.sync(() => {
				const record = recordOf(desc, "renamed")
				const { levels, wholeViews } = renamable(record)
				const schemas = new Map(Arr.map(levels, (s) => [s, `${s}_moved`] as const))
				const views = new Map(Arr.map(wholeViews, (s) => [s, `${s}_moved`] as const))
				const renamed = renamedInPlace(record, { schemas, wholeViews: views, roles: new Map() })
				assert.deepEqual<unknown>(
					renamed.previous.manifest,
					replaced(record.manifest, new Map([...schemas, ...views])),
					"the record under the new schema names"
				)
				assert.deepEqual(
					Arr.map(renamed.previous.levels, (l) => String(l.schema)),
					Arr.map(record.levels, (l) => schemas.get(String(l.schema)) ?? String(l.schema)),
					"each level's schema renamed"
				)
				assert.deepEqual(
					renamed.statements,
					Arr.map([...schemas, ...views], ([name, to]) => ({
						kind: "rename" as const,
						object: "SCHEMA" as const,
						name,
						to
					})),
					"one ALTER SCHEMA ... RENAME TO a schema, the levels' first"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the record's JSON text with each renamed schema's name replaced"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/renamed.ts",
				original:
					"\t\tddl: transformRecorded(o.ddl, hooks).map((s) => (isSchemaNamed(s) ? withSchemas(s, schema) : s)),\n",
				replacement: "\t\tddl: transformRecorded(o.ddl, hooks),\n",
				why: "A CREATE SCHEMA and a grant on a schema keep the old name: the diff after the crossing reads the level's schema as gone and drafts its DROP and its CREATE, every table in it lost."
			}
		]
	}
)
