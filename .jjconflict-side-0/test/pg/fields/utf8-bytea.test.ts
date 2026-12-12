/**
 * UTF-8 bytes (bytea.utf8(n)) on PostgreSQL 19: one set of byte strings is UTF-8 to the host, to the column's CHECK and
 * to convert_from, and a served read matches the text they spell.
 *
 * - Agreement: over drawn byte strings, the host's verdict of a bytea.within(n) value and its CHECK's are one; and, valid UTF-8 at each length's edges and past the bound, broken where UTF-8 turns
 *   (NUL, a continuation alone, overlong forms, surrogates, past U+10FFFF, a cut sequence) and arbitrary bytes, the
 *   host's verdict (scalar/values/bytes.ts refinedBytes), the installed CHECK's verdict over the same bytes, and
 *   whether `convert_from(x, 'UTF8')` returns, within the bound, are one; a write through grizzle of the first string is
 *   accepted exactly where the host admits it, refused before any SQL as the input fault byteaUtf8 or byteaBound
 *   otherwise, and a direct writer's INSERT of it is refused by the CHECK (23514) exactly there. Oracle: PostgreSQL's
 *   convert_from, which raises 22021 on bytes of no UTF8 (pg_verify_mbstr).
 * - Match: over drawn texts of letters whose case folding holds more than two cases, a decomposed e acute in no NFC and
 *   the byte order mark, stored as their UTF-8, and drawn sources, the served read `Text.matches(Bytes.utf8Text(body),
 *   Text.patternParam("q", "isu"))` delivers exactly the documents whose text ECMAScript's RegExp under isu finds a
 *   match in, with no guard on the text's bytes: the body's bound proves them within PostgreSQL's regex bound. Oracle:
 *   ECMAScript's RegExp (test/support/regex.ts jsMatcher), over the text TextDecoder reads of the bytes.
 */

