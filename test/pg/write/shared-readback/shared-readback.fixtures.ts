/** What shared-readback.test.ts reads: its schema, its space, and each case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Order, String as Str } from "effect"
import { fixtureOf } from "#bench/query/support/kit.ts"
import { openFull } from "#bench/write/support/writes.ts"
import { hasProperties } from "#compiler/core/record.ts"
import { drawn, int4, natural, place } from "#compiler/public/fields.ts"
import { fin, on, ordered, relation, schema, wholeWritesOf } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { writeBatching } from "#compiler/runtime/write/transport.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import type { Generated } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { member } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** An essay's body: a response's text, past one share of facts at its longest, as qti-pie's extended-text responses. */
const Essay = str.bytes(4 * writeBatching.bytes)

/**
 * qti-pie's ResponseSnapshot cut down: a response keyed (g, h, s), its place `s` drawn by its insert, its body an essay,
 * and its ordered family of marks M1, whose count `ms` the family statement draws, so the family statement inserts every
 * response and makes its added side (write/family/additions.ts).
 */
const Response = relation(
	"Response",
	{ g: int4, h: int4, s: place, x: int4, body: Essay, ms: drawn(natural) },
	["g", "h", "s"]
)

const M1 = relation("M1", { g: int4, h: int4, s: natural, at: drawn(natural), v: int4 }, [
	"g",
	"h",
	"s",
	"at"
])

const build = (name: string) =>
	schema(name, [Response, M1], [ordered(on(M1, "g", "h", "s", "at"), fin(Response, "ms"))])

/**
 * The served change: every response inserted, and `written`, each added response's key with its `x` as the state the
 * whole call leaves holds it, a read-back that reads state the family statement writes, so it runs after the last
 * stratum over the added side carried out of that statement (write/schedule/plan.ts placeReadBacks), as qti-pie's
 * `written` over ResponseSnapshot and grading's `attempt`.
 */
const changeOf = (S: ReturnType<typeof build>) =>
	ChangeSet.empty(S)
		.insert(Response, [])
		.read("written", (d: DeltaValue): QueryValue =>
			queryOver(S).rule((r: RuleValue) => {
				const { g, h, s, x } = varsOver(Response, "written")
				return r
					.match(d.added(Response), { g, h, s })
					.match(Response, { g, h, s, x })
					.find({ g, h, s, x })
			})
		)

/**
 * A case: `small` responses of short bodies, `essays` responses whose bodies each pass one share of facts
 * (runtime/write/transport.ts writeBatching), so each is a share of its own (adapter/apply/shares.ts drawShares), at
 * positions `at` among the small ones, each essay `over` bytes past a share.
 */
interface Shared {
	readonly small: number
	readonly short: number
	readonly essays: number
	readonly at: number
	readonly over: number
}

export const sharedGen: Gen<Shared> = (s) => ({
	small: s.draw(int(0, 3000)),
	short: s.draw(int(1, 400)),
	essays: s.draw(int(1, 3)),
	at: s.draw(int(0, 3000)),
	over: s.draw(int(1, writeBatching.bytes))
})

export type SharedFeature =
	| "an essay alone past a share"
	| "essays and short responses in several shares"

/** The schema installed once per member with its full world: every case's clone holds it, and its call writes there. */
export const sharedTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "shared-readback",
	fixture: build("SharedReadback"),
	programs: {},
	contexts: [],
	label: "shared-readback",
	ambient: ordinarySession
})

/** The call's responses: the short ones, response i of g i, with the essays among them, essay e of g 100000 + e. */
const responsesOf = (c: Shared) => {
	const shorts = Arr.map(
		Array.from({ length: c.small }, (_, i) => i),
		(i) => ({ g: i, h: 7, x: i, body: `${Str.repeat(c.short)("b")}${String(i)}`, ms: [{ v: 1 }] })
	)
	const essays = Arr.map(
		Array.from({ length: c.essays }, (_, e) => e),
		(e) => ({
			g: 100000 + e,
			h: 7,
			x: e,
			body: Str.repeat(writeBatching.bytes + c.over)("e"),
			ms: [{ v: 2 }]
		})
	)
	const at = Math.min(c.at, shorts.length)
	return [...Arr.take(shorts, at), ...essays, ...Arr.drop(shorts, at)]
}

/** A delivered row of `written` as the property compares it, `g h s x`, or a failure naming what it is. */
const rowText = (row: unknown): string => {
	if (!hasProperties(row)) {
		return assert.fail(`a row of written, not ${Formatter.format(row)}`)
	}
	return Arr.join(
		Arr.map(["g", "h", "s", "x"], (f) => String(row[f])),
		" "
	)
}

/**
 * One case on its clone of the installation (sharedTemplate), `generated`: the call's responses inserted through the
 * Db's served change member, which draws them in shares, every essay one of its own, and its read-back `written` after
 * the last stratum. It answers what one execution of every fact answers: accepted, and `written` every response the
 * call added, each once, its x as stored, never the last share's alone.
 */
export const runShared = (c: Shared, generated: Generated, k: Case<SharedFeature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const fx = fixtureOf(
				build("SharedReadback"),
				generated.installed,
				wholeWritesOf(build("SharedReadback"))
			)
			const S = build(fx.installed.declared)
			const db = yield* openFull(fx, S)
			const served = yield* db.serve({ stamp: changeOf(S) })
			const call = member(served, "stamp")
			if (call.shape !== "write") {
				return assert.fail("the stamp member writes")
			}
			const responses = responsesOf(c)
			const outcome = yield* writeAnswerOf(
				call.once({ params: {}, facts: { insert: { Response: responses } } })
			)
			const reads =
				"_tag" in outcome && outcome._tag === "accepted"
					? outcome.reads
					: assert.fail(
							`${Formatter.format({ ...c })}: the call commits, not ${Formatter.format(outcome)}`
						)
			const written = hasProperties(reads) && Arr.isArray(reads["written"]) ? reads["written"] : []
			const stored = yield* substrate.admin.queryValues(
				`SELECT g::text || ' ' || h::text || ' ' || s::text || ' ' || x::text FROM ${fx.table("Response")}`,
				[]
			)
			const sorted = Arr.sort(Order.String)
			assert.equal(
				stored.length,
				responses.length,
				`${Formatter.format({ ...c })}: the table holds every response`
			)
			assert.deepEqual(
				sorted(Arr.map(written, rowText)),
				sorted(Arr.map(stored, (row) => String(row[0]))),
				`${Formatter.format({ ...c })}: written reads back every response the call added, ${String(written.length)} of ${String(stored.length)}`
			)
			k.note(
				c.small === 0 && c.essays === 1
					? "an essay alone past a share"
					: "essays and short responses in several shares"
			)
		})
	)
