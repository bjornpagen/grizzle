/**
 * A unit delete meets each row it deletes once whatever index PostgreSQL takes: the statement reads every
 * doomed row with its tid in one snapshot and deletes each at that tid (write/family/keyset.ts RowKeyset), never through
 * an index over its key. On PostgreSQL 19, a package of ten documents deleted whole beside tens of stored packages,
 * analyzed or not, where the workload's range over (pkg, path) then kind asks Node for an index shallower than its
 * key's that PostgreSQL estimates at a row as it does the key (unit-delete-cost.fixtures.ts).
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runDelete,
	storedGen,
	unitDeleteTemplate
} from "#test/pg/write/unit-delete-cost/unit-delete-cost.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The unit delete of a package reads one node for each node it deletes, however many packages stand beside it, with
 * statistics or none.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aUnitDeleteMeetsEachRowItDeletesOnceThroughWhateverIndexPostgreSQLTakes =
	property.explore(storedGen, {
		needs: { unitDelete: Substrate.fresh(unitDeleteTemplate) },
		situations: ["deleted with no statistics", "deleted analyzed"],
		check:
			({ unitDelete }, c) =>
			(stored) =>
				Effect.flatMap(unitDelete, ({ substrate: s, value: generated }) =>
					Effect.provideService(runDelete(stored, generated, c), Substrate, s)
				),
		oracle: {
			kind: "universal",
			name: "bound: the rows of the deleted table its DELETE reads, its scans' outputs and their filters' removals over every loop, are at most the rows it deletes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original:
					"\t\t\t\twhere: conjunction([rowAt(k, found.removed, t), rowsAmong(supply, found.removed, t)]),",
				replacement:
					"\t\t\t\twhere: rowEq({ fields: relation.primary.fields, typeOf: (f) => f.type, left: (f) => stored(t, relation, f), right: (f) => col(k, keysetColumn(found.removed, f)) }, w.names),",
				why: "The unit delete meets each removed row at its key: PostgreSQL reads the key through Node's (pkg, path, kind), shallower than the key's index and estimated at a row as it is, filtering start over every node of the document, so the delete reads each document's nodes once per node."
			},
			{
				file: "packages/engine/src/write/delete/unit.ts",
				original:
					"\tconst returnings = mapNonEmpty(unitRelations(units, below), (relation): FamilyReturning => {\n",
				replacement:
					"\tconst returnings = mapNonEmpty([...unitRelations(units, below), ...unitRelations(units, below)], (relation): FamilyReturning => {\n",
				why: "The unit delete deletes each relation's rows by two DELETEs, a CTE of each in its statement: Node's rows are deleted by two statements' worth of work where one set-based DELETE deletes them."
			}
		]
	})
