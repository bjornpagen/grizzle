/**
 * Key text bounded by bytes, against PostgreSQL 19: a text whose domain bounds its octet_length at
 * keyTextBytes(companions) sits in a key beside those companions in any order, its widest value inserting with no
 * "index row size exceeds btree maximum" (54000), and a value one byte longer is refused by the declared domain CHECK
 * (23514), before any index sees it.
 *
 * Each case draws the key's other fields, uuid, natural, integer, smallint, boolean and a closed id, the order of the
 * key, the text among them, and the text's code points: ASCII, two-byte, CJK and astral, drawn apart enough that no
 * compression shortens them, the last code point of each value of a drawn width, so the bound is met at a multibyte
 * boundary. Each other field is handed to keyTextBytes as its type's descriptor or as a field of that type of any kind a
 * relation holds, which keyTextBytes reads as its declared type: an accumulated or a generated field, drawn(natural), the
 * closed relation's slot; the installed relation declares each of its type.
 *
 * The budget is the room in the worst entry grizzle may plan over the key's columns: one that carries the null bitmap
 * of an index whose hidden law column holds NULL (schema/representability.ts textBytesBeside). The key's own primary
 * key holds no nullable column, so its entry has no bitmap and the budget leaves it eight bytes, the bitmap's MAXALIGNed
 * share, by design. So each case also writes its row at the budget into an entry that does carry the bitmap: a
 * temporary copy of the table, its columns' types and NOT NULLs, with a nullable column left NULL last in a unique
 * index over the key's columns, rolled back. Where every other field of the key comes before the text and lays out
 * with the widest padding the budget counts (each of alignment one, the text aligned past an odd offset), that entry is
 * exactly the most the B-tree holds, so a budget one byte too large fails the insert there (54000). The generator
 * builds that layout on purpose, beside its free draws.
 *
 * Oracle: PostgreSQL itself, its B-tree item limit (54000) and the declared domain's CHECK (23514).
 *
 * Features: the text's place in the key, a closed id beside it, the width of the bounding code point, the tight
 * budget, met in the entry that carries the null bitmap, and each kind of field a companion is handed as.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { domain } from "#compiler/public/fields.ts"
import { keyTextBytes, str } from "#compiler/public/text.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import {
	type BytesFeature,
	caseSpace,
	descriptorOf,
	fieldOf,
	Kind,
	lastWidth,
	textOf,
	textPosition,
	tight,
	utf8,
	widestOf
} from "#test/pg/oracle/key-text-bytes.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { installMigrated as install } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

const keyTextKey = Symbol("KeyText")

/**
 * A key's text bounded by keyTextBytes against PostgreSQL's B-tree item limit: a text of exactly keyTextBytes bytes in a
 * key beside its companions is inserted, and one byte more is refused by its domain.
 */
