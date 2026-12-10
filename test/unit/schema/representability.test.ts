/**
 * Key representability: every primary and candidate key
 * must fit its index entry for every value its fields admit, or ownership refuses it with UnrepresentableKey naming the
 * key and the bound that failed.
 *
 * The oracles restate PostgreSQL rather than read src: the B-tree item limit and the per-type datum sizes and alignments
 * of pg_type, numeric.c's numeric_maximum_size, btree_gist's key representations, and the longest match of a pattern
 * computed from the pattern as drawn, witnessed by the host's own RegExp over the same language spelled greedy and
 * widest first.
 *
 * PostgreSQL's INDEX_MAX_KEYS (pg_config_manual.h), restated: the most columns an index, and so a key, holds.
 *
 * Features: as each search names them: bounded and unbounded patterns and lengths, each key layout, entries at and past
 * their limits, ranges and vectors in keys.
 */

import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { Patterns } from "@bjornpagen/grizzle-text/regex/parse"
import type { Reached } from "@bjornpagen/testing/features"
import {
	array,
	boolean,
	constant,
	element,
	finite,
	int,
	map,
	weighted
} from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { regex as arkregex } from "arkregex"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import type { KeyFault } from "#compiler/core/causes.ts"
import type { ExprDesc, FieldDesc } from "#compiler/ir/desc.ts"

import { assert, defined } from "@bjornpagen/testing/assert"
import { unboundedBytes } from "#compiler/ir/scalar.ts"
import { compileLaws } from "#compiler/laws/model/model.ts"
import { keyTextBytes } from "#compiler/public/text.ts"
import { relationBuilder as relation } from "#compiler/schema/relation.ts"
import {
	btreeMaxItemSize,
	btreeEntry,
	btreeEntryBytes,
	type ColumnDatum,
	type DatumBound,
	datumBound,
	gistEntry,
	gistEntryBytes,
	keyLayout,
	lookupEntry,
	lengthBound,
	textByteBound
} from "#compiler/schema/representability.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import { keyBuilder, onBuilder } from "#compiler/schema/statements.ts"
import { textLookup } from "#compiler/text/refinement.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { refused, refusedKey, succeeded } from "#test/support/assert.ts"
import { textDesc } from "#test/support/fixtures/ir/desc.ts"
import { Id } from "#test/support/ids.ts"
import { pickGen, pickIndex } from "#test/support/pick.ts"
import {
	armOf,
	boundOf,
	boundsAbove,
	btreeTupleBytes,
	budgetCaseGen,
	type Datum,
	datumOf,
	inOrderTupleBytes,
	type BudgetFeature,
	budgetOf,
	conjunctExpr,
	fieldDescsOf,
	fixedTyplens,
	gistDatumGen,
	type GistFeature,
	gistKeyBytes,
	gistTupleBytes,
	greedyAlternatives,
	hasItem,
	installed,
	keyFeatures,
	keyFieldDescriptor,
	keyedFieldGen,
	type KeySizeFeature,
	type KeySizeSketch,
	guardedTextCaseGen,
	guardedTextSchemaOf,
	Kind,
	lengthConjunctGen,
	type LengthFeature,
	type LengthSketch,
	modelBound,
	nonEmptyOf,
	ownOne,
	ownValue,
	patternSketchGen,
	patternSource,
	plantedAlternatives,
	postgresBtreeMaxItem,
	postgresGistMaxItem,
	postgresIndexMaxKeys,
	type RegexFeature,
	scalars,
	sequenceBytes,
	sequenceWitness,
	sizedFields,
	type RangeKeyFeature,
	rangeScalarFamily,
	rangeScalarGen,
	utf8Bytes,
	type VectorKeyFeature,
	vectorKeySketchGen
} from "#test/support/unit/schema/representability.fixtures.ts"
import { bareDomain, descOf, rawPg, rawRange, regex } from "#test/support/unit/schema/support.ts"

/** A lookup column's datum: its widest datum, or none for a text of no byte bound or a bytes field. */
const columnDatum = (bound: DatumBound | undefined): ColumnDatum =>
	bound === undefined ? { kind: "unbounded" } : { kind: "bounded", bound }

