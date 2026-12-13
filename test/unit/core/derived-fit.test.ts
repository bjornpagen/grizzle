/**
 * A write's change decides against jsonb's container bound one way on both paths (core/wire.ts derivedFit): every map
 * within it fits; a map past it with no document's own share past it is cut again before the document its running sum
 * in document order passes it at; a document whose own share of a map
 * passes it is refused, the least such document, at its greatest share. At the bound exactly a map fits.
 *
 * Oracle: the specification, L2's ruling on InputTooLarge `derived`.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type DerivedBytes,
	type DerivedFit,
	derivedFit,
	derivedMapMaxBytes
} from "#compiler/core/wire.ts"

const limit = derivedMapMaxBytes

const cases = {
	"every map within the bound": {
		maps: [[{ document: 0, bytes: 10 }], [{ document: 1, bytes: 20 }]],
		fit: { kind: "fits" }
	},
	"a map at the bound exactly": {
		maps: [
			[
				{ document: 0, bytes: limit - 1 },
				{ document: 1, bytes: 1 }
			]
		],
		fit: { kind: "fits" }
	},
	"a map past the bound by its documents together": {
		maps: [
			[
				{ document: 0, bytes: limit },
				{ document: 1, bytes: 1 }
			]
		],
		fit: { kind: "recut", at: 1 }
	},
	"a map out of document order": {
		maps: [
			[
				{ document: 2, bytes: 10 },
				{ document: 0, bytes: limit - 5 },
				{ document: 1, bytes: 1 }
			]
		],
		fit: { kind: "recut", at: 2 }
	},
	"a document past the bound alone": {
		maps: [
			[{ document: 2, bytes: limit + 1 }],
			[
				{ document: 3, bytes: limit + 5 },
				{ document: 2, bytes: limit + 9 }
			]
		],
		fit: { kind: "refused", document: 2, bytes: limit + 9, limit }
	}
} as const satisfies Readonly<
	Record<
		string,
		{ readonly maps: ReadonlyArray<ReadonlyArray<DerivedBytes>>; readonly fit: DerivedFit }
	>
>

type Situation = keyof typeof cases

const situations = [
	"every map within the bound",
	"a map at the bound exactly",
	"a map past the bound by its documents together",
	"a map out of document order",
	"a document past the bound alone"
] as const satisfies ReadonlyArray<Situation>

/** A write's change fits, is cut again or refuses its least document past the bound, alike on each path. */
export const aWritesChangeFitsIsCutAgainOrRefusesItsLeastDocumentPastJsonbsBound = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				assert.deepEqual(derivedFit(cases[situation].maps), cases[situation].fit, situation)
			}),
		oracle: {
			kind: "specification",
			name: "L2's ruling on InputTooLarge `derived`: fits, cut again, or the least document refused"
		},
		box: "maps within, at and past the bound, by documents together and alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/wire.ts",
				original: "\t\t.flatMap((map) => map.filter((d) => d.bytes > derivedMapMaxBytes))\n",
				replacement: "\t\t.flatMap((map) => map.filter((d) => d.bytes >= derivedMapMaxBytes))\n",
				why: "A document at the bound exactly refused, where its map fits."
			},
			{
				file: "packages/engine/src/core/wire.ts",
				original:
					'\t\t? { kind: "recut", at: passing.reduce((least, at) => Math.min(least, at)) }\n',
				replacement: '\t\t? { kind: "fits" }\n',
				why: "An apply whose map passes the bound let through: its map's build fails (54000) at the checks."
			},
			{
				file: "packages/engine/src/core/wire.ts",
				original: "\t\tfor (const d of map.toSorted((x, y) => x.document - y.document)) {\n",
				replacement: "\t\tfor (const d of map) {\n",
				why: "A map's running sum read out of document order: the apply cut at a document before the one its prefix passes the bound at."
			},
			{
				file: "packages/engine/src/core/wire.ts",
				original: "\t\t\t\td.document < least.document ||\n",
				replacement: "\t\t\t\td.document > least.document ||\n",
				why: "A later document refused before the least: the documents before it judged over a prefix the apply does not keep."
			}
		]
	}
)
