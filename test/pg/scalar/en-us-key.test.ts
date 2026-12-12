/**
 * Text.enUsAl2Key's library function on PostgreSQL 19 (physical/ddl/library.ts enUsAl2KeyDefinition), held to the
 * host's key (@bjornpagen/grizzle-text collation/en-us.ts enUsKey), byte for byte.
 *
 * - Property: over drawn batches of texts of the characters whose items Aurora's en_US.UTF-8 reads apart, PostgreSQL's
 *   key of each text, the library function created in the session's pg_temp and called on the batch in one round trip,
 *   is the host's. Oracle: a second implementation, the host's, itself held to Aurora's own answers
 *   (test/unit/text/en-us-key.test.ts).
 * - Property: every text of the kept sample of Aurora's answers (test/unit/text/en-us-key.fixtures.ts), in batches, keys
 *   to the host's bytes.
 *
 * Features: a contraction; a letter of a forward script right after a backward character, which strcoll reads twice; a
 * code point the table does not hold, read byte by byte; a punctuation item after more than 253 items its position pass
 * holds empty (the varint's second form); the empty text.
 */

import { enUsKey } from "@bjornpagen/grizzle-text/collation/en-us"
import { enUsContractions } from "@bjornpagen/grizzle-text/collation/en-us.generated"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, element, finite, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { libraryCreate, libraryIdentity } from "#compiler/physical/ddl/library.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { inInstallation, textCell } from "#test/support/pg/compute/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { auroraPairs } from "#test/unit/text/en-us-key.fixtures.ts"

type KeyFeature =
	| "a contraction"
	| "a forward letter right after a backward character"
	| "a code point the table does not hold"
	| "a position past 253 empty items"
	| "the empty text"

/** The library function, created in the session's pg_temp. */
const createLibrary = [printStatement(libraryCreate("pg_temp", "enUsAl2Key"))]

/** The SQL of the keys of a batch, `$1` its texts as JSON, in their order, each key in hex. */
const keySql = `SELECT encode(pg_temp."${libraryIdentity("enUsAl2Key").identifier}"(r0.t), 'hex') FROM jsonb_to_recordset($1::text::jsonb) AS r0(ord int4, t text) ORDER BY r0.ord`

/**
 * The characters texts are drawn of: ASCII letters, digits and punctuation, Latin-1 with its accents and a ligature,
 * a combining mark, Cyrillic, Greek, a Han letter, Arabic and its presentation forms, the Gujarati, Tamil, Tibetan and
 * Myanmar letters of contractions, code points the table does not hold (U+0180, a private use one, U+10FFFF), a space,
 * a tab and a newline.
 */
const characters = [
	"a",
	"B",
	"z",
	"0",
	"9",
	"-",
	".",
	"'",
	" ",
	"\t",
	"\n",
	"é",
	"æ",
	"ß",
	"́",
	"Б",
	"ж",
	"α",
	"中",
	"ا",
	"ﺍ",
	"ﭐ",
	"ક",
	"્",
	"ષ",
	"ஸ",
	"்",
	"ர",
	"ீ",
	"ཀ",
	"ི",
	"ཱ",
	"က",
	"္",
	"်",
	"ƀ",
	"",
	"\u{10FFFF}"
] as const

/** A text of up to `max` characters of the dictionary. */
const textOf =
	(max: number): Gen<string> =>
	(s) =>
		Arr.join(s.draw(array(element(characters), { min: 0, max })), "")

/** A text past the varint's first form: more than 253 letters, then punctuation. */
const longPositionText: Gen<string> = (s) =>
	`${"a".repeat(s.draw(int(254, 300)))}-${s.draw(textOf(3))}`

/** A batch of texts, each keyed in one statement. */
const keyBatch: Gen<Arr.NonEmptyReadonlyArray<string>> = (s) => {
	const [first, ...rest] = s.draw(
		array(
			weighted<string>([
				[12, textOf(12)],
				[1, longPositionText],
				[1, () => ""]
			]),
			{ min: 1, max: 32 }
		)
	)
	return [defined(first, "a batch's first text"), ...rest]
}

/** A letter of a forward script right after a Latin or common character. */
const forwardAfterBackward =
	/[\p{Script=Latin}\p{Script=Common}][\p{Script=Cyrillic}\p{Script=Han}]/u

/** The table's code points held nowhere: those of the dictionary it reads byte by byte. */
const unheld = /[ƀ\u{10FFFF}]/u

