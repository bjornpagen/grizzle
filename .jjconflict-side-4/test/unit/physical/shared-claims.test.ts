/**
 * A judge's part claims the deltas of every table two parts or more read in one statement, however many such tables it
 * reads (physical/ddl/rules.ts claimsOf): each delta its table's netted setting, or the empty array where the
 * transaction wrote none, read by one statement. PL/pgSQL plans each statement and each
 * expression of a function at its first run in a session, so a part that stated three per table, the tuple id's
 * assignment, its test and the fetch, planned three per table at a session's first COMMIT: qti-pie's publish planned 258
 * assignments, 258 tests and 327 fetches over 159 parts, about 60 ms of its first call's planning.
 *
 * Box: T, mutable, its removed side read by two or three readers' containments, and its added side by checks of those
 * or by no rule, so its deltas are read by two parts, which share them through its netting, or by one part, which
 * claims them itself (netting-image.fixtures.ts).
 *
 * Oracle: specification, the claim's statement count: no part reads the netted rows in more than one statement, and
 * where T's deltas are shared its two readers' parts each read them in one.
 *
 * Features: two and three readers; a netting of olds; a capture alone.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect } from "effect"
import type { FromItem, PlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { judgePartsOf } from "#test/support/judge.ts"
import {
	installedShape,
	nettingsOf,
	type Reached,
	returnedRowsOf,
	shapeGen
} from "#test/unit/physical/netting-image.fixtures.ts"

/** The text literals `s` holds, at any depth. */
const textsOf = (s: PlStatement): ReadonlyArray<string> => {
	const read: Array<string> = []
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "literal" && e.value.kind === "text") {
				read.push(e.value.value)
			}
			return e
		}
	}).plStatement(s)
	return read
}

/** Whether `s` reads a netted setting, a `_n<tag>_<side>` its table's netting sets (rules.ts judgeSuffixes). */
const readsNetted = (s: PlStatement): boolean =>
	Arr.some(textsOf(s), (text) => nettedSuffix.test(text))

/** A netted setting's suffix (physical/ddl/rules.ts judgeSuffixes `side`). */
const nettedSuffix = regex("^_n\\d+_[ar]$")

/** A captured side's setting's suffix (physical/ddl/rules.ts judgeSuffixes `side`), which only a netting reads. */
const capturedSuffix = regex("^_d\\d+_[ar]$")

/** The statements of `body` that run on their own, an IF's branches' and its ELSE's in place of the IF. */
const leaves = (body: ReadonlyArray<PlStatement>): ReadonlyArray<PlStatement> =>
	Arr.flatMap(body, (s) =>
		s.kind === "if" ? [...Arr.flatMap(s.branches, (b) => leaves(b.body)), ...leaves(s.else)] : [s]
	)

/** The function `s` reads its rows from where it is a SELECT ... INTO of one function's rows alone. */
const calledIn = (s: PlStatement): string | undefined => {
	if (s.kind !== "into" || s.statement.kind !== "select" || s.statement.body.kind !== "core") {
		return undefined
	}
	const [only, ...more]: ReadonlyArray<FromItem> = s.statement.body.from
	return only?.kind === "function" && more.length === 0 && only.call.fn.kind === "qualified"
		? only.call.fn.name
		: undefined
}

/** Each part reads the netted rows in one statement where it reads a shared table's deltas, and in none where not. */
export const aJudgesPartClaimsTheDeltasOfEveryTableItSharesInOneStatement = property.exhaust(
	finite(shapeGen),
	{
		needs: {},
		situations: [
			"two readers",
			"three readers",
			"a netting of olds",
			"a capture alone"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check: (_, c: Case<Reached>) => (shape) =>
			Effect.sync(() => {
				c.note(shape.read === 2 ? "two readers" : "three readers")
				c.note(shape.netted ? "a netting of olds" : "a capture alone")
				const parts = judgePartsOf(installedShape(shape))
				assert.ok(parts.length > 0, "the judge's parts")
				const counts = Arr.map(parts, (p) => Arr.filter(p.created.body.body, readsNetted).length)
				assert.deepEqual(
					Arr.filter(counts, (n) => n > 1),
					[],
					"no part reads the netted rows in more than one statement: its shared deltas are claimed together"
				)
				assert.equal(
					Arr.filter(counts, (n) => n === 1).length,
					shape.netted ? 2 : 0,
					shape.netted
						? "the two parts that read T's deltas each read its netted row, in one statement"
						: "no part reads a netted row: one part reads T's deltas and claims them itself"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the claim's statement count: one statement of a part reads the netted rows where it reads a shared table, none where not"
		},
		box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: '\t\t\tnetting.delivery.kind === "logged" ? deltas.map((d) => ({ t, d })) : []\n',
				replacement: "\t\t\t[]\n",
				why: "No part claims a shared table's deltas: the parts that read T's deltas read no netted row, where its netting holds them; the property fails."
			}
		]
	}
)

/**
 * No statement of a part reads a captured side's setting: a part claims the deltas of a table it alone reads through
 * that table's netting, which returns them, never from its captures' settings itself, so the statements that read and
 * net them, and their advice, stand in the netting's function, never the part's, whose every plan parses its function's
 * whole advice; and each netting that returns its row is called by one statement of its one reader.
 */
export const aPartReadsTheCapturedRowsOnlyThroughItsNettings = property.exhaust(finite(shapeGen), {
	needs: {},
	situations: [
		"two readers",
		"three readers",
		"a netting of olds",
		"a capture alone"
	] satisfies ReadonlyArray<ReachedOf<Reached>>,
	check: (_, c: Case<Reached>) => (shape) =>
		Effect.sync(() => {
			c.note(shape.read === 2 ? "two readers" : "three readers")
			c.note(shape.netted ? "a netting of olds" : "a capture alone")
			const installation = installedShape(shape)
			const nettings = new Set(nettingsOf(installation))
			const parts = judgePartsOf(installation)
			assert.ok(parts.length > 0, "the judge's parts")
			const statements = Arr.flatMap(parts, (p) => leaves(p.created.body.body))
			assert.deepEqual(
				Arr.filter(statements, (s) => Arr.some(textsOf(s), (text) => capturedSuffix.test(text))),
				[],
				"no statement of a part reads a captured side's setting"
			)
			const calling = Arr.filter(statements, (s) => {
				const called = calledIn(s)
				return called !== undefined && nettings.has(called)
			})
			assert.equal(
				calling.length,
				returnedRowsOf(installation).length,
				"each netting that returns its row is called by one statement of its one reader"
			)
		}),
	oracle: {
		kind: "specification",
		name: "the statements of a part: none reads a captured side's setting, and one calls each netting that returns its row"
	},
	box: "T, mutable, its removed side read by two or three readers' containments, its added side by checks of those or by no rule",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/ddl/rules.ts",
			original:
				'\t\t\t\tnetting.delivery.kind === "returned" ? [returnedClaim(t, deltas, netting.fn)] : []\n',
			replacement:
				'\t\t\t\tnetting.delivery.kind === "returned" ? [...claimedNetted(t, mapNonEmpty(deltas, sideOfDelta))] : []\n',
			why: "A part that alone reads T claims and nets its deltas from its captures' settings itself, its statements reading them in its own function: the property fails."
		}
	]
})
