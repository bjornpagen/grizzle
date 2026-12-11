/**
 * A put whose child the call computes from its one parameter stores what a put stating it stores, on PostgreSQL 19:
 * ChangeSet.putAllComputed, the put twin of insertAllComputed (write/changeset/value.ts addComputed), puts each row of
 * Latest, keyed by its child and its slot in the unit of its child, leaving out the child the call computes
 * (write/insert/input.ts callFrom); the unit's borrow binds the computed child, and each stored slot the put names is
 * updated in place, never deleted and inserted again (write/put/choose.ts).
 *
 * Property, per case: children 1 and 2 stored at no slot or four; child 1's put of two or six slots, none or two of
 * them changing their tick, its last perhaps at -1, which Ticked refuses, and two stays of Stay, keyed by its child and
 * a range, overlapping or not, its child computed or stated. A put breaking a law is refused computed and stated alike,
 * under the same laws with the same witness (qti-pie's ask: a query-backed form of its beacon's put was refused under
 * another law than its host rows), the overlap judged by the host at the stretches a computed put's rows hold, every
 * row of the call at one child (write/normalize/normalize.ts computedChecks); else accepted, no DELETE of
 * Latest among its statements, Latest holding child 1's slots as put, each stored slot it does not name as stored, and
 * child 2's as stored, and Stay child 1's stays. Oracle: the same put with the child stated in every row (put), a
 * second implementation of the same rows. Kills: the put's input reading no computed field beside its rows
 * (write/frontend/compile.ts), so its rows hold no child; the host comparing a computed put's stays at no range key, since its child is computed; and a
 * conflict the host finds among them witnessed by the stretch alone, its child not completed from the call
 * (runtime/write/bind.ts calledWitness).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ComputedFeature,
	computedGen,
	runComputed
} from "#test/pg/write/put-all-computed/put-all-computed.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A put whose child the call computes stores what a put stating it stores, updating stored slots in place. */
export const aPutWhoseChildTheCallComputesStoresWhatAPutStatingItStoresUpdatingStoredSlotsInPlace =
	property.exhaust(finite(computedGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a put computed of new slots",
			"a put computed of stored slots",
			"a put stated of new slots",
			"a put stated of stored slots",
			"a put breaking overlap refused alike computed and stated",
			"a put breaking tick refused alike computed and stated",
			"a put breaking both refused alike computed and stated"
		] satisfies ReadonlyArray<Reached<ComputedFeature>>,
		check:
			({ substrate }, c: Case<ComputedFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runComputed(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "second-implementation",
			name: "put of the same rows, every one stating its child"
		},
		box: "children 1 and 2 at no slot or four, child 1's put of two or six slots, none or two changing, and of two stays, breaking no law, Stay's range key, Ticked or both, its child computed or stated",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "\t\t\t\t\t\t\tsingleInput(act, stated, beside, stated, call),\n",
				replacement: "\t\t\t\t\t\t\tsingleInput(act, stated, beside, stated, noCall),\n",
				why: "The put's input reads no computed field beside its rows: its slot holds no child, so the put of rows leaving the child out is refused or writes no row of it."
			},
			{
				file: "packages/engine/src/write/normalize/normalize.ts",
				original:
					"\t\t\tranges.push(\n\t\t\t\tObject.freeze({\n\t\t\t\t\t...check,\n\t\t\t\t\tequal: held(check.equal),\n\t\t\t\t\tcalled: check.equal.filter(computes),\n\t\t\t\t\tcompares: op\n\t\t\t\t})\n\t\t\t)\n",
				replacement: "",
				why: "The host compares a computed put's stays at no range key, its child computed, as hostChecks over the call's stamps did: two overlapping stays of one call reach the put's statement, which trusts the host's normalization of its input."
			},
			{
				file: "packages/engine/src/runtime/write/bind.ts",
				original: "\tif (refusal.called.length === 0) {\n\t\treturn witness\n\t}\n",
				replacement: "\tif (refusal.called.length >= 0) {\n\t\treturn witness\n\t}\n",
				why: "A conflict the host finds among a computed put's rows names only the key fields its rows state: the overlap of two stays is witnessed by the stretch alone, where the put stating the child names the child and the stretch."
			}
		]
	})
