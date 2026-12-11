/**
 * A declared candidate key's index is led by a field its relation's primary key does not hold, so a probe of the
 * primary key, planned with no plan advice, reads the primary key's index whatever its table's statistics say
 * (laws/model/plan.ts keyedApart). PUBLISH-REGRESS (qti-pie Timeback's publish at 20,000 references, planAdvice absent):
 * the judge of xml_slot fill in xml_slot_reference probed it at its primary key (xml, extractor, place), and PostgreSQL
 * 19 took the key (xml, extractor, start, name), its index made later, matching xml and extractor and filtering 10,000
 * rows a probe: planned while the table was empty, each path costs a row (btcostestimate), the two tie within
 * compare_path_costs_fuzzily's fuzz, and add_path keeps the later.
 *
 * Property, over key-order.fixtures.ts's Reference: the generic plan of the primary key's probe reads the primary key's
 * index and filters nothing, the table empty and of unknown size, as a first load plans it; analyzed over 20,000
 * references sharing one (xml, extractor); counted empty over them, as a VACUUM during a load counts it, then held by a
 * loader's call (write/borrow/counts.ts), which states it of unknown size; and loaded by a call holding its counts,
 * while an ANALYZE that skips a table it cannot lock, as autovacuum's does, runs beside the open load.
 *
 * Oracle: PostgreSQL 19's own generic plan of the probe (EXPLAIN (GENERIC_PLAN)). Features: each standing.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { probedByItsKey, type Standing, standings } from "#test/pg/migrate/key-order.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Each standing, drawn. */
const standingGen: Gen<Standing> = (s) => s.draw(element(standings))

/** A probe of a relation's primary key reads its index with no plan advice, beside a key sharing its leading fields. */
export const aProbeOfThePrimaryKeyReadsItsIndexBesideAKeySharingItsLeadingFields = property.exhaust(
	finite(standingGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: standings satisfies ReadonlyArray<Reached<Standing>>,
		check:
			({ substrate }, c: Case<Standing>) =>
			(standing) =>
				Effect.gen(function* () {
					c.note(standing)
					yield* probedByItsKey(standing)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's generic plan of the primary key's probe with no plan advice"
		},
		box: "Reference keyed by (xml, extractor, place) beside a key (xml, extractor, start, name) made after it, empty and of unknown size, analyzed over 20,000 references of one (xml, extractor), counted empty over them and then held, or loaded by a call holding its counts beside an ANALYZE that skips locked tables",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tcolumns: mapNonEmpty(keyedApart(relation, fields), fieldColumn)\n",
				replacement: "\tcolumns: mapNonEmpty(fields, fieldColumn)\n",
				why: "A declared key's index in its declared order, as before: (xml, extractor, start, name) shares the primary key's first two fields, and planned over the empty table the probe takes it, the index made later, and filters (PUBLISH-REGRESS's tie)."
			},
			{
				file: "packages/engine/src/write/borrow/counts.ts",
				original: "\t\t\t\t\t\t\t\t\tstatedUnknown(v(variables.name)),\n",
				replacement: "",
				why: "A call that takes a table's count hold but neither locks the table nor states it of unknown size: counted empty, the table stays so and the probe takes the key's index, a row's cost like the primary key's (COUNTED-EMPTY-KEY-TIE); loaded, the ANALYZE beside the open load counts none of its rows and leaves it counted empty."
			}
		]
	}
)
