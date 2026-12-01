/**
 * One change to a family's or a tree's copies or generated fields, drafted with no database: a copy removed from the
 * riding containment that carries it or added to one, the member's generated field added or removed, or a copy's pair
 * moved to another target field; over a counted family's owner axis, an ordered family's and a tree's, one to four
 * copies split over one or two carriers, a tree's copies reading another copy, beside a fold over the members, whose
 * running values are hidden law columns, and a containment from a selection of them, which rides no axis and keeps law
 * columns of its own.
 *
 * The oracle is the schema's own read graph: what the change replaces (the copy's or the generated field's column) and
 * what it gives other values (a retargeted copy, and every copy that reads one, transitively) are the fields the
 * migration touches, exactly; every other column it touches, and every constraint and index it drops or creates, is one
 * the two versions' catalogs hold otherwise or that reads a touched column; and the migration ends at the catalog the
 * second version installs from nothing, on the catalog model of PostgreSQL (test/support/migrate/interpret.ts).
 */

import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type CopyFeature,
	copyCases,
	copySituations,
	judge,
	notesOf
} from "#test/unit/deploy/copy-diff.fixtures.ts"

/** One change to an axis's copies or a member's generated field touches only it and what reads it: a sibling copy, a selection's law columns, a fold's hidden running values and the family's drawn values keep their columns, and a copy whose pair moves is drawn again with every copy that reads it. Its rotating stream runs 200 cases, its count when it was written; its space is aimed at each of its situations (copyCases), so its steered phase is one case per situation, derived. */
export const oneChangeToAnAxissCopiesOrAMembersGeneratedFieldTouchesOnlyItAndWhatReadsIt =
	property.explore(copyCases, {
		needs: {},
		budget: { floor: 50, steered: copySituations.length },
		situations: copySituations satisfies ReadonlyArray<Reached<CopyFeature>>,
		check: (_, c: Case<CopyFeature>) => (copyCase) =>
			Effect.sync(() => {
				c.noteAll(notesOf(copyCase))
				judge(copyCase)
			}),
		oracle: {
			kind: "specification",
			name: "the schema's own read graph: the fields a change replaces or gives other values, the two versions' catalogs, and the catalog model of PostgreSQL running the migration"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/copy-diff.test.ts#oneChangeToAnAxissCopiesOrAMembersGeneratedFieldTouchesOnlyItAndWhatReadsIt:7fff.b:0.0.0.0.1.0.0.0"
				),
				reason:
					"a tree at a level whose up1 copies up0, up0 retargeted: the fill read graph keyed up1 by the root schema, so up1 was never drawn again",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "\t\treturn carriers\n\t}\n}",
				replacement: "\t\treturn mapNonEmpty(copy.carriers, this.#spell.law)\n\t}\n}",
				why: "A copy identified by its carriers' identities, each the hash of the containment's whole term list (the old restatement, declared.ts PreviousFill.carriers): a sibling added to or taken from a carrier draws every copy it carries again; the property fails."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "\t\t\t\tif (holds.has(column)) {\n\t\t\t\t\treturn column\n\t\t\t\t}\n",
				replacement: "",
				why: "A law column the previous snapshot holds under the target's own name is not that column: a field added to the member sets aside and draws again every law column of a selection over it; the property fails."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					"this.drawn.get(key)?.has(column) === true && changed.has(storedColumnKey(key, column))",
				replacement: "this.drawn.get(key)?.has(column) === true && changed.size < 0",
				why: "No column drawn again for what its fill reads (diff.ts keptTablesOf drawnAgain): a copy of a retargeted copy keeps its stale values; the property fails."
			},
			{
				file: "packages/engine/src/deploy/diff/backfill.ts",
				original: "storedColumnKey(nameKey(tableOf(installation, relation.name)), columnOf(c))",
				replacement:
					"storedColumnKey(nameKey(objectName(installation.names.schema, relation.ident)), columnOf(c))",
				why: "The fill read graph keyed every column by the root schema (backfill.ts fillReadsOf), where the diff keys a table by its level's: at a level a copy of a retargeted copy is never drawn again and keeps its stale values; the property fails."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "drawnAgain(key, column) ? drawnAnew(change) : change",
				replacement:
					"drawnAgain(key, column) || (this.drawn.get(key)?.has(column) === true && at.old.columns.length !== create.columns.length) ? drawnAnew(change) : change",
				why: "A family drawn again on any change of its member's columns: a sibling copy and the family's drawn values drawn again where nothing they read changed; the property fails."
			}
		]
	})
