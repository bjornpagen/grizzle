/**
 * A read's parameters admitted whatever its logic reads of them, against PostgreSQL 19.
 *
 * A read is one statement, and every placeholder of a caller parameter is cast to its checked type, so PostgreSQL
 * checks a value as it binds the statement. A parameter the read's logic leaves unread (a rule whose filter is the
 * constant false, Logic.or([]), reads nothing of what it matches) has no placeholder of its logic's, so the statement holds an
 * admission of it (lower/conservative/admission.ts withAdmission), an entry of its WITH no query reads, which PostgreSQL
 * parses and so binds. Without it such a read answered a value outside its pattern, which the same read without the
 * filter refuses.
 *
 * The box: Unread stores two items of Code, ^[a-z]{1,4}$. Its four reads are a scalar parameter `p` of Code matched
 * against an item's code, or a relation parameter `named` of an item and a code of Code matched as its own rows, each
 * filtered by nothing or by the constant false. Each case draws the read and the code, inside Code or outside it. The
 * oracle restates the pattern and the reads: a code outside Code is refused at bind as ParamRejected, a
 * `paramRejected` CallError whose `param` is the parameter's place (`p`, or `named`'s field `code`), whatever the
 * filter; otherwise the read under the constant false answers no row, and the plain read the stored items of that code,
 * or the one row `named` holds.
 *
 * A second property: a call of a relation read whose params leave its relation parameter `named` out is refused before
 * any SQL as the CallError `input`, naming the program and the parameter (CallInputRefused `unstated`), under each
 * filter, where it was read as no facts; its types refuse it too, which the call states by its expected error.
 *
 * Features: each parameter outside Code refused under each filter, each read answered with a code inside Code, and the
 * relation parameter left out refused under each filter.
 */

import { assert, assertVariant, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import type { ParamPlace } from "#compiler/core/identity.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { CallError } from "#compiler/live/index.ts"
import {
	caseGen,
	type Feature,
	isCode,
	stored,
	Unread,
	readsInstall,
	readsTemplate
} from "#test/pg/parameters/read-admission.fixtures.ts"
import { bareRecord } from "#test/support/assert.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/**
 * A read's parameters admitted whatever its logic reads, against PostgreSQL 19 a parameter outside its type is refused at bind, though a constant false filter leaves it unread.
 *
 * Its budget, measured (fastcycle's cull):
 *
 * @limitKind measured
 * @owner test/pg/parameters/read-admission.test.ts, this property's search
 * @unit cases of the rotating stream; the floor stream runs a quarter of them, rounded up
 * @scope one search of this property in one run; the steered phase's cases, its cap, run only while a required
 *   situation is pending
 * @evidence `TEST_SEED=2219874524 node_modules/.bin/toolchain-test kills test/pg/parameters/read-admission.test.ts` at its
 *   budget before, `{ runs: 40, steered: 40 }`, each kill's verdict printed with where its witnesses went red
 *   (judgedLine with the red's headline, a local print), in ~/.cache/grizzle-release/CULL-COMPUTE/kills-current.log;
 *   this budget run by path in run-budgets.log there
 * @observed 2026-11-23, 04:00 to 06:00 UTC
 * @environment cassowary, Ubuntu 26.04 on arm64 in AWS, 64 cores and 247 GiB at load 440 to 530; PostgreSQL 19 in
 *   memory (the family grizzle-m-cull-compute); Node 26.13.1; grizzle at dbcb09929 with lane CULL-COMPUTE's cull,
 *   vendor/toolchain at 2cc4817
 * @workload each declared kill applied alone and judged on the property's witnesses: its kept cases, its floor stream
 *   and its steered phase, which no run seed moves
 * @result its kill went red on case 3 of its floor stream
 * @decision the least runs whose floor stream, a quarter of them rounded up, holds its first 4 cases: 13; no headroom:
 *   a kill its witnesses stop killing fails the kill gate, which measures it again
 * @revalidate a change of its space, situations, kept cases or kills, of its label (the floor stream's seed), or of the
 *   runner's floor rule
 */
export const aReadsParametersAdmittedWhateverItsLogicReadsAgainstPostgreSQL19AParameterOutsideItsTypeIsRefusedAtBindThoughAConstantFalseFilterLeavesItUnread =
	property.explore(caseGen, {
		needs: { fixture: Substrate.fresh(readsTemplate) },
		situations: [
			"scalar outside Code refused, filtered by none",
			"scalar outside Code refused, filtered by false",
			"relation outside Code refused, filtered by none",
			"relation outside Code refused, filtered by false",
			"scalar answered, filtered by none",
			"scalar answered, filtered by false",
			"relation answered, filtered by none",
			"relation answered, filtered by false"
		] satisfies ReadonlyArray<Reached<Feature>>,
		budget: { floor: 4, steered: 40 },
		check:
			({ fixture }, c: CaseOf<Feature>) =>
			(k) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(Unread, { Item: [...stored] }, readsInstall, taken)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})

								const named = [{ item: stored[0].id, code: k.code }]
								const read: Result.Result<
									ReadonlyArray<Readonly<Record<string, unknown>>>,
									CallError
								> = k.via === "scalar"
									? yield* (k.filter === "false" ? db.workload.scalarFalse : db.workload.scalarNone)
											.once({ params: { p: k.code } })
											.pipe(listedRows, Effect.result)
									: yield* (
											k.filter === "false" ? db.workload.relationFalse : db.workload.relationNone
										)
											.once({ params: { named } })
											.pipe(listedRows, Effect.result)
								const param: ParamPlace =
									k.via === "scalar"
										? { kind: "scalar", name: "p" }
										: { kind: "field", name: "named", field: "code" }
								if (!isCode(k.code)) {
									if (Result.isSuccess(read)) {
										return assert.fail(
											`a code outside Code is refused at bind, not answered ${Formatter.format(read.success)}`
										)
									}
									const refused = read.failure
									assertVariant(refused, "_tag", "paramRejected", "refused at bind")
									assert.deepEqual(refused.param, param, "the refusal names the parameter's place")
									c.note(`${k.via} outside Code refused, filtered by ${k.filter}`)
									return
								}
								if (Result.isFailure(read)) {
									return assert.fail(
										`a code inside Code is answered: ${Formatter.format(read.failure)}`
									)
								}
								const expected: ReadonlyArray<Readonly<Record<string, unknown>>> =
									k.filter === "false"
										? []
										: k.via === "scalar"
											? Arr.map(
													Arr.filter(stored, (item) => item.code === k.code),
													(item) => bareRecord({ id: item.id })
												)
											: Arr.map(named, (row) => bareRecord(row))
								unorderedEqual(read.success, expected, "the read's rows")
								c.note(`${k.via} answered, filtered by ${k.filter}`)
							}).pipe(Effect.scoped, withLayer(o.served.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "Code restated over the bound text, then the read's rows restated over the stored items"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/admission.ts",
				original: "\tconst entry = admissionEntry(cx)",
				replacement:
					'\tconst entry = cx.options.subject.kind === "query" ? undefined : admissionEntry(cx)',
				why: "A read's statement holds no admission, so a parameter its logic leaves unread is bound unchecked and a code outside Code under the constant false answers no row."
			}
		]
	})

