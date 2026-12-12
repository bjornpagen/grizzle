/**
 * A write's flight copies each stage a statement is the first to read right before that statement (adapter/apply/run.ts
 * writtenStatements, engine runtime/write/bind.ts BoundStatement `stages`), and a stage of more rows than its ordinal
 * numbers refuses the call before anything is sent (InputTooLarge `stage`).
 *
 * - **Property:** a call of encoded-heap.fixtures.ts's writer, of text, bytes or nested facts, is bound; each of its
 *   statements is given drawn stages, none, one or two, or the StageBound of an input of more rows than a stage
 *   numbers; the statements as the flight sends them (writeStatements) are each statement's COPYs, in its stages'
 *   order, then the statement itself, every COPY sent as its reader's (`copy`), the statements' own texts unchanged; a
 *   call whose statement meets a StageBound fails with that bound, the first in the flight's order.
 * - **Oracle:** the specification: each statement's stages, in order, before it.
 * - **Features:** text facts, bytes facts, nested facts; a statement copying no stage, one copying stages, a stage bound.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import { encodedInputs, wireTransport, writeStatements } from "#adapter/apply/run.ts"
import { parsedText } from "#adapter/wire/batch.ts"
import { noCopyRows } from "#compiler/codec/binary.ts"
import type { StageBound } from "#compiler/ir/products.ts"
import type { StageStep } from "#compiler/runtime/write/flight.ts"
import { testSql } from "#test/support/sql.ts"
import { factsOf, type HeapKind, heapChangeOf } from "#test/unit/write/encoded-heap.fixtures.ts"

type StagedFeature =
	| `${HeapKind} facts`
	| "a statement copying no stage"
	| "a statement copying stages"
	| "a stage bound"

/** What one statement is given to copy first: some stages, by how many, or a stage bound. */
type Staging = { readonly kind: "stages"; readonly count: number } | { readonly kind: "bound" }

/** A case: its facts' kind, and the staging of each statement by its place, the last one repeated past the list's end. */
interface StagedCase {
	readonly kind: HeapKind
	readonly stagings: ReadonlyArray<Staging>
}

const stagingGen: Gen<Staging> = weighted<Staging>([
	[2, (s) => ({ kind: "stages", count: s.draw(int(0, 2)) })],
	[1, constant({ kind: "bound" })]
])

const cases: Gen<StagedCase> = (s) => ({
	kind: s.draw(element(["text", "bytes", "nested"] as const)),
	stagings: s.draw(array(stagingGen, { min: 1, max: 6 }))
})

/** The staging of the statement at `at` (StagedCase `stagings`). */
const stagingAt = (c: StagedCase, at: number): Staging =>
	c.stagings[Math.min(at, c.stagings.length - 1)] ?? { kind: "stages", count: 0 }

/** Stage `k` of statement `at`: its texts name both, so each COPY is told by its text. */
const stageStep = (at: number, k: number): StageStep => ({
	stage: {
		create: testSql(`CREATE TEMP TABLE IF NOT EXISTS pg_temp."s_${at}_${k}" (o pg_catalog.int4)`),
		copy: testSql(`COPY pg_temp."s_${at}_${k}" (o) FROM STDIN (FORMAT binary)`)
	},
	rows: noCopyRows
})

/** The StageBound statement `at` meets. */
const boundAt = (at: number): StageBound => ({
	_tag: "StageBound",
	input: `Input${at}`,
	count: at + 2,
	limit: 1
})

