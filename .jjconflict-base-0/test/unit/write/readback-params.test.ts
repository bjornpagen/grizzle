/**
 * A read-back's lowering is kept by the declarations of the parameters it reads (write/readback/lower.ts paramsRead),
 * never by every parameter its ChangeSet declares: two ChangeSets whose read-backs are one query over one delta source
 * at one numbering, admitted by a statement of their write's own, take one lowering however their other members'
 * parameters differ, where each was lowered again. On metis's suite generate at grizzle 0a786672, as far as it
 * compiles (OpsViews' served writes are refused BorrowRefused, with this change and without), 92 of the 114 read-backs
 * lowered again over a query another had lowered differed in their ChangeSets' parameters; 39 of them are kept now, 84
 * of the 234 lowerings asked for where 45 were. The work is counted, never timed (test/support/kernel/calls.ts): the
 * calls of loweredOnce, each a lowering asked for, and of loweredAfresh, each one made.
 *
 * The box: M, inserted in a ChangeSet's first stratum; a read-back of M's facts, its head beside them a scalar
 * parameter `now` of int8, which a compile may bind to the database's clock (ir/clock.ts ClockBinding) counted from its
 * transaction's instant or from one its call states (ClockSource); and another member, which reads a parameter of its
 * own: a relation parameter, an int4 scalar, or a scalar of a pattern PostgreSQL checks as it binds it
 * (lower/conservative/admission.ts checkedParams). Two forms: the read-back of M's added facts riding M's insert, the
 * other member an insert of a second stratum; and a ChangeSet of reads alone, the read-back the first of two, the other
 * member a second read-back, so the first admits its write's caller parameters as its own (lower/conservative/types.ts
 * ReadBackAdmission `own`). A read-back placed after its writes is left out: every one of the box dies at main in
 * program/isolation/extract.ts nestedAt ("an instance resolves every query CTE its walk reads"; FOUND.md, lane
 * ISO-BORROWS's entry), before any read-back is lowered or kept.
 * A case is two ChangeSets of one form, the second the first but for one thing: the other member's parameter (a scalar
 * for a relation, a checked scalar for an int4 one), `now`'s binding to the clock, or the clock's source. The two are
 * compiled over one subject, the first then the second, and each over a subject of its own.
 *
 * Oracle: a model of the declarations a read-back's lowering reads: those of the parameters its query reads, and the
 * clock's stated instant where its compile declares one (check/clock.ts sourcedParams); every parameter its ChangeSet
 * declares where it admits them as its own. The second ChangeSet takes the program the first made for each read-back of
 * its name that reads alike, and lowers afresh exactly the others; a compile over a subject of its own lowers every
 * read-back afresh. Each compile's artifact is its ChangeSet's over a subject of its own but for the origins of its names, which no statement
 * prints (sql/naming.ts NameOrigin), and its placeholders' encoders: a kept lowering against a fresh one.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array, Effect, Formatter } from "effect"
import { sameUnder } from "#compiler/core/canonical.ts"
import { type ClockSource, movedClock, noClock, transactionClock } from "#compiler/ir/clock.ts"
import { writeOptionsOf } from "#compiler/program/write-world.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { type QueryValue, queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { FinishedValue, RuleValue } from "#compiler/query/build/rule.ts"
import {
	changeSetDesc,
	changeSetOver,
	type ChangeSetValue
} from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
import type { WriteArtifact } from "#compiler/write/program/artifact.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeLocks } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { nameOrigin } from "#test/unit/write/readback-placement.fixtures.ts"

const M = relation("M", { id: int4, v: int4 }, ["id"])

const Z = relation("Z", { id: int4, v: int4 }, ["id"])

/** A word, a pattern's text: a parameter of it is checked as it is bound (checkedParams). */
const Word = str.regex("^[a-z]{1,8}$")

const T = relation("T", { id: int4, t: Word }, ["id"])

const S = schema("readback_params", [M, Z, T], [])

/** Where the read-back stands: riding M's insert, or the first of a ChangeSet of reads alone. */
type Form = "rides" | "alone"

