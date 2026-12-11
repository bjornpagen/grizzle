/** What the property of explain-guarded.test.ts reads: its schema, its programs, its template and its space. */

import { element } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** A clerk's account, keyed by its clerk, the unit Desk it sits under, open, and the person the clerk serves. */
const Account = relation("Account", { clerk: int4, person: int4 }, ["clerk"])

/** A person's needs, keyed by the person, the unit Person they sit under, and a number. */
const Need = relation("Need", { person: int4, n: int4 }, ["person", "n"])

/** The schema under `name`: Account mutable under the unit Desk at its clerk, and Need under the unit Person. */
const schemaOf = (name: string) =>
	schema(
		name,
		[Account, Need],
		[
			unit("Desk", { clerk: int4 }, "keyed"),
			unit("Person", { person: int4 }, "keyed"),
			mutable(Account)
		]
	)

/**
 * The login's programs over the schema under `name`: `bump`, an insert of a Need :n at the person Account(:clerk)
 * serves where that person holds none, whose read of Need's absence and insert are held by Person's lock at a key it
 * looks up in Account, a row held under Desk, which `move`, a put of the Accounts its facts state, borrows exclusively;
 * so `bump` sends a guarded flight, its borrow statement and then its guard, which reads the lookup again under every
 * lock and the locks the borrow statement recorded (write/borrow/statement.ts buildGuard), as test/schedules/write's
 * moved-lookups does.
 */
export const programsOf = (name: string) => {
	const base = schemaOf(name)
	return {
		bump: ChangeSet.empty(base).insert(
			Need,
			query(base).rule((r) => {
				const { person } = v(Account, "account")
				return r
					.match(Account, { clerk: param("clerk", int4), person })
					.where(r.not(Need, { person }))
					.find({ person, n: param("n", int4) })
			})
		),
		move: ChangeSet.empty(base).put(Account, [])
	}
}

/** The installation, a template each case clones. */
export const guardedTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "explain_guarded",
	content: { programs: ["bump", "move"] },
	build: (name) => {
		const base = schemaOf(name)
		return { schema: base, logins: [fullWorld(base, programsOf(name), []).server] }
	},
	ambient: ordinarySession
})

/** The served world over the installation's declared name. */
export const worldOf = (declared: string) => fullWorld(schemaOf(declared), programsOf(declared), [])

/** Whether the person the clerk serves holds a Need already, so the bump inserts none. */
export const inNeed = element([false, true] as const)

/** The clerk each call bumps at, and the person it serves. */
const clerk = 1

/** The call each explain plans and the bump makes: a Need 2 at the person clerk 1 serves. */
export const input = { params: { clerk, n: 2 }, facts: {} } as const

/** The clerk's account, serving person 1, and that person's Need 1 where the case holds it in need. */
export const factsOf = (needed: boolean) => ({
	Account: [{ clerk, person: 1 }],
	Need: needed ? [{ person: 1, n: 1 }] : []
})