export const exactlyKeyTextBytes = property.explore(caseSpace, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	/**
	 * Its budget:
	 *
	 * @limitKind derived
	 * @owner test/pg/oracle/key-text-bytes.test.ts
	 * @unit cases: the rotating stream's runs, and the steered phase's most
	 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
	 *   stream
	 * @derivation runs 1, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
	 *   situation: each steered case reaches the situation its turn aims at by construction (key-text-bytes.fixtures.ts
	 *   caseSpace, an aim for every situation), and the runner's turns aim a window's cases at distinct pending
	 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
	 *   situations, where it was 40. Each kill's witness is a situation's case: the tight budget's, whose entry carrying
	 *   the null bitmap a budget one byte past its room overflows; and a slot companion's, which a slot read as itself
	 *   refuses
	 */
	budget: { floor: 1 },
	check:
		({ substrate }, k: Case<BytesFeature>) =>
		(c) =>
			Effect.provideServiceEffect(
				Effect.gen(function* () {
					const budget = keyTextBytes(Arr.map(c.companions, fieldOf))
					const KeyText = domain(keyTextKey, "KeyText", str.regex("^.*$", "su"), (v) =>
						Logic.le(Text.octetLength(v), budget)
					)
					const names = [...Arr.map(indices(c.companions.length), (i) => `c${i}`), "t"]
					const fields = Rec.fromEntries([
						...Arr.map(c.companions, (comp, i): readonly [string, FieldBase] => [
							`c${i}`,
							descriptorOf(comp.type)
						]),
						["t", KeyText] as const
					])
					const key = Arr.map(c.order, (p) => defined(names[p], "a key field"))
					const Keyed = relation("Keyed", fields, key, [])
					const installed = yield* install(schema("TextBytes", [Kind, Keyed], [], []), {
						ambient: ordinarySession,
						compile: fixtureInstallation,
						label: "textbytes",
						extensions: []
					})
					const textAt = textPosition(c)
					k.note(
						textAt === 0
							? "text first"
							: textAt === c.companions.length
								? "text last"
								: "text between"
					)
					if (tight(c)) {
						k.note("tight budget")
					}
					if (Arr.some(c.companions, (comp) => comp.type === "closedId")) {
						k.note("a closed id beside it")
					}
					for (const comp of c.companions) {
						if (comp.reading !== "caller") {
							k.note(`${comp.reading} companion`)
						}
					}
					const substrate = yield* Substrate
					const session = yield* substrate.session({
						...ownerSession(),
						label: "text bytes writer"
					})
					const relationName = installed.names.relation("Keyed")
					const table = `${quoteIdent(relationName.schema)}.${quoteIdent(relationName.name)}`
					const columns = Arr.join(
						Arr.map(names, (n) => quoteIdent(installed.names.column("Keyed", n))),
						", "
					)
					const values = (text: string): string =>
						Arr.join(
							[
								...Arr.map(c.companions, (comp) => widestOf(comp.type)),
								`'${Str.replaceAll("'", "''")(text)}'`
							],
							", "
						)
					const atBudget = textOf(budget, c.widths, c.last, c.salt)
					assert.equal(utf8.encode(atBudget).length, budget, "a text of exactly the budget's bytes")
					const boundary = lastWidth(atBudget)
					if (boundary !== undefined) {
						k.note(`last code point of ${boundary} bytes`)
					}
					const stored = yield* Effect.result(
						session.query(`INSERT INTO ${table} (${columns}) VALUES (${values(atBudget)})`, [])
					)
					assert.equal(
						stored._tag,
						"Success",
						`a text of ${budget} bytes beside ${Formatter.format(c.companions)} in key order ${Formatter.format(key)} is stored: ${stored._tag === "Failure" ? stored.failure.pipe(pgErrorFields, Formatter.format) : ""}`
					)
					const probeIndex = Arr.join(
						[...Arr.map(key, (n) => quoteIdent(installed.names.column("Keyed", n))), "unset"],
						", "
					)
					yield* session.query("BEGIN", [])
					yield* session.query(
						`CREATE TEMPORARY TABLE key_text_probe (LIKE ${table}) ON COMMIT DROP`,
						[]
					)
					yield* session.query("ALTER TABLE key_text_probe ADD COLUMN unset boolean", [])
					yield* session.query(`CREATE UNIQUE INDEX ON key_text_probe (${probeIndex})`, [])
					const probed = yield* Effect.result(
						session.query(
							`INSERT INTO key_text_probe (${columns}) VALUES (${values(atBudget)})`,
							[]
						)
					)
					yield* session.query("ROLLBACK", [])
					assert.equal(
						probed._tag,
						"Success",
						`a text of ${budget} bytes beside ${Formatter.format(c.companions)} and a NULL, in key order ${Formatter.format(key)}, is stored in an entry that carries the null bitmap: ${probed._tag === "Failure" ? probed.failure.pipe(pgErrorFields, Formatter.format) : ""}`
					)
					const past = textOf(budget + 1, c.widths, c.last, c.salt + 1)
					assert.equal(utf8.encode(past).length, budget + 1, "a text one byte past the budget")
					const refused = yield* Effect.result(
						session.query(`INSERT INTO ${table} (${columns}) VALUES (${values(past)})`, [])
					)
					const error = refused._tag === "Failure" ? pgErrorFields(refused.failure) : undefined
					const keyTextDomain = namesOf(installed).domain("KeyText")
					assert.equal(error?.code, "23514", "one byte past the budget is the domain's to refuse")
					assert.equal(
						error?.constraint,
						keyTextDomain.kind === "checked" ? keyTextDomain.constraint : undefined,
						"the declared domain CHECK refuses it"
					)
				}),
				Substrate,
				Effect.map(substrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "postgresql",
		name: "the B-tree item limit, 54000, and the declared domain's CHECK, 23514"
	},
	kept: [
		{
			token: ReplayToken(
				"test/pg/oracle/key-text-bytes.test.ts#exactlyKeyTextBytes:1fff.0:0.1.0.0.0.1.0.0.1.1.0.0"
			),
			reason:
				"a text of 2665 bytes of two-byte code points drawn from U+00A1 to U+07FF, combining marks among them, was in no NFC, so its column's NFC CHECK refused the row (23514) the property stores; the two-byte pool is now below U+0300 (key-text-bytes.fixtures.ts ranges; floor seed 0x92255d67, red at 89e9daef and 684d49b7)",
			since: "2026-12-11"
		},
		{
			token: ReplayToken(
				"test/pg/oracle/key-text-bytes.test.ts#exactlyKeyTextBytes:1b7d.8:0.1.0.0.1.1.0.0.0.0.0"
			),
			reason:
				"an accumulated Id companion, minted under the tests' id key (97c8891645), red on the merged tree while the fixture minted under none",
			since: "2026-11-27"
		}
	],
	kills: [
		{
			file: "test/pg/oracle/key-text-bytes.fixtures.ts",
			original: "\t2: [0xa1, 0x300 - 0xa1],",
			replacement: "\t2: [0xa1, 0x75f],",
			why: "The two-byte pool reaches the combining marks again, so the kept case's text is in no NFC and its column's NFC CHECK refuses the row (23514)."
		},
		{
			file: "packages/engine/src/public/text.ts",
			original: "\treturn room.value",
			replacement: "\treturn room.value + 1",
			why: "keyTextBytes allows one byte past the room the companions leave (public/text.ts), so the tight case's entry that carries the null bitmap overflows the B-tree item limit (54000)."
		},
		{
			file: "packages/engine/src/schema/relation.ts",
			original: '\t\tcase "slot":\n\t\t\treturn entry.type',
			replacement: '\t\tcase "slot":\n\t\t\treturn value',
			why: "The one reading of a field as its declared type (describeDeclared) misses a slot: a closed relation's slot field is read as itself, a copy of its closed id that no builder registered, so keyTextBytes refuses a slot companion (MalformedDescription) though its type admits it."
		}
	]
})
