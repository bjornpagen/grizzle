/**
 * Unicode Normalization Form C where grizzle stores text, on PostgreSQL 19 (CONTRIBUTING "Settled decisions (do not
 * reopen)", "Text is NFC").
 *
 * - Agreement: over batches of texts drawn where NFC turns (combining marks after letters and among themselves,
 *   precomposed letters, Hangul's conjoining jamo and syllables, and the singletons NFC never holds), the host's verdict
 *   (core/text.ts isNfc) is PostgreSQL's `IS NFC NORMALIZED`, which the column's NFC CHECK states
 *   (physical/text/storage.ts nfcText). Oracle: PostgreSQL itself.
 * - Witness: a relation of an ASCII code, free texts and a text PostgreSQL generates from two of them, installed as
 *   `grizzle generate` drafts it: each free text a write states carries the NFC CHECK, and the code's column none, its
 *   language proved in NFC (core/text.ts dfaNfc), nor the generated one, whose generation is proved in NFC where
 *   it is admitted (check/nfc.ts, test/unit/check/generated-nfc.test.ts); a direct writer's decomposed e acute, e and
 *   U+0301, is refused by it (23514) and a composed e acute, U+00E9, admitted; and grizzle's write of a text in no NFC
 *   computed from texts in NFC, a query's concatenation copied into a field, is refused by the column's CHECK as
 *   textNotNfc at that field (adapter witness/classify.ts), the refusal the host gives one it computes itself
 *   (runtime/write/fill.ts storedComputed). Oracle: specification, the settled rule.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { isNfc } from "#compiler/core/text.ts"
import {
	type AgreementFeature,
	agreementFeatures,
	agreementFeaturesOf,
	type NfcWitness,
	nfcWitnessGen,
	batchPayload,
	batchSource,
	textBatch,
	type WitnessFeature,
	witnessCase,
	witnessFeatures
} from "#test/pg/fields/nfc.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** The host's NFC verdict of a text is PostgreSQL's IS NFC NORMALIZED, over combining marks, Hangul jamo and singletons. */
export const theHostsNfcVerdictOfATextIsPostgresqlsIsNfcNormalizedOverCombiningMarksHangulJamoAndSingletons =
	property.explore(textBatch, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: agreementFeatures,
		check:
			({ tx }, c: Case<AgreementFeature>) =>
			(batch) =>
				Effect.gen(function* () {
					const { session: db } = yield* tx
					const pg = yield* db.values(
						`SELECT (r.v IS NFC NORMALIZED)::text FROM ${batchSource} ORDER BY r.ord`,
						[batchPayload(batch)]
					)
					assert.equal(pg.length, batch.length, "a verdict per text")
					for (const [i, t] of batch.entries()) {
						const verdict = defined(pg[i], `the verdict of text ${i}`)[0] === "true"
						assert.equal(isNfc(t), verdict, `the NFC verdict of ${Formatter.format(t)}`)
						c.noteAll(agreementFeaturesOf(t, verdict))
					}
				}),
		oracle: { kind: "postgresql", name: "IS NFC NORMALIZED" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/text.ts",
				original: '\t\t\treturn text.normalize("NFC") === text',
				replacement: "\t\t\treturn true",
				why: "isNfc admits every text past U+0300, so a decomposed e acute, e and U+0301, is taken for NFC where PostgreSQL's CHECK refuses it."
			},
			{
				file: "packages/engine/src/core/text.ts",
				original: "const firstNfcSensitiveUnit = 0x300",
				replacement: "const firstNfcSensitiveUnit = 0x400",
				why: "isNfc admits a text of combining marks below U+0400 without normalizing it, a letter and U+0301 among them."
			}
		]
	})

/**
 * A free text's column carries the NFC CHECK and an ASCII code's and a proved generation's none, PostgreSQL refuses a
 * decomposed e acute, e and U+0301, there, and a text in no NFC a write computes is refused as textNotNfc at its field.
 */
export const aFreeTextsColumnCarriesTheNfcCheckAnAsciiCodesNonePostgresqlRefusesADecomposedTextThereAndAComputedOneIsTextNotNfcAtItsField =
	property.exhaust(finite(nfcWitnessGen), {
		box: "the installation's CHECKs, a direct writer's decomposed and composed title, and grizzle's write of a query's text in no NFC",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: witnessFeatures,
		check:
			({ substrate }, c: Case<WitnessFeature>) =>
			(w: NfcWitness) =>
				witnessCase(w, c).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "a stored text is in NFC: its column's CHECK refuses one in none unless its language is proved in NFC"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/column-checks.ts",
				original: "const columnForms: ReadonlyArray<StorageForm> = [...forms, nfcText]",
				replacement: "const columnForms: ReadonlyArray<StorageForm> = [...forms]",
				why: "No stored text column carries the NFC CHECK, so a direct writer's decomposed e acute, e and U+0301, is stored."
			},
			{
				file: "packages/engine/src/core/text.ts",
				original:
					"\tdfa.states.every((state) => state.edges.every((edge) => within(edge.set, nfcAlphabet)))",
				replacement:
					"\tdfa.states.every((state) => state.edges.every((edge) => edge.set.length === 0))",
				why: "No language is proved in NFC, so the ASCII code's column carries an NFC CHECK it needs none of."
			},
			{
				file: "packages/engine/src/physical/text/storage.ts",
				original: "\t\t\t\t\tgenerationProves: true,",
				replacement: "\t\t\t\t\tgenerationProves: false,",
				why: "A generated text proved in NFC where it is admitted carries an NFC CHECK PostgreSQL can never refuse it by."
			},
			{
				file: "packages/engine/src/physical/text/storage.ts",
				original: '=>\n\teq(call("octet_length", [value]), call("char_length", [value]))\n',
				replacement: '=>\n\teq(call("octet_length", [value]), call("octet_length", [value]))\n',
				why: "The CHECK's ASCII guard holds of every text, so a decomposed title is stored."
			},
			{
				file: "packages/grizzle/src/adapter/witness/classify.ts",
				original:
					'\t\tif (failure.sqlstate === sqlstates.checkViolation && owner.kind === "table") {\n\t\t\tconst nfc = laws.nfcCheck(constraint, owner.name)\n\t\t\tif (nfc !== undefined) {\n\t\t\t\treturn { kind: "textNotNfc", at: nfc }\n\t\t\t}\n\t\t}\n',
				replacement: "",
				why: "A stored text in no NFC its column's CHECK refuses is an ExecutionFailure of the server's error, never textNotNfc at its field."
			}
		]
	})
