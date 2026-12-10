/**
 * A rule over a query judges the values a writer wrote, whatever settings its session states (sql/ast.ts
 * FunctionSettings): a capture appends a delta's rows to a transaction-local setting as text, and the judge reads that
 * text back, so a value whose text reads a setting, a float at extra_float_digits 0 or below among them, would name
 * another value than the one written. Each capture, netting and part whose deltas hold such a value runs under the
 * delta text's settings, each at the value every login pins, so the text names the value written.
 *
 * On PostgreSQL 19, over a document's measurements M and a live projection of them whose check, every measurement
 * below 1, the rule judge holds over M's delta: each case's owner session sets extra_float_digits from -15 to 1, then
 * writes one measurement 2^-k below or above 1, 20 <= k <= 52, and commits.
 *
 * Oracle: the COMMIT's outcome: the lawful measurement commits and the breaking one is refused by the check (23514),
 * at every setting of the session.
 */
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type MeasuringFeature,
	measuringGen,
	runMeasuring,
	textTemplate
} from "#test/pg/laws/rule-delta-text.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A measurement is judged as written, below 1 committed and above it refused, at any extra_float_digits. */
export const aRuleJudgesTheValuesAWriterWroteWhateverSettingsItsSessionStates = property.explore(
	measuringGen,
	{
		needs: { text: Substrate.fresh(textTemplate) },
		situations: [
			"a lawful measurement committed at too few digits",
			"a breaking measurement refused at too few digits",
			"a measurement at shortest round-trip digits"
		] satisfies ReadonlyArray<MeasuringFeature>,
		check:
			({ text }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* text
					const session = yield* substrate.session({ ...ownerSession(), label: "measuring" })
					yield* runMeasuring(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "postgresql",
			name: "the COMMIT's outcome: a measurement below 1 committed and one above it refused by the check, 23514, at every extra_float_digits of the session"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original: '\t\t? "deltaText"\n\t\t: "closedPath"\n',
				replacement: '\t\t? "closedPath"\n\t\t: "closedPath"\n',
				why: "No function pins the settings a delta's text reads: a float 2^-k below 1 written at extra_float_digits 0 or below is set as 1, and the judge refuses the lawful measurement; the property fails."
			}
		]
	}
)