/** Pattern byte bounds bounds a pattern's key by at least its longest match in UTF-8 bytes, and by nothing when its language is infinite. Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 400 runs and 400 steered cases. */
export const patternByteBoundsBoundsAPatternsKeyByAtLeastItsLongestMatchInUTF8BytesAndByNothingWhenItsLanguageIsInfinite =
	property.explore(patternSketchGen, {
		needs: {},
		budget: { floor: 100, steered: 400 },
		situations: [
			"bounded",
			"exact",
			"long run",
			"unanchored",
			"unbounded repetition",
			"back-reference",
			"lookaround",
			"four-byte code point",
			"group alternation"
		] satisfies ReadonlyArray<Reached<RegexFeature>>,
		check: (_, c: Case<RegexFeature>) => (s) =>
			Effect.sync(() => {
				const alternatives = plantedAlternatives(s)
				const source = patternSource(alternatives)
				const patterns: Patterns = [{ source, flags: s.flags }]
				const language = textLookup(patterns, unboundedBytes)
				/** A pattern the analysis refuses has no descriptor, so nothing it bounds is a key's. */
				const bound = language.ok
					? textByteBound({
							kind: "text",
							patterns,
							bytes: undefined,
							language: language.value
						})
					: Number.POSITIVE_INFINITY
				const anchored = Arr.every(alternatives, (a) => a.start && a.end)
				const longest = maxOf(
					Arr.map(alternatives, (a) => sequenceBytes(a.items)),
					Number.NEGATIVE_INFINITY
				)
				if (Arr.some(alternatives, (a) => hasItem(a.items, (item) => item.kind === "lookaround"))) {
					c.note("lookaround")
				}
				if (s.defect === "back-reference") {
					c.note("back-reference")
					return
				}
				if (!anchored || !Number.isFinite(longest)) {
					c.note(!anchored ? "unanchored" : "unbounded repetition")
					assert.equal(bound, Number.POSITIVE_INFINITY, source)
					return
				}
				const greedy = greedyAlternatives(alternatives)
				const [widest] = greedy
				const witness = sequenceWitness(widest.items)
				assert.equal(utf8Bytes(witness), longest, `the witness of ${source}`)
				const firstPath = patternSource(greedy)
				assert.ok(
					arkregex.as(firstPath, s.flags).test(witness),
					`${source}, spelled greedy and widest first as ${firstPath}, matches its witness`
				)
				if (Arr.some(Arr.fromIterable(witness), (ch) => utf8Bytes(ch) === 4)) {
					c.note("four-byte code point")
				}
				if (
					alternatives.length > 1 ||
					hasItem(widest.items, (item) => item.kind === "quantified" && item.atom.kind === "group")
				) {
					c.note("group alternation")
				}
				c.note(s.defect === "long run" ? "long run" : "bounded")
				assert.ok(bound >= longest, `${source}: bound ${bound} below its longest match ${longest}`)
				if (bound === longest) {
					c.note("exact")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the pattern's longest match in UTF-8 bytes, computed from the pattern as drawn"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/base/nonempty.ts",
				original:
					"export const isNonEmpty = <A>(xs: ReadonlyArray<A>): xs is NonEmptyReadonlyArray<A> => xs.length > 0",
				replacement:
					"export const isNonEmpty = <A>(xs: ReadonlyArray<A>): xs is NonEmptyReadonlyArray<A> => xs.length <= 0",
				why: "Operator mutant 6d7f81bf34 at packages/text/src/base/nonempty.ts:4 in isNonEmpty: `>` becomes `<=`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/** Length bounds reads a charLength bound, four bytes a code point, and an octetLength bound, exact bytes, from a domain predicate. Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 400 runs and 400 steered cases. */
export const lengthBoundsReadsACharLengthBoundFourBytesACodePointAndAnOctetLengthBoundExactBytesFromADomainPredicate =
	property.explore(
		(source) => ({
			conjuncts: source.draw(nonEmptyOf(lengthConjunctGen, 3)),
			nested: source.draw(boolean),
			base: source.draw(
				weighted([
					[1, constant<LengthSketch["base"]>({ kind: "wildcard" })],
					[1, map(int(1, 200), (k): LengthSketch["base"] => ({ kind: "letters", k }))]
				])
			)
		}),
		{
			needs: {},
			budget: { floor: 100, steered: 400 },
			situations: [
				"charLength bounded",
				"octetLength bounded",
				"unbounded",
				"both measures",
				"base tighter",
				"charLength tighter",
				"octetLength tighter",
				"mirrored"
			] satisfies ReadonlyArray<Reached<LengthFeature>>,
			check: (_, c: Case<LengthFeature>) => (s) =>
				Effect.sync(() => {
					const [first, ...rest] = s.conjuncts
					const tail = Arr.map(rest, conjunctExpr)
					const predicate: ExprDesc = !Arr.isReadonlyArrayNonEmpty(tail)
						? conjunctExpr(first)
						: s.nested
							? { kind: "and", args: [conjunctExpr(first), { kind: "and", args: tail }] }
							: { kind: "and", args: [conjunctExpr(first), ...tail] }
					if (
						Arr.some(
							s.conjuncts,
							({ form }) => form.kind === "compare" && form.mirrored && boundsAbove(form)
						)
					) {
						c.note("mirrored")
					}
					const chars = modelBound(s.conjuncts, "charLength")
					const octets = modelBound(s.conjuncts, "octetLength")
					assert.equal(lengthBound("charLength", predicate), chars, "the charLength bound")
					assert.equal(lengthBound("octetLength", predicate), octets, "the octetLength bound")
					if (Number.isFinite(chars)) {
						c.note("charLength bounded")
					}
					if (Number.isFinite(octets)) {
						c.note("octetLength bounded")
					}
					if (Number.isFinite(chars) && Number.isFinite(octets)) {
						c.note("both measures")
					}
					const base =
						s.base.kind === "wildcard"
							? textDesc("^.*$", "su")
							: textDesc(`^[A-Z]{${s.base.k}}$`, "u")
					const charBytes = 4 * Math.max(0, chars)
					const octetBytes = Math.max(0, octets)
					const baseBytes = s.base.kind === "wildcard" ? Number.POSITIVE_INFINITY : s.base.k
					const expected = Math.min(charBytes, octetBytes, baseBytes)
					if (!Number.isFinite(expected)) {
						c.note("unbounded")
					} else if (expected === baseBytes && baseBytes < Math.min(charBytes, octetBytes)) {
						c.note("base tighter")
					} else if (expected === charBytes && charBytes < octetBytes) {
						c.note("charLength tighter")
					} else if (expected === octetBytes && octetBytes < charBytes) {
						c.note("octetLength tighter")
					}
					assert.equal(
						textByteBound({ kind: "domain", name: "Memo", base, predicate, facts: [] }),
						expected
					)
				}),
			oracle: {
				kind: "specification",
				name: "charLength at four bytes a code point, octetLength exact"
			},
			kept: [],
			kills: [
				{
					file: "packages/text/src/regex/are.ts",
					original: "\t\t\tout.push([lo, hi])",
					replacement: "\t\t\tout.push([hi])",
					why: "Operator mutant 9acfeb612b at packages/text/src/regex/are.ts:21 in printableIntervals: `[lo, ` becomes `[`; the property fails (the census, lane TESTPOLICY2)."
				}
			]
		}
	)

/** KeyTextBytes is the most bytes a text holds as itself beside its fields in every index grizzle plans over them, and one byte more is refused where an index's layout, in any order of its columns, meets the bound. Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 200 runs and 200 steered cases. */
export const keyTextBytesIsTheMostBytesATextHoldsAsItselfBesideItsFieldsInEveryIndexGrizzlePlansOverThemAndOneByteMoreIsRefusedWhereAnIndexsLayoutMeetsTheBound =
	property.explore(budgetCaseGen, {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"declared key",
			"key over a selection",
			"ordered axis",
			"tree axis",
			"a domain",
			"str.bytes",
			"tight",
			"slack",
			"text first",
			"text last",
			"text between",
			"a text beside it"
		] satisfies ReadonlyArray<Reached<BudgetFeature>>,
		check: (_, c: Case<BudgetFeature>) => (s) =>
			Effect.sync(() => {
				const arm = armOf(s)
				const budget = keyTextBytes(arm.fields)
				assert.equal(budget, budgetOf(arm.companions), "the budget")
				succeeded(installed(arm.schemaAt(budget)), `the ${s.arm} with a text of ${budget} bytes`)
				const past = arm.entryAt(budget + 1) > postgresBtreeMaxItem
				c.noteAll([s.arm, s.spelling, past ? "tight" : "slack", ...keyFeatures(s)])
				const beyond = installed(arm.schemaAt(budget + 1))
				if (past) {
					refused(beyond, "UnrepresentableKey", `the ${s.arm} with a text one byte past the budget`)
				} else {
					succeeded(
						beyond,
						`the ${s.arm} with a text one byte past the budget, its layout within the bound`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "PostgreSQL's datum sizes and alignments, restated"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/schema/representability.test.ts#keyTextBytesIsTheMostBytesATextHoldsAsItselfBesideItsFieldsInEveryIndexGrizzlePlansOverThemAndOneByteMoreIsRefusedWhereAnIndexsLayoutMeetsTheBound:fff.b:1.0.0"
				),
				reason:
					"the ordered axis's text by a domain, its accumulated fields minted under the domain's key (97c8891645), red on the merged tree while the fixture minted under none",
				since: "2026-11-27"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: '\t\t\t: r === "numeric"',
				replacement: '\t\t\t: r !== "numeric"',
				why: "Operator mutant 8e1e18ac38 at packages/engine/src/scalar/compute/typing.ts:2160 in <module>: `===` becomes `!==`; the property fails (the census, lane TESTPOLICY2)."
			},
			{
				file: "packages/text/src/base/nonempty.ts",
				original: "\tisNonEmpty(xs) ? [xs[0], ...xs.slice(1), last] : [last]",
				replacement: "\tisNonEmpty(xs) ? [xs[0], ...xs.slice(1)] : [last]",
				why: "A list appended to a nonempty one drops what it appends (base/nonempty.ts appendNonEmpty; the census's operator mutant f2f6277bf3): a tree axis's fold names its accumulators short of their (before, after) pairs, so a schema keying a text at its bound is refused as a malformed description where it is admitted; the property fails."
			}
		]
	})

/** A selected key over a text of no byte bound is refused, UnrepresentableKey naming the text: no key holds a column by a digest of its own. */
export const aSelectedKeyOverATextOfNoByteBoundIsRefusedAsUnrepresentableKeyNamingTheText =
	property.explore(guardedTextCaseGen, {
		needs: {},
		budget: { floor: 3, steered: 12 },
		situations: ["the text alone", "the text beside companions"] satisfies ReadonlyArray<
			Reached<"the text alone" | "the text beside companions">
		>,
		check: (_, c: Case<"the text alone" | "the text beside companions">) => (g) =>
			Effect.sync(() => {
				c.note(g.companions.length === 0 ? "the text alone" : "the text beside companions")
				const keys = refused(installed(guardedTextSchemaOf(g)), "UnrepresentableKey").reason.keys
				assert.ok(
					Arr.every(keys, (k) => k.fault.kind === "unboundedText"),
					"the selected key is refused for its text of no byte bound"
				)
			}),
		oracle: {
			kind: "specification",
			name: "README's key rule: a key over a text of no byte bound is refused at compile, never held by a digest"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: '\t\t? Result.err({ kind: "unboundedText", field: plannedText(c) })',
				replacement: '\t\t? Result.ok({ bytes: 0, align: 1, family: "text" })',
				why: "A planned UNIQUE counts a column of no byte bound at no bytes where it should refuse it, so a selected key over a free text compiles and PostgreSQL refuses its first long value (54000)."
			}
		]
	})

/** B-tree entries (nbtree.h BTMaxItemSize) refuse a key whose entry, in any order of its columns, can pass the item limit or holds a text of no byte bound, and admit every other in every order. Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 150 runs and 150 steered cases. */
export const bTreeEntriesNbtreeHBTMaxItemSizeRefuseAKeyWhoseEntryInAnyOrderCanPassTheItemLimitOrHoldsATextOfNoByteBoundAndAdmitEveryOtherInEveryOrder =
	property.explore(
		(source) => ({
			fields: source.draw(nonEmptyOf(keyedFieldGen, 4)),
			primary: source.draw(boolean),
			boundary: source.draw(
				weighted([
					[1, constant<KeySizeSketch["boundary"]>({ kind: "none" })],
					[
						1,
						map(
							(inner) => ({ delta: inner.draw(int(-8, 8)), octets: inner.draw(boolean) }),
							({ delta, octets }): KeySizeSketch["boundary"] => ({
								kind: "at",
								delta,
								octets
							})
						)
					]
				])
			)
		}),
		{
			needs: {},
			budget: { floor: 38, steered: 150 },
			situations: [
				"admitted",
				"refused",
				"at the limit, admitted",
				"past the limit, refused",
				"fitting in its own order, refused",
				"primary",
				"candidate"
			] satisfies ReadonlyArray<Reached<KeySizeFeature>>,
			check: (_, c: Case<KeySizeFeature>) => (s) =>
				Effect.sync(() => {
					const fields = sizedFields(s)
					const planted = fields.length > s.fields.length
					c.note(s.primary ? "primary" : "candidate")
					const own = Arr.map(fields, datumOf)
					const bounded = Arr.filter(own, (d): d is Datum => d !== undefined)
					const whole = bounded.length === own.length
					const admitted = whole && btreeTupleBytes(bounded) <= postgresBtreeMaxItem
					if (!admitted && whole && inOrderTupleBytes(bounded) <= postgresBtreeMaxItem) {
						c.note("fitting in its own order, refused")
					}
					if (planted) {
						c.note(admitted ? "at the limit, admitted" : "past the limit, refused")
					}
					/** The key over the fields in `order`, owned: every order of one set is decided alike. */
					const keyedIn = (order: ReadonlyArray<number>) => {
						const keyFields = Rec.fromEntries(
							Arr.map(order, (i) => [`k${i}`, keyFieldDescriptor(defined(fields[i], "a field"), i)])
						)
						const names = Rec.keys(keyFields)
						const R = s.primary
							? relation("R", keyFields, names, [])
							: relation("R", { id: Id, ...keyFields }, ["id"], [])
						return ownValue(
							schema("Keys", [Kind, R], s.primary ? [] : [keyBuilder(onBuilder(R, names), [])], [])
						)
					}
					const declared = Arr.map(fields, (_, i) => i)
					for (const order of [declared, Arr.reverse(declared)]) {
						if (admitted) {
							succeeded(
								Result.flatMap(keyedIn(order), (o) => compileLaws(o, { kind: "planned" })),
								"a key that fits in every order compiles in each"
							)
						} else {
							refused(keyedIn(order), "UnrepresentableKey")
						}
					}
					c.note(admitted ? "admitted" : "refused")
				}),
			oracle: {
				kind: "second-implementation",
				name: "BTMaxItemSize and pg_type's sizes and alignments, restated, each datum after its worst padding so the bound holds in any order"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/representability.ts",
					original: ") - alignUp(itemPointerBytes, maxAlign)",
					replacement: ") - alignUp(itemPointerBytes, maxAlign) + 16",
					why: "BTMaxItemSize sixteen bytes past PostgreSQL's."
				},
				{
					file: "packages/engine/src/schema/representability.ts",
					original: "\t\t\t(offset, c) => afterAtWorst(offset, c.datum),",
					replacement: "\t\t\t(offset, c) => alignUp(offset, c.datum.align) + c.datum.bytes,",
					why: "An entry measured in the order it lists its columns, every offset as if exact: a key that fits so and not in some other order is admitted, and a reference listing its columns in that other order would decide otherwise."
				}
			]
		}
	)

/** B-tree entries (nbtree.h BTMaxItemSize) refuses a key of more than 32 fields, PostgreSQL's INDEX_MAX_KEYS, and admits one of at most 32, range keys included. */
export const bTreeEntriesNbtreeHBTMaxItemSizeRefusesAKeyOfMoreThan32FieldsPostgreSQLsINDEXMAXKEYSAndAdmitsOneOfAtMost32RangeKeysIncluded =
	property.exhaust(
		finite((source) => ({
			width: source.draw(int(postgresIndexMaxKeys - 3, postgresIndexMaxKeys + 3)),
			kind: source.draw(element(["primary" as const, "candidate" as const, "range" as const]))
		})),
		{
			box: "a primary, candidate or range key of INDEX_MAX_KEYS - 3 to INDEX_MAX_KEYS + 3 fields",
			needs: {},
			situations: [
				"primary admitted",
				"primary refused",
				"candidate admitted",
				"candidate refused",
				"range admitted",
				"range refused"
			] satisfies ReadonlyArray<
				Reached<`${"primary" | "candidate" | "range"} ${"admitted" | "refused"}`>
			>,
			check:
				(_, c: Case<`${"primary" | "candidate" | "range"} ${"admitted" | "refused"}`>) =>
				({ width, kind }) =>
					Effect.sync(() => {
						const admitted = width <= postgresIndexMaxKeys
						c.note(`${kind} ${admitted ? "admitted" : "refused"}`)
						const fields: Record<string, FieldBase> =
							kind === "range"
								? { during: rawRange(rawPg.bigint), ...scalars(width - 1) }
								: scalars(width)
						const names = Rec.keys(fields)
						const R =
							kind === "candidate"
								? relation("Wide", fields, ["f00"], [])
								: relation("Keyed", fields, names, [])
						const result = ownOne(
							R,
							kind === "candidate" ? [keyBuilder(onBuilder(R, names), [])] : []
						)
						if (admitted) {
							succeeded(result)
						} else {
							refused(result, "UnrepresentableKey")
						}
					}),
			oracle: { kind: "specification", name: "INDEX_MAX_KEYS, restated" },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/representability.ts",
					original: "export const indexMaxKeys = 32",
					replacement: "export const indexMaxKeys = 33",
					why: "INDEX_MAX_KEYS one past PostgreSQL's."
				}
			]
		}
	)

/** GiST entries for range keys (gist.c gistSplit) lays a range key out over btree_gist's scalar keys and the range, and refuses a key with two range fields and a primary key that is its range alone, which PostgreSQL's PRIMARY KEY never holds WITHOUT OVERLAPS (42601). Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 120 runs and 120 steered cases. */
export const giSTEntriesForRangeKeysGistCGistSplitLaysARangeKeyOutOverBtreeGistsScalarKeysAndTheRangeAndRefusesAKeyWithTwoRangeFields =
	property.explore(
		(source) => ({
			scalars: source.draw(array(rangeScalarGen, { min: 0, max: 3 })),
			endpoint: source.draw(element<"integer" | "bigint">(["integer", "bigint"])),
			position: source.draw(pickGen),
			second: source.draw(boolean)
		}),
		{
			needs: {},
			budget: { floor: 30, steered: 120 },
			situations: [
				"two ranges",
				"the range alone, refused as a primary key",
				"range first",
				"range inside",
				"range last",
				"int4range",
				"int8range"
			] satisfies ReadonlyArray<Reached<RangeKeyFeature>>,
			check: (_, c: Case<RangeKeyFeature>) => (sketch2) =>
				Effect.gen(function* () {
					const resolved = ((s) => s)(sketch2)
					const s = resolved
					return yield* Effect.sync(() => {
						const scalarFields: ReadonlyArray<readonly [string, FieldBase]> = Arr.map(
							s.scalars,
							(f, i): readonly [string, FieldBase] => [
								`s${i}`,
								f.kind === "text" ? regex(`^[a-z]{0,${f.length}}$`, "u") : keyFieldDescriptor(f, i)
							]
						)
						const at = pickIndex(s.position, scalarFields.length + 1)
						const during: readonly [string, FieldBase] = [
							"during",
							rawRange(s.endpoint === "integer" ? rawPg.integer : rawPg.bigint)
						]
						const ordered = [...scalarFields.slice(0, at), during, ...scalarFields.slice(at)]
						const keyed = s.second
							? [...ordered, ["other", rawRange(rawPg.bigint)] as const]
							: ordered
						const names = Arr.map(keyed, ([name]) => name)
						const R = relation("Booking", Rec.fromEntries(keyed), names, [])
						const owned = ownValue(schema("Keys", [Kind, R], [], []))
						if (s.second) {
							c.note("two ranges")
							refused(owned, "UnrepresentableKey")
							return
						}
						if (!Arr.isReadonlyArrayNonEmpty(scalarFields)) {
							c.note("the range alone, refused as a primary key")
							assert.deepEqual(refusedKey(refused(owned, "UnrepresentableKey")).fault, {
								kind: "rangeAlone",
								field: "during"
							})
							return
						}
						c.note(
							at === 0 ? "range first" : at === scalarFields.length ? "range last" : "range inside"
						)
						c.note(s.endpoint === "integer" ? "int4range" : "int8range")
						succeeded(owned)
						const descs = fieldDescsOf(R)
						const layout = keyLayout(
							Arr.map(names, (field) => ({
								field,
								desc: defined(descs[field], `field ${field}`)
							}))
						)
						if (!layout.ok) {
							return assert.fail(layout.error.kind)
						}
						assert.deepEqual(layout.value.fields, names)
						/**
						 * int4range is 17 bytes at most and int8range 25: a varlena header, the type oid, a flags byte and two bounds.
						 */
						const rangeBytes = s.endpoint === "integer" ? 17 : 25
						const scalarKeys = Arr.map(s.scalars, (f) =>
							f.kind === "text"
								? gistKeyBytes("text", 4 + f.length)
								: gistKeyBytes(rangeScalarFamily(f), fixedTyplens[rangeScalarFamily(f)])
						)
						assert.ok(layout.value.kind === "range", "a range key's GiST layout")
						const counted: { readonly range: string; readonly bytes: number } = layout.value.gist
						assert.deepEqual(counted, {
							range: "during",
							bytes: gistTupleBytes([...scalarKeys, rangeBytes])
						})
					})
				}),
			oracle: {
				kind: "specification",
				name: "btree_gist's scalar keys and the range, laid out"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/schema/representability.test.ts#giSTEntriesForRangeKeysGistCGistSplitLaysARangeKeyOutOverBtreeGistsScalarKeysAndTheRangeAndRefusesAKeyWithTwoRangeFields:-:2.1.4.1.4.1.pa8.0"
					),
					reason: "the range between two text fields",
					since: "2026-10-29"
				}
			],
			kills: [
				{
					file: "packages/engine/src/core/canonical.ts",
					original: "\t\tif (i === frame.value.length) {",
					replacement: "\t\tif (i !== frame.value.length) {",
					why: "Operator mutant 86f785722d at packages/engine/src/core/canonical.ts:763 in <module>: `===` becomes `!==`; the property fails (the census, lane TESTPOLICY2)."
				},
				{
					file: "packages/engine/src/schema/own.ts",
					original: '\tlayout.kind === "range" && layout.fields.length === 1',
					replacement: "\tfalse",
					why: "A primary key of its range alone owned unrefused, where PostgreSQL's PRIMARY KEY needs a column before WITHOUT OVERLAPS (42601); the range-alone arm fails."
				}
			]
		}
	)

