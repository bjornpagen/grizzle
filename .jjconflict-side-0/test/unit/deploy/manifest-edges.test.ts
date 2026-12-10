/**
 * A manifest's edges (physical/obligations/graph.ts namedEdges, the obligation graph's order, deploy/snapshot/build.ts
 * targetState): every object an object's statements name is one the edges create it after, so every reader of the
 * edges (the install order, the diff's orders over it, the drift check's replay and its proof digests) has it first.
 *
 * - **Property:** each schema drafted fresh, for every object of its manifest, every other object whose name the
 *   printed text of its replayed statements holds is reached from it by the edges, and every edge runs from an earlier
 *   object of the install order to a later one.
 * - **Oracle:** specification: the objects a statement names read off its printed text, each name quoted as grizzle
 *   prints it (test/support/migrate/proofs.ts printedNames), never off its tree; the closure over the edges as recorded.
 * - **Space:** generated schemas (install.fixtures.ts generatedGen), aimed at a set's schema (schemas.ts setsSchema, each
 *   version) whose table's CHECK and generated field cast a singleton's literal to the roster's bits domain, which no
 *   column of the table is typed by and only the casts name.
 * - **Features:** an object naming another, and a set's domain a table's cast names.
 *
 * And the record states each edge once (deploy/snapshot/recorded.ts RecordedObject `unnamed`): what it reads of a
 * compiled manifest's edges (createdAfter) is every edge the compile's manifest holds and no other, and what it states of
 * an object holds no edge its replayed statements name.
 *
 * - **Property:** each schema compiled, its target state's manifest (build.ts targetState) recorded (recordedManifest):
 *   the edges createdAfter reads off the record are the compile's edges as a set, and no object's `unnamed` holds one
 *   its replayed statements name (physical/obligations/graph.ts namedEdges over the record).
 * - **Oracle:** second implementation, the compile's own edges (ObligationGraph manifest), against the record's.
 * - **Space:** the same generated schemas.
 * - **Features:** an edge the record states, and an edge the record draws from its statements.
 *
 * And a renaming of the record (deploy/diff/aside.ts withNames, every relation renamed) renames the edges it reads and
 * gains or loses none: what it states is renamed by the same map its statements are, so what they name is renamed alike.
 *
 * - **Property:** each schema drafted fresh, every table of its record renamed (withNames): createdAfter over the
 *   renamed record is createdAfter over the record, each identity renamed as its object was.
 * - **Oracle:** specification: the record's own edges, each end mapped to the object at its place in the renamed record.
 * - **Space:** the same generated schemas.
 * - **Features:** an edge into a renamed table, and an edge named by a renamed table's name.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed, int, type Space } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { withNames } from "#compiler/deploy/diff/aside.ts"
import { targetState } from "#compiler/deploy/snapshot/build.ts"
import {
	createdAfter,
	recordedEdges,
	recordedManifest,
	replayedStatement
} from "#compiler/deploy/snapshot/recorded.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { namedEdges, parseIdent } from "#compiler/physical/obligations/graph.ts"
import { nameKey, type NameKey } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName } from "#test/support/kernel/naming.ts"
import {
	compile,
	type DeploySubject,
	draftChain,
	fromEmpty,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { printedNames } from "#test/support/migrate/proofs.ts"
import { setChanges, setsSchema } from "#test/support/unit/deploy/schemas.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

type EdgeFeature = "an object naming another" | "a set's domain a table's cast names"

/** Each version of the set's schema: its first, and each change of its table. */
const setsSpace: Space<DeploySubject> = (source) => {
	const versions = ["first", ...setChanges] as const
	return setsSchema(defined(versions[source.draw(int(0, versions.length - 1))], "a version"))
}

/** A generated schema, as a draft reads it. */
const generatedSpace: Space<DeploySubject> = (source) => generatedGen(source)

/**
 * Generated schemas, aimed at each situation at a set's schema: its table's CHECK names the roster's bits domain, so an
 * object names another and a set's domain a table's cast names, in every version.
 */
const edgeSpace = aimed(generatedSpace, {
	"an object naming another": setsSpace,
	"a set's domain a table's cast names": setsSpace
})

