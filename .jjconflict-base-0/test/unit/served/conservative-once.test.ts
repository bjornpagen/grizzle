/**
 * The conservative members a worlds session compiles beside a read's served members (test/support/worlds/execute
 * artifacts.ts sidedMembers) are compiled against its role's artifacts made once for every session under one snapshot
 * of one installation (sessionCompileOptions, one options value for each snapshot and declared name; artifactsOf, one
 * making for each schema and options value): the artifacts of the schema each query reads, its role. Before, each
 * session made its options again, each read made the artifacts again, and once more for each query it compiled and
 * each lowering of a paged one (compileTemplate), from the same schema under the same allocation and codes:
 * staff#school-admin's cases, whose sessions compile a read's members at every read action, spent 742 ms of CPU a case
 * over the 169 cases of seed 16 after its first two, with each login's programs already compiled through one compiler
 * (compiler-once.test.ts), and now spend 451 ms; services#analyst's, 690 ms a case over the 202 of seed 16 after its
 * first two before both, now 280 ms.
 *
 * The box: a schema of one relation, a role holding it whole, its workload a read of it and a paged read of it,
 * compiled under the login's snapshot; 1, 2 or 3 sessions under that snapshot, each reading once.
 *
 * Oracle: the counted calls of inputArtifacts (kernel/calls.ts callCounts) over the sessions' reads are 1, the role's
 * artifacts made once; each session's members send the statements and pages a read under options of its own (a fresh
 * value, whose artifacts it makes again) compiles; and each query's conservative lowering against the role's
 * artifacts, as rows and as a page, is the one compileTemplate compiles against the artifacts of the schema the query
 * reads.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { compileServed } from "#adapter/public/compile.ts"
import type { LoadedMember } from "#adapter/served/load.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { answered, paged, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { queryDescOf } from "#compiler/schema/protocol.ts"
import { servedSource } from "#compiler/served/read.ts"
import { servedSpine } from "#compiler/served/spine.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	compileTemplate,
	compileTemplateOver,
	type TestCompileOptions,
	testArtifacts
} from "#test/support/compile.ts"
import { compiledSnapshots } from "#test/support/compiled-served.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { sessionCompileOptions, sidedMembers } from "#test/support/worlds/execute/artifacts.ts"

/** The function that makes a schema's artifacts under a test's naming. */
const artifactSites = Object.freeze({
	inputArtifacts: {
		file: "test/support/compile.ts",
		name: "inputArtifacts"
	} satisfies CountedFunction
})

const Item = relation("Item", { id: int4, n: int4 }, ["id"])

const Items = schema("conservative_once", [Item], [])

const reader = role(Items, "reader", { Item }, { writes: {}, contexts: [], scope: {} })

/** The role's read of every Item. */
const items = query(reader).rule((r) => {
	const { id, n } = v(Item, "item")
	return r.match(Item, { id, n }).find({ id, n })
})

/** The role's paged read of every Item, by n then id. */
const window = query(reader)
	.rule((r) => {
		const { id, n } = v(Item, "item")
		return r.match(Item, { id, n }).find({ id, n })
	})
	.orderBy(["n", "asc"], ["id", "asc"])

const app = login(Items, "app", [reader], {
	connections: 1000,
	sla: { millis: 600_000 },
	workload: [workload(reader, { items: answered(items), window: answered(paged(window)) })]
})

/** Each read member's query, by its name in the workload. */
const queries: ReadonlyMap<string, unknown> = new Map<string, unknown>([
	["items", items],
	["window", window]
])

/** The conservative lowerings each read member's query is compiled to: its rows, and a paged member's page beside them. */
const lowerings: ReadonlyMap<string, ReadonlyArray<TestCompileOptions["read"]>> = new Map([
	["items", ["rows"] as const],
	["window", ["rows", "page"] as const]
])

/**
 * What a loaded read member sends: its read's statement, and a paged member's served page, the data a load builds its
 * program and page runtime from (its decoders, closures each load makes again, are no part of it).
 */
const sentOf = (member: LoadedMember | undefined) => {
	const loaded = defined(member, "a read member of the role")
	switch (loaded.kind) {
		case "read":
		case "key":
			return { spec: loaded.read.program.run.spec }
		case "paged":
			return { spec: loaded.read.program.run.spec, page: loaded.page.runtime.page }
		case "change":
			throw new Error(`${loaded.name} is no read`)
	}
}

/** The conservative lowering of `query` as served, as rows or a page, compiled by `compile`, on its delivered spine. */
const conservativeOf = (
	query: unknown,
	compiled: ReturnType<typeof compileTemplate>,
	what: string
): ReturnType<typeof servedSource> =>
	servedSource(
		succeeded(compiled, what).runs.conservative,
		servedSpine(queryDescOf(query, `${what}'s query`))
	)