/** The other member's parameter: a relation parameter, an int4 scalar, or a checked scalar of Word. */
type Other = "relation" | "scalar" | "checked"

/** A ChangeSet of the box, and what it is compiled under: whether `now` reads the clock, and the clock's source. */
interface Spec {
	readonly form: Form
	readonly other: Other
	readonly clocked: boolean
	readonly source: ClockSource["kind"]
}

/** A case: two ChangeSets of one form, compiled over one subject in turn. */
interface Drawn {
	readonly first: Spec
	readonly second: Spec
}

/** What the second ChangeSet changes of the first. */
type Change =
	| "a scalar for a relation"
	| "a checked scalar for an int4 one"
	| "the clock's binding"
	| "the clock's source"

const changes: readonly [Change, ...ReadonlyArray<Change>] = [
	"a scalar for a relation",
	"a checked scalar for an int4 one",
	"the clock's binding",
	"the clock's source"
]

const drawnOf = (form: Form, change: Change): Drawn => {
	const base: Spec = { form, other: "scalar", clocked: false, source: "transaction" }
	switch (change) {
		case "a scalar for a relation":
			return { first: { ...base, other: "relation" }, second: base }
		case "a checked scalar for an int4 one":
			return { first: base, second: { ...base, other: "checked" } }
		case "the clock's binding":
			return { first: base, second: { ...base, clocked: true } }
		case "the clock's source":
			return {
				first: { ...base, clocked: true },
				second: { ...base, clocked: true, source: "moved" }
			}
	}
}

/** A read-back of the box, by its name: the riding one, or the first or second of a ChangeSet of reads alone. */
type ReadBackName = "r" | "a" | "b"

/** A form's read-backs. */
const readBacksOf = (form: Form): readonly [ReadBackName, ...ReadonlyArray<ReadBackName>] =>
	form === "rides" ? ["r"] : ["a", "b"]

/**
 * The model (the header): the declarations a read-back's lowering reads under `spec`. The riding read-back and the
 * second of reads alone read their query's parameters, `now` or the other member's, and the clock's stated instant,
 * declared under a moved clock; the first of reads alone admits its write's parameters as its own and reads every
 * parameter its ChangeSet declares, the other member's among them.
 */
const declarationsRead = (spec: Spec, name: ReadBackName): string => {
	const now = spec.clocked ? "now, read from the clock" : "now"
	const instant = spec.clocked && spec.source === "moved" ? ", the clock's stated instant" : ""
	switch (name) {
		case "r":
			return `${now}${instant}`
		case "a":
			return `${now}, the other member's ${spec.other}${instant}`
		case "b":
			return `the other member's ${spec.other}${instant}`
	}
}

/** How many of the second ChangeSet's read-backs read other declarations than the first's of their name: those it
 * lowers afresh. */
const readOtherwise = (d: Drawn): number =>
	Array.filter(
		readBacksOf(d.second.form),
		(name) => declarationsRead(d.first, name) !== declarationsRead(d.second, name)
	).length

/** The read-back's head beside M's fields: `now`, the parameter it reads. */
const withNow = (r: RuleValue, head: Readonly<Record<string, unknown>>): FinishedValue =>
	r.find({ ...head, now: param("now", int8) })

/** The read-back: M's added facts, or under `alone` M's state. */
const readBackOf =
	(form: Form) =>
	(d: DeltaValue): unknown =>
		queryOver(S).rule((r: RuleValue): FinishedValue => {
			const { id, v } = varsOver(M, "read")
			switch (form) {
				case "rides":
					return withNow(r.match(d.added(M), { id, v }), { id, v })
				case "alone":
					return withNow(r.match(M, { id, v }), { id, v })
			}
		})

/** The other member's query, of its parameter: Z's facts from a relation parameter, a fact of Z of an int4 scalar, a
 * fact of T of a Word. */
