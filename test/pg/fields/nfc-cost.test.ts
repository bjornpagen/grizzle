/**
 * The NFC CHECK a stored free text carries (physical/text/storage.ts nfcText), as `grizzle generate` installs it, on
 * PostgreSQL 19: its guard, `octet_length = char_length`, inline, and its work, a match of the code points at or past
 * U+0300 then is_normalized, its row function's (physical/ddl/row-functions.ts rowExpression).
 *
 * - Agreement: over every text of two code points drawn where NFC turns (nfc-cost.fixtures.ts classPoints), the
 *   installed CHECK holds exactly where PostgreSQL's `IS NFC NORMALIZED` does, and its text holds no literal, so no
 *   writing statement plans one. Oracle: PostgreSQL itself.
 * - Calls, the hot path's budget per row: a row of an ASCII title, or of an ASCII text in a variant's arm, calls no row
 *   function through its NFC CHECK; one past ASCII calls one, and a decomposed one is refused. Oracle: PostgreSQL's
 *   count of the transaction's calls (pg_stat_xact_user_functions), deterministic, never a clock.
 * - Cost: the CHECK's backend user-mode CPU over one MiB of a text, in units of `char_length`'s over the same text in
 *   the same backend, a ratio a loaded machine leaves as it is. Its theoretical floor is one scan of the bytes; on
 *   PostgreSQL 19 the cheapest built-in that reads every character is char_length, so an ASCII text is held to about
 *   one char_length, a text below U+0300 to the count, a call and one regex match, and a text past U+0300 to
 *   PostgreSQL's is_normalized, which decodes every code point and probes two hash tables for each (upstream/
 *   is-normalized-byte-fast-path drafts the byte scan). Oracle: specification, the budget each kind is held to.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result, String as Str } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { callCases, costKinds, pointClasses } from "#test/pg/fields/nfc-cost.dictionary.ts"
import {
	type CallCase,
	callInsert,
	callText,
	classPoints,
	type CostKind,
	costText,
	everyPoint,
	installedNfcCheck,
	type PointClass,
	rowCallsSql,
	userTicksOf
} from "#test/pg/fields/nfc-cost.fixtures.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Each kind's budget: the CHECK's CPU over a MiB of it at most this many times char_length's over the same MiB.
 *
 * @limitKind measured
 * @owner lane NFC-COST, 2026-12-11
 * @unit char_length's user-mode CPU over the same text
 * @scope one evaluation of Doc.title's installed NFC CHECK over one MiB of the kind (nfc-cost.fixtures.ts costText)
 * @constraint measured on PostgreSQL 19.0 aarch64 per MiB: char_length 1.6 ms, the match 3.1 ms, is_normalized 34 ms;
 *   so ASCII about 1.0 (the count), below U+0300 about 2.9 (the count and the match), past U+0300 about 22 (the
 *   count, a match that stops at the first code point past U+0300, and is_normalized); each budget holds its kind's
 *   ratio with half its margin again, and the next-cheaper CHECK's ratio is past it (ASCII without its count about 2,
 *   below U+0300 without its match about 22)
 * @source this file's cost property, killed by its kills
 * @verified 2026-12-11
 */
const budget: { readonly [K in CostKind]: number } = {
	ASCII: 1.5,
	"below U+0300": 4.5,
	"past U+0300": 30
}

/**
 * The evaluations each kind's measure starts from: about half a second of the backend's CPU on this machine, so a
 * measure seldom doubles them to reach minTicks.
 *
 * @limitKind measured
 * @owner lane NFC-COST, 2026-12-11
 * @unit evaluations over one MiB
 * @scope one measure of the cost property
 * @constraint char_length's 1.6 ms a MiB times 300 is about 0.5 s; is_normalized's 34 ms times 20 about 0.7 s
 * @source this file's cost property
 * @verified 2026-12-11
 */
const evaluations: { readonly [K in CostKind]: number } = {
	ASCII: 300,
	"below U+0300": 300,
	"past U+0300": 20
}

