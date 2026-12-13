/** What the properties of declared-names.test.ts read: its spaces, models and helpers. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import {
	aimed,
	type Aimed,
	characterOf,
	constant,
	element,
	type Gen,
	int,
	map,
	string,
	weighted,
	steeredAtList,
	type Steered
} from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record as Rec, String as Str } from "effect"
import { CompileError } from "#compiler/core/errors.ts"
import { conversionOf, identity, maxIdentifierBytes } from "#compiler/core/identity.ts"
import { closed as dynamicClosed, relation as dynamicRelation } from "#compiler/public/dynamic.ts"
import { closedId, generated, int4 } from "#compiler/public/fields.ts"
import { closed, relation, unit } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { domainParts } from "#compiler/scalar/domain.ts"
import { derivedBuilder } from "#compiler/schema/relation.ts"
import { schemaBuilder } from "#compiler/schema/schema.ts"
import { roleBuilder } from "#compiler/schema/world.ts"
import { checkedIn, ownedInput } from "#test/support/policy.ts"

const lowercase = nonEmpty(Arr.fromIterable("abcdefghijklmnopqrstuvwxyz"), "lowercase letters")

const uppercase = nonEmpty(Arr.fromIterable("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), "capital letters")

const digits = nonEmpty(Arr.fromIterable("0123456789"), "digits")

/** A segment as declared and as its conversion spells it. */
interface Segment {
	readonly declared: string
	readonly converted: string
}

/** A word: a capital and `length - 1` lowercase letters. */
const wordOf =
	(length: number): Gen<Segment> =>
	(source) => {
		const declared = `${source.draw(characterOf(uppercase))}${source.draw(string(characterOf(lowercase), { min: length - 1, max: length - 1 }))}`
		return { declared, converted: Str.toLowerCase(declared) }
	}

/** A run of two to four capitals, which a following word's capital ends. */
const acronym: Gen<Segment> = (source) => {
	const declared = source.draw(string(characterOf(uppercase), { min: 2, max: 4 }))
	return { declared, converted: Str.toLowerCase(declared) }
}

/** A run of one to three digits. */
const digitRun: Gen<Segment> = (source) => {
	const declared = source.draw(string(characterOf(digits), { min: 1, max: 3 }))
	return { declared, converted: declared }
}

type Kind = "word" | "acronym" | "digits"

/**
 * How a segment joins the one before it: an underscore always splits; with nothing between, the boundary rule must
 * split them, which it does unless both are digit runs or both acronyms, or an acronym runs into a digit-free acronym.
 */
const joined = (before: Kind, after: Kind, underscore: boolean): string =>
	underscore || (before === after && before !== "word") ? "_" : ""

/** A declared name of words, acronyms and digit runs whose conversion is `target` bytes, its first segment a word. */
const nameOf = (target: number): Gen<{ readonly declared: string; readonly converted: string }> =>
	nameJoined(target, element([false, true] as const))

/**
 * A declared name of words, acronyms and digit runs whose conversion is `target` bytes, each join an underscore where
 * `underscores` draws one (and where the boundary rule could not split the segments it joins).
 */
const nameJoined =
	(
		target: number,
		underscores: Gen<boolean>
	): Gen<{ readonly declared: string; readonly converted: string }> =>
	(source) => {
		const first = source.draw(wordOf(source.draw(int(2, 8))))
		let declared = first.declared
		const converted: Array<string> = [first.converted]
		let before: Kind = "word"
		const length = () => Arr.reduce(converted, converted.length - 1, (n, s) => n + s.length)
		while (target - length() > 12) {
			const kind = source.draw(element(["word", "acronym", "digits"] as const))
			const segment = source.draw(
				kind === "word" ? wordOf(source.draw(int(2, 8))) : kind === "acronym" ? acronym : digitRun
			)
			declared += `${joined(before, kind, source.draw(underscores))}${segment.declared}`
			converted.push(segment.converted)
			before = kind
		}
		const last = source.draw(wordOf(Math.max(2, target - length() - 1)))
		declared += `${joined(before, "word", source.draw(underscores))}${last.declared}`
		converted.push(last.converted)
		return { declared, converted: Arr.join(converted, "_") }
	}

/** A conversion's length around the limit: mostly within two bytes of it, sometimes well under or past. */
const targetGen: Gen<number> = weighted<number>([
	[4, int(maxIdentifierBytes - 2, maxIdentifierBytes + 2)],
	[1, int(20, maxIdentifierBytes + 12)]
])

/** Where a conversion's bytes fall against the limit. */
type ByteFeature = "under the limit" | "at the limit" | "one byte past" | "far past"

