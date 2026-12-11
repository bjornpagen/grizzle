/**
 * The public-API error matrix, the write side: each refusal that grizzle's own code decides, through a served change
 * member's once.
 *
 * - An encoding refusal: a value its codec refuses is the CallError `input` before any SQL, its message naming the fault
 *   the codec's vocabulary names for its class and the parameter it belongs to as its slot (core/errors.ts
 *   EncodingFailure, whose message names both, never the value). One field of an otherwise live fact at a time
 *   (an integer, a bigint, a boolean, a refined text, a uuid, a range) is drawn a value of its field's invalid class,
 *   constructed, never filtered (a string that holds a non-hex letter, an integer past its type's range, a non-boolean,
 *   a text holding NUL, a range whose end is not past its start), or a Wild value (@bjornpagen/testing/lsw), passed as a
 *   call's fact of an array member, or a scalar parameter of a described member. The oracle is the codecs' fault
 *   vocabulary (scalar/values/fault.ts), each class's one fault: a value of a class is refused with that fault, a
 *   parameter's with the parameter as its slot, with no frontend message sent and nothing stored; a wild value the
 *   codec admits is answered, never a defect (drawn as an arm of its own too, since a wild draw rarely lands on one),
 *   but for a text outside the label's pattern bound as its parameter: the encoder checks only the base type, and
 *   PostgreSQL refuses it as it binds it, the CallError `paramRejected` naming the parameter, with nothing stored
 *   (README, "Domains and patterns"; outsideLabelPattern restates the pattern over the value passed).
 * - No scalar operation in a described member raises on a value: every one is total or stands with its proof, and a
 *   narrowing into a column without one is refused at compilation (PartialOperation, test/unit/compute/totality.test.ts),
 *   so a member's computed value is never an ExecutionFailure.
 *
 * - A parameter refusal: a call whose params hold a key that names none of its member's parameters is the CallError
 *   `input` before any SQL, its message naming the member and the key (adapter/errors/failures.ts CallInputRefused
 *   `undeclared`; reader/params.ts readParams), where it was an EncodingFailure of a fact's shape at the facts,
 *   `a value was refused: factShape`, which named neither, and metis read as its empty facts refused. The box: the
 *   described member and the array member, each called with one key more than it declares, a parameter another member
 *   takes, a parameter misspelt or the field the described member reads. The oracle is the specification: the member's
 *   declared parameters, against which the key is undeclared.
 *
 * Covered elsewhere through the public API: TransientFailure from an apply (test/schedules/write/races.test.ts).
 * Not provoked: TransportFailure and CommitUnknown arise only from a lost connection or an unacknowledged COMMIT, which
 * are infrastructure faults out of the suite's scope. A read-back's rows are converted, not validated (the public-boundary
 * differential reads each read-back as strictly as a read, test/pg/oracle/public/run.ts).
 *
 * Features: every field's invalid class in every form, a wild value admitted, wild nulls, proxies and lone surrogates
 * refused, and a wild text outside the label's pattern refused at bind.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, steeredAtList } from "@bjornpagen/testing/gen"
import { passed } from "@bjornpagen/testing/lsw"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { changeApplication, memberCalls, variantOf } from "#adapter/db/handles.ts"
import {
	callersParams,
	classFault,
	type UndeclaredFeature,
	undeclaredCaseGen,
	undeclaredFacts,
	undeclaredFeature,
	undeclaredKey,
	undeclaredMember,
	undeclaredParams,
	encodingCaseGen,
	type EncodingFeature,
	applyInstall,
	applyTemplate,
	Fixture,
	live,
	liveParams,
	outsideLabelPattern,
	plantedPairs,
	programs,
	seedFacts,
	Typed,
	encodingAims
} from "#test/pg/api-errors/apply-errors.fixtures.ts"
import { tappedPool } from "#test/pg/api-errors/support.ts"
import { writeAnswerOf, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { member, openServedDb } from "#test/support/served-db.ts"
import { sealText } from "#test/support/session-seal.ts"
import { tableState } from "#test/support/substrate/state.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * ApplyError through the public API a value its codec refuses is refused as input naming its fault and slot, before any SQL; one it admits is answered.
 *
 * Its pre-conversion budget: runs 200, coverage cases 200 (test/pg/api-errors/apply-errors.test.ts at 8ad8d5b2c).
 */
