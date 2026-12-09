/**
 * C3, keyed reach, read by a key alone (edullm's Q01 and Q05, reduced): a read that binds a unit's members by `k0`
 * alone, its `doc` left to what `k0` determines, carries `k0` in the leading run of an index of every relation it scans,
 * through every derivation (laws.ts keyedReach): metis's home read matched AssignmentStatus, a live union of
 * negations over every assignment's events, by its number alone, a key of Assignment, and read every assignment's
 * status, 253,838 pages of 8.7 million for one child's row (Q01's r37); submit's duration reached test_moment by its
 * stage, a key of a sitting, without its child, through test_moment's (child, stage, at) index alone, and scanned the
 * table 34 times, 367,166 pages (Q05). The bound is the keyed read's O(k log n): the read's rows are the rows at the key,
 * and every scan descends to them by it, a member read at a key of `k0` alone (the first member's, `globalKey`) at its
 * one row, the rest at the document that row names, or through an index leading with `k0`.
 *
 * Oracle: the plan laws over every call's flight (laws.ts keyedReach, test/support/advice.ts lawsOver), PostgreSQL's
 * plan of every statement a call sends under the advice its Db's frame held, as installed and replanned at scale
 * (observed.ts): the plan it makes is the one the call carries, every column a read binds an index condition of its
 * scan (Law 2), and every scan of a member the model reads by `k0` binds it, or a whole key.
 *
 * Space: drawn shapes (shapes.ts keyShapeGen), reads binding `k0` alone among them, the first member keyed by `k0`
 * alone half the time; aimed, where no witness has yet, at a live derivation read by its key alone (shapes.ts
 * liveKeyReadGen), which few drawn shapes reach.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { keyedReach } from "#test/pg/plan-bounds/laws.ts"
import { type BoundFeature, boundCase } from "#test/pg/plan-bounds/observed.ts"
import { keyShapeGen, liveKeyReadGen } from "#test/pg/plan-bounds/shapes.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Every scan of a read by a key alone carries the key in the leading run of an index it reads, through every derivation. */
export const aReadByAKeyAloneCarriesTheKeyIntoEveryScanThroughEveryDerivation = property.explore(
	steeredAt(keyShapeGen, {
		"a live derivation read by its key alone": liveKeyReadGen
	}),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a live derivation read by its key alone",
			"a key of k0 alone",
			"a live derived relation read"
		] satisfies ReadonlyArray<Reached<BoundFeature>>,
		check:
			({ substrate }, c: Case<BoundFeature>) =>
			(s) =>
				boundCase(s, c.note, keyedReach, "every scan carries the key the read binds").pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's plan of every statement a call sends under the advice its frame held, as installed and replanned at scale: the plan laws, and each scan's binding by its target against the read's model"
		},
		budget: { floor: 4, steered: 16 },
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/plan-bounds/key-reach.test.ts#aReadByAKeyAloneCarriesTheKeyIntoEveryScanThroughEveryDerivation:-:0.1.0.0.1.0.0.0.0.0.0.2.0.0.0"
				),
				reason:
					"edullm's Q05 reduced (SIP2's red at e42937e8b): M0 keyed (doc, k0, k1) in unit Doc, read0 reading it by k0 alone, as submit's duration read test_moment by its stage without its child. The engine asked M0 (k0) and appended doc for its stored derivation's upkeep, (k0, doc); the declaration priced k0 at a share of the table, a member's column no fact scopes, and PostgreSQL read M0's key in its (doc, k1) order beside a filter, as test_moment was scanned 34 times, 367,166 pages. k0 now leads (k0) alone, an anchor paired with doc, and the read seeks it",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/key-reach.test.ts#aReadByAKeyAloneCarriesTheKeyIntoEveryScanThroughEveryDerivation:-:1.0.0.0.0.0.0.0.1.0.0.0.1.1.1.0.1.0.0.0.0.0.0.0.1.0.0.0.0"
				),
				reason:
					"a live derivation with a negation, M0 without the rows of M1 at its (doc, k0), read at the document a row of Owner names: rule 5b made it the statement's MATERIALIZED CTE, read once per row of Owner, and the key set its read found was dropped (no lookup reads an anti-join), so M0 was scanned with its document unbound, every document's rows (lane REDS7's census of main 29a4d30c)",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/key-reach.test.ts#aReadByAKeyAloneCarriesTheKeyIntoEveryScanThroughEveryDerivation:-:0.1.0.0.2.0.0.0.1.0.1.0.0.0.0.0.0.0.0.1.1.0"
				),
				reason:
					"an Owner read by its id, one row, beside a stored derived relation D2 read at its k0, a column no key of D2 leads with, and at the Owner's document: the semi-join's right side drove, D2 scanned by k0 alone through __d_2_ix_k_0 and the Owner read per DISTINCT document, where the Owner's key leads and D2 is tested at (doc, k0), its key (census 3, cte-policy leftLeads)",
				since: "2026-11-29"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/key-reach.test.ts#aReadByAKeyAloneCarriesTheKeyIntoEveryScanThroughEveryDerivation:-:1.1.0.0.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a derivation read by its key through a step: share/keys.ts #readAt keeps the step's reader's keys, so the derivation beneath it is computed at the key the read carries; where a step kept none, its scan bound none of it (the Step kill's witness, REDS10's attribution of key-sets' surviving kills)",
				since: "2026-11-29"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/key-reach.test.ts#aReadByAKeyAloneCarriesTheKeyIntoEveryScanThroughEveryDerivation:-:1.0.0.0.1.0.0.0.1.0.1.1.1.1.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.0"
				),
				reason:
					"read2's Owner read at its key, then a fenced derived table of M1's rows at k_0, joined to the Owner's doc: no key of M1 bound at doc and k_0, it was derived whole beside the Owner's one row, M1 read at k_0 alone, where that row bound it at doc (N-LAWS-REPR's census at 2e3f41e8, red since 58614ef9; sql/bind.ts derivedEntry `once`)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/cte-policy/index.ts",
				original: "\treturn right === undefined || rankOrder[own] < rankOrder[right]\n",
				replacement: "\treturn right !== undefined && rankOrder[own] < rankOrder[right]\n",
				why: "A semi-join's right side no value bounds on a declared-key prefix is taken as no looser than a left side read at its key, so it drives: the kept Owner-and-D2 case scans D2 by k0 alone and reads the Owner per DISTINCT document, binding (k_0) where the read binds doc too; the property fails."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: '\t\t\tcase "Step":\n\t\t\tcase "Union":\n',
				replacement: '\t\t\tcase "Union":\n',
				why: "A step keeps none of its reader's keys (share/keys.ts #readAt): a derivation read through a step is computed whole beneath it, a scan of it binding none of the key the read carries; the property fails. Moved from test/pg/write/key-sets, whose content counts read the same rows either way."
			}
		]
	}
)
