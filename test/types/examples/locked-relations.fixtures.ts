/**
 * What locked-relations.test.ts reads: each member of every login the README's program exports, with the relations one
 * call of it locks (adapter/public/compile.ts lockedRelationsOf), each login compiled under the snapshot generate
 * writes for its base serving it (test/support/compiled-served.ts compiledSnapshot).
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect } from "effect"
import { lockedRelationsOf } from "#adapter/public/compile.ts"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import type { LockedRelations } from "#compiler/plan/migration.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledSnapshot } from "#test/support/compiled-served.ts"
import { logins } from "#test/types/examples/generates.fixtures.ts"

/** A member of a README login, `<login> <role> <member>`, and the relations one call of it locks. */
export interface LockedMember {
	readonly member: string
	readonly locked: LockedRelations
}

/** Each member of every README login, in the logins' order, each role's members in its workload's order. */
export const lockedMembersItems: ReadonlyArray<LockedMember> = Arr.flatMap(logins, (login) => {
	const built = defined(builtLogin(login), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const locked = compiledSnapshot(built, owned, firstCodebook(rostersOf(owned))).pipe(
		Effect.flatMap((snapshot) => lockedRelationsOf(login, snapshot, login.workload)),
		Effect.orDie,
		Effect.runSync
	)
	return Arr.flatMap([...locked], ([role, members]) =>
		Arr.map([...members], ([member, l]) => ({
			member: `${login.name} ${role} ${member}`,
			locked: l
		}))
	)
})