import { assert, assertVariant, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Layer, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { refinedBytes } from "#compiler/scalar/values/bytes.ts"
import {
	type AgreementCase,
	type AgreementFeature,
	admittedSource,
	agreementCaseGen,
	bodyBytes,
	bodyOf,
	stampBytes,
	Doc,
	Docs,
	type MatchCase,
	type MatchFeature,
	matchCaseGen,
	matchedTexts,
	utf8Install,
	utf8Template
} from "#test/pg/fields/utf8-bytea.fixtures.ts"
import { bareRecord } from "#test/support/assert.ts"
import { listedRows, writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** The bytes' hex, as decode(x, 'hex') reads it back. */
const hexOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex")

/** UTF-8 to the host, the CHECK and convert_from are one set of bytes, and writes are refused exactly outside it. */
export const utf8BytesAreOneSetToTheHostTheColumnsCheckAndConvertFromAndAWriteIsRefusedExactlyOutsideIt =
	property.explore(agreementCaseGen, {
		needs: { fixture: Substrate.fresh(utf8Template) },
		situations: [
			"valid UTF-8 admitted",
			"valid UTF-8 past the bound",
			"a NUL",
			"a continuation alone",
			"an overlong form",
			"a surrogate",
			"past U+10FFFF",
			"a cut sequence",
			"arbitrary bytes",
			"a stamp within its bound",
			"a stamp past its bound"
		] satisfies ReadonlyArray<Reached<AgreementFeature>>,
		check:
			({ fixture }, c: Case<AgreementFeature>) =>
			(k: AgreementCase) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.gen(function* () {
						const o = yield* openedIn(Docs, {}, utf8Install, taken)
						const s = yield* Substrate
						const names = namesOf(o.installed)
						const owner = yield* s.session({ ...ownerSession(), label: "utf8 direct writer" })
						const column = names.column(Doc, "body")
						const [check] = yield* owner.values(
							`SELECT pg_catalog.pg_get_expr(conbin, conrelid) FROM pg_catalog.pg_constraint WHERE conrelid = '${names.table(Doc)}'::regclass AND conname = $1`,
							[identifierOf(identity.byteaCheck("Doc", "body"))]
						)
						const expression = String(
							defined(defined(check, "Doc.body's CHECK")[0], "its expression")
						)
						const stampColumn = names.column(Doc, "stamp")
						const [stampCheck] = yield* owner.values(
							`SELECT pg_catalog.pg_get_expr(conbin, conrelid) FROM pg_catalog.pg_constraint WHERE conrelid = '${names.table(Doc)}'::regclass AND conname = $1`,
							[identifierOf(identity.byteaCheck("Doc", "stamp"))]
						)
						const stampExpression = String(
							defined(defined(stampCheck, "Doc.stamp's CHECK")[0], "its expression")
						)
						for (const drawn of k.strings) {
							const where = `${drawn.drawn} ${hexOf(drawn.bytes)}`
							const host = refinedBytes(drawn.bytes, { kind: "utf8", octets: bodyBytes })
							const [verdict] = yield* owner.values(
								`SELECT (${expression})::text FROM (SELECT pg_catalog.decode($1::text, 'hex') AS ${column}) AS d`,
								[hexOf(drawn.bytes)]
							)
							const checked =
								defined(defined(verdict, "the CHECK's verdict")[0], "its value") === "true"
							assert.equal(checked, host.ok, `the CHECK's verdict is the host's: ${where}`)
							const converted = yield* Effect.result(
								owner.values(
									"SELECT pg_catalog.convert_from(pg_catalog.decode($1::text, 'hex'), 'UTF8')",
									[hexOf(drawn.bytes)]
								)
							)
							const stampHost = refinedBytes(drawn.bytes, { kind: "within", octets: stampBytes })
							const [stampVerdict] = yield* owner.values(
								`SELECT (${stampExpression})::text FROM (SELECT pg_catalog.decode($1::text, 'hex') AS ${stampColumn}) AS d`,
								[hexOf(drawn.bytes)]
							)
							assert.equal(
								defined(defined(stampVerdict, "the stamp CHECK's verdict")[0], "its value") ===
									"true",
								stampHost.ok,
								`the stamp's CHECK's verdict is the host's: ${where}`
							)
							c.note(stampHost.ok ? "a stamp within its bound" : "a stamp past its bound")
							const within = drawn.bytes.length <= bodyBytes
							assert.equal(
								within && Result.isSuccess(converted),
								host.ok,
								`convert_from returns, within the bound, exactly where the host admits: ${where}`
							)
							if (Result.isFailure(converted)) {
								assert.equal(
									pgErrorFields(converted.failure)?.code,
									"22021",
									`convert_from refuses bytes of no UTF-8 as 22021: ${where}`
								)
							}
							c.note(
								drawn.drawn === "valid UTF-8"
									? within
										? "valid UTF-8 admitted"
										: "valid UTF-8 past the bound"
									: drawn.drawn
							)
						}
						const first = Arr.headNonEmpty(k.strings)
						const admitted = refinedBytes(first.bytes, { kind: "utf8", octets: bodyBytes })
						const where = `${first.drawn} ${hexOf(first.bytes)}`
						yield* Effect.gen(function* () {
							const db = yield* Db.open(o.served.login.roles.app, {})
							const written = yield* db.workload.store
								.once({
									params: {},
									facts: {
										insert: { Doc: [{ id: 1, body: first.bytes, stamp: new Uint8Array() }] }
									}
								})
								.pipe(writeAnswerOf, Effect.result)
							if (admitted.ok) {
								assert.ok(
									Result.isSuccess(written) && written.success._tag === "accepted",
									`grizzle writes bytes the host admits: ${where}`
								)
								return
							}
							if (Result.isSuccess(written)) {
								return assert.fail(`grizzle refuses bytes the host refuses: ${where}`)
							}
							const failure = written.failure
							assertVariant(failure, "_tag", "input", `refused as input: ${where}`)
							assertVariant(failure.reason, "_tag", "encoding", `an encoding's refusal: ${where}`)
							assert.equal(failure.reason.fault, admitted.error, `the host's fault: ${where}`)
						}).pipe(
							(body) =>
								o.served.layer.pipe(
									Layer.build,
									Effect.flatMap((context) => Effect.provideContext(body, context))
								),
							Effect.scoped
						)
						const direct = yield* Effect.result(
							owner.values(
								`INSERT INTO ${names.table(Doc)} (${names.column(Doc, "id")}, ${column}, ${stampColumn}) VALUES (2, pg_catalog.decode($1::text, 'hex'), '\\x'::bytea)`,
								[hexOf(first.bytes)]
							)
						)
						if (admitted.ok) {
							assert.ok(Result.isSuccess(direct), `a direct writer stores admitted bytes: ${where}`)
						} else {
							assert.ok(Result.isFailure(direct), `a direct writer's refused bytes fail: ${where}`)
							assert.equal(
								Result.isFailure(direct) ? pgErrorFields(direct.failure)?.code : undefined,
								sqlstates.checkViolation,
								`the column's CHECK refuses them: ${where}`
							)
						}
					}).pipe(Effect.scoped, Effect.provideService(Substrate, taken.substrate))
				).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "convert_from(x, 'UTF8'), which raises 22021 on bytes of no UTF8 (pg_verify_mbstr)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/utf8.ts",
				original: "\t[[0x01, 0x7f]],",
				replacement: "\t[[0x00, 0x7f]],",
				why: "NUL is taken for a character: the host and the CHECK admit bytes holding NUL, which convert_from refuses, so a read of them would raise."
			},
			{
				file: "packages/engine/src/scalar/values/utf8.ts",
				original: "\t\t[0xed, 0xed],\n\t\t[0x80, 0x9f],",
				replacement: "\t\t[0xed, 0xed],\n\t\t[0x80, 0xbf],",
				why: "The surrogates ED A0-BF are taken for characters: the host and the CHECK admit them, which convert_from refuses."
			},
			{
				file: "packages/engine/src/physical/bytes/storage.ts",
				original: "\t\t\t\t\t\telse: lit.bool(false)",
				replacement: "\t\t\t\t\t\telse: lit.bool(true)",
				why: "The CHECK admits bytes past the bound, which the host refuses: the two verdicts part."
			},
			{
				file: "packages/engine/src/scalar/values/bytes.ts",
				original:
					'\t\t\treturn bytes.length <= refinement.octets ? Result.ok(undefined) : Result.err("byteaBound")',
				replacement: "\t\t\treturn Result.ok(undefined)",
				why: "The host admits a bytea.within(n) value past its bound, which its CHECK refuses: the two verdicts part."
			},
			{
				file: "packages/engine/src/scalar/values/bytes.ts",
				original: "\t\t\t\t: utf8Fault(bytes) === undefined",
				replacement: "\t\t\t\t: true",
				why: "The host admits bytes of no UTF-8: a write of them reaches the CHECK, refused there rather than as the input fault byteaUtf8."
			}
		]
	})

