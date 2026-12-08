/** What the property of pattern-identity.test.ts reads: its patterns, their spellings, its schema and its snapshots. */

import { folded, type RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { nonEmpty } from "@bjornpagen/testing/assert"
import { aimed, array, boolean, element, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str, Struct } from "effect"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import { noWorkload } from "#compiler/deploy/snapshot/build.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { type ExprDesc, guardedExpr } from "#compiler/ir/desc.ts"
import type { PatternValue, Spellings } from "#compiler/ir/pattern.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { matchAre } from "#compiler/scalar/regex/admit.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { installedCodes } from "#test/support/compile.ts"
import {
	check,
	contained,
	decodedQuery,
	f,
	field,
	key,
	literal,
	on,
	onWhere,
	relation,
	type SchemaDesc
} from "#test/support/fixtures/ir/desc.ts"
import { spelled } from "#test/support/fixtures/ir/scalar.ts"
import { admittedNames } from "#test/support/kernel/dict.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import {
	asDrafted,
	compile,
	draftCodes,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { admittedPatternOver, families } from "#test/support/unit/text/generators.ts"
import { rowStepsOf, statementsOf } from "#test/unit/deploy/renames.fixtures.ts"

/**
 * How a case writes its pattern again: as a spelling of the same language, the pattern in a group, beside an empty
 * piece, or as an alternation of itself; or as another language, the pattern or a code point no family's alphabet
 * holds, a language some text of the first's holds no match of, unless the first's matches every text.
 */
export type Respelling =
	| "a group"
	| "an empty piece"
	| "an alternation of itself"
	| "another language"

const respellings: Arr.NonEmptyReadonlyArray<Respelling> = [
	"a group",
	"an empty piece",
	"an alternation of itself",
	"another language"
]

/** The spelling `respelling` writes `source` as. */
const respelled = (source: string, respelling: Respelling): string => {
	switch (respelling) {
		case "a group":
			return `(?:${source})`
		case "an empty piece":
			return `(?:${source})(?:)`
		case "an alternation of itself":
			return `(?:${source})|(?:${source})`
		case "another language":
			return `(?:${source})|\u{2603}`
	}
}

/**
 * The fewest code points a match of `source` consumes, by its parsed IR: a set one, a sequence its items' sum, an
 * alternation its least arm's, a repetition its least count of its body's, an anchor or the empty string none.
 */
const fewestCodePoints = (source: string): number => {
	const parsed = parsePattern(source, "u")
	if (!parsed.ok || parsed.value.kind === "never") {
		throw new Error(`an admitted pattern parses to a live language: /${source}/u`)
	}
	return folded(new Map<RegexNode, number>(), parsed.value, (node, of) => {
		switch (node.kind) {
			case "empty":
			case "start":
			case "end":
				return 0
			case "set":
				return 1
			case "seq":
				return Arr.reduce(node.items, 0, (sum, item) => sum + of(item))
			case "alt":
				return Arr.reduce(node.arms, Number.POSITIVE_INFINITY, (least, arm) =>
					Math.min(least, of(arm))
				)
			case "repeat":
				return node.min * of(node.body)
		}
	})
}

/** The most code points one bounded quantifier of T's text admits (parse.ts regexMaxRepeat). */
const repeatBound = 255

/**
 * The bound of T's text over `source`: 16 code points, or as many as its shortest match where that is longer, so some
 * text of T's matches every pattern the case draws, and its field's language and the pattern's meet. An
 * admittedPatternOver pattern matches some text of no fixed length: one whose shortest match passes T's bound is
 * refused, rightly, as no admitted value of its type. A bound past 255 is spelled as copies of `.{0,255}` in sequence.
 */
const boundOver = (source: string): number => Math.max(16, fewestCodePoints(source))

/** T's text field bounded at `bound` code points. */
const textWithin = (bound: number) =>
	f.regex(
		`^${Str.repeat(Math.floor(bound / repeatBound))(`.{0,${repeatBound}}`)}.{0,${bound % repeatBound}}$`,
		"su"
	)

/**
 * A case: a pattern over a family's alphabet, the second spelling a respelling writes it as, and the bound of T's text
 * both are installed over, the first's (boundOver): every respelling's language holds the first's, so its shortest match
 * is no longer.
 */
interface SpellingCase {
	readonly first: PatternValue
	readonly second: PatternValue
	readonly respelling: Respelling
	readonly bound: number
}

/** The case of `pattern` and its respelling `respelling`. */
const spellingCaseOf = (pattern: string, respelling: Respelling): SpellingCase => ({
	first: spelled(pattern),
	second: spelled(respelled(pattern, respelling)),
	respelling,
	bound: boundOver(pattern)
})

const spellingCaseGen: Gen<SpellingCase> = (source) => {
	const { alphabet } = source.draw(element(families))
	const pattern = source.draw(admittedPatternOver(alphabet))
	return spellingCaseOf(pattern, source.draw(element(respellings)))
}

/** What a spelling case reaches: its respelling, and whether its two spellings spell one language or two. */
export type SpellingCaseFeature = Respelling | "one language, two spellings" | "two languages"

/** A case of `respelling` over a pattern spellingCaseGen draws. */
const respelledCase =
	(respelling: Respelling): Gen<SpellingCase> =>
	(source) => {
		const { alphabet } = source.draw(element(families))
		const pattern = source.draw(admittedPatternOver(alphabet))
		return spellingCaseOf(pattern, respelling)
	}

/**
 * A word of one to three of the ASCII letters and digits of a family's alphabet, which every family holds ("a"), as a
 * pattern: a literal, whose matches each hold one of its letters, so the text ☃, which no family's alphabet holds, is no
 * match of it, and its respelling as another language, an alternation with ☃, spells two languages.
 */
const asciiAlphanumerics = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

const anotherLanguageCase: Gen<SpellingCase> = (source) => {
	const { alphabet } = source.draw(element(families))
	const letters = nonEmpty(
		Arr.filter(
			Arr.map(alphabet, (c) => String.fromCodePoint(c)),
			(ch) => Str.includes(ch)(asciiAlphanumerics)
		),
		"a family's ASCII letters and digits"
	)
	const pattern = Arr.join(source.draw(array(element(letters), { min: 1, max: 3 })), "")
	return spellingCaseOf(pattern, "another language")
}

/**
 * The space that reaches `feature` on every draw: its respelling, another language's of a literal word; a respelling of
 * its own language, which spells one language; another language's of a literal word, two.
 */
const spellingAt = (feature: SpellingCaseFeature): Gen<SpellingCase> => {
	switch (feature) {
		case "a group":
		case "an empty piece":
		case "an alternation of itself":
			return respelledCase(feature)
		case "another language":
		case "two languages":
			return anotherLanguageCase
		case "one language, two spellings":
			return (source) =>
				source.draw(
					respelledCase(
						source.draw(element(["a group", "an empty piece", "an alternation of itself"] as const))
					)
				)
	}
}

/** spellingCaseGen aimed at each situation (spellingAt). */
export const spellingCases = aimed(spellingCaseGen, {
	"a group": spellingAt("a group"),
	"an empty piece": spellingAt("an empty piece"),
	"an alternation of itself": spellingAt("an alternation of itself"),
	"another language": spellingAt("another language"),
	"one language, two spellings": spellingAt("one language, two spellings"),
	"two languages": spellingAt("two languages")
})

/**
 * A case of an installation's spellings (ir/pattern.ts installedSpellings): the spellings of one or two languages, each
 * a pattern over a family's alphabet and its three respellings of its own language (a group, beside an empty piece, an
 * alternation of itself), held in a drawn order and in another, and a history that spells the first language by one of
 * its spellings, or none.
 */
export interface HeldSpellings {
	readonly languages: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<PatternValue>>
	readonly held: ReadonlyArray<PatternValue>
	readonly reordered: ReadonlyArray<PatternValue>
	readonly history: Spellings
}

/** The spellings of one language: a pattern and each respelling of its own language. */
const languageSpellingsGen: Gen<Arr.NonEmptyReadonlyArray<PatternValue>> = (source) => {
	const { alphabet } = source.draw(element(families))
	const pattern = source.draw(admittedPatternOver(alphabet))
	return [
		spelled(pattern),
		...Arr.map(
			Arr.filter(respellings, (r) => r !== "another language"),
			(r) => spelled(respelled(pattern, r))
		)
	]
}

export const heldSpellingsGen: Gen<HeldSpellings> = (source) => {
	const first = source.draw(languageSpellingsGen)
	const languages: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<PatternValue>> = source.draw(
		boolean
	)
		? [first, source.draw(languageSpellingsGen)]
		: [first]
	const all = Arr.flatten(languages)
	const kept = source.draw(boolean) ? first[source.draw(int(0, first.length - 1))] : undefined
	return {
		languages,
		held: source.draw(shuffled(all, { min: all.length, max: all.length })),
		reordered: source.draw(shuffled(all, { min: all.length, max: all.length })),
		history: kept === undefined ? new Map() : new Map([[kept.pattern, kept.spelling]])
	}
}

const t = field("t")

/** Text.matches(t, pattern), its pattern the literal of its pattern value. */
const matches = (pattern: PatternValue): ExprDesc => ({
	kind: "compute",
	fn: "matches",
	args: [t, literal(pattern)]
})

/**
 * Logic.when(Text.matches(t, pattern), (p) => Text.octetLength(p) >= 0, true): a guard of the pattern, its
 * branch reading its parameter.
 */
const guarded = (pattern: PatternValue): ExprDesc => ({
	kind: "when",
	guard: { kind: "matches", pattern },
	subject: t,
	proved: {
		kind: "compare",
		op: "ge",
		left: {
			kind: "compute",
			fn: "octetLength",
			args: [guardedExpr({ kind: "matches", pattern }, t)]
		},
		right: literal(0)
	},
	otherwise: literal(true)
})

/** D: the rows of T whose text matches the pattern, by id and text. */
const matching = (pattern: PatternValue) =>
	decodedQuery({
		kind: "rules",
		arms: [
			{
				vars: [
					{ id: "id", origin: { relation: "T", field: "id" } },
					{ id: "t", origin: { relation: "T", field: "t" } }
				],
				matches: [
					{
						source: { kind: "relation", name: "T" },
						bindings: { id: { kind: "var", var: "id" }, t: { kind: "var", var: "t" } }
					}
				],
				where: [
					{
						kind: "compute",
						fn: "matches",
						args: [{ kind: "var", var: "t" }, literal(pattern)]
					}
				],
				head: { id: { kind: "var", var: "id" }, t: { kind: "var", var: "t" } },
				interiors: [],
				attach: []
			}
		]
	})

/**
 * The case's schema over one pattern: T, its text bounded, and S at its base; a row check of the pattern, a row check of
 * its guard, a key over the rows of T it keeps and a containment from them into S, each reading T's field `keyed`; and
 * above the base D, the rows of T the pattern keeps, a live derived relation, with a key over its id and one over its
 * text. D's key over id is T's, which nothing judges; its key over t is judged over T's session delta, whose rows are
 * selected by the pattern (physical/ddl/deltas.ts DeltaSelections), so the selection's name reads the pattern by its
 * language. It reads no field `keyed` names, so a rename of that field leaves it as it stands.
 */
const schemaOver = (pattern: PatternValue, keyed: string, bound: number): SchemaDesc => ({
	name: "Judged",
	relations: [{ kind: "derived", name: "D", level: 1, query: matching(pattern) }],
	statements: [key(on("D", ["id"])), key(on("D", ["t"]))],
	bases: [
		{
			name: "Spelled",
			relations: [
				relation("T", { id: f.integer, t: textWithin(bound), [keyed]: f.integer }, ["id"]),
				relation("S", { u: f.integer }, ["u"])
			],
			statements: [
				check("Shaped", "T", matches(pattern)),
				check("Guarded", "T", guarded(pattern)),
				key(onWhere("T", [keyed], matches(pattern))),
				contained(onWhere("T", [keyed], matches(pattern)), on("S", ["u"]))
			],
			bases: []
		}
	]
})

/** The case's schema over `pattern`, T's text within `bound`, its keyed selection and containment reading T's field u. */
const schemaOf = (pattern: PatternValue, bound: number): SchemaDesc =>
	schemaOver(pattern, "u", bound)

/** The names a declared rename may give T's field u: the dictionary's admitted names whose conversion no field of T
 * holds. */
const renameTargets = nonEmpty(
	Arr.filter(admittedNames, (n) => !Arr.contains(["id", "t", "u"], n.converted)),
	"an admitted name no field of T converts to"
)

/**
 * A case of a declared field rename: a pattern over a family's alphabet, the bound of T's text over it (boundOver), and
 * the name T's field u is renamed to.
 */
interface RenameCase {
	readonly pattern: PatternValue
	readonly bound: number
	readonly to: string
}

const renameCaseGen: Gen<RenameCase> = (source) => {
	const { alphabet } = source.draw(element(families))
	const drawn = source.draw(admittedPatternOver(alphabet))
	return {
		pattern: spelled(drawn),
		bound: boundOver(drawn),
		to: source.draw(element(renameTargets)).declared
	}
}

/** The rename cases, aimed at their one situation by themselves: every case declares u's rename, so it renames u. */
export const renameCases = aimed(renameCaseGen, {
	renamed: renameCaseGen
})

/**
 * The draft from the snapshot `first` installed of the case's schema over `pattern` with T's field u renamed to
 * `to`, declared, as `grizzle generate --rename` drafts it: its statements and the steps it runs over stored rows.
 */
export const fieldRenamedOver = (
	first: Installed,
	pattern: PatternValue,
	to: string
): {
	readonly statements: ReadonlyArray<SqlStatement>
	readonly rowSteps: ReadonlyArray<string>
} => {
	const schema = schemaOver(pattern, to, first.bound)
	const declared: Declarations = {
		writes: [],
		renames: [
			{
				from: { kind: "field", relation: parsedName("T"), field: parsedName("u") },
				to: { kind: "field", relation: parsedName("T"), field: parsedName(to) }
			}
		],
		drops: []
	}
	const codes = succeeded(draftCodes(schema, fromSnapshot(first.snapshot), declared))
	const installation = compile(schema, { ...asDrafted, codes: installedCodes(codes) })
	const { plan } = succeeded(
		generate({
			installation,
			timestamp: draftedAt(2),
			previous: fromSnapshot(first.snapshot),
			workload: noWorkload,
			declared,
			name: "renamed"
		})
	)
	return { statements: statementsOf(plan.steps), rowSteps: rowStepsOf(plan.steps) }
}

/** The case's schema over `pattern` and T's text within `bound` compiled, and its snapshot, installed from nothing. */
export interface Installed {
	readonly installation: Installation
	readonly snapshot: DeploySnapshot
	readonly bound: number
}

export const installedOf = (pattern: PatternValue, bound: number): Installed => {
	const installation = compile(schemaOf(pattern, bound), asDrafted)
	const { snapshot } = succeeded(
		generate({
			installation,
			timestamp: draftedAt(1),
			previous: fromEmpty,
			workload: noWorkload,
			declared: noDeclarations,
			name: "installed"
		})
	)
	return { installation, snapshot, bound }
}

/**
 * The draft of the case's schema over `second` from the snapshot `first` installed, as `grizzle generate` drafts a
 * re-spelling: its codes and spellings drafted from that snapshot (draftCodes), so each language the snapshot records is
 * installed by its recorded spelling. What it changes, and whether its installation reads the ARE of `first`'s spelling.
 */
export const respelledOver = (
	first: Installed,
	second: PatternValue,
	firstPattern: PatternValue
): { readonly change: "none" | "schema"; readonly installsFirst: boolean } => {
	const schema = schemaOf(second, first.bound)
	const codes = succeeded(draftCodes(schema, fromSnapshot(first.snapshot), noDeclarations))
	const installation = compile(schema, { ...asDrafted, codes: installedCodes(codes) })
	const { change } = succeeded(
		generate({
			installation,
			timestamp: draftedAt(2),
			previous: fromSnapshot(first.snapshot),
			workload: noWorkload,
			declared: noDeclarations,
			name: "respelled"
		})
	)
	return { change, installsFirst: installsAreOf(installation, firstPattern) }
}

/**
 * What a snapshot identifies its installation by: its theory, every law by its identifier and its check's identity,
 * every relation's record and the schema's fingerprint, but its spellings, how it spells each language; and every
 * object its manifest installs, by its kind and identifier.
 */
export const identityOf = (snapshot: DeploySnapshot) => ({
	theory: Struct.omit(snapshot.theory, ["spellings"]),
	objects: Arr.sort(
		Arr.map(snapshot.manifest.objects, (o) => `${o.kind} ${o.ident}`),
		Str.Order
	)
})

/** Whether some statement the installation installs reads the ARE of `pattern`'s spelling, as an SQL string's text. */
export const installsAreOf = (installation: Installation, pattern: PatternValue): boolean => {
	const are = Str.replaceAll("'", "''")(matchAre(pattern.spelling))
	return Arr.some(installation.statements, (s) => Str.includes(are)(printStatement(s)))
}