/**
 * The fewest ticks of the backend's user CPU a measure counts: at 100 a second, a tick's truncation moves it by at most
 * 2 percent, and the measure doubles its evaluations until it reaches them.
 *
 * @limitKind derived
 * @owner lane NFC-COST, 2026-12-11
 * @unit clock ticks of /proc/<pid>/stat utime
 * @scope each measure of the cost property
 * @constraint one tick of error in 50 is 2 percent, far under the margin between a kind's ratio and its budget
 * @source the kernel's utime, read at 100 Hz (USER_HZ)
 * @verified 2026-12-11
 */
const minTicks = 50

/** The installed NFC CHECK holds of every pair of code points exactly where IS NFC NORMALIZED does. */
export const theInstalledNfcCheckHoldsOfEveryPairOfCodePointsExactlyWhereIsNfcNormalizedDoes =
	property.exhaust(finite(word(pointClasses)), {
		box: "every text of two code points, its first of each class, its second of every class (nfc-cost.fixtures.ts classPoints)",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: pointClasses satisfies ReadonlyArray<Reached<PointClass>>,
		check:
			({ substrate }, c: Case<PointClass>) =>
			(first: PointClass) =>
				Effect.gen(function* () {
					const { owner, expression, column } = yield* installedNfcCheck
					assert.ok(
						!Str.includes("'")(expression),
						`the CHECK's planning reads no literal, its work its row function's (physical/ddl/row-functions.ts): ${expression}`
					)
					const rows = yield* owner.values(
						`SELECT s.${column}, (${expression})::text, (s.${column} IS NFC NORMALIZED)::text FROM (SELECT pg_catalog.chr(x.p) || pg_catalog.chr(y.p) AS ${column} FROM ${classPoints(first)} AS x, ${everyPoint} AS y) AS s`,
						[]
					)
					assert.ok(rows.length > 0, `the pairs of ${first}`)
					for (const [text, check, nfc] of rows) {
						assert.equal(
							check,
							nfc,
							`the CHECK's verdict of ${Formatter.format(text)} is IS NFC NORMALIZED's`
						)
					}
					c.note(first)
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped
				),
		oracle: { kind: "postgresql", name: "IS NFC NORMALIZED" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/text.ts",
				original: "(firstNfcSensitiveUnit - 1).toString(16)",
				replacement: "firstNfcSensitiveUnit.toString(16)",
				why: "The CHECK's match takes U+0300 for a code point below it, so a letter and U+0300, in no NFC, holds no code point it matches and is admitted."
			},
			{
				file: "packages/engine/src/core/text.ts",
				original: 'padStart(4, "0")}]`',
				replacement: 'padStart(4, "0")}\\\\U00010000-\\\\U0010FFFF]`',
				why: "The CHECK's match takes every code point past the Basic Multilingual Plane for one below U+0300, so U+2F800, a singleton NFC replaces, is admitted."
			}
		]
	})

