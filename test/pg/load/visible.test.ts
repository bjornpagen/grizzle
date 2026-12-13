/**
 * A written relation read at a document of an apply (load/visible.ts) is the relation as the per-call path leaves it at
 * that document: its table's rows standing there (`standsAt`) and, of a refilled relation, its withdrawn rows standing
 * there (`withdrawnStandsAt`), probed by the key, are each key's state at that document, an inserted relation's rows from
 * the document its twin credits them to, a refilled one's changed rows as they stood before the document its delta
 * credits the change to and as the refill holds them from it, a refused row no row of it, over a key of every carrier a
 * load's map keys by. The change is read once, in an InitPlan, and by no join or sub-plan beside the table.
 *
 * The box (visible.fixtures.ts): one relation T (k key, g, v), up to six keys and three documents, its twin or its
 * refill's delta built by hand in the case's schema.
 *
 * Oracle: the per-call model, each key's state before the apply until the document that changes it, its new state from
 * that document on.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type VisibleFeature, visibleGen, visibleRun } from "#test/pg/load/visible.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each read of a written relation at a document is the relation as the per-call path leaves it there. */
export const aWrittenRelationReadAtEveryDocumentIsTheRelationAsThePerCallPathLeavesItThere =
	property.explore(visibleGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"an inserted row",
			"a row written at a later document",
			"a row withdrawn",
			"a row changed",
			"a row withdrawn at document 0",
			"a refused row beside its stored row",
			"a key credited twice",
			"a map measured",
			"a key of int2",
			"a key of int4",
			"a key of int8",
			"a key of bool",
			"a key of uuid",
			"a key of text",
			"a key of bytes",
			"a key of sha256",
			"a key of code"
		] satisfies ReadonlyArray<Reached<VisibleFeature>>,
		check:
			({ tx }, c: Case<VisibleFeature>) =>
			(drawn) =>
				Effect.flatMap(tx, (held) => visibleRun(drawn, held, c)),
		oracle: {
			kind: "second-implementation",
			name: "the per-call model: each key's state before the apply until the document that changes it, its new state from that document on"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/load/visible.test.ts#aWrittenRelationReadAtEveryDocumentIsTheRelationAsThePerCallPathLeavesItThere:-:1.c.0.1.2.0.1.0.0.1.0.0.1.0.1.0.1.0.1.0.1.0.0"
				),
				reason:
					"a float8-keyed refilled relation over 2 documents, whose added map by 2 key columns holds each key's bits, longer than its value's text",
				since: "2026-12-13"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/measure.ts",
				original: '\t\t\tcast(call("octet_length", [imagedKeyText(m.relation, m.key, read)]), types.bigint),\n',
				replacement:
					'\t\t\tcast(call("octet_length", [cast(call("jsonb_build_array", m.key.map((k) => read(k.column))), types.text)]), types.bigint),\n',
				why: "The measure counts a key by its values' text, not the images its maps hold: a float's bits, a date's or a money's sent bytes outgrow it, and a map passes the bound its measure said it fit."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: '\t\t\t\t\tw.kind === "inserted" ? [] : [sideIs(held, "added")]\n',
				replacement: "\t\t\t\t\t[]\n",
				why: "A refused row hiding its key's stored row: the map credits the key the refusal left as it stood."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: '\t\t\t\t\t[target(text), target(call("max", [col(held, documentColumn)]))],\n',
				replacement:
					'\t\t\t\t\t[target(text), target(call("min", [col(held, documentColumn)]))],\n',
				why: "A key credited twice mapped to its least credit: an inserted row standing from an earlier document than its own."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: "\t\t\t),\n\t\t\tlit.bool(false)\n",
				replacement: "\t\t\t),\n\t\t\tlit.bool(true)\n",
				why: "A key the map does not hold read as credited past every document: a row the apply never wrote stands at no document."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: "\t\t\t\tcol(document.alias, document.column)\n\t\t\t),\n",
				replacement: "\t\t\t\tlit.int(0, types.integer)\n\t\t\t),\n",
				why: "A row tested at the first document whatever the read's: a row written later stands nowhere."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: "\t\t\t[sideIs(change, side)]\n",
				replacement: "\t\t\t[]\n",
				why: "A delta's two sides in one map: a key changed reads its old row and its new one at each side."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original: '\t\t\t\t\t\t\tlit.text("[]", types.jsonb)\n',
				replacement: '\t\t\t\t\t\t\tlit.text("[{}]", types.jsonb)\n',
				why: "A key the map does not hold read as a row of no value: a row of no columns stands for every key."
			},
			{
				file: "packages/engine/src/load/visible.ts",
				original:
					'\t\t\t\t\t[...keys.map((k) => target(k)), target(call("max", [col(held, documentColumn)]))],\n',
				replacement:
					'\t\t\t\t\t[...keys.map((k) => target(k)), target(call("min", [col(held, documentColumn)]))],\n',
				why: "An inserted row credited to its key's least credit: the row's document disagrees with standsAt's."
			}
		]
	})