export type LimitFeature = ByteFeature | "two at the limit apart"

/** A declared name and its conversion. */
type Named = { readonly declared: string; readonly converted: string }

/** The letter after `letter` in the alphabet, wrapping: a lowercase letter other than it. */
const nextLetter = (letter: string): string => {
	const at = Option.getOrElse(
		Arr.findFirstIndex(lowercase, (l) => l === letter),
		() => 0
	)
	return Arr.getUnsafe(lowercase, (at + 1) % lowercase.length)
}

/**
 * A name of the same conversion bytes as `named` whose conversion is another: its last letter, which its last word
 * ends with lowercase in both spellings, the next letter.
 */
const apart = (named: Named): Named => {
	const respelled = (text: string) => `${Str.slice(0, -1)(text)}${nextLetter(Str.slice(-1)(text))}`
	return { declared: respelled(named.declared), converted: respelled(named.converted) }
}

/** Two names whose conversions are drawn from `bytes`. */
const namesAt =
	(bytes: Gen<number>): Gen<readonly [Named, Named]> =>
	(source) =>
		[source.draw(nameOf(source.draw(bytes))), source.draw(nameOf(source.draw(bytes)))] as const

/**
 * Two names reaching `feature` on every draw: conversions of bytes where the situation falls against the limit, or two
 * at the limit whose conversions differ in their last letter.
 */
const limitAim = (feature: LimitFeature): Gen<readonly [Named, Named]> => {
	switch (feature) {
		case "under the limit":
			return namesAt(int(20, maxIdentifierBytes - 1))
		case "at the limit":
			return namesAt(constant(maxIdentifierBytes))
		case "one byte past":
			return namesAt(constant(maxIdentifierBytes + 1))
		case "far past":
			return namesAt(int(maxIdentifierBytes + 2, maxIdentifierBytes + 12))
		case "two at the limit apart":
			return map(nameOf(maxIdentifierBytes), (named) => [named, apart(named)] as const)
	}
}

/**
 * The byte-limit property's space: two names whose conversions are drawn around the limit (targetGen), and a steered
 * case whose turn aims at a pending situation drawn at it (limitAim), so the steered phase reaches every situation in
 * at most as many cases as there are.
 */
export const limitSpace: Aimed<readonly [Named, Named], LimitFeature> = aimed(namesAt(targetGen), {
	"under the limit": limitAim("under the limit"),
	"at the limit": limitAim("at the limit"),
	"one byte past": limitAim("one byte past"),
	"far past": limitAim("far past"),
	"two at the limit apart": limitAim("two at the limit apart")
})

export const situationOf = (bytes: number): ByteFeature =>
	bytes < maxIdentifierBytes
		? "under the limit"
		: bytes === maxIdentifierBytes
			? "at the limit"
			: bytes === maxIdentifierBytes + 1
				? "one byte past"
				: "far past"

/** PostgreSQL 19's system columns, as src/backend/catalog/heap.c spells its SysAtt: every table and materialized view
 * holds them, and refuses a column declared under one (42701). */
export const pgSystemColumns = ["ctid", "xmin", "cmin", "xmax", "cmax", "tableoid"] as const

/** A field name as declared beside a system column, and its conversion. */
interface FieldNamed {
	readonly declared: string
	readonly converted: string
}

/** Each spelling of a system column whose conversion is the column's own: lowercase, a capital first, all capitals. */
const systemSpellingGen: Gen<FieldNamed> = (source) =>
	source.draw(spelledAs(source.draw(element(pgSystemColumns))))

/** A spelling of the system column `column` whose conversion is the column's own. */
const spelledAs =
	(column: SystemColumn): Gen<FieldNamed> =>
	(source) => {
		const declared = source.draw(element([column, Str.capitalize(column), Str.toUpperCase(column)]))
		return { declared, converted: column }
	}

type SystemColumn = (typeof pgSystemColumns)[number]

/** A name one step from a system column's whose conversion is another: a digit after it, a letter before it, or the
 * column cut in two segments. */
const nearSpellingGen: Gen<FieldNamed> = (source) => {
	const column = source.draw(element(pgSystemColumns))
	const digit = source.draw(characterOf(digits))
	const letter = source.draw(characterOf(lowercase))
	const cut = source.draw(int(1, column.length - 1))
	return source.draw(
		element([
			{ declared: `${column}${digit}`, converted: `${column}_${digit}` },
			{ declared: `${letter}${column}`, converted: `${letter}${column}` },
			{
				declared: `${Str.slice(0, cut)(column)}_${Str.slice(cut)(column)}`,
				converted: `${Str.slice(0, cut)(column)}_${Str.slice(cut)(column)}`
			}
		])
	)
}

