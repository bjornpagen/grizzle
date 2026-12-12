/**
 * What laws-stored.test.ts reads: each derived relation the installation of every login the README's program exports
 * stores for its laws alone (core/causes.ts StoredFor `laws`), with the class of need that keeps its table
 * (LawsNeed), each login compiled as generate compiles it serving that login (test/support/compiled-served.ts
 * compiledInstallation).
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"
import { logins } from "#test/types/examples/generates.fixtures.ts"

/** Each relation a README login's installation stores for its laws alone, `<login> <relation> <need>`, in login then
 * relation order. */
export const lawsStoredOfLogins: ReadonlyArray<string> = Arr.sort(
	Arr.flatMap(logins, (login) => {
		const built = defined(builtLogin(login), "a login built by login(...)")
		const owned = succeeded(built.base.content.owned(), "the login's base")
		const { installation } = compiledInstallation(
			built,
			owned,
			firstCodebook(rostersOf(owned))
		).pipe(Effect.orDie, Effect.runSync)
		return Arr.flatMap([...installation.checked.canonical.values()], (c) =>
			c.holding.kind === "stored" && c.holding.reason.kind === "laws"
				? [`${login.name} ${c.subject.name} ${c.holding.reason.need}`]
				: []
		)
	}),
	Str.Order
)