/** A relation read's relation parameter left out of a call's params is refused as input, naming the program and the parameter. */
export const aRelationReadsRelationParameterLeftOutOfACallsParamsIsRefusedAsInputNamingTheProgramAndTheParameter =
	property.exhaust(
		finite((source) => source.draw(element(["none", "false"] as const))),
		{
			box: "the relation read under each filter, its params holding no named",
			needs: { fixture: Substrate.fresh(readsTemplate) },
			situations: ["left out, filtered by none", "left out, filtered by false"] as const,
			check:
				({ fixture }, c: CaseOf<"left out, filtered by none" | "left out, filtered by false">) =>
				(filter) =>
					Effect.flatMap(fixture, (taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const o = yield* openedIn(Unread, { Item: [...stored] }, readsInstall, taken)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(o.served.login.roles.app, {})
									const handle =
										filter === "false" ? db.workload.relationFalse : db.workload.relationNone
									/** A JavaScript caller's params leaving named out, which ParamArg refuses as a required key. */
									const leftOut = trusted<Parameters<typeof handle.once>[0]>({ params: {} })
									const read = yield* handle.once(leftOut).pipe(listedRows, bounded, Effect.result)
									if (Result.isSuccess(read)) {
										return assert.fail(
											`a call leaving named out is refused, not answered ${Formatter.format(read.success)}`
										)
									}
									assertVariant(read.failure, "_tag", "input", "refused as the call's input")
									assert.ok(
										Str.includes("parameter named")(read.failure.message),
										`the refusal names the parameter: ${read.failure.message}`
									)
									c.note(`left out, filtered by ${filter}`)
								}).pipe(Effect.scoped, withLayer(o.served.layer))
							}).pipe(Effect.scoped),
							Substrate,
							taken.substrate
						)
					),
			oracle: {
				kind: "specification",
				name: "every declared relation parameter is a key of a call's params, [] for none"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/reader/params.ts",
					original: "(decl) => decl.name !== clockInstantName && !Rec.has(params, decl.name)",
					replacement:
						'(decl) => decl.name !== clockInstantName && decl.kind === "scalar" && !Rec.has(params, decl.name)',
					why: "A relation parameter left out binds no facts: the call answers the rows of an empty named, and a caller who forgot it is never told."
				}
			]
		}
	)
