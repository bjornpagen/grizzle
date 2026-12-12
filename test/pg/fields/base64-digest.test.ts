/**
 * The SHA-256 PostgreSQL computes over bytes a call sends as base64 (Bytes.fromBase64), on PostgreSQL 19.
 *
 * A read's head is `Crypto.sha256(Bytes.fromBase64(param("sent", str.matches(base64Text))))`, `sha256(decode($1,
 * 'base64'))`. Over drawn bytes (UTF-8 of texts in no NFC, NUL, every byte, each length class mod 3), sent as their
 * canonical base64, the digest it delivers is the host's SHA-256 of those bytes: the text a call states is ASCII, so in
 * NFC whatever the bytes, and decode reads every member of the form without raising. A spelling the form refuses (a
 * final group unpadded, a line break, a character past the digits) is refused by the parameter's text domain, which
 * PostgreSQL checks as it binds it, before decode reads it, as the call's `paramRejected` naming the parameter; decode
 * never raises on it.
 *
 * Oracle: the host's SHA-256 of the drawn bytes (Sha256.ofBytes), and the form (base64Text) for which spellings it
 * refuses.
 */

import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { assert, assertVariant, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Layer, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { Sha256 } from "#compiler/scalar/values/sha256.ts"
import {
	type Base64Case,
	type Base64Feature,
	base64CaseGen,
	base64Install,
	base64Template,
	Ones,
	sentText
} from "#test/pg/fields/base64-digest.fixtures.ts"
import { listedRows } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A read's SHA-256 of bytes sent as base64 is the host's of those bytes, and a spelling of no canonical base64 is refused. */
export const aReadsDigestOfBytesSentAsBase64IsTheHostsSha256OfThemAndASpellingTheFormRefusesIsRefusedAtItsParameter =
	property.explore(base64CaseGen, {
		needs: { fixture: Substrate.fresh(base64Template) },
		situations: [
			"bytes in no NFC sent",
			"a canonical text digested",
			"a spelling refused"
		] satisfies ReadonlyArray<Reached<Base64Feature>>,
		check:
			({ fixture }, c: Case<Base64Feature>) =>
			(k: Base64Case) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.gen(function* () {
						const o = yield* openedIn(Ones, { One: [{ id: 1 }] }, base64Install, taken)
						const sent = sentText(k)
						const where = `${k.spelling} ${Formatter.format(sent.text)}`
						const decoded = utf8Text(k.bytes)
						if (decoded !== undefined && decoded !== Str.normalize("NFC")(decoded)) {
							c.note("bytes in no NFC sent")
						}
						yield* Effect.gen(function* () {
							const db = yield* Db.open(o.served.login.roles.app, {})
							const read = yield* db.workload.digest
								.once({ params: { sent: sent.text }, facts: {} })
								.pipe(listedRows, Effect.result)
							if (!sent.canonical) {
								c.note("a spelling refused")
								if (Result.isSuccess(read)) {
									return assert.fail(`a spelling of no canonical base64 is refused: ${where}`)
								}
								assertVariant(
									read.failure,
									"_tag",
									"paramRejected",
									`refused at its parameter: ${where}`
								)
								assert.deepEqual(
									read.failure.param,
									{ kind: "scalar", name: "sent" },
									`the refusal names the parameter: ${where}`
								)
								return
							}
							if (Result.isFailure(read)) {
								return assert.fail(`canonical base64 is digested: ${read.failure._tag}, ${where}`)
							}
							const row = defined(read.success[0], "the one row")
							assert.deepEqual(
								Array.from(row.sent),
								Array.from(Sha256.ofBytes(k.bytes)),
								`PostgreSQL's SHA-256 of the decoded bytes is the host's: ${where}`
							)
							c.note("a canonical text digested")
						}).pipe(
							(body) =>
								o.served.layer.pipe(
									Layer.build,
									Effect.flatMap((context) => Effect.provideContext(body, context))
								),
							Effect.scoped
						)
					}).pipe(Effect.scoped, Effect.provideService(Substrate, taken.substrate))
				).pipe(bounded),
		oracle: {
			kind: "second-implementation",
			name: "the host's SHA-256 of the drawn bytes (Sha256.ofBytes), and the base64Text form for the refused spellings"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/ops.ts",
				original: 'call("decode", [x, lit.text("base64", types.text)])',
				replacement: 'call("convert_to", [x, lit.text("UTF8", types.text)])',
				why: "The digest reads the base64 text's own bytes, not the bytes it names: every digest parts from the host's."
			},
			{
				file: "packages/engine/src/scalar/lexical.ts",
				original: "[AEIMQUYcgkosw048]=)?`",
				replacement: "[AEIMQUYcgkosw048]=?)?`",
				why: "The form admits a final group of three digits unpadded, which decode refuses (invalid base64 end sequence): the read raises 22023 rather than refusing the spelling at its parameter."
			}
		]
	})