export const applyErrorThroughThePublicAPIAValueItsCodecRefusesIsRefusedAsInputNamingItsFaultAndSlotBeforeAnySQLOneItAdmitsIsAnswered =
	property.explore(steeredAtList(encodingCaseGen, encodingAims), {
		needs: { fixture: Substrate.fresh(applyTemplate) },
		situations: [
			...Arr.map(plantedPairs, ({ field, form }): EncodingFeature => `refused ${field} as ${form}`),
			"wild admitted",
			"wild null refused",
			"wild proxy refused",
			"wild lone-surrogate refused",
			"wild outside the label's pattern refused at bind"
		] satisfies ReadonlyArray<Reached<EncodingFeature>>,
		check:
			({ fixture }, cx: Case<EncodingFeature>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* fixture
						const o = yield* openedIn(Fixture, seedFacts, applyInstall, taken)
						return yield* Effect.provideService(
							Effect.gen(function* () {
								const { ctx, load } = yield* openServedDb(o.installed, o.server.roles.app, {})
								const members = yield* load(programs)
								const { pool, tap } = yield* tappedPool(
									o.installed.as(o.server),
									sealText(o.installed.schema)
								)
								const tapped = { ...ctx, pool }

								const value = c.value.kind === "refused" ? c.value.value : passed(c.value)
								const fact: Record<string, unknown> = { ...live, [c.field]: value }
								const mark = tap.mark()
								const change = member(members, c.form)
								assertVariant(change, "kind", "change", "a ChangeSet loads as a change member")
								const calls = memberCalls(tapped, change)
								const takes = variantOf(tapped, change.variants).call.kind
								const outcome = yield* Effect.result(
									c.form === "parameter"
										? Effect.suspend(() => {
												assert.equal(takes, "params", "the described member takes its parameters")
												return writeAnswerOf(
													writeOnce(calls)({
														params: callersParams({ ...liveParams, [c.field]: value }),
														facts: {}
													})
												)
											})
										: Effect.suspend(() => {
												assert.equal(takes, "facts", "an array member takes its call's facts")
												return writeAnswerOf(
													writeOnce(calls)({
														params: {},
														facts: { insert: { Typed: [fact] } }
													})
												)
											})
								)
								const outside = outsideLabelPattern(c, value)
								if (Result.isSuccess(outcome)) {
									assert.ok(c.value.kind === "wild", `a ${c.field} of its invalid class is refused`)
									assert.ok(!outside, "a label parameter outside its pattern is refused at bind")
									cx.note("wild admitted")
									return
								}
								const error = outcome.failure
								if (outside) {
									assertVariant(error, "_tag", "paramRejected", error.message)
									assert.deepEqual(
										error.param,
										{ kind: "scalar", name: "label" },
										"the refusal names the label parameter"
									)
									const kept = yield* tableState(o.installed, Typed)
									assert.deepEqual(kept, [], "nothing is stored")
									cx.note("wild outside the label's pattern refused at bind")
									return
								}
								assert.equal(error._tag, "input", error.message)
								assert.equal(tap.since(mark).frontend.length, 0, "no statement before the refusal")
								const state = yield* tableState(o.installed, Typed)
								assert.deepEqual(state, [])
								if (c.form === "parameter") {
									assert.ok(
										Str.startsWith(`the write failed: the value of ${c.field} was refused: `)(
											error.message
										),
										`the refusal is at the slot ${c.field}: ${error.message}`
									)
								}
								if (c.value.kind === "refused") {
									assert.ok(
										Str.endsWith(` was refused: ${classFault[c.field]}`)(error.message),
										`the refusal's fault is ${classFault[c.field]}: ${error.message}`
									)
									cx.note(`refused ${c.field} as ${c.form}`)
								} else {
									cx.note(`wild ${c.value.wild.kind} refused`)
								}
							}),
							Substrate,
							taken.substrate
						)
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the codecs' fault vocabulary: each invalid class's one fault, a parameter's at its slot"
		},
		budget: { floor: 50, steered: 200 },
		kept: [
			{
				token: ReplayToken(
					"test/pg/api-errors/apply-errors.test.ts#applyErrorThroughThePublicAPIAValueItsCodecRefusesIsRefusedAsInputNamingItsFaultAndSlotBeforeAnySQLOneItAdmitsIsAnswered:-:1.0.b"
				),
				reason:
					"f1bf91a2f's gate (TEST_SEED=2219874524, floor case 25): a call's fact whose id is a refusing proxy, which the shares' valueBytes read by instanceof before the codec, so its getPrototypeOf trap escaped as a WildTouched defect where the codec refuses it with its fault and slot (9e905ec1a)",
				since: "2026-11-22"
			},
			{
				token: ReplayToken(
					"test/pg/api-errors/apply-errors.test.ts#applyErrorThroughThePublicAPIAValueItsCodecRefusesIsRefusedAsInputNamingItsFaultAndSlotBeforeAnySQLOneItAdmitsIsAnswered:-:1.9.d.0.3.1.0"
				),
				reason:
					'main at 38a1b476: the label parameter bound to " ", a wild text its codec admits outside its pattern, which PostgreSQL refuses as it binds it, paramRejected at the parameter (README, "Domains and patterns"), where the oracle held every value the codec admits answered',
				since: "2026-11-26"
			}
		],
		kills: [
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\tDriverFailure: "failed",\n\tParamRejected: "paramRejected",\n',
				replacement: '\tDriverFailure: "failed",\n\tParamRejected: "input",\n',
				why: "A write's parameter PostgreSQL refused outside its pattern as it bound it is read as the host's refusal of its input, `input` with no place, where it is `paramRejected` naming the parameter: a host cannot tell which field the database refused."
			}
		]
	})

