/**
 * The compiles of one login under one snapshot, each of its programs apart, read through one compiler
 * (adapter/public/compile.ts servedCompiler, adapter/served/compile.ts snapshotCompiler) make each role's view (its
 * artifacts over the login's and the names its statements are read back by, program/workload/change.ts RoleViews) and
 * each reader's artifacts (program/workload/reads.ts RoleReaders) once for all of them, as one compile of the programs
 * together does: every compile reads every role's base, whichever programs its workload holds. Before, each compile
 * made every role's again, so a test that compiles a login's programs one at a time under its snapshot paid for the
 * whole login's roles at each program: staff#school-admin's cases, which compile each program a world runs apart
 * (test/support/worlds/execute/session.ts servedCompilerOf), spent 2,076 ms of CPU a case over the 169 cases of seed
 * 16 after its first two, and now spend 742 ms.
 *
 * The box: a schema of one relation, and a login of 1, 2 or 4 roles, each holding it whole and inserting into it, each
 * with a read of it and an insert of it, compiled under the login's snapshot program by program.
 *
 * Oracle: the counted statements of roleArtifacts and extractNames (kernel/calls.ts callCounts) over the programs'
 * compiles apart through one compiler are those of one compile of all of them together; and each program's file
 * compiled through the compiler is the file a compile of its own (compileServed) compiles.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { compileServed, servedCompiler } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { answered, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"

/** The functions that make a role's view and a reader's artifacts. */
const roleSites = Object.freeze({
	roleArtifacts: {
		file: "packages/engine/src/program/schema.ts",
		name: "roleArtifacts"
	} satisfies CountedFunction,
	extractNames: {
		file: "packages/engine/src/program/isolation/member-facts.ts",
		name: "extractNames"
	} satisfies CountedFunction
})

const Item = relation("Item", { id: int4, n: int4 }, ["id"])

const Items = schema("CompilerOnce", [Item], [])

/**
 * The login of `roles` roles, each holding Item whole and inserting into it, its workload each role's read of every
 * Item and insert of one, and each of those programs as a workload of its own.
 */
const loginOf = (roles: number) => {
	const all = nonEmpty(
		Array.from({ length: roles }, (_, at) =>
			role(
				Items,
				`role${String(at)}`,
				{ Item },
				{ writes: { Item: "insert" }, contexts: [], scope: {} }
			)
		),
		"the login's roles"
	)
	const programsOf = (each: (typeof all)[number], at: number) => ({
		[`items${String(at)}`]: answered(
			query(each).rule((r) => {
				const { id, n } = v(Item, "item")
				return r.match(Item, { id, n }).find({ id, n })
			})
		),
		[`add${String(at)}`]: ChangeSet.empty(each).insert(
			each.relations.Item,
			query(each).rule((r) => r.find({ id: param("id", int4), n: param("n", int4) }))
		)
	})
	const together = Arr.map(all, (each, at) => workload(each, programsOf(each, at)))
	return {
		app: login(Items, "app", all, {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: together
		}),
		together,
		apart: Arr.flatMap(all, (each, at) =>
			Arr.map(Rec.toEntries(programsOf(each, at)), ([name, program]) =>
				workload(each, { [name]: program })
			)
		)
	}
}

/** A login's programs compiled apart through one compiler make each role's view and reader as one compile of all does. */
export const aLoginsProgramsCompiledApartThroughOneCompilerMakeEachRolesViewOnce = property.exhaust(
	finite((source) => source.draw(element([1, 2, 4]))),
	{
		box: "one relation, a login of 1, 2 or 4 roles each reading it and inserting into it, its programs compiled apart under its snapshot",
		needs: { calls: callCounting },
		situations: [],
		check: () => (roles: number) =>
			Effect.gen(function* () {
				const { app, together, apart } = loginOf(roles)
				const built = defined(builtLogin(app), "a login built by login(...)")
				const owned = succeeded(built.base.content.owned(), "the login's base")
				const snapshot = yield* Effect.orDie(
					compiledSnapshot(built, owned, firstCodebook(rostersOf(owned)))
				)
				const [, once] = yield* callCounts(
					Effect.orDie(compileServed(app, snapshot, together)),
					roleSites
				)
				const compiler = servedCompiler(app, snapshot)
				const [files, counted] = yield* callCounts(
					Effect.orDie(Effect.forEach(apart, (each) => compiler.compileServed([each]))),
					roleSites
				)
				assert.deepEqual(
					counted,
					once,
					`${String(apart.length)} programs compiled apart through one compiler make each role's view and reader as one compile of all of them`
				)
				for (const [each, compiled] of Arr.zip(apart, files)) {
					const own = yield* Effect.orDie(compileServed(app, snapshot, [each]))
					assert.deepEqual(
						compiled.file,
						own.file,
						"a program's file through the compiler is its own compile's"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the counted statements of the roles' views and readers over the programs' compiles apart, those of one compile of all of them"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/compile.ts",
				original:
					"loginChangesOver(login.login, named, over.artifacts, over.installation, clock, over.views),",
				replacement:
					"loginChangesOver(login.login, named, over.artifacts, over.installation, clock, new RoleViews(over.artifacts)),",
				why: "Each compile makes every role's view again, as before: a login's 2k programs compiled apart make each of its k roles' artifacts and names 2k times, and the property fails."
			},
			{
				file: "packages/grizzle/src/adapter/served/compile.ts",
				original: "loginReadsOver(login.login, roles, over.artifacts, clock, over.readers),",
				replacement:
					"loginReadsOver(login.login, roles, over.artifacts, clock, new RoleReaders()),",
				why: "Each compile that reads makes its reader's artifacts again: a login of two or more roles' reads compiled apart make the one reader's artifacts once a read, and the property fails."
			},
			{
				file: "packages/grizzle/src/adapter/served/compile.ts",
				original: "const known = Arr.findFirst(overs, (o) => sameImports(o.served, imports))",
				replacement: "const known = Arr.findFirst(overs, () => false)",
				why: "Each compile makes its own artifacts over the snapshot and its own views and readers over them: every role's view is made again at each program, and the property fails."
			}
		]
	}
)
