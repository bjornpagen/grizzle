/**
 * An index the target no longer has, on a relation that may hold rows, is dropped concurrently, once the target's
 * code is published, in a file of its own after publish, which runs no statement in a transaction: DROP INDEX CONCURRENTLY
 * IF EXISTS, never a plain DROP INDEX, which takes ACCESS EXCLUSIVE on its table and waits on every read of it (qti-pie
 * car P's MetadataString index over 21.7M rows, lane WRITE-COST, 2026-12-12). An index of a relation the migration
 * drops goes with the relation, in place.
 *
 * Box: T(id, b) served by a read at its b, which indexes T's b, beside U; the successor drops the read (T and its rows
 * stay), or drops T whole.
 *
 * Oracle: specification: in the first case the draft drops exactly one index, T's index of b, by DROP INDEX
 * CONCURRENTLY IF EXISTS in a no-transaction publish file; in the second no file drops T's index concurrently.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, String as Str } from "effect"
import type { Action } from "#compiler/deploy/diff/plan.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { servedOver } from "#test/support/compiled-served.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import {
	asDrafted,
	type CompileOver,
	type DeploySubject,
	compile,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { draftActions, draftFiles } from "#test/support/migrate/review.ts"

const successors = ["read dropped", "table dropped"] as const
type Successor = (typeof successors)[number]

/** The schema and its one read at `version`: T read by its b, which indexes T's b, then the read dropped (T stays) or
 * T dropped with it, U standing beside. */
const servingOf = (
	version: "first" | Successor
): { readonly schema: DeploySubject; readonly over: CompileOver } => {
	const T = relation("T", { id: int4, b: int4 }, ["id"])
	const U = relation("U", { id: int4 }, ["id"])
	const base = schema("Removed", version === "table dropped" ? [U] : [T, U], [])
	const byB = query(base).rule((r) => {
		const { id, b } = v(T, "t")
		return r
			.match(T, { id, b })
			.where(Logic.eq(b, param("b", int4)))
			.find({ id })
	})
	const byId = query(base).rule((r) => {
		const { id } = v(U, "u")
		return r.match(U, { id }).find({ id })
	})
	const programs = version === "first" ? { byB, byId } : { byId }
	return { schema: base, over: { ...asDrafted, ...servedOver(base, programs) } }
}

/** The draft from the first schema to `to`, each file with the statements it runs. */
const draft = (to: Successor) => {
	const was = servingOf("first")
	const first = succeeded(
		generate({
			installation: compile(was.schema, was.over),
			name: "first",
			ordinal: draftedAt(1),
			previous: fromEmpty,
			declared: noDeclarations
		})
	)
	const now = servingOf(to)
	const g = succeeded(
		generate({
			previous: fromSnapshot(first.snapshot),
			installation: compile(now.schema, now.over),
			name: "second",
			ordinal: draftedAt(2),
			declared:
				to === "table dropped"
					? { writes: [], renames: [], drops: [{ kind: "relation", relation: parsedName("T") }] }
					: noDeclarations
		})
	)
	return Arr.map(draftFiles(g), (file) => ({
		file,
		statements: Arr.flatMap(file.drafts, (d) =>
			Arr.flatMap(draftActions(d), (a: Action): ReadonlyArray<SqlStatement> =>
				a.kind === "statement" ? [a.statement] : []
			)
		)
	}))
}

/** A removed index on a relation that may hold rows is dropped concurrently in the last, no-transaction file. */
export const aRemovedIndexOfARelationThatMayHoldRowsIsDroppedConcurrentlyAfterPublish =
	property.exhaust(
		finite((source) => source.draw(element(successors))),
		{
			needs: {},
			situations: [],
			check: () => (to) =>
				Effect.sync(() => {
					const files = draft(to)
					const drops = Arr.flatMap(files, ({ file, statements }) =>
						Arr.flatMap(statements, (s) => (s.kind === "dropIndex" ? [{ file, s }] : []))
					)
					if (to === "table dropped") {
						assert.deepEqual(
							Arr.filter(drops, ({ s }) => s.concurrently),
							[],
							"an index of a dropped table goes with its table, no concurrent drop"
						)
						return
					}
					assert.equal(
						drops.length,
						1,
						`one index dropped: ${Formatter.format(Arr.map(drops, ({ s }) => s))}`
					)
					const [only] = drops
					if (only === undefined) {
						return assert.fail("one index is dropped")
					}
					assert.ok(
						!only.file.transaction &&
							only.file.phase === "publish" &&
							only.s.concurrently &&
							only.s.ifExists &&
							Str.includes("_ix_")(only.s.name.name),
						`T's index of b is dropped concurrently, if it exists, in a no-transaction publish file: ${Formatter.format(only.s)} in ${only.file.name}`
					)
				}),
			oracle: {
				kind: "specification",
				name: "a removed plain index on a relation that may hold rows drops CONCURRENTLY IF EXISTS in a no-transaction file after publish"
			},
			box: "T's index of b, removed with its read while T stays, or with T",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: '\t\t\t\t\tv.kind === "index" &&\n',
					replacement: '\t\t\t\t\tv.kind === "uniqueIndex" &&\n',
					why: "A removed plain index is dropped in place in publish.removed, a plain DROP INDEX in a transaction: no file drops it concurrently and the property fails."
				}
			]
		}
	)
