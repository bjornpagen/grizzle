/**
 * A transaction's row probes read exactly the tables the rules over the rows its events wrote read, and nothing more
 * (physical/ddl/rules.ts addRowProbes): the row-held counterpart of rule-dispatch's law over the judge. Each table a
 * containment into a changing target reads holds one row probe, which fills its sides' deltas with the row each event
 * wrote and calls each rule's block of a side only where a selection the block takes holds that row, and PostgreSQL
 * locks every relation a statement's plan reads, ACCESS SHARE to COMMIT, when it runs it. So the stored tables the
 * transaction holds ACCESS SHARE on, once its probes ran under SET CONSTRAINTS ALL IMMEDIATE, are exactly those the
 * blocks of the sides its rows stand on read (row-dispatch.fixtures.ts probedBy): an insert of a source row its target's,
 * a delete of a target row each source's and its own, and no other write any.
 *
 * Oracle: specification, the tables each write's row probes read, stated over the schema's three containments.
 *
 * Kills: a block that runs whatever its event wrote, and an event that fills a side it wrote no row of; each locks a
 * table no block of the rows written reads.
 *
 * Features: a table's news probed beside its olds unprobed, a table's olds probed by two rules, an update of a field no
 * containment reads, a transaction whose writes probe nothing.
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type RowDispatchFeature,
	rowDispatchTemplate,
	runWrites,
	writesGen
} from "#test/pg/laws/row-dispatch.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A transaction's row probes read exactly the tables of the rules over the rows its events wrote: the stored tables it holds ACCESS SHARE on are those. */
export const aTransactionsRowProbesReadExactlyTheTablesOfTheRulesOverTheRowsItsEventsWrote =
	property.explore(writesGen, {
		needs: { dispatch: Substrate.fresh(rowDispatchTemplate) },
		situations: [
			"a table's news probed beside its olds unprobed",
			"a table's olds probed by two rules",
			"an update of a field no containment reads",
			"a transaction whose writes probe nothing"
		] satisfies ReadonlyArray<RowDispatchFeature>,
		check:
			({ dispatch }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* dispatch
					const session = yield* substrate.session({ ...ownerSession(), label: "row dispatch" })
					yield* runWrites(value, substrate.admin, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "a row probe's block runs exactly where a selection it takes holds the row its event wrote: the stored tables the transaction holds ACCESS SHARE on are those its blocks read"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t\t\t\t\tcondition: anyHolds(mapNonEmpty(k.params, (p) => p.variable)),",
				replacement: "\t\t\t\t\t\tcondition: lit.bool(true),",
				why: "Every block of a row probe runs whatever its event wrote: a parent's insert runs the blocks of Parent's olds too, reading Child and Tag, which its row's rules never read; the property fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\t\t? event("DELETE", [...noRow(rowNews), ...rowOf(rowOlds, "removed", "OLD")])',
				replacement:
					'\t\t\t\t\t? event("DELETE", [...rowOf(rowNews, "added", "OLD"), ...rowOf(rowOlds, "removed", "OLD")])',
				why: "A delete fills the side of news with the row it removed: a parent's delete runs Parent's block of news too, reading Root, which no rule over the lost row reads; the property fails."
			}
		]
	})
