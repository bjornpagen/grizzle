/**
 * A served delete of a place's groups deletes each removed group's head through the head's primary key
 * (write/insert/stamp.ts placeReleases): its release, a DELETE of the head's table at the distinct groups the delete
 * removed, binds the head's whole key, which the head's primary key serves. A served compile's catalog binds the
 * release against the head's table as its stamps create it (physical/ddl/stamps.ts headTables, physical/access/catalog.ts
 * lawCatalogOf), so the transaction's advice names the release's target an index scan of the key, and the role holds
 * on the head's table what its installation grants it (physical/ddl/roles.ts releasedHeads), which every statement it
 * is served is checked against. A served catalog that held no head bound the release as a write of a table it did not
 * know, advised no access path for it (`NO_GATHER(r9@r3)`, the release of Note's groups under the unit Item), and left
 * PostgreSQL free to scan every group's head for each group a call removed.
 *
 * And no write's target is advised an index-only scan (sql/bind.ts writtenNeeds): PostgreSQL finds each row a DELETE
 * or an UPDATE writes at its tuple id, which no index stores, so it never plans one for the target, and advice asking
 * for one fails, the scan disabled (`INDEX_ONLY_SCAN(r9 public.h_pkey) /* matched, failed *\/` on PostgreSQL 19 for the
 * DELETE of a head's rows at its key), where the binding advised one wherever the columns a statement reads of its
 * target lie in the index it reads it through: each release, the head's key its primary key's, and Note's delete,
 * reading its child, item and `w` through the index on them.
 *
 * The box is exhausted: Session's units, deleted with their ordered family's rows, Note's rows, or both in one call,
 * under the unit of a child's item.
 *
 * Oracle: the specification, a release's bound read off write/insert/stamp.ts placeReleases: each place a call clears
 * releases its groups' heads in one DELETE of the head's table, which its advice reads through the head's primary key
 * by an index scan, and no target of any of its writes is advised an index-only scan.
 *
 * Features: an owner's units released, a plain relation's rows released, two places released in one call, a deleted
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
	releasedOf,
	sameTable,
	scanOf
} from "#test/unit/physical/head-releases.fixtures.ts"

type Reached =
	| "an owner's units released"
	| "a plain relation's rows released"
	| "two places released in one call"
	| "a deleted relation read through an index"

/** Each release of a place's groups deletes their heads through the head's primary key, and no write's target is
 * advised an index-only scan. */
export const eachReleaseDeletesItsHeadsThroughTheHeadsPrimaryKey = property.exhaust(
	finite(clearedGen),
	{
		needs: {},
		situations: [
			"an owner's units released",
			"a plain relation's rows released",
			"two places released in one call",
			"a deleted relation read through an index"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (cleared: Cleared) =>
			Effect.sync(() => {
				if (cleared !== "Note") {
					c.note("an owner's units released")
				}
				if (cleared !== "Session") {
					c.note("a plain relation's rows released")
				}
				if (cleared === "both") {
					c.note("two places released in one call")
				}
				const released = releasedOf(cleared)
				const releases = Arr.flatMap(released.targets, (target) =>
					Option.match(
						Arr.findFirst(released.heads, (head) => sameTable(head.table, target.table)),
						{ onNone: () => [], onSome: (head) => [{ target, head }] }
					)
				)
				assert.equal(
					releases.length,
					cleared === "both" ? 2 : 1,
					`each place the call clears releases its groups' heads once: ${released.advice}`
				)
				assert.equal(
					Arr.dedupeWith(releases, (a, b) => sameTable(a.head.table, b.head.table)).length,
					releases.length,
					"each release deletes a head of its own place"
				)
				for (const { target, head } of releases) {
					const scan = scanOf(released.advice, target.alias)
					assert.ok(
						Option.isSome(scan) && scan.value.tag === "INDEX_SCAN" && scan.value.index === head.key,
						`the release ${target.alias} of ${target.table.name} reads it through ${head.key} by an index scan: ${released.advice}`
					)
				}
				for (const target of released.targets) {
					const scan = scanOf(released.advice, target.alias)
					assert.ok(
						Option.isSome(scan),
						`the target ${target.alias} of ${target.table.name} is advised a scan: ${released.advice}`
					)
					assert.notEqual(
						scan.value.tag,
						"INDEX_ONLY_SCAN",
						`the target ${target.alias} of ${target.table.name}, found at its tuple id, which no index stores, is advised no index-only scan: ${released.advice}`
					)
					if (
						scan.value.tag === "INDEX_SCAN" &&
						!Arr.some(released.heads, (head) => sameTable(head.table, target.table))
					) {
						c.note("a deleted relation read through an index")
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "a place release's bound (write/insert/stamp.ts placeReleases): one index scan of its head's primary key; a write's target found at its tuple id, which no index stores"
		},
		box: "Session's units with their ordered family's rows, Note's rows, or both in one call, under the unit of a child's item",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: "headsOf(instants).map((head) => headTableOf(names, head))",
				replacement: "headsOf(instants).slice(0, 0).map((head) => headTableOf(names, head))",
				why: "No catalog holds a head's table: a served release binds as a write of a table its compile's catalog does not know, its transaction advised no access path for it, and PostgreSQL may scan every group's head for each group a call removes."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t[...columns, tupleId].toSorted()\n",
				replacement: "\t[...columns].toSorted()\n",
				why: "A write's target is read through an index by what the statement reads of it alone: each release, reading the head's key, and Note's delete, reading its child, item and w, are advised index-only scans, which PostgreSQL never plans for a DELETE's target, so each advice fails and its scan is disabled."
			},
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\treturn new Map([...base, ...releasedHeads(model.theory.instants, base)])\n",
				replacement: "\treturn new Map([...base])\n",
				why: "The role holds no privilege on any head's table: its served release, bound against the head's table, deletes from a table its grants do not hold, and the compile fails."
			}
		]
	}
)
