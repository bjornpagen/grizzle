/**
 * What the README's budget ratchets read (locked-relations.test.ts, cold-plans.test.ts): each member of every login the
 * README's program exports, with the relations one call of it locks (adapter/public/compile.ts lockedRelationsOf) and
 * what a session's first call of it compiles and plans (coldPlansOf), each login compiled once, under the snapshot
 * generate writes for its base serving it (test/support/compiled-served.ts compiledSnapshot).
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect } from "effect"
import { coldPlansOf, lockedRelationsOf } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import type { ColdPlans, LockedRelations } from "#compiler/plan/migration.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"
import { logins } from "#test/types/examples/generates.fixtures.ts"

/** A member of a README login, `<login> <role> <member>`, the relations one call of it locks and what a session's
 * first call of it compiles and plans. */
export interface BudgetMember {
	readonly member: string
	readonly locked: LockedRelations
	readonly cold: ColdPlans
}

/** Each member of every README login, in the logins' order, each role's members in its workload's order. */
export const budgetMembersItems: ReadonlyArray<BudgetMember> = Arr.flatMap(logins, (login) => {
	const built = defined(builtLogin(login), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const [locked, cold] = compiledSnapshot(built, owned, firstCodebook(rostersOf(owned))).pipe(
		Effect.flatMap((snapshot) =>
			Effect.all([
				lockedRelationsOf(login, snapshot, login.workload),
				coldPlansOf(login, snapshot, login.workload)
			])
		),
		Effect.orDie,
		Effect.runSync
	)
	assert.deepEqual(
		Arr.map([...cold], ([role, members]) => [role, [...members.keys()]] as const),
		Arr.map([...locked], ([role, members]) => [role, [...members.keys()]] as const),
		`${login.name}'s first plans and locked relations count the same members`
	)
	return Arr.flatMap([...locked], ([role, members]) =>
		Arr.map([...members], ([member, l]) => ({
			member: `${login.name} ${role} ${member}`,
			locked: l,
			cold: defined(
				cold.get(role)?.get(member),
				`the first plans of ${login.name} ${role} ${member}`
			)
		}))
	)
})