/** A field name: a system column's spelled any way its conversion keeps, one a step from one, or any short name. */
const fieldNamedGen: Gen<FieldNamed> = weighted<FieldNamed>([
	[2, systemSpellingGen],
	[2, nearSpellingGen],
	[1, nameOf(12)]
])

export type SystemColumnFeature = `${SystemColumn} refused` | "admitted"

export const systemColumnSituations = [
	...Arr.map(pgSystemColumns, (c) => `${c} refused` as const),
	"admitted"
] as const satisfies ReadonlyArray<SystemColumnFeature>

/** A field name reaching `feature` on every draw: the column spelled as itself, or a twelve-byte name of segments. */
const fieldNamedAim = (feature: SystemColumnFeature): Gen<FieldNamed> =>
	feature === "admitted" ? nameOf(12) : spelledAs(systemColumnOf(feature))

/** The system column a refusal's situation names. */
const systemColumnOf = (feature: `${SystemColumn} refused`): SystemColumn => {
	switch (feature) {
		case "ctid refused":
			return "ctid"
		case "xmin refused":
			return "xmin"
		case "cmin refused":
			return "cmin"
		case "xmax refused":
			return "xmax"
		case "cmax refused":
			return "cmax"
		case "tableoid refused":
			return "tableoid"
	}
}

/**
 * The system-column property's space: fieldNamedGen, and a steered case whose turn aims at a pending situation drawn at
 * it (fieldNamedAim), so the steered phase reaches every situation in at most as many cases as there are.
 */
export const fieldNamedSpace: Steered<FieldNamed, SystemColumnFeature> = steeredAtList(
	fieldNamedGen,
	Arr.map(systemColumnSituations, (feature) => [feature, fieldNamedAim(feature)] as const)
)

/**
 * The words grizzle fixes in an installation's internals schema, as the naming door spells them: the objects of no lead
 * a variant's domain stands beside there.
 */
export const internalsWords: ReadonlySet<string> = new Set(
	Arr.map(
		[
			identity.digestDomain(),
			identity.ledger(),
			identity.ledgerFiles(),
			identity.ledgerHead(),
			identity.ledgerRun(),
			identity.ledgerFileName(),
			identity.sessions(),
			identity.proofs(),
			identity.truncateGuard(),
			identity.liveSecret(),
			identity.refusal(),
			identity.borrow(),
			identity.borrowEscalating(),
			identity.borrowCounts(),
			identity.clockNow(),
			identity.clockMoved(),
			identity.lockProtocol(),
			identity.snapshotGuard(),
			identity.sessionSeal(),
			identity.claimsEntry(),
			identity.claimsReader(),
			identity.ruleJudge(),
			identity.dataStepRecheck(),
			identity.judgeMarker(),
			identity.judgeSecret()
		],
		(i) => i.identifier
	)
)

/** A variant's name, its conversion, and how it was drawn: an internals word, a step from one, or another name. */
interface VariantNamed {
	readonly declared: string
	readonly converted: string
	readonly drawn: "word" | "near" | "other"
}

/** What a variant's name reaches: an internals word refused, or a name admitted, one a step from a word or another. */
export type InternalsFeature = "word refused" | "near admitted" | "other admitted"

export const internalsSituations = [
	"word refused",
	"near admitted",
	"other admitted"
] as const satisfies ReadonlyArray<InternalsFeature>

/** A word's segments, each capitalised and joined, so the boundary rule splits it back into them. */
const spelledWord = (word: string): string =>
	Arr.join(Arr.map(Str.split(word, "_"), Str.capitalize), "")

/** The internals words a declared name converts to: a word whose spelling the boundary rule splits back into it (sha256's
 * digits split off as a segment of their own, so no declared name converts to it). */
const wordList = nonEmpty(
	Arr.filter(Arr.fromIterable(internalsWords), (word) => conversionOf(spelledWord(word)) === word),
	"internals words"
)

/** An internals word spelled as a variant's name. */
const wordNamed: Gen<VariantNamed> = (source) => {
	const declared = spelledWord(source.draw(element(wordList)))
	return { declared, converted: conversionOf(declared), drawn: "word" }
}

/** An internals word's spelling with a letter before it or a digit after it, whose conversion is another name. */
const nearNamed: Gen<VariantNamed> = (source) => {
	const word = spelledWord(source.draw(element(wordList)))
	const declared = source.draw(
		element([
			`${Str.toUpperCase(source.draw(characterOf(lowercase)))}${word}`,
			`${word}${source.draw(characterOf(digits))}`
		])
	)
	return { declared, converted: conversionOf(declared), drawn: "near" }
}