/** Sessions under one snapshot compile a read's conservative members against its role's artifacts made once. */
export const sessionsUnderOneSnapshotMakeTheirRolesArtifactsOnce = property.exhaust(
	finite((source) => source.draw(element([1, 2, 3]))),
	{
		box: "one relation, a role reading it and paging it, 1, 2 or 3 sessions under the login's snapshot each reading once",
		needs: { calls: callCounting },
		situations: [],
		check: () => (sessions: number) =>
			Effect.gen(function* () {
				const built = defined(builtLogin(app), "a login built by login(...)")
				const owned = succeeded(built.base.content.owned(), "the login's base")
				const compiled = yield* Effect.orDie(
					compiledSnapshots(built, owned, firstCodebook(rostersOf(owned)))
				)
				const { file } = yield* Effect.orDie(compileServed(app, compiled.json, app.workload))
				const [sided, counted] = yield* callCounts(
					Effect.sync(() =>
						Array.from({ length: sessions }, () =>
							sidedMembers(
								file,
								reader.name,
								queries,
								reader,
								sessionCompileOptions(compiled.snapshot, "conservative_once")
							)
						)
					),
					artifactSites
				)
				assert.deepEqual(
					counted,
					{ inputArtifacts: 1 },
					`${String(sessions)} sessions under one snapshot make their role's artifacts once`
				)
				const own: TestCompileOptions = {
					...sessionCompileOptions(compiled.snapshot, "conservative_once")
				}
				const alone = succeeded(
					sidedMembers(file, reader.name, queries, reader, own),
					"a read's members under options of its own"
				)
				for (const each of sided) {
					const members = succeeded(each, "a session's read members")
					for (const name of queries.keys()) {
						assert.deepEqual(
							sentOf(members.conservative.get(name)),
							sentOf(alone.conservative.get(name)),
							`${name}'s conservative member sends what a read under options of its own compiles`
						)
						assert.deepEqual(
							sentOf(members.optimized.get(name)),
							sentOf(alone.optimized.get(name)),
							`${name}'s served member sends what a read under options of its own loads`
						)
					}
				}
				const artifacts = succeeded(testArtifacts(reader, own), "the role's artifacts")
				for (const [name, read] of queries) {
					for (const lowered of defined(lowerings.get(name), `${name}'s lowerings`)) {
						const at: TestCompileOptions = { ...own, read: lowered }
						assert.deepEqual(
							conservativeOf(
								read,
								compileTemplateOver(read, undefined, artifacts, at),
								`${name} against the role's artifacts`
							),
							conservativeOf(read, compileTemplate(read, undefined, at), `${name} on its own`),
							`${name}'s conservative ${at.read} lowering against the role's artifacts is its own schema's`
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the counted makings of the role's artifacts over the sessions' reads, one; what each session's members send, a read's under options of its own; each conservative lowering, its own schema's"
		},
		kept: [],
		kills: [
			{
				file: "test/support/worlds/execute/artifacts.ts",
				original: "Result.flatMap(artifactsOf(schema, options), (artifacts) => {",
				replacement: "Result.flatMap(toResult(testArtifacts(schema, options)), (artifacts) => {",
				why: "Each read makes its role's artifacts again, as before: 2 or 3 sessions under one snapshot make them once a session, and the property fails."
			},
			{
				file: "test/support/worlds/execute/artifacts.ts",
				original: ".getOrInsertComputed(snapshot, () => new Map())",
				replacement: ".getOrInsertComputed({ ...snapshot }, () => new Map())",
				why: "Each session makes its options again, as before: its reads miss the artifacts the sessions before it made under theirs, 2 or 3 sessions make them once a session, and the property fails."
			},
			{
				file: "test/support/worlds/execute/artifacts.ts",
				original: "toResult(compileTemplateOver(query, undefined, artifacts, options)),",
				replacement:
					"toResult(compileTemplateOver(query, undefined, Result.getOrThrow(toResult(testArtifacts(schema, options))), options)),",
				why: "Each read query's conservative lowering makes the artifacts again, as compileTemplate did: one session's read makes them twice, and the property fails."
			},
			{
				file: "test/support/worlds/execute/artifacts.ts",
				original: 'compileTemplateOver(query, undefined, artifacts, { ...options, read: "page" })',
				replacement:
					'compileTemplateOver(query, undefined, Result.getOrThrow(toResult(testArtifacts(schema, options))), { ...options, read: "page" })',
				why: "Each paged query's page lowering makes the artifacts again, as compileTemplate did: one session's read makes them twice, and the property fails."
			}
		]
	}
)