/** GiST entries for range keys (gist.c gistSplit) bounds a GiST entry by btree_gist's two-bound key representation, refusing a vector. Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 200 runs and 200 steered cases. */
export const giSTEntriesForRangeKeysGistCGistSplitBoundsAGiSTEntryByBtreeGistsTwoBoundKeyRepresentationRefusingAVector =
	property.explore(array(gistDatumGen, { min: 0, max: 5 }), {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"vector refused",
			"within a GiST page",
			"above a GiST page"
		] satisfies ReadonlyArray<Reached<GistFeature>>,
		check: (_, c: Case<GistFeature>) => (sketch2) =>
			Effect.gen(function* () {
				const resolved = ((datums) => datums)(sketch2)
				const drawnDatums = resolved
				return yield* Effect.sync(() => {
					const datums: ReadonlyArray<DatumBound> = Arr.map(drawnDatums, ({ family, bytes }) => ({
						family,
						bytes,
						align: 4
					}))
					const result = gistEntryBytes(Arr.map(datums, (datum, i) => ({ field: `f${i}`, datum })))
					const firstVector = Arr.findFirstIndex(datums, (d) => d.family === "vector")
					if (Option.isSome(firstVector)) {
						c.note("vector refused")
						assert.deepEqual(result, Result.err(`f${firstVector.value}`))
						return
					}
					const keys = Arr.map(drawnDatums, (d) =>
						d.family === "vector" ? 0 : gistKeyBytes(d.family, d.bytes)
					)
					const bytes = gistTupleBytes(keys)
					c.note(bytes <= postgresGistMaxItem ? "within a GiST page" : "above a GiST page")
					assert.deepEqual(result, Result.ok(bytes))
				})
			}),
		oracle: {
			kind: "second-implementation",
			name: "btree_gist's two-bound key representation, restated"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/schema/representability.test.ts#giSTEntriesForRangeKeysGistCGistSplitBoundsAGiSTEntryByBtreeGistsTwoBoundKeyRepresentationRefusingAVector:-:2.a.2b7.a.2b7"
				),
				reason: "two text datums of 3,000 bytes",
				since: "2026-10-29"
			}
		],
		kills: [
			{
				file: "packages/text/src/regex/nfa.ts",
				original:
					'\t\t\t\tthis.edge(from, op("enter"), noCounts, (t, counts) => ({ kind: "eps", to: t, counts }))\n',
				replacement: "",
				why: "Census mutant a7546f2f39 (packages/text/src/regex/nfa.ts, a repetition's copies never built, so no path crossed one), restated on the counting automaton: no edge enters a repetition, so no path crosses one; the property fails (the census, lane TESTPOLICY2; restated by lane TEXTSPEC)."
			}
		]
	})

