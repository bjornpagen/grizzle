/** What the property of declared-step-cost.test.ts reads: its sizes, a size's cost, and the law over them. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { fileSteps } from "#adapter/migrate/apply.ts"
import { internalsSchema } from "#compiler/core/identity.ts"
import { levelsRoot } from "#compiler/deploy/snapshot/types.ts"
import { checkpoint } from "#compiler/physical/ddl/immutable.ts"
import { readMeta } from "#compiler/plan/migrate.ts"
import { splitStatements } from "#compiler/plan/migration.ts"
import { natural } from "#compiler/public/fields.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { countedAt } from "#test/support/advice.ts"
import { succeeded } from "#test/support/assert.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import {
	column,
	docTree,
	docTreeOf,
	nodeTable,
	type StoredDocument,
	storedInsert,
	type TreeCase,
	treePlaceholder,
	withDataStep
} from "#test/support/migrate/keyed-tree.ts"
import { asDrafted, compile, draftedAt, fromSnapshot, generate } from "#test/support/migrate/kit.ts"
import { review, standingOfText, takeEvery, unterminated } from "#test/support/migrate/review.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { apply, noFurther, openMigrator } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The shapes of the box: a chain of n nodes, each the parent of the next, or a star, one root over n − 1 children. */
export const shapes = ["a chain", "a star"] as const

type Shape = (typeof shapes)[number]

/**
 * The pg_class states the tree stands in once its rows are stored (test/support/advice.ts PgClassState), each as
 * production leaves one: never vacuumed, its size read off its file; counted empty, its pages counted and no row, as a
 * VACUUM another session runs while the load is open counts it, where every path costs about a row and the planner's
 * own choice of a foreign key's validation is a nested loop that reads the tree again for each node.
 */
export const states = ["never vacuumed", "counted empty"] as const

type State = (typeof states)[number]

/** The sizes of the box, each a multiple of the smallest, n: n, 2n and 4n nodes. */
export const scales = [1, 2, 4] as const

export type Scale = (typeof scales)[number]

/** A case of the box: one shape, whose forest the case runs at every size, stood in one state. */
interface Tree {
	readonly shape: Shape
	readonly state: State
}

/** What a case reaches: its shape in its state at its size. */
export type Situation = `${Shape}, ${State}, at ${Scale}n`

export const situationOf = (tree: Tree, scale: Scale): Situation =>
	`${tree.shape}, ${tree.state}, at ${scale}n`

export const treeGen: Gen<Tree> = (source) => ({
	shape: source.draw(element(shapes)),
	state: source.draw(element(states))
})

/** The nodes of the smallest size, n: 2n and 4n follow. */
export const smallest = 200

/** A document of `shape` with `size` nodes, each node's kind its start's residue modulo four. */
const documentOf = (shape: Shape, size: number): StoredDocument => {
	const below = indices(size - 1)
	return {
		parents: shape === "a chain" ? below : Arr.map(below, () => 0),
		kinds: Arr.map(indices(size), (i) => i % 4)
	}
}

/** What one size's declared data step cost: the rows its statements read, the step's and its folder's through the
 * end of Structure, the foreign key's validation among them. */
export interface Cost {
	readonly size: number
	readonly rows: number
}

/** The schema's next version: the stored tree with a relation beside it, a change that drafts a folder. */
const besideNode = relation("Note", { id: natural }, ["id"], [])

/**
 * The data step a reviewer writes, declared `--writes Node(kind, parentKind)`: every node's kind moved by four, and
 * every member's copy of its parent's kind with it, a root's copy its start, so the tree's owner axis, which copies the
 * kind of each node's parent into its parentKind and references the parent's (doc, start, kind), holds before the step
 * and after it, and the step rewrites a referenced column of every row.
 */
const dataStep = (table: string): ReadonlyArray<string> => [
	`UPDATE ${table} SET ${column("kind")} = ${column("kind")} + 4, ${column("parentKind")} = CASE WHEN ${column("start")} > 0 THEN ${column("parentKind")} + 4 ELSE ${column("parentKind")} END;`
]

/** The rows every table and index of `schema` returned in the transaction so far (pg_stat_get_xact_tuples_returned). */
const rowsRead = (schema: string): string =>
	`SELECT COALESCE(pg_catalog.sum(pg_catalog.pg_stat_get_xact_tuples_returned(c.oid)), 0)::text FROM pg_catalog.pg_class AS c WHERE c.relnamespace = '"${schema}"'::pg_catalog.regnamespace AND c.relkind IN ('r', 'i')`

/** A step of a folder's transaction as the runner sends it: an advice set, or a statement of a file. */
type Sent =
	| { readonly kind: "advise"; readonly advice: string }
	| { readonly kind: "statement"; readonly sql: string }

/**
 * One size's cost: the stored tree installed and its forest of one document of `shape` stored, stood in `state`, then the next version's
 * folder, drafted declaring the step's writes, its step written after its SET CONSTRAINTS ALL IMMEDIATE (withDataStep),
 * run in one transaction through the end of its Structure file, the rows its statements read counted from the step's
 * first statement on, and rolled back.
 */