/** A served read matches the text UTF-8 bytes spell as ECMAScript's RegExp under isu matches it, with no guard. */
export const aServedReadMatchesTheTextUtf8BytesSpellAsECMAScriptUnderIsuMatchesIt =
	property.explore(matchCaseGen, {
		needs: { fixture: Substrate.fresh(utf8Template) },
		situations: ["a text matched", "a text refused"] satisfies ReadonlyArray<Reached<MatchFeature>>,
		check:
			({ fixture }, c: Case<MatchFeature>) =>
			(k: MatchCase) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							const o = yield* openedIn(
								Docs,
								{
									Doc: Arr.map(k.texts, (text, id) => ({
										id,
										body: bodyOf(text),
										stamp: new Uint8Array()
									}))
								},
								utf8Install,
								taken
							)
							return yield* Effect.gen(function* () {
								const db = yield* Db.open(o.served.login.roles.app, {})
								const read = yield* db.workload.matched
									.once({ params: { q: k.source }, facts: {} })
									.pipe(listedRows, Effect.result)
								const where = `/${k.source}/isu over ${Formatter.format(k.texts)}`
								if (!admittedSource(k)) {
									c.note("a source refused")
									assert.ok(Result.isFailure(read), `an inadmissible source is refused: ${where}`)
									return
								}
								if (Result.isFailure(read)) {
									return assert.fail(
										`an admitted source is matched: ${read.failure._tag}, ${where}`
									)
								}
								const expected = matchedTexts(k)
								unorderedEqual(
									read.success,
									Arr.map(expected, (id) => bareRecord({ id })),
									`the documents whose text ECMAScript finds a match in: ${where}`
								)
								if (expected.length > 0) {
									c.note("a text matched")
								}
								if (expected.length < k.texts.length) {
									c.note("a text refused")
								}
							}).pipe(Effect.scoped, (body) =>
								o.served.layer.pipe(
									Layer.build,
									Effect.flatMap((context) => Effect.provideContext(body, context))
								)
							)
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "second-implementation",
			name: "ECMAScript's RegExp under isu (jsMatcher) over TextDecoder's text of the bytes"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/ops.ts",
				original: 'call("convert_from", [x, lit.text("UTF8", types.text)])',
				replacement: 'call("encode", [x, lit.text("escape", types.text)])',
				why: "The text is read as the bytes' escape form, not their UTF-8: a text past ASCII spells octal escapes, which the source's letters do not match."
			}
		]
	})