/** Every object a manifest's statements name is one its edges create it after, and the install order keeps every edge. Its rotating stream runs 40 cases, its count when it was written; its space is aimed at each of its situations (edgeSpace), so its steered phase is one case per situation, derived. */
export const everyObjectAStatementNamesIsOneItsEdgesCreateItAfter = property.explore(edgeSpace, {
	needs: {},
	budget: { floor: 10 },
	check: (_, c: Case<EdgeFeature>) => (desc) =>
		Effect.sync(() => {
			const [drafted] = draftChain(
				[
					{
						desc,
						options: { schema: atName("edges"), logins: [], extensions: [], codes: firstCodes },
						declared: noDeclarations
					}
				],
				fromEmpty
			)
			const snapshot = defined(drafted, "a draft").snapshot
			const place = new Map(Arr.map(snapshot.manifest.objects, (o, at) => [o.ident, at] as const))
			const recorded = createdAfter(snapshot.manifest)
			const after = new Map<string, ReadonlyArray<string>>()
			for (const o of snapshot.manifest.objects) {
				const created = defined(recorded.get(o.ident), o.ident)
				for (const from of created) {
					assert.ok(
						defined(place.get(from), from) < defined(place.get(o.ident), o.ident),
						`${from} before ${o.ident} in the install order`
					)
				}
				after.set(o.ident, created)
			}
			/** Every object `ident` is created after, through the edges. */
			const closure = (ident: string): ReadonlySet<string> => {
				const reached = new Set<string>()
				const pending = [...(after.get(ident) ?? [])]
				for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
					if (!reached.has(at)) {
						reached.add(at)
						for (const from of after.get(at) ?? []) {
							pending.push(from)
						}
					}
				}
				return reached
			}
			for (const [ident, named] of printedNames(snapshot)) {
				const reached = closure(ident)
				for (const name of named) {
					c.note("an object naming another")
					assert.ok(reached.has(name), `${ident} names ${name}, which its edges create it after`)
					if (
						parseIdent(ident).kind === "table" &&
						parseIdent(name).kind === "domain" &&
						Str.includes("_bits_")(name)
					) {
						c.note("a set's domain a table's cast names")
					}
				}
			}
		}),
	oracle: {
		kind: "specification",
		name: "the objects a statement names, read off its printed text by each object's quoted name, against the edges' closure"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/obligations/graph.ts",
			original: '\t\t\t\tobject("type", t.schema, t.name)\n',
			replacement: "",
			why: "No edge runs from a type a cast or a literal names, so a table whose CHECK casts to a set's bits domain, which no column of it is typed by, is created after no edge of the domain, and every reader of the edges (the replay among them) may build the table without it."
		}
	]
})

type RecordFeature = "an edge the record states" | "an edge the record draws from its statements"

/** Generated schemas, aimed at each of the record's situations at a set's schema, whose CHECK's cast a record draws
 * from its statements and whose objects' stated edges it states. */
const recordSpace = aimed(generatedSpace, {
	"an edge the record states": setsSpace,
	"an edge the record draws from its statements": setsSpace
})

/** The record states each edge of a compiled manifest once: createdAfter reads back exactly the compile's edges, and no
 * object's `unnamed` holds an edge its replayed statements name. */
