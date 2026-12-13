/**
 * A text bounded by keyTextBytes beside a range sits in the range key's GiST index whatever rows a writer inserts, on
 * PostgreSQL 19 (schema/representability.ts textBytesBeside, gistMaxItemSize): its room is the least its key's B-tree and
 * its GiST entry leave it, and a GiST entry, which btree_gist holds the text of twice as its union's bounds, is bounded
 * at a quarter of a page, so every split's downlinks fit the root page a root split lays them on. Before, keyTextBytes
 * sized the text by the B-tree alone and a GiST entry at a whole page, so 2,665-byte texts beside a daterange failed an
 * insert at the GiST index's first root split, "failed to add item to index page" (XX000).
 *
 * The box, exhausted: each range type, daterange, int4range and int8range, the text alone beside it or a uuid with it,
 * and the rows laid out parted, short texts sorting before long ones at the budget, so a split peels a part, or every
 * text long; 2,000 rows each, a GiST index three levels deep.
 *
 * Oracle: PostgreSQL itself, accepting every insert.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	featureOf,
	type GistCase,
	gistCase,
	gistCaseGen,
	gistCases,
	type GistFeature
} from "#test/pg/oracle/key-text-gist.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** A text at keyTextBytes beside a range is stored in the range key's GiST index, whatever rows come before it. */
export const aTextAtKeyTextBytesBesideARangeFitsItsGistIndexWhateverRowsAWriterInserts =
	property.exhaust(finite(gistCaseGen), {
		box: "each range type, the text alone or beside a uuid, and 2,000 rows parted short before long or every one long",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: Arr.map(gistCases, featureOf) satisfies ReadonlyArray<Reached<GistFeature>>,
		check:
			({ substrate }, k: Case<GistFeature>) =>
			(c: GistCase) =>
				Effect.gen(function* () {
					const budget = yield* gistCase(c)
					assert.ok(budget > 0, "the text has room beside the range")
					k.note(featureOf(c))
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped
				),
		oracle: { kind: "postgresql", name: "PostgreSQL's GiST insertion, accepting every row" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/representability.ts",
				original: "const gistEntriesPerPage = 4",
				replacement: "const gistEntriesPerPage = 2",
				why: "Two GiST entries to a page: keyTextBytes beside a range admits texts of about half a page's entry, and the parted rows' split peels the short texts' part beside the long texts' two, three downlinks the root split lays on one page (XX000)."
			},
			{
				file: "packages/engine/src/schema/representability.ts",
				original: "\t\t...(ranged\n",
				replacement: "\t\t...(false\n",
				why: "keyTextBytes sizes the text by the B-tree alone, about 2,665 bytes beside a daterange, whose GiST entry takes it twice: the first root split's two downlinks pass the page (XX000)."
			}
		]
	})
