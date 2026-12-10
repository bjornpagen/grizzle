/**
 * Access indexes over one column list in several directions (physical/access): a B-tree serves its order forward and
 * its exact reverse backward, so an access index's identity is its columns and its direction vector's class under
 * reversal. Each drawn case is a workload of paged ordered programs over one relation's columns (a, b, id), every order
 * stated in full, each in a drawn direction vector, optionally behind an equality on g, whose direction within the seek
 * is free: a page reads its order from an index, forward or backward, where a plain ordered read sorts every row it
 * reads, asking no index. The installation is the one `grizzle generate` drafts serving the workload
 * (test/support/compiled-served.ts servedInstallation), whose indexes its programs' bound plans ask:
 *
 * - succeeds, so no two indexes share an identifier;
 * - creates one access index on the relation per class of the drawn vectors under reversal, its order keys a, b and
 *   id, after g where every program is prefixed, in a vector of that class, whichever of the two;
 * - names distinct classes distinctly;
 * - serves each program's seek over its whole order, past the program's own equalities, from the index of its class,
 *   as its vector or its exact reverse;
 * - serves every seek from an index holding the seek's order, or its exact reverse, past the keys the seek binds by
 *   equality, whose directions no scan reads: a mixed vector's keyset is a seek per run of one direction, each binding
 *   the keys before its run (lower/shapes/page/seek.ts seekRanges), so a seek's request names every order column and
 *   reads its order past the ones it binds (physical/indexes/coverage.ts orderedPlacements), which an index of another
 *   class may hold as well as its own class's.
 *
 * Oracle: the classes, computed from the drawn vectors by reversal alone.
 *
 * Features: an exact reverse pair, a mixed vector, an all-descending vector, two classes, and a prefix.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record } from "effect"
import { keyTermText } from "#compiler/sql/requests.ts"
import { servedInstallation } from "#test/support/compiled-served.ts"
import {
	canonical,
	caseGen,
	type DirectionFeature,
	Dirs,
	holdsOrder,
	orderOf,
	program,
	reversed,
	text,
	vectorOf
} from "#test/unit/physical/index-directions.fixtures.ts"

/** Access indexes over one column list in several directions install one index per class under reversal, distinctly named, serving each order forward or backward. Its budget is its suite's before it was a property (test/unit/physical/index-directions.test.ts at 4ca3036a): 200 runs and 200 steered cases. */
export const accessIndexesOverOneColumnListInSeveralDirectionsInstallOneIndexPerClassUnderReversalDistinctlyNamedServingEachOrderForwardOrBackward =
	property.explore(caseGen, {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"an exact reverse pair",
			"a mixed vector",
			"an all-descending vector",
			"two classes",
			"a prefix"
		] satisfies ReadonlyArray<Reached<DirectionFeature>>,
		check:
			(_, c: Case<DirectionFeature>) =>
			({ vectors, prefixed }) =>
				Effect.sync(() => {
					const programs = Record.fromEntries(
						Arr.map(vectors, (vector, i) => [`p${i}`, program(vector, prefixed)])
					)
					const drafted = servedInstallation(Dirs, programs)
					if (!drafted.ok) {
						throw new Error(`${Arr.join(Arr.map(vectors, text), " | ")}: ${drafted.error.message}`)
					}
					const indexes = drafted.value.installation.indexes
					/** The indexes created for the paged programs: those serving a page's seek. */
					const isSeek = (r: (typeof indexes)[number]["requests"][number]): boolean =>
						r.role === "access" && r.use === "page seek"
					const created = Arr.filter(
						indexes,
						(i) => i.index.kind === "created" && i.relation === "T" && Arr.some(i.requests, isSeek)
					)
					const classes = new Set(Arr.map(vectors, (vector) => text(canonical(vector))))
					/** The order columns, behind g when prefixed: g's direction is free, so it follows the first ascending key. */
					const orderKeys = (index: (typeof created)[number]) => index.keys.slice(prefixed ? 1 : 0)
					/** The class of an index's order keys under reversal. */
					const classOf = (index: (typeof created)[number]): string =>
						text(canonical(vectorOf(Arr.map(orderKeys(index), (k) => k.dir))))
					assert.deepEqual(
						new Set(Arr.map(created, classOf)),
						classes,
						"one index per class, its keys a vector of the class"
					)
					assert.equal(created.length, classes.size, "no class installs twice")
					assert.equal(
						new Set(Arr.map(created, (index) => index.index.name)).size,
						created.length,
						"distinct names"
					)
					for (const index of created) {
						assert.deepEqual(
							Arr.map(orderKeys(index), (k) => keyTermText(k.column)),
							["a", "b", "id"]
						)
					}
					/** The equalities of every program: g's, where it is prefixed. */
					const programFixed = prefixed ? 1 : 0
					for (const vector of vectors) {
						const served = Arr.filter(created, (index) =>
							Arr.some(
								index.requests,
								(r) =>
									isSeek(r) &&
									r.role === "access" &&
									r.keys.equality.length === programFixed &&
									[text(vector), text(reversed(vector))].includes(
										text(Arr.map(orderOf(r), (k) => k.dir))
									)
							)
						)
						assert.deepEqual(
							Arr.map(served, classOf),
							[text(canonical(vector))],
							`${text(vector)} is served by its class's index`
						)
					}
					for (const index of created) {
						for (const r of index.requests) {
							if (r.role === "access" && isSeek(r)) {
								assert.ok(
									holdsOrder(index.keys, r),
									`the seek past ${String(r.keys.equality.length)} equal keys ordered ${text(Arr.map(orderOf(r), (k) => k.dir))} is served by an index holding its order, or its exact reverse, past them: ${text(Arr.map(orderKeys(index), (k) => k.dir))}`
								)
							}
						}
					}
					if (
						Arr.some(vectors, (vector) =>
							Arr.some(vectors, (w) => text(w) === text(reversed(vector)))
						)
					) {
						c.note("an exact reverse pair")
					}
					if (Arr.some(vectors, (vector) => new Set(vector).size > 1)) {
						c.note("a mixed vector")
					}
					if (Arr.some(vectors, (vector) => Arr.every(vector, (d) => d === "desc"))) {
						c.note("an all-descending vector")
					}
					if (classes.size > 1) {
						c.note("two classes")
					}
					if (prefixed) {
						c.note("a prefix")
					}
				}),
		oracle: {
			kind: "specification",
			name: "the drawn vectors' classes under reversal"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/index-directions.test.ts#accessIndexesOverOneColumnListInSeveralDirectionsInstallOneIndexPerClassUnderReversalDistinctlyNamedServingEachOrderForwardOrBackward:1f.0:2.0.0.0.0.1.0.0.0.0"
				),
				reason:
					"asc asc asc beside desc asc asc: desc asc asc's keyset is two seeks, a = $a with (b, id) past theirs and a past its own, and the first, its order (b, id) past the a it binds, lands on asc asc asc's index, which holds that order backward; the law read the bound a's direction as the seek's and counted that index as serving desc asc asc's whole order (REDS4's red at dc1f439e)",
				since: "2026-11-29"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/chains.ts",
				original: "\treturn along.every((same) => same) || along.every((same) => !same)",
				replacement: "\treturn along.every((same) => same)",
				why: "An index serves its order forward alone, so a vector and its exact reverse install two indexes."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: '\t\t\tdirected: isNonEmpty(order) ? order : "undirected"\n',
				replacement:
					'\t\t\tdirected: isNonEmpty(order) && !isNonEmpty(bound) ? order : "undirected"\n',
				why: "A seek past keys it binds by equality reads its order in any direction: a mixed vector's seek past its leading key lands on an index whose keys after it hold another order."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: '\t\t\tdirected: isNonEmpty(order) ? order : "undirected"\n',
				replacement: "\t\t\tdirected: keys\n",
				why: "An ordered request's fixed keys directed as its order: a mixed vector's seek binding its leading key asks that key's direction too, so the seeks of one program ask indexes of their own on the same columns."
			}
		]
	})
