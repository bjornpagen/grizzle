/** What the property of group-reads.test.ts reads: its schemas, its space, and each case's draft. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { canonicalEquals } from "#compiler/core/canonical.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, relation, schema, unit, wholeEntriesOf } from "#compiler/public/schema.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { defineConfig } from "#index.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { file } from "#test/support/unit/cli/served-borrowed.fixtures.ts"

/** The rows `copy` reads: every Source row, or a document's notes. */
const Source = relation("Source", { id: int4, v: int4 }, ["id"])
const Written = relation("Written", { id: int4, v: int4 }, ["id"])
const Note = relation("Note", { doc: int4, k: int4 }, ["doc", "k"])

/**
 * How `copy` reads: `a scan`, every Source row inserted into Written, call-numeric's `record`; or `a group by a
 * non-key`, every note of document :from inserted at document :to, world-instances' `copy`.
 */
type Shape = "a scan" | "a group by a non-key"

/**
 * Whether the read is racy, the fixtures' shape before the READ COMMITTED cutover: a role inserts Source, or Note sits
 * in no unit; else held, Source written by no role, or Note under the unit Doc.
 */
type Held = "racy" | "held"

interface Drawn {
	readonly shape: Shape
	readonly held: Held
}

export const drawnGen: Gen<Drawn> = (s) => ({
	shape: s.draw(element(["a scan", "a group by a non-key"] as const)),
	held: s.draw(element(["racy", "held"] as const))
})

export type GroupReadFeature = `${Shape}, ${Held}`

/** The fault the borrow rules refuse each racy shape's read with (analysis/isolation/seals.ts sealOf). */
const refusedAs = {
	"a scan": { relation: "Source", detail: "it reads rows of no one group" },
	"a group by a non-key": {
		relation: "Note",
		detail: "its group by doc is neither a family's counted members nor a whole declared key"
	}
} as const satisfies Record<Shape, { readonly relation: string; readonly detail: string }>

/** The schema of a case and its login, whose writer runs the member `copy` under the case's inserts. */
const worldOf = (drawn: Drawn) => {
	switch (drawn.shape) {
		case "a scan": {
			const S = schema("GroupReads", [Source, Written], [])
			const writer = role(S, "writer", wholeEntriesOf(S), {
				writes:
					drawn.held === "racy" ? { Source: "insert", Written: "insert" } : { Written: "insert" },
				contexts: [],
				scope: {}
			})
			const copy = ChangeSet.empty(writer).insert(
				Written,
				query(writer).rule((r) => {
					const { id, v: value } = v(Source, "source")
					return r.match(Source, { id, v: value }).find({ id, v: value })
				})
			)
			return {
				S,
				app: login(S, "app", [writer], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(writer, { copy })]
				})
			}
		}
		case "a group by a non-key": {
			const S = schema(
				"GroupReads",
				[Note],
				drawn.held === "racy" ? [] : [unit("Doc", { doc: int4 }, "keyed")]
			)
			const writer = role(S, "writer", wholeEntriesOf(S), {
				writes: { Note: "insert" },
				contexts: [],
				scope: {}
			})
			const copy = ChangeSet.empty(writer).insert(
				Note,
				query(writer).rule((r) => {
					const { k } = v(Note, "note")
					return r.match(Note, { doc: param("from", int4), k }).find({ doc: param("to", int4), k })
				})
			)
			return {
				S,
				app: login(S, "app", [writer], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(writer, { copy })]
				})
			}
		}
	}
}

/**
 * One case: its schema configured with one login whose writer runs `copy`, drafted as generate drafts it (draftSchema),
 * its flight proved by the borrow rules. A racy read is refused at `copy` (BorrowRefused) with its shape's fault, a
 * `borrow` at the read relation naming why it is unsealed; a held one is served.
 */
export const runDrafted = (drawn: Drawn, c: Case<GroupReadFeature>) =>
	Effect.gen(function* () {
		c.note(`${drawn.shape}, ${drawn.held}`)
		const { S, app } = worldOf(drawn)
		const config = yield* Effect.flatMap(
			resolveConfig(
				defineConfig({
					installations: () => Promise.resolve({ schemas: [S], logins: [app] }),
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
		const draft = yield* Effect.result(
			draftSchema(
				compiled,
				emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
				[],
				noDeclarations,
				silentPhases
			)
		)
		if (drawn.held === "held") {
			assert.ok(
				Result.isSuccess(draft) && draft.success.served.kind === "logins",
				`${Formatter.format(drawn)}: a held read is served, where ${Result.isFailure(draft) ? draft.failure.message : "its schema plans no login"}`
			)
			return
		}
		const error =
			Result.isFailure(draft) && draft.failure.reason._tag === "DraftRefused"
				? draft.failure.reason.error.reason
				: undefined
		const expected = refusedAs[drawn.shape]
		assert.ok(
			error?._tag === "BorrowRefused" &&
				Arr.some(
					error.refused,
					({ member, faults }) =>
						canonicalEquals(member.member, { kind: "workload", name: "copy" }) &&
						Arr.some(
							faults,
							(f) =>
								f.kind === "borrow" &&
								f.relation === expected.relation &&
								f.detail === expected.detail
						)
				),
			`${Formatter.format(drawn)}: a racy read is refused at ${expected.relation}, "${expected.detail}", where ${Result.isFailure(draft) ? draft.failure.message : "it is served"}`
		)
	})