export const theRecordStatesEachEdgeOnceAndReadsBackExactlyTheCompilesEdges = property.explore(
	recordSpace,
	{
		needs: {},
		budget: { floor: 10 },
		check: (_, c: Case<RecordFeature>) => (desc) =>
			Effect.sync(() => {
				const installation = compile(desc, {
					schema: atName("edges"),
					logins: [],
					extensions: [],
					codes: firstCodes
				})
				const { manifest } = succeeded(
					targetState({ installation, checks: lawChecks(installation) }),
					"the installation's content"
				)
				const record = recordedManifest(manifest)
				const edgeText = (e: { readonly from: string; readonly to: string }): string =>
					`${e.from} -> ${e.to}`
				assertThat(
					Arr.map(recordedEdges(record, createdAfter(record)), edgeText),
					setOf(Arr.dedupe(Arr.map(manifest.edges, edgeText))),
					"the edges read off the record are the compile's"
				)
				const replayed = Arr.map(record.objects, (o) => ({
					ident: o.ident,
					ddl: Arr.map(o.ddl, replayedStatement)
				}))
				const named = new Set(Arr.map(namedEdges(replayed, replayed), edgeText))
				for (const o of record.objects) {
					for (const from of o.unnamed) {
						c.note("an edge the record states")
						assert.ok(
							!named.has(edgeText({ from, to: o.ident })),
							`${o.ident}'s record states ${from}, which its statements name`
						)
					}
				}
				if (named.size > 0) {
					c.note("an edge the record draws from its statements")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the compile's own edges (physical/obligations/graph.ts ObligationGraph manifest), against those the record reads back"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/recorded.ts",
				original: "[...new Set([...o.unnamed, ...drawn])]",
				replacement: "[...o.unnamed]",
				why: "The record's readers read only what it states, so every edge its statements name (a view's tables, a column's domain, a function's argument types) is lost to the install order's readers, the drift check's replay and its proof digests."
			},
			{
				file: "packages/engine/src/deploy/snapshot/recorded.ts",
				original:
					"\t\tif (!defined(named.get(e.to), \"an edge's dependent among its manifest's objects\").has(e.from)) {",
				replacement: "\t\tif (true) {",
				why: "The record states every edge again beside the statements that name it, a copy of what its statements hold: manifest.json carries the named edges twice over."
			}
		]
	}
)

type RenameFeature = "an edge into a renamed table" | "an edge named by a renamed table's name"

/** Generated schemas, aimed at each renaming situation at a set's schema, whose table's CHECK names its domain. */
const renameSpace = aimed(generatedSpace, {
	"an edge into a renamed table": setsSpace,
	"an edge named by a renamed table's name": setsSpace
})

/** A renaming of the record renames the edges it reads, gaining and losing none. */
export const aRenamingOfTheRecordRenamesTheEdgesItReadsGainingAndLosingNone = property.explore(
	renameSpace,
	{
		needs: {},
		budget: { floor: 10 },
		check: (_, c: Case<RenameFeature>) => (desc) =>
			Effect.sync(() => {
				const [drafted] = draftChain(
					[
						{
							desc,
							options: { schema: atName("edges"), logins: [], extensions: [], codes: firstCodes },
							declared: noDeclarations
						}
					],
					fromEmpty
				)
				const snapshot = defined(drafted, "a draft").snapshot
				const tables = Arr.flatMap(snapshot.manifest.objects, (o) => {
					const parsed = parseIdent(o.ident)
					return parsed.kind === "table" ? [parsed] : []
				})
				const relations = new Map<NameKey, string>(
					Arr.map(
						tables,
						(t) => [nameKey({ schema: t.schema, name: t.name }), `${t.name}_r`] as const
					)
				)
				const renamed = withNames(snapshot, { relations, types: new Map(), keys: new Map() })
				const identOf = new Map(
					Arr.map(snapshot.manifest.objects, (o, at) => [
						o.ident,
						defined(renamed.manifest.objects[at], "the object at its place").ident
					])
				)
				const renamedIdent = (ident: string): string => defined(identOf.get(ident), ident)
				const before = createdAfter(snapshot.manifest)
				const after = createdAfter(renamed.manifest)
				for (const o of snapshot.manifest.objects) {
					const expected = Arr.map(defined(before.get(o.ident), o.ident), renamedIdent)
					const read = defined(after.get(renamedIdent(o.ident)), renamedIdent(o.ident))
					assertThat(read, setOf(expected), `${o.ident}'s edges, renamed`)
					for (const from of read) {
						if (
							parseIdent(renamedIdent(o.ident)).kind === "table" &&
							renamedIdent(o.ident) !== o.ident
						) {
							c.note("an edge into a renamed table")
						}
						if (parseIdent(from).kind === "table" && Str.endsWith("_r")(from)) {
							c.note("an edge named by a renamed table's name")
						}
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the record's own edges, each end mapped to the object at its place in the renamed record"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/aside.ts",
				original: "\t\tunnamed: renamedUnnamed(o, ident)\n",
				replacement: "\t\tunnamed: o.unnamed\n",
				why: "A renaming leaves what the record states under the names before it, so every stated edge into a renamed table names no object of the renamed record."
			}
		]
	}
)
