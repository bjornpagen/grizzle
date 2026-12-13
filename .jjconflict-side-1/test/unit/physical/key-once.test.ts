/**
 * A closed read states its key once (sql/constants.ts bucketOf): a chain of closed reads, each keyed by the code the
 * read before it gives, states the chain's root once however deep it is, and makes one binary search a read.
 *
 * The box, exhausted: chains of 1 to 6 reads from a row's closed id, each a C.at keyed by the code before it alone or by
 * it and another column, read at the end by an equality, by a membership in a closed row (the completed key's search)
 * or by a closed row read whole (its completions). Each case installs one CHECK of T and counts, in its predicate as
 * PostgreSQL evaluates it, every row function it calls read in its place (physical/ddl/row-functions.ts), how often it
 * states the root column and how many width_bucket searches it makes. The oracle is the expression's size the reads
 * need, stated here: the root once, and one search per read. A read that stated its key at each of its uses, as
 * `F()[width_bucket(i, F())] = i` and `P()[(width_bucket(i, F()) - 1) * held]` did, states the root 3^depth times, so a
 * CHECK grows threefold with each nested read: qti's node CHECKs held 1.25 MB of planned expression, re-read and planned
 * by every statement that writes the table (F5DEDUPE, ~/.cache/grizzle/F5DEDUPE-measure).
 *
 * Features: each depth, each link and each end.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	box,
	type Chain,
	type End,
	installedReads,
	type Link
} from "#test/unit/physical/key-once.fixtures.ts"

type Feature = `depth ${number}` | `link ${Link}` | `end ${End}`

/** A chain of closed reads states its root once and searches once a read, however deep. */
export const aChainOfClosedReadsStatesItsRootOnceAndSearchesOnceAReadHoweverDeep = property.exhaust(
	finite(box),
	{
		needs: {},
		situations: [
			"depth 1",
			"depth 2",
			"depth 3",
			"depth 4",
			"depth 5",
			"depth 6",
			"link one field",
			"link two fields",
			"end equality",
			"end member of a row",
			"end a row read whole"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (chain: Chain) =>
			Effect.sync(() => {
				c.note(`depth ${chain.depth}`)
				c.note(`link ${chain.link}`)
				c.note(`end ${chain.end}`)
				const { roots, searches } = installedReads(chain)
				assert.equal(roots, 1, `a chain of ${chain.depth} reads states its root once`)
				assert.equal(
					searches,
					chain.depth + (chain.end === "equality" ? 0 : 1),
					"and makes one search a read, its end's among them"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the size a chain of closed reads needs: its root stated once, one binary search a read"
		},
		box: "chains of 1 to 6 closed reads keyed by one or two fields, each end",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/constants.ts",
				original: "\tindex: bucketOf(cells, index)\n})",
				replacement: '\tindex: binary("+", bucketOf(cells, index), binary("-", index, index))\n})',
				why: "An application states its key three times, as `P()[(width_bucket(i, F()) - 1) * (F()[width_bucket(i, F())] = i)::integer]` did: a chain of d reads states its root 3^d times."
			},
			{
				file: "packages/engine/src/sql/constants.ts",
				original:
					"export const held = (cells: ObjectName, index: Expr): Expr => eq(parityOf(cells, index), int(0))",
				replacement:
					'export const held = (cells: ObjectName, index: Expr): Expr => eq(parityOf(cells, index), binary("-", index, index))',
				why: "A membership states its key again beside its search, as `F()[width_bucket(i, F())] = i` did: the membership ends state the root twice."
			},
			{
				file: "packages/engine/src/sql/constants.ts",
				original:
					'\t\tplus(binary("*", binary("-", bucketOf(rows.starts, first), int(1)), int(rows.width)), int(1)),',
				replacement:
					'\t\tplus(binary("*", binary("-", bucketOf(rows.starts, first), binary("-", first, binary("-", first, int(1)))), int(rows.width)), int(1)),',
				why: "A closed row states its run's first cell again beside its search, as the starts' `S()[wb] = first` did: the row ends state the root three times."
			},
			{
				file: "packages/engine/src/sql/constants.ts",
				original: '\tbinary("%", bucketOf(cells, index), int(2))',
				replacement:
					'\tbinary("%", binary("+", bucketOf(cells, index), bucketOf(cells, index)), int(2))',
				why: "A membership searches its cells twice: the membership ends make one search more than their reads."
			}
		]
	}
)
