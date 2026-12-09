/**
 * Crypto.sha256 on PostgreSQL 19, against the host.
 *
 * The digest over drawn bytes, the empty value, one byte, every byte value, values about a SHA-256 block's 64 bytes,
 * where its padding takes one block or two, short values and a long one of a few MiB, each as a check and a query lower
 * it: PostgreSQL's value of the SQL each lowering renders, PostgreSQL's own `sha256(v)`, the oracle, and the host
 * evaluator's value over the value as a write admits it (scalar/values/bytes.ts AdmittedBytes) are one digest, its 32
 * bytes, as many as PostgreSQL's own.
 *
 * Features: each class of drawn bytes and each lowering the digest is checked through.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	batch,
	bodyOf,
	checkNeed,
	digestsSql,
	hexOf,
	hostDigest,
	read,
	type SqlFeature,
	sqlNotes,
	type Value
} from "#test/pg/compute/digest.fixtures.ts"
import { textCell } from "#test/support/pg/compute/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each length class SHA-256's padding turns on, and every byte value. */
const situations = [
	"the empty value",
	"one byte",
	"every byte value",
	"a value that pads within its block",
	"a value that pads into a block more",
	"a long value"
] as const satisfies ReadonlyArray<Reached<SqlFeature>>

/**
 * Crypto.sha256 on PostgreSQL the host's digest of any bytes is PostgreSQL's sha256(v), its 32 bytes, as a check and a query lower it.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/digest.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (digest.fixtures.ts batch), a case whose turn aims at a
 *   situation a drawn batch beside a value of the arm and length the situation names, so it reaches that situation by
 *   construction, and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so none is pending after as many steered cases as there are situations. Each kill's witness is
 *   any value, so the floor's one case: SHA-224's digest and a hex spelling's 64 bytes are no value's SHA-256
 */
export const computeSha256OnPostgreSQLTheHostsDigestOfAnyBytesIsPostgreSQLsSha256VAsACheckAndAQueryLowerIt =
	property.explore(batch, {
		needs: { tx: Substrate.rolledBack(baseSubstrate), checkNeed },
		situations,
		check:
			({ tx, checkNeed }, c: Case<SqlFeature>) =>
			(values: ReadonlyArray<Value>) =>
				Effect.gen(function* () {
					const check = yield* checkNeed
					const { session: db } = yield* tx

					for (const feature of sqlNotes(values)) {
						c.note(feature)
					}
					const bodies = Arr.map(values, bodyOf)
					const rows = yield* db.values(digestsSql(check, read), [Arr.map(bodies, hexOf)])
					assert.equal(rows.length, bodies.length, "a row per value")
					for (const [row, body] of Arr.zip(rows, bodies)) {
						const oracle = textCell(row, 2)
						assert.equal(textCell(row, 0), oracle, "a check's digest is PostgreSQL's")
						assert.equal(textCell(row, 1), oracle, "a query's digest is PostgreSQL's")
						assert.equal(
							textCell(row, 3),
							"true",
							"a check's digest is as many bytes as PostgreSQL's own"
						)
						for (const term of [check, read]) {
							assert.equal(hostDigest(term, body), oracle, "the host's digest is PostgreSQL's")
						}
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL's sha256(v)"
		},
		budget: { floor: 1, steered: situations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/registry.ts",
				original: '\tsql: { kind: "function", name: "sha256", owner: "catalog" },',
				replacement: '\tsql: { kind: "function", name: "sha224", owner: "catalog" },',
				why: "Crypto.sha256 of bytes lowers to SHA-224, so neither lowering's digest is PostgreSQL's sha256 nor 32 bytes long."
			},
			{
				file: "packages/engine/src/scalar/compute/evaluate.ts",
				original:
					'\t\t\t\t? (args) => Result.ok(Uint8Array.fromHex(hostOf("bytes", a(args)).digest))',
				replacement:
					'\t\t\t\t? (args) => Result.ok(new TextEncoder().encode(hostOf("bytes", a(args)).digest))',
				why: "The host's digest of bytes is its hex spelling's 64 bytes, the old hex rendering, not PostgreSQL's 32."
			}
		]
	})
