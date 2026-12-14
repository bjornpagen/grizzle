/**
 * What the property of fence-crossing.test.ts reads: one installation of one relation, Item, read whole by its login's
 * one program and written by one ChangeSet, and the transitions a case puts it through while a Db calls it: the
 * installation's apply lock held by a side session, as `grizzle migrate` holds it for a whole apply, the crossing's
 * among them (adapter/migrate/apply-lock.ts); the login's USAGE on the internals schema revoked, as the crossing's grants
 * stand before it commits; and the ledger held ACCESS EXCLUSIVE, as a migration's file holds it.
 */

import { int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

export const Item = relation("Item", { id: int8 }, ["id"])
export const FenceCrossed = schema("FenceCrossed", [Item], [])

const programs = Object.freeze({
	items: query(FenceCrossed).rule((r) => {
		const { id } = v(Item, "item")
		return r.match(Item, { id }).find({ id })
	})
})

export const fenceCrossedInstall = Object.freeze({ label: "fence_crossed", programs })
export const fenceCrossedTemplate = fixtureTemplate(import.meta, FenceCrossed, fenceCrossedInstall)

/**
 * The transitions a case puts the installation through while a Db of it calls a read and a write:
 * - `a migration holds the apply lock, the login's USAGE revoked`: a crossing in flight as a Db meets it, its grants
 *   not yet given; each call is StaleSnapshot Migrating, the lock its evidence;
 * - `the login's USAGE revoked, no migration`: a grant missing outside any migration; each call is the server's own
 *   refusal (42501), typed `failed`, never stale;
 * - `a migration holds the ledger`: a migration's file under way; each call is one StaleSnapshot Migrating, the fence's
 *   55P03, the write's pipeline answering one refusal, never a 25P02 of the statements after it.
 */
export const fenceSituations = [
	"a migration holds the apply lock, the login's USAGE revoked",
	"the login's USAGE revoked, no migration",
	"a migration holds the ledger"
] as const
export type FenceSituation = (typeof fenceSituations)[number]

/** What each situation's calls end with: a stale refusal whose cause is `migrating`, or the server's own, `failed`. */
export const expectedOf: { readonly [S in FenceSituation]: "migrating" | "failed" } = {
	"a migration holds the apply lock, the login's USAGE revoked": "migrating",
	"the login's USAGE revoked, no migration": "failed",
	"a migration holds the ledger": "migrating"
}