const otherWrite = (other: Other): { readonly target: unknown; readonly query: QueryValue } => {
	const rule = (body: (r: RuleValue) => FinishedValue) => queryOver(S).rule(body)
	switch (other) {
		case "relation":
			return {
				target: Z,
				query: rule((r) => {
					const { id, v } = varsOver(Z, "z")
					return r.match(r.relation("more", Z.fields), { id, v }).find({ id, v })
				})
			}
		case "scalar":
			return {
				target: Z,
				query: rule((r) => r.find({ id: param("at", int4), v: param("k", int4) }))
			}
		case "checked":
			return {
				target: T,
				query: rule((r) => r.find({ id: param("at", int4), t: param("k", Word) }))
			}
	}
}

/** The other member as a second read-back of M, reading its parameter: M's facts beside a relation parameter's at their
 * id, or each of M's ids beside a scalar. */
const otherRead = (other: Other) => (): unknown =>
	queryOver(S).rule((r: RuleValue): FinishedValue => {
		const { id, v } = varsOver(M, "other")
		switch (other) {
			case "relation":
				return r.match(M, { id }).match(r.relation("more", M.fields), { id, v }).find({ id, v })
			case "scalar":
				return r.match(M, { id }).find({ id, k: param("k", int4) })
			case "checked":
				return r.match(M, { id }).find({ id, k: param("k", Word) })
		}
	})

/** A spec's ChangeSet, built through the untyped core since its members are drawn. */
const changeOf = (spec: Spec): ChangeSetValue => {
	const empty = changeSetOver.empty(S)
	const read = readBackOf(spec.form)
	const other = otherWrite(spec.other)
	switch (spec.form) {
		case "rides":
			return changeSetOver
				.sequence(empty.insert(M, []), empty.insert(other.target, other.query))
				.read("r", read)
		case "alone":
			return empty.read("a", read).read("b", otherRead(spec.other))
	}
}

/**
 * Whether two artifacts are one but for their names' origins and their placeholders' encoders: an encoder is a closure
 * each lowering makes of its slot's declaration (runtime/lower/slots.ts declaredSlotOf), never one value of two
 * lowerings, and the placeholder's type stands in its statement's text, `$n::type`, which the comparison reads.
 */
const sameButOriginsAndEncoders = sameUnder(
	(key, value, holder) =>
		nameOrigin(key, value, holder) || (key === "encode" && typeof value === "function")
)

/** What the box's ChangeSets are compiled over: its schema checked, and its artifacts, an object of their own. */
const subjectOf = () => ({
	checked: checking(S),
	artifacts: succeeded(testArtifacts(S, testCompile))
})

type Subject = ReturnType<typeof subjectOf>

/** A spec's ChangeSet compiled over `at` at SERIALIZABLE, `now` bound to the clock in microseconds where it is clocked,
 * the clock counted from its source. */
const compiledOf = (spec: Spec, at: Subject) =>
	compileWrite(at.checked, defined(changeSetDesc(changeOf(spec)), "a ChangeSet"), {
		...writeOptionsOf(
			at.artifacts,
			{ kind: "every" },
			spec.clocked ? { now: "micros" } : noClock,
			spec.source === "moved" ? movedClock : transactionClock
		),
		locks: writeLocks(at.artifacts)
	})

const lowerings = "packages/engine/src/write/readback/lower.ts"

/** A compile of `spec` over `at`: its artifact, and the lowerings it asked for and made afresh. */
const counted = (spec: Spec, at: Subject) =>
	Effect.map(
		callCounts(
			Effect.sync(() => succeeded(compiledOf(spec, at), "the box's ChangeSet compiles").artifact),
			{
				asked: { file: lowerings, name: "loweredOnce" },
				made: { file: lowerings, name: "loweredAfresh" }
			}
		),
		([artifact, counts]) => ({ artifact, ...counts })
	)

/** The form an artifact's read-backs stand in: riding, where it has no statement of a read-back's; alone, every
 * statement a read-back's; or after its writes. */
const formOf = (artifact: WriteArtifact): Form | "after" => {
	const readBacks = Array.filter(artifact.statements, (s) => s.step.kind === "readBack")
	return readBacks.length === 0
		? "rides"
		: readBacks.length === artifact.statements.length
			? "alone"
			: "after"
}

