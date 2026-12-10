/**
 * A served delete of a place's groups writes its relation's rows alone: no statement it sends names a head's table,
 * which its stamp function alone writes (physical/ddl/stamps.ts), so no role need hold, and none holds, any privilege on
 * one (physical/ddl/roles.ts). A group the delete empties stamps 0 again by its rows alone: a place is one past the
 * greatest its group holds.
 *
 * And no write's target is advised an index-only scan (sql/bind.ts writtenNeeds): PostgreSQL finds each row a DELETE
 * or an UPDATE writes at its tuple id, which no index stores, so it never plans one for the target, and advice asking
 * for one fails, the scan disabled (`INDEX_ONLY_SCAN(r9 public.h_pkey) /* matched, failed *\/` on PostgreSQL 19 for the
 * DELETE of a head's rows at its key), where the binding advised one wherever the columns a statement reads of its
 * target lie in the index it reads it through: Note's delete, reading its child, item and `w` through the index on them.
 *
 * The box is exhausted: Session's units, deleted with their ordered family's rows, Note's rows, or both in one call,
 * under the unit of a child's item.
 *
 * Oracle: the specification: no write's target is a head's table (physical/ddl/stamps.ts), and none is advised an
 * index-only scan. Red at grizzle 07a5d10d, whose deletes released each removed group's head by a DELETE of the head's
 * table in their own statement (neon-cutover mig-roles-ddl#own-1).
 *
 * Features: an owner's units cleared, a plain relation's rows cleared, two places cleared in one call, a deleted
 * relation's own target read through an index.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import {
	type Cleared,
	clearedGen,
	sameTable,
	scanOf,
	sentOf
} from "#test/unit/physical/place-deletes.fixtures.ts"

type Reached =
	| "an owner's units cleared"
	| "a plain relation's rows cleared"
	| "two places cleared in one call"
	| "a deleted relation read through an index"

/** A delete of a place's groups writes no head's table, and no write's target is advised an index-only scan. */
export const aPlaceDeleteWritesNoHeadAndNoTargetIsReadIndexOnly = property.exhaust(
	finite(clearedGen),
	{
		needs: {},
		situations: [
			"an owner's units cleared",
			"a plain relation's rows cleared",
			"two places cleared in one call",
			"a deleted relation read through an index"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (cleared: Cleared) =>
			Effect.sync(() => {
				if (cleared !== "Note") {
					c.note("an owner's units cleared")
				}
				if (cleared !== "Session") {
					c.note("a plain relation's rows cleared")
				}
				if (cleared === "both") {
					c.note("two places cleared in one call")
				}
				const sent = sentOf(cleared)
				assert.ok(sent.heads.length > 0, "the installation holds its places' heads")
				assert.deepEqual(
					Arr.filter(sent.targets, (target) =>
						Arr.some(sent.heads, (head) => sameTable(head.table, target.table))
					),
					[],
					`no statement the delete sends writes a head's table: ${sent.advice}`
				)
				assert.ok(sent.targets.length > 0, "the delete writes its relations' rows")
				for (const target of sent.targets) {
					const scan = scanOf(sent.advice, target.alias)
					assert.ok(
						Option.isSome(scan),
						`the target ${target.alias} of ${target.table.name} is advised a scan: ${sent.advice}`
					)
					assert.notEqual(
						scan.value.tag,
						"INDEX_ONLY_SCAN",
						`the target ${target.alias} of ${target.table.name}, found at its tuple id, which no index stores, is advised no index-only scan: ${sent.advice}`
					)
					if (scan.value.tag === "INDEX_SCAN") {
						c.note("a deleted relation read through an index")
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "no write's target is a head's table (physical/ddl/stamps.ts); a write's target found at its tuple id, which no index stores"
		},
		box: "Session's units with their ordered family's rows, Note's rows, or both in one call, under the unit of a child's item",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t[...columns, tupleId].toSorted()\n",
				replacement: "\t[...columns].toSorted()\n",
				why: "A write's target is read through an index by what the statement reads of it alone: Note's delete, reading its child, item and w, is advised an index-only scan, which PostgreSQL never plans for a DELETE's target, so the advice fails and its scan is disabled."
			}
		]
	}
)
