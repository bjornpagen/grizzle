/**
 * A table some served write updates in place keeps room on each page for one new version of every row it holds
 * (physical/ddl/fill.ts): its derived fillfactor, ALTER TABLE ... SET (fillfactor = <n>) after its table. Over Latest,
 * metis's PresenceLatest in small, a put of every stored row, each changing its tick, holds every old version and its
 * new one at once: each new version is a heap-only tuple on its old one's page, with no new index entry, where at
 * PostgreSQL's own fill a full page moves the row to another page and takes a new entry in every index.
 *
 * The budget: the table's fill as stored (pg_class reloptions); every new version heap-only and the table's pages as
 * many as before the put, read as stored (pageinspect), never a clock.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type FillFeature, fillGen, runFill } from "#test/pg/write/heap-fill/heap-fill.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Every row of a full page updated once is updated in place: its new version a heap-only tuple on its page. */
export const aTableUpdatedInPlaceKeepsRoomOnEachPageForOneNewVersionOfEveryRowSoEachUpdateIsAHeapOnlyTupleOnItsPage =
	property.exhaust(finite(fillGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"1 pages of rows each updated once in place",
			"2 pages of rows each updated once in place",
			"4 pages of rows each updated once in place"
		] satisfies ReadonlyArray<Reached<FillFeature>>,
		check:
			({ substrate }, c: Case<FillFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runFill(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a structural budget: the table's derived fill as stored, every new version a heap-only tuple, and the table's pages as many as before the put"
		},
		box: "one, two or four pages of Latest's rows, each row put once with a new tick by one statement",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/fill.ts",
				original: '\t\tif (fill.kind === "packed") {\n\t\t\tcontinue\n\t\t}\n',
				replacement:
					'\t\tif (fill.kind === "packed" || fill.kind === "reserved") {\n\t\t\tcontinue\n\t\t}\n',
				why: "No table states its fill: every page is packed full by its inserts, and the first update past a page's free space moves its row to another page, a new entry in every index."
			}
		]
	})