export const aWritesFlightCopiesEachStageAStatementReadsFirstRightBeforeItAndAStageBoundRefusesTheCall =
	property.explore(cases, {
		needs: {},
		situations: [
			"text facts",
			"bytes facts",
			"nested facts",
			"a statement copying no stage",
			"a statement copying stages",
			"a stage bound"
		] satisfies ReadonlyArray<Reached<StagedFeature>>,
		check: (_, k: Case<StagedFeature>) => (c) =>
			Effect.sync(() => {
				k.note(`${c.kind} facts`)
				const { entry, call } = heapChangeOf(c.kind)
				const host = Result.getOrThrow(call.call(factsOf({ facts: 4, body: 8, kind: c.kind }), {}))
				const inputs = Effect.runSync(encodedInputs(entry, host, wireTransport))
				assert.ok(inputs.kind === "encoded", "the call is readied for its flight")
				const again = inputs.again()
				const bound = again.sent
				const plain = Result.getOrThrow(writeStatements(again))
				const staged = Arr.map(bound, (one, at) => {
					const staging = stagingAt(c, at)
					return {
						...one,
						stages: () =>
							staging.kind === "bound"
								? { ok: false as const, error: boundAt(at) }
								: {
										ok: true as const,
										value: Array.from({ length: staging.count }, (_, s) => stageStep(at, s))
									}
					}
				})
				const firstBound = Arr.findFirstIndex(bound, (_, at) => stagingAt(c, at).kind === "bound")
				const written = writeStatements({ ...again, sent: staged })
				if (firstBound._tag === "Some") {
					k.note("a stage bound")
					assert.ok(
						Result.isFailure(written),
						"a call whose statement meets a stage bound is refused"
					)
					const failure = written.failure
					assert.ok(
						failure._tag === "InputTooLarge" &&
							failure.bound.kind === "stage" &&
							failure.bound.input === `Input${firstBound.value}`,
						`the first stage bound in the flight's order refuses it, not ${failure.message}`
					)
					return
				}
				assert.ok(Result.isSuccess(written), "a call with no stage bound is written")
				/** Whether the flight's settings over nothing are still to be sent, before its first COPY. */
				let unsent = entry.program.nothingRecorded.kind === "set"
				const expected = Arr.flatMap(bound, (_, at) => {
					const staging = stagingAt(c, at)
					const count = staging.kind === "stages" ? staging.count : 0
					k.note(count === 0 ? "a statement copying no stage" : "a statement copying stages")
					const settings = unsent && count > 0 ? [`settings ${at}`] : []
					unsent = unsent && count === 0
					return [
						...settings,
						...Array.from({ length: count }, (_, s) => `copy ${at} ${stageStep(at, s).stage.copy}`),
						`statement ${at} ${parsedText(Arr.getUnsafe(plain.statements, at))}`
					]
				})
				const actual = Arr.map(written.success.statements, (one, i) => {
					const sent = Arr.getUnsafe(written.success.sent, i)
					const at = Arr.findFirstIndex(bound, (b) => b.statement === sent.statement)
					const place = at._tag === "Some" ? at.value : -1
					return one._tag === "copy"
						? `copy ${place} ${one.step.stage.copy}`
						: one._tag === "oneShot"
							? `settings ${place}`
							: `statement ${place} ${parsedText(one)}`
				})
				assert.deepEqual(
					actual,
					expected,
					"the flight's settings over nothing before its first COPY, then each statement's COPYs, in order, then the statement"
				)
				assert.deepEqual(
					Arr.map(written.success.sent, (one) => one.part === "staging"),
					Arr.map(written.success.statements, (one) => one._tag !== "prepared"),
					"every COPY, and the settings over nothing, is sent as its reader's staging part"
				)
			}),
		oracle: { kind: "specification", name: "each statement's stages, in order, right before it" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original: "\t\t\tstatements.push(copyStatement(step))\n",
				replacement: "",
				why: "A statement's stages are never copied, so it reads a stage its flight never filled."
			},
			{
				file: "packages/grizzle/src/adapter/apply/run.ts",
				original:
					'\t\t\treturn Result.fail(\n\t\t\t\tstaged.error._tag === "StageBound" ? stageBound(staged.error) : valuesFailure(staged.error)\n\t\t\t)\n',
				replacement: "\t\t\tcontinue\n",
				why: "A statement whose input passes the rows a stage numbers is sent anyway, without its stages."
			}
		]
	})