/**
 * A call whose params hold a key its member declares no parameter of, or one its ChangeSet.bind closed, is refused as
 * input naming the member and the key, before any SQL, and stores nothing.
 */
export const aCallWhoseParamsHoldAKeyItsMemberDeclaresNoParameterOfIsRefusedAsInputNamingTheMemberAndTheKey =
	property.exhaust(finite(undeclaredCaseGen), {
		needs: { fixture: Substrate.fresh(applyTemplate) },
		situations: [
			"the described member's params, one key more",
			"an array member's params, which it declares none of",
			"the bound member's params, holding the parameter its bind closed"
		] satisfies ReadonlyArray<Reached<UndeclaredFeature>>,
		check:
			({ fixture }, cx: Case<UndeclaredFeature>) =>
			(c) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* fixture
						const o = yield* openedIn(Fixture, seedFacts, applyInstall, taken)
						return yield* Effect.provideService(
							Effect.gen(function* () {
								const { ctx, load } = yield* openServedDb(o.installed, o.server.roles.app, {})
								const members = yield* load(programs)
								const { pool, tap } = yield* tappedPool(
									o.installed.as(o.server),
									sealText(o.installed.schema)
								)
								const mark = tap.mark()
								const change = member(members, undeclaredMember(c))
								assertVariant(change, "kind", "change", "a ChangeSet loads as a change member")
								const tapped = { ...ctx, pool }
								const input = {
									params: undeclaredParams(c),
									facts: undeclaredFacts(c)
								}
								const answered = yield* writeOnce(memberCalls(tapped, change))(input).pipe(
									writeAnswerOf,
									Effect.result
								)
								assert.ok(
									Result.isFailure(answered),
									`${undeclaredMember(c)} admits a params key ${undeclaredKey(c)}`
								)
								assert.equal(answered.failure._tag, "input", answered.failure.message)
								const applied = yield* Effect.result(
									changeApplication(tapped, variantOf(tapped, change.variants))(input)
								)
								assert.ok(
									Result.isFailure(applied) &&
										applied.failure._tag === "ExecutionFailure" &&
										applied.failure.reason._tag === "CallInputRefused",
									`the refusal is the call's input's: ${Formatter.format(applied)}`
								)
								assert.deepEqual(
									applied.failure.reason.fault,
									{ kind: "undeclared", program: undeclaredMember(c), parameter: undeclaredKey(c) },
									"the refusal names the member and the key"
								)
								assert.equal(tap.since(mark).frontend.length, 0, "no statement before the refusal")
								const state = yield* tableState(o.installed, Typed)
								assert.deepEqual(state, [])
								cx.note(undeclaredFeature(c))
							}),
							Substrate,
							taken.substrate
						)
					})
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the parameters the member's call states, every one it declares but those its ChangeSet.bind closed: a key of its params outside them is refused as itself, naming the member"
		},
		box: "the described member and the array member, each called with one key more than it declares: a parameter another member takes, a parameter misspelt, the field the described member reads; and the described member bound, called with the parameter its bind closed",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					'\t\t\tcase "constant":\n\t\t\t\tsources.push({ kind: "source", source: one })\n\t\t\t\treturn\n',
				replacement:
					'\t\t\t\tsources.push({ kind: "source", source: one })\n\t\t\t\treturn\n\t\t\tcase "constant":\n\t\t\t\treturn\n',
				why: "A constant keys no lock: the described member reads Seed at slot 0, which binds unit Seeded's key to a literal alone, so generate refuses the role (BorrowRefused) and nothing installs."
			},
			{
				file: "packages/grizzle/src/adapter/reader/params.ts",
				original:
					'\t\t\treturn Result.fail(\n\t\t\t\tnew CallInputRefused({\n\t\t\t\t\tfault: { kind: "undeclared", program, parameter: undeclared.value }\n\t\t\t\t})\n\t\t\t)\n',
				replacement: '\t\t\treturn Result.fail(encodeFailure("factShape", factPlace))\n',
				why: "The undeclared key is refused as a fact's shape at the facts, `a value was refused: factShape`, naming neither the member nor the key: metis's by-grade suite read its call's empty facts as refused."
			},
			{
				file: "packages/grizzle/src/adapter/reader/params.ts",
				original: "\t\t\t(key) => !Arr.some(declared, (decl) => decl.name === key)\n",
				replacement: "\t\t\t() => false\n",
				why: "A key of the params that names no parameter binds nothing: a parameter the caller meant and misspelled, or one another member takes, is dropped without a word, and the write runs."
			},
			{
				file: "packages/grizzle/src/adapter/reader/params.ts",
				original: "\t\tArr.filter(declared, (decl) => !bound.has(decl.name)),\n",
				replacement: "\t\tdeclared,\n",
				why: "A call of a bound ChangeSet reads every name its program declares, the ones bind closed among them, so a key naming a closed parameter is admitted and its value then overridden by the bound one without a word (apply/run.ts declaredParams), where it is refused as undeclared; a caller's presence check over the declared names (dead936a) refused every bound call as leaving it out."
			}
		]
	})
