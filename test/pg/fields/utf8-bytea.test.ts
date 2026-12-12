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
 * - Metadata bound: a body of exactly qti-pie's maxBodyBytes (52,428,800 bytes, 50 MiB), headed by a decomposed e
 *   acute in no NFC and filled with a letter of each UTF-8 width, is stored through a served write and reads back as the
 *   bytes sent; the served read Text.matches over its decode matches, under case folding, a source of its last letter
 *   and the needle ending at its last byte, refuses one it holds no match of, and matches its head at the text's start,
 *   exactly where PostgreSQL's `convert_from(x, 'UTF8') ~* source` over the stored row does; one byte more is refused
 *   before any SQL as byteaBound, and by the column's CHECK (23514) from a direct writer. Oracle: PostgreSQL's
 *   octet_length and sha256 of the stored row against WebCrypto's of the bytes sent, and its ~* over its decode.
 */

import { assert, assertVariant, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Layer, Option, Result } from "effect"
import { Digest } from "effect/crypto"
import { Db } from "#adapter/public/db.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { refinedBytes } from "#compiler/scalar/values/bytes.ts"
import { firstDifference } from "#test/pg/fields/bytes.fixtures.ts"
import { bodyWidths } from "#test/pg/fields/utf8-bytea.dictionary.ts"
import {
	type AgreementCase,
	type AgreementFeature,
	admittedSource,
	agreementCaseGen,
	Bodies,
	Body,
	type BodyWidth,
	bodiesInstall,
	bodiesTemplate,
	bodySources,
	bodyBytes,
	bodyOf,
	stampBytes,
	Doc,
	Docs,
	type MatchCase,
	type MatchFeature,
	matchCaseGen,
	matchedTexts,
	metadataBody,
	metadataBodyBytes,
	pastTheBound,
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

/**
 * A body of the metadata bound, of each width's letters, stores through a served write and reads back as the bytes sent,
 * a served match over its decode is PostgreSQL's ~* over the stored row, and one byte more is refused, on the host as
 * byteaBound and by the column's CHECK.
 */
export const aBodyOfTheMetadataBoundStoresReadsBackAndMatchesAsPostgresqlMatchesItsDecode =
	property.exhaust(finite(word(bodyWidths)), {
		box: "one body of exactly metadataBodyBytes for each UTF-8 width (utf8-bytea.fixtures.ts metadataBody), and the same body one byte longer",
		needs: { fixture: Substrate.fresh(bodiesTemplate) },
		situations: bodyWidths satisfies ReadonlyArray<Reached<BodyWidth>>,
		check:
			({ fixture }, c: Case<BodyWidth>) =>
			(width: BodyWidth) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.gen(function* () {
						const o = yield* openedIn(Bodies, {}, bodiesInstall, taken)
						const s = yield* Substrate
						const names = namesOf(o.installed)
						const owner = yield* s.session({ ...ownerSession(), label: "utf8 body oracle" })
						const body = metadataBody(width)
						assert.equal(body.length, metadataBodyBytes, `the ${width} body is the bound's bytes`)
						const sent = Uint8Array.from(body)
						const digest = yield* Effect.flatMap(Digest.Digest, (d) =>
							d.digestHex(Digest.sha256, sent)
						).pipe(Effect.provide(Digest.layerWebCrypto))
						const id = names.column(Body, "id")
						const column = names.column(Body, "body")
						const matchedBy = (source: string) =>
							Effect.map(
								owner.values(
									`SELECT (pg_catalog.convert_from(${column}, 'UTF8') OPERATOR(pg_catalog.~*) $1)::text FROM ${names.table(Body)} WHERE ${id} = 1`,
									[source]
								),
								(rows) =>
									defined(defined(rows[0], "the stored body's row")[0], "its verdict") === "true"
							)
						yield* Effect.gen(function* () {
							const db = yield* Db.open(o.served.login.roles.app, {})
							const written = yield* db.workload.store
								.once({ params: {}, facts: { insert: { Body: [{ id: 1, body }] } } })
								.pipe(writeAnswerOf)
							assert.equal(written._tag, "accepted", `a ${width} body of the bound is written`)
							const past = yield* db.workload.store
								.once({
									params: {},
									facts: { insert: { Body: [{ id: 2, body: pastTheBound(sent) }] } }
								})
								.pipe(writeAnswerOf, Effect.result)
							if (Result.isSuccess(past)) {
								return assert.fail(`a ${width} body one byte past the bound is refused`)
							}
							assertVariant(past.failure, "_tag", "input", "refused as input")
							assertVariant(past.failure.reason, "_tag", "encoding", "an encoding's refusal")
							assert.equal(past.failure.reason.fault, "byteaBound", "past the bound: byteaBound")
							const read = yield* listedRows(db.workload.bodies.once())
							assert.equal(read.length, 1, `the one ${width} body stored`)
							const row = defined(read[0], `the ${width} body read back`)
							assert.equal(row.id, 1, "the body written")
							const differs = firstDifference(row.body, sent)
							assert.ok(
								Option.isNone(differs),
								`the ${width} body reads back as the bytes sent: first difference at ${Formatter.format(differs)}`
							)
							const stored = yield* owner.values(
								`SELECT pg_catalog.octet_length(${column})::text, pg_catalog.encode(pg_catalog.sha256(${column}), 'hex') FROM ${names.table(Body)} WHERE ${id} = 1`,
								[]
							)
							assert.deepEqual(
								stored,
								[[String(metadataBodyBytes), digest]],
								`PostgreSQL stores the ${width} body's bytes as sent`
							)
							for (const { source, held } of bodySources(width)) {
								const found = yield* listedRows(
									db.workload.found.once({ params: { q: source }, facts: {} })
								)
								const oracle = yield* matchedBy(source)
								assert.equal(oracle, held, `PostgreSQL's ~* of /${source}/ over the ${width} body`)
								unorderedEqual(
									found,
									oracle ? [bareRecord({ id: 1 })] : [],
									`a served match of /${source}/ over the ${width} body is PostgreSQL's`
								)
							}
							const direct = yield* Effect.result(
								owner.values(
									`INSERT INTO ${names.table(Body)} (${id}, ${column}) VALUES (3, pg_catalog.decode($1::text, 'hex'))`,
									[Buffer.from(pastTheBound(sent)).toString("hex")]
								)
							)
							assert.equal(
								Result.isFailure(direct) ? pgErrorFields(direct.failure)?.code : undefined,
								sqlstates.checkViolation,
								`the column's CHECK refuses a direct writer's ${width} body one byte past the bound`
							)
							c.note(width)
						}).pipe(
							(inner) =>
								o.served.layer.pipe(
									Layer.build,
									Effect.flatMap((context) => Effect.provideContext(inner, context))
								),
							Effect.scoped
						)
					}).pipe(Effect.scoped, Effect.provideService(Substrate, taken.substrate))
				).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "the stored row's octet_length and sha256, convert_from(x, 'UTF8') ~* source over it, and the column's CHECK"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/errors.ts",
				original: "export const utf8ByteaMaxBytes = Math.floor(regexTextMaxBytes / 2)",
				replacement: "export const utf8ByteaMaxBytes = Math.floor(regexTextMaxBytes / 8)",
				why: "A UTF-8 bytea's bound is taken a quarter as wide as encode's and ~'s allow: bytea.utf8 of the metadata bound, 52,428,800 bytes, is refused at compile, so qti-pie's body column cannot be declared."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/ops.ts",
				original: 'call("convert_from", [x, lit.text("UTF8", types.text)])',
				replacement: 'call("convert_from", [x, lit.text("LATIN1", types.text)])',
				why: "The body is decoded as Latin-1: each letter past ASCII reads as two to four Latin-1 characters, which the source's upper-case letter does not match."
			}
		]
	})