/** A vector field is a key field like any other: every vector has one form, so its equality is identity admits a key holding a vector where its B-tree entry fits, and refuses one beside a range, which btree_gist cannot index. Its budget is its suite's before it was a property (test/unit/schema/representability.test.ts at 4ca3036a): 100 runs and 100 steered cases. */
export const aVectorFieldIsAKeyFieldLikeAnyOtherEveryVectorHasOneFormSoItsEqualityIsIdentityAdmitsAKeyHoldingAVectorWhereItsBTreeEntryFitsAndRefusesOneBesideARangeWhichBtreeGistCannotIndex =
	property.explore(vectorKeySketchGen, {
		needs: {},
		budget: { floor: 25, steered: 100 },
		situations: [
			"vector in the primary key",
			"vector in a candidate key",
			"domain over a vector",
			"vector beside a range refused",
			"a vector key admitted",
			"a vector key above the B-tree limit"
		] satisfies ReadonlyArray<Reached<VectorKeyFeature>>,
		check: (_, c: Case<VectorKeyFeature>) => (s) =>
			Effect.sync(() => {
				const others: Array<readonly [string, FieldBase]> = Arr.map(
					s.scalars,
					(field, i): readonly [string, FieldBase] => [`k${i}`, field]
				)
				if (s.range) {
					others.push(["during", rawRange(rawPg.bigint)])
				}
				const vector = s.domain
					? bareDomain("Embedding", rawPg.vector(s.dimensions))
					: rawPg.vector(s.dimensions)
				const keyFields: ReadonlyArray<readonly [string, FieldBase]> = [...others, ["v", vector]]
				const fields = Rec.fromEntries(keyFields)
				const scalarKey = Arr.map(others, ([name]) => name)
				const vectorKey = Arr.map(keyFields, ([name]) => name)
				const keyed = relation("R", fields, s.primary ? vectorKey : scalarKey, [])
				const owned = ownValue(
					schema(
						"Keys",
						[keyed],
						s.primary ? [] : [keyBuilder(onBuilder(keyed, vectorKey), [])],
						[]
					)
				)
				const layout = keyLayout(
					Arr.map(keyFields, ([field, descriptor]) => ({ field, desc: descOf(descriptor) }))
				)
				const columns = Arr.map(keyFields, ([name, descriptor]) => ({
					name,
					datum: boundOf(descriptor),
					nullable: false
				}))
				const bytes = btreeEntryBytes(columns)
				c.note(s.primary ? "vector in the primary key" : "vector in a candidate key")
				if (s.domain) {
					c.note("domain over a vector")
				}
				if (s.range) {
					assert.deepEqual(layout, Result.err<KeyFault>({ kind: "gistOperatorClass", field: "v" }))
					refused(owned, "UnrepresentableKey")
					c.note("vector beside a range refused")
				} else if (bytes > btreeMaxItemSize) {
					assert.deepEqual(
						layout,
						Result.err<KeyFault>({
							kind: "btreeEntry",
							bytes,
							limit: btreeMaxItemSize,
							datums: Arr.map(columns, (col) => ({ field: col.name, bytes: col.datum.bytes }))
						})
					)
					refused(owned, "UnrepresentableKey")
					c.note("a vector key above the B-tree limit")
				} else {
					assert.ok(layout.ok, "the key's layout")
					succeeded(owned)
					c.note("a vector key admitted")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the B-tree entry of a vector key, restated, and btree_gist's refusal of a vector beside a range"
		},
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/charset.ts",
				original: "\t\t\thi = mid - 1",
				replacement: "\t\t\thi = mid - 0",
				why: "Operator mutant cd0910928b at packages/text/src/regex/charset.ts:108 in has: `1` becomes `0`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/**
 * A GiST lookup's entry leaves out the equality its class stores widest first: an inet's GiST key (inet_ops,
 * GistInetKey) is its 22 bytes, and a text of 18 bytes, also a 22-byte datum, is two bounds in one varlena under
 * btree_gist, 50 bytes; beside an ordered text whose key leaves room for the inet alone, the lookup holds the inet and
 * leaves the text out as a filter, in either order of the two equalities. Its budget is the two orders.
 */
export const aGiSTLookupLeavesOutTheEqualityWhoseGiSTKeyIsWidestFirstNeverTheOneWhoseBTreeDatumIs =
	property.exhaust(
		finite((source) => source.draw(element(["inet first" as const, "text first" as const]))),
		{
			box: "a GiST lookup over an inet's and an 18-byte text's equalities and a 986-byte text it orders by, the two equalities in either order",
			needs: {},
			situations: ["inet first", "text first"] satisfies ReadonlyArray<
				Reached<"inet first" | "text first">
			>,
			check: (_, c: Case<"inet first" | "text first">) => (order) =>
				Effect.sync(() => {
					c.note(order)
					const inet = {
						name: "address",
						datum: columnDatum(datumBound({ kind: "pg", type: "inet" })),
						nullable: false,
						role: "equality" as const
					}
					const short = {
						name: "code",
						datum: columnDatum(datumBound(textDesc("^[A-Z]{18}$", "u"))),
						nullable: false,
						role: "equality" as const
					}
					const ordered = {
						name: "title",
						datum: columnDatum(
							datumBound(textDesc("^[A-Z]{255}[A-Z]{255}[A-Z]{255}[A-Z]{221}$", "u"))
						),
						nullable: false,
						role: "order" as const
					}
					const columns =
						order === "inet first"
							? ([inet, short, ordered] as const)
							: ([short, inet, ordered] as const)
					const held = lookupEntry("gist", columns)
					assert.ok(held.ok, "the lookup's GiST entry")
					assert.deepEqual(
						Arr.map(held.value, (at) => columns[at]?.name),
						["address", "title"],
						"the inet held, the text left out"
					)
				}),
			oracle: {
				kind: "specification",
				name: "btree_gist's and inet_ops's GiST keys, restated: 22 bytes for an inet, 4 + 24 + 22 for an 18-byte text"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/representability.ts",
					original: "\twidth: gistKeyBytes,",
					replacement: "\twidth: (datum) => datum.bytes,",
					why: "A GiST lookup ranks its equalities by their B-tree datums."
				}
			]
		}
	)

/** A range of bigints' descriptor. */
const rawRangeDesc: FieldDesc = {
	kind: "range",
	endpoint: { kind: "pg", type: "int8" },
	width: undefined
}

/** The columns of an entry of `n` smallints, each NOT NULL. */
const smallints = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		name: `s${i}`,
		datum: defined(datumBound({ kind: "pg", type: "int2" }), "a smallint's datum"),
		nullable: false
	}))

