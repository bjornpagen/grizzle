/**
 * A node read per row of an anti-join's left side at that row's pair values, an existence test's right side, is keyed
 * at its reader's own keys alone where no index reads the left side at them and the left side's values leave free the
 * left columns of the pairs at those keys (lower/shapes/share/keys.ts KeyAnalysis #atLeftRows, #atReaderKeys): such a
 * left side read where it stands at the pairs holds every unit's rows there, which only the reader's keys narrow. A
 * pair at a column the reader keeps no key at is left out, the right side's rows read there at every value of it. metis,
 * before: its start (statement 6) read the parts' ends of a learner's sessions, PartEnd joined to TestSession, for the
 * visits of the response snapshots at the call's stage that no suspension holds, an anti-join over a region of a
 * projection that the stage alone restricts, computed once, each visit read at its row's child and stage, and the key
 * set read that region where it stands, every learner's sittings at the stage; the borrow checker found the learner's
 * child unbound at that read (program/isolation/extract.ts). Now the parts' ends are keyed at the learner's child the
 * anti-join is read at.
 *
 * The box, exhausted (reader-keys.fixtures.ts): the left side, the tasks, which an index reads, a projection of them
 * the statement computes once, copying their account and setting their amount to the call's parameter, or a fold of
 * them at their account and amount; over every task or the one a parameter names, which binds its account; the
 * anti-join's pairs the account alone, or the account and the amount, a column the anti-join's reader, a region reading
 * it at the account a parameter names, keeps no key at. Oracle: specification: where an index reads the left side, the
 * share keyed at the pairs' right columns, its key set the anti-join's keys and the tasks there at the pairs' left
 * columns, as before; where none does and the left side's values bind its account, keyed there too, its key set the
 * left side read where it stands at those columns, as before; where none does and its values leave the account free,
 * keyed at the account alone, its key set the anti-join's keys alone.
 *
 * Features: each left side, over every task and over the one a parameter names, at the account alone and at the
 * account and the amount.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	type Box,
	boxGen,
	lefts,
	pairsOf,
	shareKeysOf,
	valuesOf
} from "#test/unit/lower/shapes/reader-keys.fixtures.ts"

type Situation = `${Box["left"]}, ${Box["values"]}, ${Box["pairs"]}`

/** The share's columns and the reads of its key set a case's box specifies. */
const expected = (box: Box): { readonly columns: string; readonly reads: string } => {
	const pairs = box.pairs === "account alone" ? "account" : "account, amount"
	if (box.left === "the tasks") {
		return { columns: pairs, reads: `the anti-join's keys; the tasks at ${pairs}` }
	}
	return box.values === "one task a parameter names"
		? { columns: pairs, reads: `${box.left} at ${pairs}` }
		: { columns: "account", reads: "the anti-join's keys" }
}

/** An anti-join's right side is keyed at its reader's keys alone where nothing narrows its left side but those keys. */
export const anAntiJoinsRightSideIsKeyedAtItsReadersKeysWhereNoIndexReadsItsLeftSideAndItsValuesLeaveItFree =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: Arr.flatMap(lefts, (left) =>
			Arr.flatMap(valuesOf, (values) =>
				Arr.map(pairsOf, (pairs): Situation => `${left}, ${values}, ${pairs}`)
			)
		),
		check: (_, c: Case<Situation>) => (box) =>
			Effect.sync(() => {
				c.note(`${box.left}, ${box.values}, ${box.pairs}`)
				const keys = shareKeysOf(box)
				const want = expected(box)
				const columns = keys.columns === "whole" ? "whole" : Arr.join(keys.columns, ", ")
				const reads = Arr.join(keys.reads, "; ")
				assert.ok(
					columns === want.columns && reads === want.reads,
					`${Formatter.format(box)}: the share is keyed at ${want.columns}, its key set reading ${want.reads}; it is ${columns === "whole" ? "computed whole" : `keyed at ${columns}, reading ${reads}`}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the share keyed at the pairs, reading the anti-join's keys and the tasks, where an index reads the left side; at the pairs, reading the left side, where its values bind the account; at the account alone, reading the anti-join's keys, where they leave it free"
		},
		box: "the anti-join's left side, the tasks, a projection of them computed once or a fold of them; over every task or the one a parameter names; its pairs the account alone or the account and the amount",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\t\t? pairedKeys(atReaderKeys, [readerKeys([...new Set(atReaderKeys.map((p) => p.left))])], [])\n",
				replacement: "\t\t\t? pairedKeys(pairs, [leftRead], [])\n",
				why: "The left side is read where it stands at the pairs whatever narrows it, as before: a projection computed once or a fold over every task holds every account's rows there, and the share is keyed at every account's for the one account the anti-join is read at, as metis's start read every learner's sittings at the call's stage."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\treturn pairedKeys(pairs, [readerKeys(above.columns)], [leftRead])\n",
				replacement: "",
				why: "A left side an index reads is keyed at the anti-join's keys alone too: the tasks, each read there at its account and amount, would narrow the share to the amounts they hold, and the key set reads every amount's postings at the account."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					"\t\t\t!valuesBind(\n\t\t\t\tleft,\n\t\t\t\tatReaderKeys.map((p) => p.left),\n\t\t\t\tthis.#fixed\n\t\t\t)\n",
				replacement: "\t\t\ttrue\n",
				why: "A left side whose own values bind its account is keyed at the anti-join's keys alone too: the one task a parameter names holds one account and amount, and the key set reads every amount's postings at the account the anti-join is read at."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tconst atReaderKeys = pairs.filter((p) => restricted.includes(p.left))\n",
				replacement: "\t\tconst atReaderKeys = pairs\n",
				why: "A pair at a column the reader keeps no key at is kept: the share is keyed at its amount too, at a slot the anti-join's keys hold no column at."
			}
		]
	})
