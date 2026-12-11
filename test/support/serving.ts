import * as Result from "@bjornpagen/grizzle-text/base/result"
/**
 * Installations that serve programs, for a test whose subject is a stored derived relation: an installation stores a
 * derived relation only where a program it serves reaches it (analysis/derived/storage.ts), so a fixture whose subject
 * is a table states the program that reads it, as a schema's login states its workload.
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Record as Rec } from "effect"
import { builtLogin, loginPrograms, ownLoginOver } from "#adapter/served/login.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { installBasis } from "#compiler/physical/install/plan.ts"
import { installationOver } from "#compiler/program/install.ts"
import { type AnySchema, login, role, wholeEntriesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { servedReachOf } from "#compiler/schema/reach.ts"
import { succeeded } from "#test/support/assert.ts"
import type { InstallCompile } from "#test/support/oracle/install/real.ts"

/** A relation of a schema a reader reads whole, by its name and its heading's fields. */
interface ReadRelation {
	readonly name: string
}

/**
 * The login `serving` over `top` whose one role holds every relation of `top` whole and whose workload reads each of
 * `relations` whole, one query each (`read_<name>`): what keeps each of them stored, where it can be.
 */
export const readerLogin = (top: AnySchema, relations: ReadonlyArray<ReadRelation>) => {
	const reader = role(top, "reader", wholeEntriesOf(top), { writes: {}, contexts: [], scope: {} })
	const programs = Rec.fromEntries(
		Arr.map(relations, (relation) => [
			`read_${relation.name}`,
			trusted<never>(
				queryOver(reader).rule((r: RuleValue) => {
					const row = varsOver(relation, "row")
					return r.match(relation, row).find(row)
				})
			)
		])
	)
	return login(top, "serving", [reader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(reader, programs)]
	})
}

/**
 * How a fixture's installation of `owned` is compiled serving `login`'s programs (InstallCompile): over the basis their
 * reach gives (schema/reach.ts servedReachOf, physical/install/plan.ts installBasis), as generate's is, so the
 * installation stores what they read; the login's own roles are no part of it, the fixture's options holding its worlds.
 */
export const servingInstallation =
	(served: unknown): InstallCompile =>
	(owned, options) => {
		const built = defined(builtLogin(served), "a login built by login(...)")
		const base = succeeded(built.base.content.owned(), "the login's base")
		const ownedLogin = succeeded(ownLoginOver(built, base), "the login over its base")
		return Result.flatMap(
			installBasis(
				owned,
				options.codes,
				servedReachOf(owned, loginPrograms({ login: built, owned: ownedLogin }))
			),
			(basis) => installationOver(basis, options, silentPhases)
		)
	}
