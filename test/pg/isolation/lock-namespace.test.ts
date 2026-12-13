/**
 * Two installations in one database, against PostgreSQL 19 (write/borrow/lock.ts): advisory locks are the database's,
 * and each installation numbers its lock classes from 0, so two installations of one schema number every kind alike.
 * A kind's own lock, which a bulk call takes exclusive over every key of its kind, is the two-key lock of the oid of its
 * root's ledger head and the kind's class, which no other installation takes; and a key's id digests its root with its
 * unit and values, so two installations' ids at equal values do not meet.
 *
 * A case installs two roots of one schema, a relation under the bulk unit Key, each by the real apply runner into the
 * case's database, so both number Key alike; draws a budget, the first installation's bulk call of keys past it, and the
 * second installation's call at the first's key values, within its budget or past it, shared or exclusive; then the
 * first call holds what it took while the second is sent.
 *
 * Oracle: specification, the lock's claim: the first call holds Key's own lock exclusive alone, the two-key lock of its
 * root's ledger head and Key's class; the second installation's key ids meet none of the first's; and the second call
 * returns without waiting on any backend.
 *
 * Features: the two installations numbering Key alike, the second call within its budget and past it, its keys
 * exclusive, and the two installations' keys at equal values.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type NamespaceFeature,
	namespaceCases,
	runNamespace
} from "#test/pg/isolation/lock-namespace.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A bulk call of one installation holds its kind's lock apart from every other installation of the database, which numbers the kind alike: the other's call never waits on it, and the two installations' key ids at equal values never meet. */
export const aBulkCallOfOneInstallationNeverHoldsUpAnotherInstallationOfTheDatabaseNumberingItsKindsAlike =
	property.explore(namespaceCases, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"two installations numbering Key's lock class alike",
			"the second installation's call within its budget, Key shared before its keys",
			"the second installation's call past its budget, Key exclusive alone",
			"the second installation's keys taken exclusive",
			"the two installations' keys at equal values"
		] satisfies ReadonlyArray<Reached<NamespaceFeature>>,
		check:
			({ substrate }, c: Case<NamespaceFeature>) =>
			(drawn) =>
				runNamespace(drawn, (f) => c.note(f)).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "the lock's claim: a kind's own lock the two-key lock of its root's ledger head and its class, held exclusive alone past the budget; two installations' key ids apart at equal values; and the other installation's call never waiting"
		},
		budget: { floor: 1, steered: 12 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original: `\tconst named = \`\${root.length}:\${root}\${unit.length}:\${unit}\``,
				replacement: `\tconst named = \`\${unit.length}:\${unit}\``,
				why: "A key's digest leaves its root out: two installations of one schema take one lock at every equal key, and a writer of one waits on the other's."
			},
			{
				file: "packages/engine/src/write/borrow/lock.ts",
				original:
					'\t\t{ kind: "regclass", relation: { schema: root, name: identifierOf(identity.ledgerHead()) } },\n',
				replacement: "\t\tlit.int(16384, types.integer),\n",
				why: "A kind's own lock keys an oid fixed when the function is drafted, never read where it runs: an installation dumped and restored or installed again holds its ledger head at another oid, and two installations of the database take one lock, so a bulk call of one holds up the other's writers."
			},
			{
				file: "packages/engine/src/write/borrow/function.ts",
				original:
					"\t\t\t\t\t\t\t\t\t\t\t\tresult: inMode(kindLockKey(id, schema), col(q.ordered, c.mode))\n",
				replacement: "\t\t\t\t\t\t\t\t\t\t\t\tresult: inMode([id], col(q.ordered, c.mode))\n",
				why: "A kind's own lock is its class field's id again: every installation of the database numbering the kind alike takes one lock, and a bulk call of one holds up every writer of the other."
			}
		]
	})