export const costAt = ({ shape, state }: Tree, size: number) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const tree = docTree()
			yield* Effect.addFinalizer(() =>
				Effect.orDie(
					substrate.admin.query(
						`DROP SCHEMA IF EXISTS "${levelsRoot(tree.snapshot.levels).schema}", "${internalsSchema(levelsRoot(tree.snapshot.levels).schema)}" CASCADE`,
						[]
					)
				)
			)
			const m = yield* openMigrator(substrate, substrate.owner)
			yield* apply(m, { snapshot: tree.snapshot, folders: [tree.folder] }, noFurther)
			const c: TreeCase = { documents: [documentOf(shape, size)], roots: [0] }
			yield* transaction(substrate.admin, [storedInsert(tree, c)])
			const table = nodeTable(tree.snapshot)
			if (state === "counted empty") {
				yield* substrate.admin.queryValues(countedAt(table, 0), [])
			}
			const g = succeeded(
				generate({
					previous: fromSnapshot(tree.snapshot),
					installation: compile(docTreeOf([besideNode]), asDrafted),
					name: "declared",
					ordinal: draftedAt(1),
					declared: {
						renames: [],
						drops: [],
						writes: [
							{
								relation: parsedName("Node"),
								fields: [parsedName("kind"), parsedName("parentKind")]
							}
						]
					}
				}),
				"the next version drafts declaring the step's writes"
			)
			const step = dataStep(table)
			const reviewed = review(withDataStep(g, step), { decide: takeEvery, value: treePlaceholder })
			const meta = succeeded(readMeta(g.folder.metaText), "the next version's meta.json read")
			const through = Option.getOrThrowWith(
				Arr.findFirstIndex(reviewed.files, (f) => Str.endsWith("-structure.sql")(f.name)),
				() => new Error("the folder holds a Structure file")
			)
			/** The folder's statements through the end of its Structure file as the runner sends them (apply.ts
			 * fileSteps). */
			const sent = Arr.flatMap(reviewed.files.slice(0, through + 1), (f): ReadonlyArray<Sent> => {
				const written = splitStatements(new ChunkView(f.text))
				const standing = standingOfText(meta, f)
				const steps = fileSteps(standing, written.length)
				assert.ok(
					!Arr.some(steps, (s) => s.kind === "bracket"),
					`${f.name}: a data step at the draft's slot stands in the draft's own bracket, never the runner's`
				)
				return [
					{ kind: "advise", advice: standing.advice },
					...Arr.flatMap(steps, (s): ReadonlyArray<Sent> => {
						switch (s.kind) {
							case "advise":
								return [s]
							case "statement":
								return [
									{ kind: "statement", sql: defined(written[s.index], "a statement of the file") }
								]
							case "checkpoint":
								return [{ kind: "statement", sql: checkpoint }]
							case "bracket":
								return []
						}
					})
				]
			})
			const stepText = Arr.map(step, unterminated)
			const pinned = yield* substrate.admin.pin
			yield* pinned.query("BEGIN", [])
			const run = Effect.gen(function* () {
				let from: number | undefined
				for (const x of sent) {
					if (x.kind === "advise") {
						yield* pinned.queryValues(
							"SELECT pg_catalog.set_config('pg_plan_advice.advice', $1::text, true)",
							[x.advice]
						)
						continue
					}
					if (from === undefined && stepText.includes(unterminated(x.sql))) {
						const [row] = yield* pinned.queryValues(
							rowsRead(levelsRoot(tree.snapshot.levels).schema),
							[]
						)
						from = Number(row?.[0])
					}
					yield* pinned.query(x.sql, [])
				}
				const [row] = yield* pinned.queryValues(
					rowsRead(levelsRoot(tree.snapshot.levels).schema),
					[]
				)
				return Number(row?.[0]) - defined(from, "the folder holds the declared data step")
			})
			const rows = yield* run.pipe(Effect.ensuring(Effect.ignore(pinned.query("ROLLBACK", []))))
			return { size, rows } satisfies Cost
		})
	)

/** The law over one shape's costs, by the size its case ran each at: its increment over the second doubling at most
 * twice its first, a cost of a fixed part and a part per row exactly twice, any term above linear more. */
export const linear = ({ shape, state }: Tree, costs: ReadonlyMap<Scale, Cost>): void => {
	const at = (scale: Scale): Cost =>
		defined(costs.get(scale), `the search ran ${shape}, ${state}, at ${scale}n`)
	const [n, twice, four] = [at(1), at(2), at(4)]
	assert.ok(
		four.rows - twice.rows <= 2 * (twice.rows - n.rows),
		`the declared data step over ${shape}, ${state}, reads rows faster than linearly: ${n.rows} at ${n.size} nodes, ${twice.rows} at ${twice.size}, ${four.rows} at ${four.size}`
	)
}
