/**
 * Every file a generate writes reads back through the one codec of grizzle's format (ir/format-codec.ts): a literal of
 * each kind a law can hold, written as the canonical form tags it (a decimal's `~d:`, a money amount's `~m:`, a
 * bigint's `~n:`, a float word's `~f:`, a text that starts with `~` escaped as `~~`), reads back from snapshot.json and
 * manifest.json as the command line reads them (adapter/boundary/snapshot.ts readSnapshot) as the record and the
 * derived runtime facts the generate wrote, and a second generate over what it read drafts nothing.
 *
 * Property: over each literal kind, the schema of one relation whose key law is over a selection comparing a field of
 * the literal's type with it is drafted from the empty snapshot; its snapshot files written (deploy/snapshot/build.ts writeSnapshot) read
 * back as the record written (recordHolds) and the facts written (derivedHolds), and the draft over the record read
 * changes nothing. Oracle: the first generate's own snapshot and derived facts.
 *
 * Features: each literal kind.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { readSnapshot } from "#adapter/boundary/snapshot.ts"
import {
	derivedHolds,
	noWorkload,
	recordHolds,
	writeSnapshot
} from "#compiler/deploy/snapshot/build.ts"
import { float8, int4, int8, Money, money, Numeric, numeric } from "#compiler/public/fields.ts"
import { key, on, relation, schema, select } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	asDrafted,
	compile,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations
} from "#test/support/migrate/kit.ts"

const literalKinds = [
	"a decimal",
	"a money amount",
	"a bigint past a double",
	"NaN",
	"negative zero",
	"a text that starts with a tilde"
] as const
type LiteralKind = (typeof literalKinds)[number]

/**
 * The schema whose one key law is over a selection comparing a field of the kind's type with a literal of it, the
 * selection's predicate recorded in snapshot.json as the law states it.
 */
const schemaOf = (kind: LiteralKind) => {
	switch (kind) {
		case "a decimal": {
			const R = relation("R", { id: int4, k: int4, x: numeric(10, 2) }, ["id"])
			return schema(
				"Literals",
				[R],
				[
					key(
						on(
							select(R, (r) => r.eq(r.x, Numeric.of("1.5"))),
							"k"
						)
					)
				]
			)
		}
		case "a money amount": {
			const R = relation("R", { id: int4, k: int4, x: money }, ["id"])
			return schema(
				"Literals",
				[R],
				[
					key(
						on(
							select(R, (r) => r.eq(r.x, Money.of(150n))),
							"k"
						)
					)
				]
			)
		}
		case "a bigint past a double": {
			const R = relation("R", { id: int4, k: int4, x: int8 }, ["id"])
			return schema(
				"Literals",
				[R],
				[
					key(
						on(
							select(R, (r) => r.eq(r.x, 2n ** 60n + 1n)),
							"k"
						)
					)
				]
			)
		}
		case "NaN": {
			const R = relation("R", { id: int4, k: int4, x: float8 }, ["id"])
			return schema(
				"Literals",
				[R],
				[
					key(
						on(
							select(R, (r) => r.eq(r.x, Number.NaN)),
							"k"
						)
					)
				]
			)
		}
		case "negative zero": {
			const R = relation("R", { id: int4, k: int4, x: float8 }, ["id"])
			return schema(
				"Literals",
				[R],
				[
					key(
						on(
							select(R, (r) => r.eq(r.x, -0)),
							"k"
						)
					)
				]
			)
		}
		case "a text that starts with a tilde": {
			const R = relation("R", { id: int4, k: int4, x: str.regex("^.*$", "su") }, ["id"])
			return schema(
				"Literals",
				[R],
				[
					key(
						on(
							select(R, (r) => r.eq(r.x, "~d:1.5")),
							"k"
						)
					)
				]
			)
		}
	}
}

/** A generated snapshot reads back as written, every literal kind among it, and a second generate drafts nothing. */
export const aGeneratedSnapshotReadsBackAsItWasWrittenAndASecondGenerateOverItDraftsNothing =
	property.exhaust(
		finite((source): LiteralKind => source.draw(element(literalKinds))),
		{
			box: "each literal kind",
			needs: {},
			situations: literalKinds satisfies ReadonlyArray<Reached<LiteralKind>>,
			check: (_, c: Case<LiteralKind>) => (kind) =>
				Effect.sync(() => {
					c.note(kind)
					const installation = compile(schemaOf(kind), asDrafted)
					const draft = (previous: Parameters<typeof generate>[0]["previous"], ordinal: number) =>
						succeeded(
							generate({
								installation,
								timestamp: draftedAt(ordinal),
								previous,
								workload: noWorkload,
								declared: noDeclarations,
								name: "literals"
							}),
							"the schema drafts"
						)
					const first = draft(fromEmpty, 0)
					const read = succeeded(
						readSnapshot(
							succeeded(writeSnapshot(first.snapshot, first.derived), "the snapshot files write")
						),
						"the snapshot files the generate wrote read back"
					)
					assert.ok(
						recordHolds(read.snapshot, first.snapshot),
						"the record read back is the record written"
					)
					assert.ok(
						derivedHolds(read.derived, first.derived),
						"the derived facts read back are the facts written"
					)
					assert.equal(
						draft(fromSnapshot(read.snapshot), 1).change,
						"none",
						"a second generate over the snapshot read back drafts nothing"
					)
				}),
			oracle: { kind: "specification", name: "the first generate's snapshot and derived facts" },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/ir/format-codec.ts",
					original:
						'\t[decimalTag]: (payload) => parsed(DecimalText.parse(payload), "an exact decimal"),\n',
					replacement: "",
					why: "A decimal's tag has no reviver, so snapshot.json holding a law's numeric literal is refused as no snapshot the generator wrote, and every generate after the first refuses (metis, m.eq(m.multiplier, Numeric.of(\"1.5\")))."
				},
				{
					file: "packages/engine/src/ir/format-codec.ts",
					original:
						'\t[moneyTag]: (payload) => parsed(MoneyText.parse(payload), "a money amount"),\n',
					replacement: "",
					why: "A money amount's tag has no reviver, so a snapshot holding a money literal reads as no snapshot."
				}
			]
		}
	)
