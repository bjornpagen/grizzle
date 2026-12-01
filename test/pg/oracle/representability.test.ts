/**
 * The key representability bound against PostgreSQL 19: every key the compiler accepts fits a B-tree index entry,
 * at the computed maximum, with the widest values its fields admit.
 *
 * A key is representable when its fields' worst-case B-tree entry stays within PostgreSQL's 2704-byte item limit
 * (schema/representability.ts keyLayout); a key the compiler accepts must never meet "index row size exceeds btree
 * maximum" (54000) on a lawful fact, or a valid write would fail at run time. The property draws composite keys of
 * bounded text (whose bound is four bytes per code point), numeric(p, s) up to the format's precision, uuid and the
 * fixed-width types, sizes the text to the largest length the compiler still accepts beside the other fields when the
 * case asks for the maximum, and inserts the widest fact: text of distinct 4-byte UTF-8 code points, which no
 * compression shortens, numerics of every digit their typmod admits at each base-10000 alignment, the largest uuid
 * and integers. PostgreSQL must accept every such fact into the key's unique index.
 *
 * Text is bounded in each spelling the compiler accepts: its pattern ^.{0,n}$, n within PostgreSQL's repetition limit
 * (regexMaxRepeat), a domain's charLength(value) <= n over the wildcard pattern, or a domain's
 * octetLength(value) <= n over it, which bounds the text's bytes exactly and reaches the item limit at the byte. A key's
 * entry is counted at exact offsets through its fixed-width prefix, so a key whose bounded text comes after fixed-width
 * fields alone is sized to the byte PostgreSQL lays out.
 *
 * Oracle: PostgreSQL itself, the B-tree item limit (54000) of the key's unique index.
 *
 * Features: a key the compiler accepts, and one sized within a word of the item limit.
 */
import { indices } from "@bjornpagen/grizzle-text/base/array"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { btreeMaxItemSize } from "#compiler/schema/representability.ts"
import {
	columnSql,
	filled,
	keyGen,
	layoutOf,
	names,
	type ReprFeature,
	widestValue
} from "#test/pg/oracle/representability.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

const reprSituations = [
	"accepted key",
	"key at the computed maximum",
	"a text bounded by its characters at the computed maximum"
] as const satisfies ReadonlyArray<Reached<ReprFeature>>

/** The widest fact of every generated key the compiler accepts is one PostgreSQL's B-tree accepts. */
export const acceptsTheWidestFact = property.explore(keyGen, {
	needs: { tx: Substrate.rolledBack(baseSubstrate) },
	/**
	 * Its budget:
	 *
	 * @limitKind derived
	 * @owner test/pg/oracle/representability.test.ts acceptsTheWidestFact
	 * @unit cases: the rotating stream's runs, and the steered phase's most
	 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
	 *   stream
	 * @derivation runs 29, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
	 *   situation: each steered case reaches the situation its turn aims at by construction (representability.fixtures.ts
	 *   keyGen, an aim for every situation), and the runner's turns aim a window's cases at distinct pending situations
	 *   (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are situations,
	 *   where it was 150 and the kill's witness the floor's case 7. The kill's witness is a situation's case: a text
	 *   bounded by its characters at the computed maximum, of four-byte code points, which a bound of three bytes a code
	 *   point sizes past the item limit
	 */
	budget: { floor: 8, steered: reprSituations.length },
	situations: reprSituations,
	check:
		({ tx }, k: Case<ReprFeature>) =>
		(sketch) =>
			Effect.gen(function* () {
				const held = yield* tx
				const schema = yield* held.schema("repr")
				const session = held.connection
				const fields = filled(sketch)
				const layout = layoutOf(fields)
				if (!layout.ok) {
					return
				}
				k.note("accepted key")
				if (
					sketch.fill &&
					Arr.some(fields, (f) => f.kind === "text") &&
					layout.value.btreeBytes > btreeMaxItemSize - 8
				) {
					k.note("key at the computed maximum")
					if (
						Arr.findFirst(fields, (f) => f.kind === "text").pipe(
							Option.exists((f) => "bound" in f && f.bound === "charLength")
						)
					) {
						k.note("a text bounded by its characters at the computed maximum")
					}
				}
				const columns = names(fields)
				const table = `"${schema}"."t"`
				const ddl = `CREATE TABLE ${table} (${Arr.join(
					Arr.map(fields, (f, i) => `"${columns[i]}" ${columnSql(f)} NOT NULL`),
					", "
				)}, PRIMARY KEY (${Arr.join(
					Arr.map(columns, (c) => `"${c}"`),
					", "
				)}))`
				const insert = `INSERT INTO ${table} VALUES (${Arr.join(
					Arr.map(indices(fields.length), (i) => `$${i + 1}`),
					", "
				)})`
				const run = Effect.gen(function* () {
					yield* session.query(`CREATE SCHEMA "${schema}"`, [])
					yield* session.query(ddl, [])
					yield* session.query(
						insert,
						Arr.map(fields, (f, i) => widestValue(f, sketch.salt + i))
					)
				})
				const outcome = yield* Effect.result(run)
				succeeded(
					outcome,
					`the compiler accepts the key (${Arr.join(
						Arr.map(fields, (f) => columnSql(f)),
						", "
					)}) at ${layout.value.btreeBytes} bytes, but PostgreSQL refuses its widest fact\n${ddl}`
				)
			}).pipe(Effect.scoped),
	oracle: { kind: "postgresql", name: "the B-tree item limit of the key's unique index, 54000" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/representability.ts",
			original: '\t\tMath.max(0, lengthBound("charLength", predicate)) * utf8EncodingMaxBytes,',
			replacement: '\t\tMath.max(0, lengthBound("charLength", predicate)) * 3,',
			why: "The byte bound counts three bytes a code point (schema/representability.ts), so a key of four-byte code points at its computed maximum overflows the B-tree item limit."
		}
	]
})