const capitalised: Gen<VariantNamed> = map(nameOf(12), ({ declared }) => {
	const named = Str.capitalize(declared)
	return { declared: named, converted: conversionOf(named), drawn: "other" }
})

/** The internals-word property's space: a word, a near name or any twelve-byte name, steered at each situation. */
export const variantNamedSpace: Steered<VariantNamed, InternalsFeature> = steeredAtList(
	weighted<VariantNamed>([
		[2, wordNamed],
		[2, nearNamed],
		[1, capitalised]
	]),
	[
		["word refused", wordNamed],
		["near admitted", nearNamed],
		["other admitted", capitalised]
	]
)

/**
 * The builders that take a declared name for an object grizzle installs under its conversion, each by the callee a
 * caller writes: the box of the builder-boundary property.
 */
const nameBuilders = [
	"relation",
	"relation.generated",
	"closed.ordered",
	"closed.unordered",
	"closed.relation",
	"derived",
	"schema",
	"schema.extend",
	"domain"
] as const

type NameBuilder = (typeof nameBuilders)[number]

/** A case of the builder property: a builder, and a declared name with its conversion. */
type BuilderCase = readonly [NameBuilder, { readonly declared: string; readonly converted: string }]

/** A builder and a name whose conversion is drawn around the limit (targetGen). */
const builderCaseGen: Gen<BuilderCase> = (source) =>
	[source.draw(element(nameBuilders)), source.draw(nameOf(source.draw(targetGen)))] as const

/** `builder` with a name whose conversion is drawn from `bytes`: within the limit, or past it. */
const builderAt =
	(builder: NameBuilder, bytes: Gen<number>): Gen<BuilderCase> =>
	(source) =>
		[builder, source.draw(nameOf(source.draw(bytes)))] as const

/** Where a name's bytes fall, and the name within the limit whose conversion passes it: what any builder reaches. */
type NameFeature =
	| Exclude<ByteFeature, "under the limit">
	| "a name within the limit whose conversion passes it"

const nameSituations = [
	"at the limit",
	"one byte past",
	"far past",
	"a name within the limit whose conversion passes it"
] as const satisfies ReadonlyArray<NameFeature>

/**
 * A case reaching `feature` on every draw, at the first builder: a conversion of bytes where the situation falls, or a
 * conversion one byte past the limit whose segments join with no underscore the boundary rule could do without, so
 * its declared spelling, at least its last join's underscore shorter, fits.
 */
const nameAim = (feature: NameFeature): Gen<BuilderCase> => {
	switch (feature) {
		case "at the limit":
			return builderAt("relation", constant(maxIdentifierBytes))
		case "one byte past":
			return builderAt("relation", constant(maxIdentifierBytes + 1))
		case "far past":
			return builderAt("relation", int(maxIdentifierBytes + 2, maxIdentifierBytes + 12))
		case "a name within the limit whose conversion passes it":
			return (source) =>
				["relation", source.draw(nameJoined(maxIdentifierBytes + 1, constant(false)))] as const
	}
}

/** What the builder property requires: each builder building and refusing, and each of nameSituations. */
export const builderSituations: ReadonlyArray<BuilderFeature> = [
	...Arr.flatMap(nameBuilders, (b) => [`${b} built` as const, `${b} refused` as const]),
	...nameSituations
]

/**
 * The builder property's space: builderCaseGen, and a steered case whose turn aims at a pending situation drawn at it:
 * for each builder, a name within the limit (at most maxIdentifierBytes) and one past it, and nameAim's, each from
 * the same rosters builderSituations is, so the steered phase reaches every situation in at most as many cases as
 * there are.
 */
export const builderSpace: Steered<BuilderCase, BuilderFeature> = steeredAtList(builderCaseGen, [
	...Arr.flatMap(nameBuilders, (builder) => [
		[
			`${builder} built`,
			builderAt(builder, int(maxIdentifierBytes - 12, maxIdentifierBytes))
		] as const,
		[
			`${builder} refused`,
			builderAt(builder, int(maxIdentifierBytes + 1, maxIdentifierBytes + 12))
		] as const
	]),
	...Arr.map(nameSituations, (feature) => [feature, nameAim(feature)] as const)
])

/** Each builder building a name within the limit and refusing one past it, and where the name's bytes fall. */
export type BuilderFeature = `${NameBuilder} built` | `${NameBuilder} refused` | NameFeature

/** The roster a closed relation's key is over, the relation a derived relation reads, and the level they are in. */
const Kind = closed.ordered("Kind", ["a", "b"])
const Item = relation("Item", { id: int4 }, ["id"])
const Level = schemaBuilder("Level", [Item], [], [])
const itemIds = queryOver(Level).rule((r: RuleValue) => {
	const { id } = varsOver(Item, "item")
	return r.match(Item, { id }).find({ id })
})

