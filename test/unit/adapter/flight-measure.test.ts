/**
 * A flight is measured without reading a text whose length is fixed for its life (wire/batch.ts accountFlight): a
 * served statement's Parse by the UTF-8 length its text was named with (core/prepared.ts Prepared `sqlBytes`), and a
 * control's Query by the length its session's control texts were measured with (wire/batch.ts ControlQuery), so a call's cost of measuring its flight is a constant per message, never a pass over a statement's
 * text, which a served read's runs to tens of kilobytes.
 *
 * Box, exhausted: a read frame's one statement and a write frame's one, two and three statements under one name, each
 * fitted three times, as every call of a Db fits its flight (apply/run.ts framedFit).
 *
 * Oracle: the reads of every served text and control text the flight holds, counted by a proxy over each, none; and
 * the served text's UTF-8 length as node:buffer counts it.
 *
 * Features: each frame.
 */

import { Buffer } from "node:buffer"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { wireLimits } from "#adapter/apply/run.ts"
import {
	controlTexts,
	type Frame,
	framedFit,
	nothingImmediate,
	type Prologue,
	preparedStatement,
	readFrame,
	writeFrame
} from "#adapter/wire/batch.ts"
import type { ControlTexts } from "#adapter/wire/session.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import { servedSession } from "#compiler/program/session.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { prologueIn } from "#test/support/flight/model.ts"
import { testSql } from "#test/support/sql.ts"
import { paramText } from "#test/support/wire.ts"

/** The reads a proxy counted. */
interface Reads {
	count: number
}

/** `target`, each read of a property in `keys` counted in `reads`. */
const counted = <T extends object>(target: T, keys: ReadonlyArray<PropertyKey>, reads: Reads): T =>
	new Proxy(target, {
		get: (of, key, receiver) => {
			if (keys.includes(key)) {
				reads.count += 1
			}
			return Reflect.get(of, key, receiver)
		}
	})

/** A served text, its `sql` read counted. */
const countedText = <T extends string>(text: Prepared<T>, reads: Reads): Prepared<T> =>
	counted(text, ["sql"], reads)

/** A session's control texts, each control's text read counted; their measured Query bytes not. */
const countedControls = (controls: ControlTexts, reads: Reads): ControlTexts => ({
	...controls,
	begin: {
		read: counted(controls.begin.read, ["text"], reads),
		write: counted(controls.begin.write, ["text"], reads),
		snapshot: counted(controls.begin.snapshot, ["text"], reads)
	},
	commit: counted(controls.commit, ["text"], reads),
	rollback: counted(controls.rollback, ["text"], reads)
})

/** A served read's text, long and not ASCII alone, as a served statement's runs. */
const servedSql = testSql(
	`SELECT ${Arr.join(
		Arr.makeBy(400, (i) => `'é${i}' AS c${i}`),
		", "
	)}`
)

/**
 * A case: 0, a read frame's one statement; n from 1 to 3, a write frame's n statements under one name.
 *
 * @limitKind derived
 * @owner flight-measure.test.ts
 * @unit statements of a flight
 * @scope the box of this property
 * @derivation a read sends one statement (FramedStatements); a write's statements under one name reach the Parse counted
 *   once (accountFlight `named`) at two, and at three a name counted once more than once
 */
const statementsGen = int(0, 3)

type FrameFeature = "read" | "write"

const frameOf = (statements: number, prologue: Prologue): Frame =>
	statements === 0
		? readFrame(prologue, noAdvice)
		: writeFrame(prologue, nothingImmediate, noAdvice)

/** A flight is measured without reading any served text or control text it holds, however often it is fitted. */
export const aFlightIsMeasuredWithoutReadingAServedTextOrAControlText = property.exhaust(
	finite(statementsGen),
	{
		needs: {},
		situations: ["read", "write"] satisfies ReadonlyArray<Reached<FrameFeature>>,
		check: (_, c: Case<FrameFeature>) => (n) =>
			Effect.sync(() => {
				c.note(n === 0 ? "read" : "write")
				const reads: Reads = { count: 0 }
				const base = prologueIn("s")
				const prologue: Prologue = {
					...base,
					fence: { ...base.fence, text: countedText(base.fence.text, reads) },
					enter: countedText(base.enter, reads)
				}
				const named = prepared({ text: servedSql, types: ["text"] })
				assert.equal(
					named.sqlBytes,
					Buffer.byteLength(servedSql, "utf8"),
					"a served text is named with its UTF-8 length"
				)
				const text = countedText(named, reads)
				const statements = Array.from({ length: Math.max(1, n) }, () =>
					preparedStatement(text, [paramText("a value")])
				)
				const controls = countedControls(controlTexts(servedSession), reads)
				for (let call = 0; call < 3; call++) {
					const fit = framedFit(frameOf(n, prologue), statements, wireLimits, controls)
					assert.ok(Result.isSuccess(fit), "the flight fits the production bounds")
				}
				assert.equal(
					reads.count,
					0,
					"no served text and no control text was read to measure the flight"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a proxy over every served text and control text the flight holds, counting each read of a text"
		},
		box: "a read frame's one statement and a write frame's one, two and three under one name, each fitted three times",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/prepared.ts",
				original: "\t\tsqlBytes: utf8Length(printed.text),\n",
				replacement: "\t\tsqlBytes: printed.text.length,\n",
				why: "A served text is named with its count of UTF-16 code units, not its UTF-8 bytes; the property's text, not ASCII alone, fails it."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\treturn statement.text.sqlBytes\n",
				replacement: "\t\t\treturn utf8Length(statement.text.sql)\n",
				why: "A served statement's Parse is measured by a pass over its text at every call; the property counts the reads."
			},
			{
				file: "packages/grizzle/src/adapter/wire/batch.ts",
				original: "\t\t\tbytes += ofControl(controls, query.control).bytes\n",
				replacement: "\t\t\tbytes += textMessageBytes(ofControl(controls, query.control).text)\n",
				why: "A control's Query is measured by a pass over its text at every call; the property counts the reads."
			}
		]
	}
)