/** Which entry a case sizes over more columns than an index holds, or exactly as many. */
type ColumnsFeature =
	| "B-tree entry past the columns refused"
	| "GiST entry past the columns refused"
	| "lookup of equalities left one out"
	| "lookup of ordered columns past the columns refused"
	| "entries of as many columns as an index holds admitted"

/**
 * Every entry grizzle sizes holds at most INDEX_MAX_KEYS columns, whatever its bytes: 33 smallints, 112 bytes, are
 * refused as a B-tree entry and, beside a range, as a GiST entry, `columns` naming their count; a lookup binding 33 of
 * them by equality leaves the first out, the first of the widest, a filter beside its index, and one reading 33 in their order is refused; 32 of
 * each are admitted. Its budget is its cells.
 */
export const everyEntryHoldsAtMostINDEXMAXKEYSColumnsWhateverItsBytesALookupLeavingAnEqualityOutAndRefusingOrderedColumnsPastThem =
	property.exhaust(
		finite((source) => source.draw(element([postgresIndexMaxKeys, postgresIndexMaxKeys + 1]))),
		{
			box: "an entry of INDEX_MAX_KEYS smallints or one more: a B-tree's, a GiST's beside a range, a lookup's of equalities and of ordered columns",
			needs: {},
			situations: [
				"B-tree entry past the columns refused",
				"GiST entry past the columns refused",
				"lookup of equalities left one out",
				"lookup of ordered columns past the columns refused",
				"entries of as many columns as an index holds admitted"
			] satisfies ReadonlyArray<Reached<ColumnsFeature>>,
			check: (_, c: Case<ColumnsFeature>) => (count) =>
				Effect.sync(() => {
					const columns = smallints(count)
					if (!Arr.isReadonlyArrayNonEmpty(columns)) {
						return assert.fail("an entry of at least one column")
					}
					const range = {
						field: "during",
						datum: defined(datumBound(rawRangeDesc), "a range's datum")
					}
					const btree = btreeEntry(columns)
					const gist = gistEntry(
						Arr.map(Arr.take(columns, count - 1), (col) => ({ field: col.name, datum: col.datum })),
						range
					)
					const equalities = lookupEntry(
						"btree",
						Arr.map(columns, (col) => ({
							...col,
							datum: columnDatum(col.datum),
							role: "equality" as const
						}))
					)
					const ordered = lookupEntry(
						"btree",
						Arr.map(columns, (col) => ({
							...col,
							datum: columnDatum(col.datum),
							role: "order" as const
						}))
					)
					if (count <= postgresIndexMaxKeys) {
						assert.ok(btree.ok && gist.ok, "an entry of as many columns as an index holds")
						assert.ok(equalities.ok && equalities.value.length === count, "every equality held")
						assert.ok(ordered.ok && ordered.value.length === count, "every ordered column held")
						c.note("entries of as many columns as an index holds admitted")
						return
					}
					const fault = { kind: "columns" as const, count, limit: postgresIndexMaxKeys }
					assert.deepEqual(btree, Result.err(fault), "the B-tree entry refused for its columns")
					c.note("B-tree entry past the columns refused")
					assert.deepEqual(gist, Result.err(fault), "the GiST entry refused for its columns")
					c.note("GiST entry past the columns refused")
					assert.deepEqual<Result.Result<ReadonlyArray<number>, unknown>>(
						equalities,
						Result.ok(Array.from({ length: postgresIndexMaxKeys }, (_, i) => i + 1)),
						"the lookup holds INDEX_MAX_KEYS of its equalities, the first of them, as wide as the rest, a filter beside it"
					)
					c.note("lookup of equalities left one out")
					assert.deepEqual(ordered, Result.err(fault), "the lookup's ordered columns refused")
					c.note("lookup of ordered columns past the columns refused")
				}),
			oracle: { kind: "specification", name: "INDEX_MAX_KEYS, restated" },
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/representability.ts",
					original:
						"\tconst count = indexColumns(columns.length)\n\tif (!count.ok) {\n\t\treturn count\n\t}\n\tconst bytes = btreeEntryBytes(columns)",
					replacement: "\tconst bytes = btreeEntryBytes(columns)",
					why: "A B-tree entry of more columns than an index holds proved by its bytes alone: PostgreSQL refuses its CREATE (54011)."
				},
				{
					file: "packages/engine/src/schema/representability.ts",
					original:
						"\tconst columns = indexColumns(scalars.length + 1)\n\tif (!columns.ok) {\n\t\treturn columns\n\t}\n",
					replacement: "",
					why: "A GiST entry of more columns than an index holds proved by its bytes alone."
				},
				{
					file: "packages/engine/src/schema/representability.ts",
					original:
						"\t\t\treturn indexColumns(places.length).ok && held.ok && entry.bytes(held.value) <= entry.limit",
					replacement: "\t\t\treturn held.ok && entry.bytes(held.value) <= entry.limit",
					why: "A lookup's entry fits by its bytes alone, holding every equality past INDEX_MAX_KEYS."
				}
			]
		}
	)