/**
 * `builder` called with `name`, a name typed `string` as a generator's is, and every other argument one it builds
 * over, so a name its builder admits builds.
 */
export const builtNamed = (builder: NameBuilder, name: string): unknown => {
	switch (builder) {
		case "relation":
			return dynamicRelation(name, { id: int4 }, ["id"])
		case "relation.generated":
			return dynamicRelation.generated(name, { id: int4, n: int4 }, ["id"], (r) => ({
				m: generated(int4, r.n)
			}))
		case "closed.ordered":
			return dynamicClosed.ordered(name, ["a", "b"])
		case "closed.unordered":
			return dynamicClosed.unordered(name, ["b", "a"])
		case "closed.relation":
			return dynamicClosed.relation(
				name,
				{ kind: closedId(Kind), w: int4 },
				["kind"],
				[{ kind: "a", w: 1 }]
			)
		case "derived":
			return derivedBuilder(name, itemIds, [])
		case "schema":
			return schemaBuilder(name, [Item], [], [])
		case "schema.extend":
			return schemaBuilder.extend([Level], name, [], [], [])
		case "domain":
			return domainParts(name, int4, [])
	}
}

/** The headings a view may show, each a kind the decoded-column rule holds of alike. */
export const headingKinds = ["relation", "derived", "query entry"] as const

export type HeadingKind = (typeof headingKinds)[number]

/** What a field of a heading holds beside its `id`: a closed id of Shade, or an int4. */
type HeadingField = "closed id" | "plain"

/** The roster a heading's closed id is over. */
const Shade = closed.unordered("Shade", ["Light", "Dark"])

/** What a derived relation and a query entry read: Paint, in a unit of its id, so a definition over its rows that keeps
 * the id sits in that unit and a table may store it. */
const Paint = relation("Paint", { id: int4, n: int4, shade: closedId(Shade) }, ["id"])
const Paints = schemaBuilder(
	"Paints",
	[Shade, Paint],
	[unit("Painting", { id: int4 }, "keyed")],
	[]
)

/**
 * The Paints of n at least 0, a selection of Paint's rows and so no copy of them (analysis/derived/storage.ts
 * copiedRelation), headed by `id` and each of `fields`, bound to Paint's shade where it is a closed id and to its n
 * otherwise.
 */
const swatches = (fields: Readonly<Record<string, HeadingField>>) =>
	queryOver(Paints).rule((r: RuleValue) => {
		const { id, n, shade } = varsOver(Paint, "p")
		return r
			.match(Paint, { id, n, shade })
			.where(logicValue.ge(n, 0))
			.find({ id, ...Rec.map(fields, (f) => (f === "closed id" ? shade : n)) })
	})

/**
 * Swatch, a heading of the kind `kind` of `id` and each of `fields`, compiled: admitted, or its refusal. A relation's
 * is its schema's ownership; a query entry's, its role's reading over Paints; a derived relation's, over Paints at the
 * level above, its holding, its table holding its rows: stored, or kept live for its table's refusal (LiveReason
 * `unrepresentable`).
 */
export const judgedHeading = (
	kind: HeadingKind,
	fields: Readonly<Record<string, HeadingField>>
): Result.Result<unknown, CompileError> => {
	switch (kind) {
		case "relation":
			return ownedInput(
				schemaBuilder(
					"Swatches",
					[
						Shade,
						dynamicRelation(
							"Swatch",
							{ id: int4, ...Rec.map(fields, (f) => (f === "closed id" ? closedId(Shade) : int4)) },
							["id"]
						)
					],
					[],
					[]
				)
			)
		case "derived":
			return Result.flatMap(
				checkedIn(
					schemaBuilder.extend(
						[Paints],
						"Swatches",
						[derivedBuilder("Swatch", swatches(fields), [])],
						[],
						[]
					)
				),
				(checked) => {
					const holding = defined(checked.holding("Swatch"), "Swatch's holding")
					if (holding.kind === "stored") {
						return Result.ok(holding)
					}
					return holding.why.kind === "unrepresentable"
						? Result.err(CompileError.make(holding.why.refusal))
						: assert.fail(
								`Swatch stored where its heading is admitted, not live for ${holding.why.kind}`
							)
				}
			)
		case "query entry":
			return checkedIn(
				roleBuilder(
					Paints,
					"painter",
					{ Swatch: swatches(fields) },
					{ writes: {}, contexts: [], scope: {} }
				)
			)
	}
}
