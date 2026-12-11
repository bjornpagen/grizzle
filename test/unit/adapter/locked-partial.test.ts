/**
 * A member whose call reaches an application's declared function counts its locked relations partially: lockedRelationsOf
 * (adapter/public/compile.ts; engine program/planned.ts lockedRelations) answers `partial`, naming exactly the declared
 * functions the call reaches, beside what grizzle compiles of the call's locks, since a declared body, which grizzle
 * never reads, may lock a system catalog no count sees; and `counted`, a closed bound, where it reaches none.
 *
 * Box: reached-calls' worlds (test/pg/served/reached-calls.fixtures.ts), each role's programs reaching a declared
 * function in one way or none (its own head, a derived relation's definition, two down, a query entry's), each login
 * compiled under the snapshot generate writes for its base.
 *
 * Oracle: the planned-queries bound of the same members (plannedQueriesOf), whose walk reports each declared function a
 * call reaches (`declared`), the same walk lockedRelations counts past them.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { lockedRelationsOf, plannedQueriesOf } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { caseGen, worldOf } from "#test/pg/served/reached-calls.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"

type PartialFeature = "a member reaching a declared function" | "a member reaching none"

export const aMemberReachingADeclaredFunctionCountsItsLockedRelationsPartiallyNamingEach =
	property.explore(caseGen, {
		needs: {},
		situations: ["a member reaching a declared function", "a member reaching none"],
		check: (_, notes: Case<PartialFeature>) => (c) =>
			Effect.gen(function* () {
				const login = worldOf(c, "reached").login
				const built = defined(builtLogin(login), "a login built by login(...)")
				const owned = succeeded(built.base.content.owned(), "the login's base")
				const snapshot = yield* compiledSnapshot(built, owned, firstCodebook(rostersOf(owned)))
				const planned = yield* plannedQueriesOf(login, snapshot, login.workload)
				const locked = yield* lockedRelationsOf(login, snapshot, login.workload)
				for (const [role, members] of planned) {
					for (const [member, bound] of members) {
						const count = defined(locked.get(role)?.get(member), `${role} ${member}'s locks`)
						switch (bound.kind) {
							case "declared":
								assert.ok(
									count.kind === "partial",
									`${role} ${member} reaches a declared function: partial`
								)
								assert.deepEqual(
									count.kind === "partial" ? [...count.functions] : [],
									[...bound.functions],
									`${role} ${member} names each declared function it reaches`
								)
								notes.note("a member reaching a declared function")
								break
							case "bounded":
								assert.equal(count.kind, "counted", `${role} ${member} reaches none: counted`)
								notes.note("a member reaching none")
								break
						}
					}
				}
			}).pipe(Effect.orDie),
		oracle: {
			kind: "second-implementation",
			name: "the planned-queries bound's declared functions of the same members"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/planned.ts",
				original: '\t\t: { kind: "partial", compiled, functions: [first, ...rest] }\n',
				replacement: '\t\t: { kind: "counted", ...compiled }\n',
				why: "A member reaching a declared function counted as a closed bound: its body's catalog locks pass unseen."
			}
		]
	})