/** A lookup's B-tree column, read in its order, of a datum `desc` sizes. */
const orderedColumn = (name: string, desc: FieldDesc) => ({
	name,
	datum: columnDatum(datumBound(desc)),
	nullable: false,
	role: "order" as const
})

/** Which ordered columns overfill a lookup's B-tree entry: a datum its type sizes alone, or one beside a text's. */
type OrderedFeature = "a vector alone" | "a digest beside a text"

/**
 * A lookup whose ordered columns overfill its B-tree entry names among them, as the varlenas a byte bound or a
 * precision shrinks, only those sized by their declaration (schema/representability.ts sizedBy): an ordered vector(1536), 6,152
 * bytes by its dimensions, is refused for its entry's bytes, never told to declare a byte bound; an order over a
 * SHA-256 digest, 36 bytes by its type, and a 2,690-byte text names the text alone. Its budget is its cells.
 */
export const aLookupsOrderedColumnsNameOnlyTheVarlenasTheirDeclarationSizesNeverAVectorOrADigestItsTypeSizes =
	property.exhaust(
		finite((source) =>
			source.draw(element(["a vector alone" as const, "a digest beside a text" as const]))
		),
		{
			box: "a B-tree lookup ordered by a vector(1536) alone, or by a digest and a 2,690-byte text",
			needs: {},
			situations: ["a vector alone", "a digest beside a text"] satisfies ReadonlyArray<
				Reached<OrderedFeature>
			>,
			check: (_, c: Case<OrderedFeature>) => (cell) =>
				Effect.sync(() => {
					c.note(cell)
					if (cell === "a vector alone") {
						const vector = orderedColumn("v", { kind: "vector", dimensions: 1536 })
						const refused = lookupEntry("btree", [vector])
						assert.ok(
							!refused.ok && refused.error.kind === "btreeEntry",
							"refused for its entry's bytes"
						)
						return
					}
					const text = orderedColumn(
						"t",
						textDesc(`^${Arr.join(Arr.replicate("[A-Z]{255}", 10), "")}[A-Z]{140}$`, "u")
					)
					const refused = lookupEntry("btree", [orderedColumn("d", { kind: "sha256" }), text])
					assert.ok(
						!refused.ok && refused.error.kind === "orderedColumns",
						"refused naming its varlenas"
					)
					assert.deepEqual(
						Arr.map(refused.error.columns, (col) => col.field),
						["t"],
						"the text alone, which a byte bound shrinks"
					)
				}),
			oracle: {
				kind: "specification",
				name: "pgvector's Vector and a SHA-256 digest's bytea, sized by their types; a text's by its byte bound"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/schema/representability.ts",
					original: '\t\t\th.column.role === "equality" || sizedBy[h.datum.family] === "type"',
					replacement: '\t\t\th.column.role === "equality" || isFixedWidth(h.datum)',
					why: "A lookup's ordered columns named by their storage, every varlena: a vector and a digest told to declare a byte bound no declaration shrinks."
				}
			]
		}
	)