/** The NFC CHECK costs each kind of text at most its budget, in units of char_length over the same text. */
export const theNfcCheckCostsEachKindOfTextAtMostItsBudgetInUnitsOfCharLength = property.exhaust(
	finite(word(costKinds)),
	{
		box: "one MiB of ASCII, of code points below U+0300 and of text past U+0300",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: costKinds satisfies ReadonlyArray<Reached<CostKind>>,
		check:
			({ substrate }, c: Case<CostKind>) =>
			(kind: CostKind) =>
				Effect.gen(function* () {
					const { owner, expression, column, pid } = yield* installedNfcCheck
					const text = costText(kind)
					const measure = (term: string, start: number) =>
						Effect.gen(function* () {
							let n = start
							for (;;) {
								const before = yield* userTicksOf(pid)
								const rows = yield* owner.values(
									`WITH d AS MATERIALIZED (SELECT $1::text AS ${column}) SELECT pg_catalog.sum((${term})::int4)::text FROM d, pg_catalog.generate_series(1, ${n})`,
									[text]
								)
								const ticks = (yield* userTicksOf(pid)) - before
								const sum = Number(defined(defined(rows[0], "the sum")[0], "its value"))
								assert.ok(sum >= n, `the term holds of each of ${n} evaluations: ${sum}`)
								if (ticks >= minTicks) {
									return ticks / n
								}
								n *= 2
							}
						})
					const count = yield* measure(`pg_catalog.char_length(${column})`, evaluations.ASCII)
					const check = yield* measure(expression, evaluations[kind])
					const ratio = check / count
					assert.ok(
						ratio <= budget[kind],
						`the NFC CHECK over a MiB ${kind} costs ${ratio.toFixed(2)} char_lengths, at most ${budget[kind]}`
					)
					c.note(kind)
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "the NFC CHECK's cost per kind of text, in units of char_length (the budget)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/text/storage.ts",
				original: '\t\tnot(binary("~", value, lit.text(nfcSensitiveClass, types.text))),\n',
				replacement: "",
				why: "A text below U+0300 reaches is_normalized, about 22 char_lengths a MiB where its budget is 4.5."
			},
			{
				file: "packages/engine/src/physical/text/storage.ts",
				original: "\tguard: asciiTest(value),",
				replacement: "\tguard: lit.bool(false),",
				why: "With no ASCII guard the CHECK is its body inline, so an ASCII text pays the match, about 3 char_lengths a MiB where its budget is 1.5."
			}
		]
	}
)

/** An ASCII text, through a plain column's NFC CHECK or a variant arm's, calls no row function; one past ASCII calls one. */
export const anAsciiTextCallsNoRowFunctionThroughItsNfcCheckAndATextPastAsciiCallsOne =
	property.exhaust(finite(word(callCases)), {
		box: "one row of Doc.title and of Note.body's note arm, ASCII, past ASCII and decomposed",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: callCases satisfies ReadonlyArray<Reached<CallCase>>,
		check:
			({ substrate }, c: Case<CallCase>) =>
			(write: CallCase) =>
				Effect.gen(function* () {
					const taken = yield* Substrate
					const role = quoteIdent(taken.owner.role)
					yield* Effect.acquireRelease(
						taken.superuser(`GRANT SET ON PARAMETER track_functions TO ${role}`),
						() => taken.superuser(`REVOKE SET ON PARAMETER track_functions FROM ${role}`)
					)
					const { owner, names } = yield* installedNfcCheck
					const insert = yield* callInsert(owner, names, write)
					const { text, admitted } = callText(write)
					const schema = names.relation("Doc").schema
					yield* owner.query("BEGIN", [])
					yield* owner.query("SET LOCAL track_functions = 'all'", [])
					const written = yield* Effect.result(owner.query(insert, [text]))
					if (Result.isFailure(written)) {
						yield* owner.query("ROLLBACK", [])
						assert.equal(
							pgErrorFields(written.failure)?.code,
							sqlstates.checkViolation,
							`${write} is refused by its NFC CHECK (23514)`
						)
						assert.ok(!admitted, `${write} is admitted`)
						c.note(write)
						return
					}
					const calls = Number(
						defined(
							defined((yield* owner.values(rowCallsSql, [schema]))[0], "the calls")[0],
							"the sum"
						)
					)
					yield* owner.query("ROLLBACK", [])
					assert.ok(admitted, `${write} is refused`)
					assert.equal(
						calls,
						Str.includes("ASCII")(write) ? 0 : 1,
						`${write}: its NFC CHECK's row function is called ${Str.includes("ASCII")(write) ? "never" : "once"}`
					)
					c.note(write)
				}).pipe(
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's count of the row functions' calls in the transaction (pg_stat_xact_user_functions, track_functions = 'all')"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/row-functions.ts",
				original: "\t\t\treturn or([first, called(scope, or(rest), types.boolean, install)])",
				replacement: "\t\t\treturn called(scope, expr, returns, install)",
				why: "The guard is the row function's with the rest, so an ASCII title and an ASCII note each call it."
			}
		]
	})
