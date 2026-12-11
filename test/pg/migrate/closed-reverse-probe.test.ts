/**
 * A foreign key into a closed relation plans the index its reverse probe reads exactly where no index of its source
 * leads with one of its referencing columns (laws/model/plan.ts ReverseProbe, ir/law.ts LawIndexKeys `led`). No write
 * deletes or re-keys a closed row, but a migration's statement under a lifted guard (physical/ddl/immutable.ts
 * GuardLift) may, and PostgreSQL's RI trigger then probes the source once per deleted row (ri_triggers.c
 * RI_FKey_noaction_del): with no index a referencing column leads, each probe is a Seq Scan of the source, the delete
 * O(parents x children). Where a key of the source leads with a referencing column (qti-pie's row 73, Child keyed
 * (k, place) referencing Parent at (k, n)), the key serves the probe and no index stands beside it, which a key read
 * of the source could be skip-scanned through where no advice pins its plan. A plain containment into a closed target
 * is held by its statement probes, no foreign key; a selected source's is a foreign key from its law columns, as
 * qti-pie's attribute, document_id and interaction_attribute references into closed targets are.
 *
 * Property, over closed-reverse-probe.fixtures.ts's closed Parent and its two children, each case one child, each
 * child's live rows contained in Parent: Loose, keyed by its place, at k (the gap), and Held, keyed by an id, its
 * live rows keyed over (k, place), at (k, n) (row 73's over a selection). The RI probe of the child, over its foreign
 * key's own columns, planned generic with no plan advice, scans an index a referencing column leads and no Seq Scan;
 * Held holds its keys' unique indexes alone, Loose one index beside them, led by a referencing column.
 *
 * Oracle: PostgreSQL 19's own generic plan of the RI query (EXPLAIN (GENERIC_PLAN)) and pg_index. Features: each child.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type ChildCase,
	childCases,
	probedByAnIndex
} from "#test/pg/migrate/closed-reverse-probe.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Each child, drawn. */
const childGen: Gen<ChildCase> = (s) => s.draw(element(childCases))

/** The RI probe of a closed relation's referencing source reads an index, and the source holds one only where no key
 * of it a referencing column leads. */
export const theRiProbeOfAClosedTargetsSourceReadsAnIndexOneOfItsReferencingColumnsLeadsPlannedOnlyWhereNoneIs =
	property.exhaust(finite(childGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: childCases satisfies ReadonlyArray<Reached<ChildCase>>,
		check:
			({ substrate }, c: Case<ChildCase>) =>
			(child) =>
				Effect.gen(function* () {
					c.note(child)
					yield* probedByAnIndex(child)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's generic plan of the RI query with no plan advice, and pg_index of the child"
		},
		box: "a closed Parent keyed by k, 1,000 rows; Loose keyed by place, its live rows referencing Parent at k, and Held keyed by an id, its live rows keyed over (k, place) and referencing Parent at (k, n), 20,000 live rows each, analyzed",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/model.ts",
				original: "\t\t\t\t? [own, reverseIndexOf(n)]\n",
				replacement:
					'\t\t\t\t? n.reverse.target === "changing" ? [own, reverseIndexOf(n)] : [own]\n',
				why: "A foreign key into a closed target plans no reverse index, as at 3dd10bff: Loose holds its primary key alone, and the RI probe of a migration's delete of Parent rows is a Seq Scan of Loose per deleted row."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: '\t\t\t\t\tkind: n.target === "changing" ? "equality" : "led",\n',
				replacement: '\t\t\t\t\tkind: "equality",\n',
				why: "A reverse probe into a closed target is served only by an index its referencing columns lead together, as one into a changing target: Held holds an index over its live rows' (k, n) beside their key over (k, place), which k leads (qti-pie row 73)."
			}
		]
	})