/**
 * A read-back's lowering is kept by the declarations of the parameters it reads: the second of two ChangeSets whose
 * read-backs read alike lowers none afresh, however their other members' parameters differ, and one whose read-backs
 * read otherwise lowers each as over a subject of its own, each compiling to its artifact over a subject of its own.
 */
export const aReadBacksLoweringIsKeptByTheDeclarationsOfTheParametersItReads = property.exhaust(
	finite((s) => drawnOf(s.draw(element(["rides", "alone"] as const)), s.draw(element(changes)))),
	{
		needs: { calls: callCounting },
		box: "a read-back of M riding M's insert or the first of two of a ChangeSet of reads alone, beside another member reading a relation parameter, an int4 scalar or a checked one, `now` stated or clocked and the clock the transaction's or moved, two ChangeSets differing in one of them",
		situations: [],
		check: () => (d) =>
			Effect.gen(function* () {
				const shared = subjectOf()
				const first = yield* counted(d.first, shared)
				const second = yield* counted(d.second, shared)
				const firstAlone = yield* counted(d.first, subjectOf())
				const secondAlone = yield* counted(d.second, subjectOf())
				assert.equal(
					formOf(firstAlone.artifact),
					d.first.form,
					`the read-back stands where the case draws it: ${Formatter.format(d)}`
				)
				for (const [name, got, alone] of [
					["the first compile", first, firstAlone],
					["the second compile", second, secondAlone]
				] as const) {
					assert.equal(
						got.asked,
						alone.asked,
						`${name} asks for the lowerings it asks over a subject of its own`
					)
					assert.ok(
						sameButOriginsAndEncoders(got.artifact, alone.artifact),
						`${name} compiles to its ChangeSet's artifact over a subject of its own: ${Formatter.format(d)}`
					)
				}
				for (const alone of [firstAlone, secondAlone]) {
					assert.equal(
						alone.made,
						readBacksOf(d.first.form).length,
						"a compile over a subject of its own lowers every read-back afresh"
					)
				}
				assert.equal(first.made, firstAlone.made, "the first compile finds nothing kept")
				assert.equal(
					second.made,
					readOtherwise(d),
					`the second compile lowers afresh exactly the read-backs whose declarations read differ: ${Formatter.format(d)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the declarations a read-back's lowering reads: its query's parameters' and the clock's stated instant, every parameter where it admits them as its own"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/readback/lower.ts",
				original: "\t\t\tparamsRead(read, at, options.params),\n",
				replacement: "\t\t\toptions.params,\n",
				why: "A read-back's surroundings digest every parameter its ChangeSet declares, as at c60166751c: the second ChangeSet of a riding read-back, whose other member reads another parameter, lowers its read-back again, and the property fails."
			},
			{
				file: "packages/engine/src/write/readback/lower.ts",
				original: "\treturn params.filter((p) => reads.has(p.id) || p.id === clockInstant.id)\n",
				replacement: "\treturn []\n",
				why: "A read-back's surroundings digest none of the parameters it reads: the second ChangeSet, `now` bound to the clock, takes the program of the first, which reads `now`'s placeholder, and the property fails."
			},
			{
				file: "packages/engine/src/write/readback/lower.ts",
				original: "\treturn params.filter((p) => reads.has(p.id) || p.id === clockInstant.id)\n",
				replacement: "\treturn params.filter((p) => reads.has(p.id))\n",
				why: "A read-back's surroundings leave out the clock's stated instant, which its query reads through no parameter: the second ChangeSet, compiled under a moved clock, takes the program of the first, which reads the transaction's, and the property fails."
			},
			{
				file: "packages/engine/src/write/readback/lower.ts",
				original: '\tif (at.admission === "own") {\n\t\treturn params\n\t}\n',
				replacement: "",
				why: "A read-back admitting its write's parameters as its own is kept by those its query reads: the first read-back of the second ChangeSet of reads alone, whose other read-back reads a checked parameter it admits, takes the program of the first, which admits none, and the property fails."
			}
		]
	}
)
