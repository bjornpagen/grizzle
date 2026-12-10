/**
 * A key set reads its rows as they are where they hold each key once, and through DISTINCT only where they may repeat
 * one, decided by the one decider every key set reads (lower/conservative/keys.ts keySetCore) from what the physical
 * analysis keys of its rows: a semi-join's keys its right side drives, read once per right-side key
 * (lower/shapes/semi-join drivenSemiJoin, the right side's rows as shapes/index.ts rowKeysOf keys them), and a key set
 * a node is computed at (lower/shapes/share/keyed.ts #keySetCte, its source's atoms each identified in turn by the
 * keys and the values the statement fixes, #sourceKeys). Every such set was read SELECT DISTINCT, the accounts of a
 * region keyed by id among them: a sort or a hash PostgreSQL ran over rows that already held each key once.
 *
 * The box, exhausted (key-set-sources.fixtures.ts): a fold of transactions per account read at the accounts of the
 * asked region, at the accounts the asked person holds (one holding per account and person; the person a variable the
 * read equates to the parameter, or the parameter in the holding's match, a constant no slot binds) or at the accounts granted
 * to the asked person (one grant per account, person and date); and the transactions of a region's accounts or of the
 * accounts granted to a person, a semi-join the accounts drive.
 *
 * Oracle: specification, no core of the statement deduplicates a set of accounts alone, a core of one column, where the
 * set's rows are a region's accounts or a person's holdings; one does where they are a person's grants, one account
 * granted on two dates.
 *
 * Features: each read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	boxGen,
	compiledOf,
	keyedSource,
	type Read
} from "#test/unit/lower/shapes/key-set-sources.fixtures.ts"

/** A key set of accounts deduplicates exactly where its rows may repeat an account. */
export const aKeySetDeduplicatesExactlyWhereItsRowsMayRepeatAKey = property.exhaust(
	finite(boxGen),
	{
		needs: {},
		situations: [
			"a fold read at a region's accounts",
			"a fold read at the accounts a person holds",
			"a fold read at the accounts the person its match names holds",
			"a fold read at the accounts granted to a person",
			"the transactions of a region's accounts",
			"the transactions of the accounts granted to a person"
		],
		check: (_, k: Case<Read>) => (box) =>
			Effect.sync(() => {
				k.note(box.read)
				const { sql, cores } = compiledOf(box.read)
				const keySets = Arr.filter(
					cores,
					(c) => c.distinct !== false && c.targets.length === 1
				).length
				if (keyedSource(box.read)) {
					assert.equal(
						keySets,
						0,
						`${box.read}: no set of accounts alone is deduplicated, its rows hold each once\n${sql}`
					)
				} else {
					assert.ok(
						keySets > 0,
						`${box.read}: the accounts a person's grants name are deduplicated\n${sql}`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "no core of one column deduplicates over a region's accounts or a person's holdings, one over a person's grants"
		},
		box: "a fold read at the accounts of the asked region, holdings or grants of the asked person, or transactions matched at a region's or a person's grants' accounts",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/keys.ts",
				original:
					'\tproof.kind === "proved"\n\t\t? provedCore("certified", targets, from, where)\n\t\t: distinctCore(targets, from, where)',
				replacement: "\tdistinctCore(targets, from, where)",
				why: "Every key set is read through DISTINCT, proved or not, as every one was: a region's accounts, keyed by id, are deduplicated."
			},
			{
				file: "packages/engine/src/lower/conservative/keys.ts",
				original:
					'\tproof.kind === "proved"\n\t\t? provedCore("certified", targets, from, where)\n\t\t: distinctCore(targets, from, where)',
				replacement: '\tprovedCore("certified", targets, from, where)',
				why: "Every key set is read as it is, proved or not: the accounts a person's grants name are read once per grant, never deduplicated."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keyed.ts",
				original: "\t\treturn pending.size === 0\n",
				replacement: "\t\treturn false\n",
				why: "A key set a node is computed at proves nothing of its source: the accounts a person holds, one holding per account, are deduplicated."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keyed.ts",
				original:
					"\t\t\t\treturn this.#keyedBy(atom.node, [...at, ...atom.constants.map((c) => c.column)])?.just\n",
				replacement: "\t\t\t\treturn this.#keyedBy(atom.node, at)?.just\n",
				why: "A read's constants identify nothing of its rows: the person a holding is read at is no column of the key, so the accounts a person holds are deduplicated."
			},
			{
				file: "packages/engine/src/lower/shapes/index.ts",
				original: 'drivenSemiJoin(cx, env, node, on, rowKeysOf(facts, cx, node.right, "unfixed"))',
				replacement: 'drivenSemiJoin(cx, env, node, on, () => ({ kind: "unproved" }))',
				why: "A driven semi-join's keys prove nothing of its right side: the region's accounts, keyed by id, are deduplicated before the fold or the transactions are read at them."
			}
		]
	}
)
