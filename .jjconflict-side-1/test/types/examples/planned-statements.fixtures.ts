/**
 * What planned-statements.test.ts reads: each member of every login the README's program exports, with the
 * pg_stat_statements entries a warm call of it makes when it succeeds (adapter/public/compile.ts plannedQueriesOf),
 * its own statements and every statement of each function its commit's judges and upkeeps run, and the foreign keys
 * whose check probes each row it writes, which plan no statement (PlannedQueries `probes`), each login compiled
 * under the snapshot generate writes for its base serving it (test/support/compiled-served.ts compiledSnapshot).
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect } from "effect"
import { plannedQueriesOf } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"
import { logins } from "#test/types/examples/generates.fixtures.ts"

/** A member of a README login, `<login> <role> <member>`, and the entries a warm call of it makes when it succeeds and
 * the foreign keys whose check probes each row it writes (PlannedQueries `probes`): none where it reaches a declared
 * function, whose body's statements grizzle cannot count. */
export interface PlannedMember {
	readonly member: string
	readonly work: { readonly statements: number; readonly probes: number } | "declared"
}

/** Each member of every README login, in the logins' order, each role's members in its workload's order. */
export const plannedMembersItems: ReadonlyArray<PlannedMember> = Arr.flatMap(logins, (login) => {
	const built = defined(builtLogin(login), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const planned = compiledSnapshot(built, owned, firstCodebook(rostersOf(owned))).pipe(
		Effect.flatMap((snapshot) => plannedQueriesOf(login, snapshot, login.workload)),
		Effect.orDie,
		Effect.runSync
	)
	return Arr.flatMap([...planned], ([role, members]) =>
		Arr.map([...members], ([member, p]) => ({
			member: `${login.name} ${role} ${member}`,
			work:
				p.kind === "bounded"
					? { statements: p.warm.succeeds.queries, probes: p.probes }
					: ("declared" as const)
		}))
	)
})