const featuresOf = (t: string): ReadonlyArray<KeyFeature> => [
	...(enUsContractions.some(([c]) => t.includes(c)) ? ["a contraction" as const] : []),
	...(forwardAfterBackward.test(t)
		? ["a forward letter right after a backward character" as const]
		: []),
	...(unheld.test(t) ? ["a code point the table does not hold" as const] : []),
	...(/a{254}-/.test(t) ? ["a position past 253 empty items" as const] : []),
	...(t === "" ? ["the empty text" as const] : [])
]

const hexOf = (b: Uint8Array): string => Buffer.from(b).toString("hex")

/** PostgreSQL's keys of `texts`, in hex, in their order. */
const pgKeys = (bare: Parameters<typeof inInstallation>[0], texts: ReadonlyArray<string>) =>
	inInstallation(
		bare,
		createLibrary,
		bare.queryValues(keySql, [jsonText(Arr.map(texts, (t, ord) => ({ ord, t })))])
	)

/** The kills both properties share: each a change of the body that keys some text otherwise than the host. */
const kills = [
	{
		file: "packages/engine/src/physical/ddl/library.ts",
		original: "\tconst twice1 = and([eq(rule, integer(1)), isIn(prev, [integer(0), integer(2)])])",
		replacement: "\tconst twice1 = and([eq(rule, integer(1)), eq(prev, integer(2))])",
		why: "Aurora's strcoll reads a Cyrillic or Han letter right after a Latin one twice at the second pass; a body that reads it once keys such a text otherwise than the host."
	},
	{
		file: "packages/engine/src/physical/ddl/library.ts",
		original:
			'\t\t\t{ when: le(v, integer(253)), result: call("substring", [call("int4send", [v]), integer(4)]) },',
		replacement:
			'\t\t\t{ when: le(v, integer(255)), result: call("substring", [call("int4send", [v]), integer(4)]) },',
		why: "A position of 254 or 255 is the varint's second form, 0xFE and two bytes; a body that writes it in one byte keys the text otherwise than the host."
	}
] as const

/** PostgreSQL's key of every drawn text is the host's, byte for byte. */
export const postgreSqlsEnUsKeyOfEveryDrawnTextIsTheHosts = property.explore(keyBatch, {
	needs: { tx: Substrate.rolledBack(baseSubstrate) },
	situations: [
		"a contraction",
		"a forward letter right after a backward character",
		"a code point the table does not hold",
		"a position past 253 empty items",
		"the empty text"
	] satisfies ReadonlyArray<Reached<KeyFeature>>,
	check:
		({ tx }, k: Case<KeyFeature>) =>
		(texts) =>
			Effect.gen(function* () {
				const { bare } = yield* tx
				const rows = yield* pgKeys(bare, texts)
				assert.equal(rows.length, texts.length, "a row per text")
				for (const [i, row] of rows.entries()) {
					const t = defined(texts[i], "the text PostgreSQL read")
					assert.equal(textCell(row, 0), hexOf(enUsKey(t)), `the key of ${JSON.stringify(t)}`)
					for (const feature of featuresOf(t)) {
						k.note(feature)
					}
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "the host's enUsKey (grizzle-text collation/en-us.ts)"
	},
	kept: [],
	kills
})

/** A batch of the kept sample's texts, numbered. */
interface KeptBatch {
	readonly n: number
	readonly batch: ReadonlyArray<string>
}

/** The kept sample's texts, each once, in batches of 512 per statement. */
const [firstKept, ...moreKept] = Arr.chunksOf(
	Arr.dedupe(Arr.flatMap(auroraPairs, ([a, b]) => [a, b])),
	512
)
const keptBatches: readonly [KeptBatch, ...ReadonlyArray<KeptBatch>] = [
	{ n: 0, batch: defined(firstKept, "the kept sample's first batch") },
	...Arr.map(moreKept, (batch, n) => ({ n: n + 1, batch }))
]

/** PostgreSQL's key of every text of the kept sample of Aurora's answers is the host's, byte for byte. */
export const postgreSqlsEnUsKeyOfEveryKeptTextIsTheHosts = property.exhaust(
	finite(element(keptBatches)),
	{
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [],
		check:
			({ tx }) =>
			({ batch }: KeptBatch) =>
				Effect.gen(function* () {
					const { bare } = yield* tx
					const rows = yield* pgKeys(bare, batch)
					assert.equal(rows.length, batch.length, "a row per text")
					for (const [i, row] of rows.entries()) {
						const t = defined(batch[i], "the text PostgreSQL read")
						assert.equal(textCell(row, 0), hexOf(enUsKey(t)), `the key of ${JSON.stringify(t)}`)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "the host's enUsKey (grizzle-text collation/en-us.ts)"
		},
		box: "every text of the kept sample of Aurora's answers, 512 to a statement",
		show: ({ n }: KeptBatch) => `batch ${String(n)}`,
		kept: [],
		kills
	}
)
