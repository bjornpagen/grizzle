/** What the property of cross-unit-unique.test.ts reads: its schema, its space and its helpers. */

import { boolean, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { key, login, mutable, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { rigTemplate } from "#test/support/schedules/rig.ts"

/** An account, keyed by its id, the unit it sits under, and by its handle, a UNIQUE across every unit. */
export const Account = relation("Account", { id: int4, handle: int4 }, ["id"])

/** The relation a held call inserts last, which the owner's SHARE lock holds it at. */
export const Gate = relation("Gate", { n: int4 }, ["n"])

/**
 * The schema, Account mutable inside the unit AccountAt at its id with its handle a key of its own, the role `writer`,
 * which writes Account and inserts Gate, and its login `server`, serving `take`, an insertion of accounts, and `held`,
 * an insertion of accounts and then, in a later stratum, of a Gate row.
 */
export const accounts = (name: string) => {
	const base = schema(
		name,
		[Account, Gate],
		[unit("AccountAt", { id: int4 }, "keyed"), mutable(Account), key(on(Account, "handle"))]
	)
	const writer = role(
		base,
		"writer",
		{ Account, Gate },
		{ writes: { Account: "write", Gate: "insert" }, contexts: [], scope: {} }
	)
	return {
		schema: base,
		writer,
		server: login(base, "server", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, {
					take: ChangeSet.empty(writer).insert(writer.relations.Account, []),
					held: ChangeSet.sequence(
						ChangeSet.empty(writer).insert(writer.relations.Account, []),
						ChangeSet.empty(writer).insert(writer.relations.Gate, [])
					)
				})
			]
		})
	}
}

/** One case of the box: whether A's account is at W's id, and whether at W's handle. */
interface Race {
	readonly sameId: boolean
	readonly sameHandle: boolean
}

export const raceGen: Gen<Race> = (source) => ({
	sameId: source.draw(boolean),
	sameHandle: source.draw(boolean)
})

export type RaceFeature =
	| "an exact repeat at W's id: unchanged"
	| "another handle at W's id: refused on the primary key's law"
	| "W's handle in another unit: refused on the handle's law"
	| "another id and handle: inserted without waiting"

/** W's account, and A's at another id or handle. */
export const wId = 1

export const wHandle = 1

export const otherId = 2

export const otherHandle = 2

/** The schedule's installation made once per member (support/schedules/rig.ts rigTemplate), which each case's seat holds. */
export const accountsRig = rigTemplate(import.meta, "cross-unit unique", accounts)
