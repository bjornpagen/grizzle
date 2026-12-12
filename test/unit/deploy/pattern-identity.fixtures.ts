import { callOnlyOutsideCall } from "@bjornpagen/grizzle-text/regex/ir"
/** What the property of pattern-identity.test.ts reads: its patterns, their spellings, its schema and its snapshots. */

import { folded, type RegexNode } from "@bjornpagen/grizzle-text/regex/ir"
import { parsePattern } from "@bjornpagen/grizzle-text/regex/parse"
import { nonEmpty } from "@bjornpagen/testing/assert"
import { aimed, array, boolean, element, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str, Struct } from "effect"
import type { Declarations, Rename } from "#compiler/deploy/diff/plan.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { type ExprDesc, guardedExpr } from "#compiler/ir/desc.ts"
import type { PatternValue, Spellings } from "#compiler/ir/pattern.ts"
import { unboundedBytes } from "#compiler/ir/scalar.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { matchAre } from "#compiler/scalar/regex/admit.ts"
import { nameKey, type SqlStatement, storedColumnKey } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { installedCodes } from "#test/support/compile.ts"
import {
	type AuthoredStatementDesc,
	check,
	contained,
	decodedQuery,
	f,
	field,
	key,
	literal,
	mutable,
	on,
	onWhere,
	relation,
	type SchemaDesc,
	unit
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
type Respelling = "a group" | "an empty piece" | "an alternation of itself" | "another language"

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
			case "look":
			case "capture":
			case "backref":
				return callOnlyOutsideCall()
			case "repeat":
				return node.min * of(node.body)
		}
	})
}

/** The most code points one bounded quantifier of T's text admits (print.ts areMaxRepeat, the ARE's own). */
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
interface HeldSpellings {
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
	guard: { kind: "matches", pattern, bytes: unboundedBytes },
	subject: t,
	proved: {
		kind: "compare",
		op: "ge",
		left: {
			kind: "compute",
			fn: "octetLength",
			args: [guardedExpr({ kind: "matches", pattern, bytes: unboundedBytes }, t)]
		},
		right: literal(0)
	},
	otherwise: literal(true)
})

/**
 * What the case's schema names T and the fields its laws read by: T's name, the field T's keyed selection and its
 * containment read, `keyed`, and the field D's k is, `read`; T's fields are id, t and these, one field where they are
 * one name. And how served writes reach T (`writes`): T closed (closedT), or mutable (mutableT).
 */
interface Shape {
	readonly named: string
	readonly keyed: string
	readonly read: string
	readonly writes: Writes
}

/**
 * How served writes reach T, and what the schema states for them: the statements at T's base that open its rows to
 * served updates and deletes, and the relations and laws above the base beside D and its keys.
 */
interface Writes {
	readonly opening: ReadonlyArray<AuthoredStatementDesc>
	readonly above: (shape: Shape) => Pick<SchemaDesc, "relations" | "statements">
}

/** T closed, its rows inserted and never updated or deleted by a served write, and nothing beside D above it. */
const closedT: Writes = { opening: [], above: () => ({ relations: [], statements: [] }) }

/**
 * T mutable, its key's leading id a unit's; beside D, stored over a mutable T and judged by its table's indexes, E, T's
 * rows by id and T's field `read` as k, a copy of T onto its key, which no table stores (analysis/derived/storage.ts
 * copiedRelation), and Kept, E's k at least 0, a rule over a query whose check reads T. No data step's write of T is
 * re-checked over every row (physical/ddl/recheck.ts reads only the rules over a closed relation), so Kept is checked
 * again only where its check's identity moved.
 */
const mutableT: Writes = {
	opening: [unit("Doc", { id: f.integer }), mutable("T")],
	above: (shape) => ({
		relations: [{ kind: "derived", name: "E", level: 1, query: copied(shape) }],
		statements: [
			check("Kept", "E", { kind: "compare", op: "ge", left: field("k"), right: literal(0) })
		]
	})
}

/** The shape every case installs first: T named T, closed, its laws and D's k each reading its field u. */
const installedShape: Shape = { named: "T", keyed: "u", read: "u", writes: closedT }

/** E: the rows of T by id and T's field `read`, as k. */
const copied = ({ named, read }: Shape) =>
	decodedQuery({
		kind: "rules",
		arms: [
			{
				vars: [
					{ id: "id", origin: { relation: named, field: "id" } },
					{ id: "k", origin: { relation: named, field: read } }
				],
				matches: [
					{
						source: { kind: "relation", name: named },
						bindings: { id: { kind: "var", var: "id" }, [read]: { kind: "var", var: "k" } }
					}
				],
				where: [],
				head: { id: { kind: "var", var: "id" }, k: { kind: "var", var: "k" } },
				interiors: [],
				attach: []
			}
		]
	})

/** D: the rows of T whose text matches the pattern, by id, text and T's field `read`, as k. */
const matching = (pattern: PatternValue, { named, read }: Shape) =>
	decodedQuery({
		kind: "rules",
		arms: [
			{
				vars: [
					{ id: "id", origin: { relation: named, field: "id" } },
					{ id: "t", origin: { relation: named, field: "t" } },
					{ id: "k", origin: { relation: named, field: read } }
				],
				matches: [
					{
						source: { kind: "relation", name: named },
						bindings: {
							id: { kind: "var", var: "id" },
							t: { kind: "var", var: "t" },
							[read]: { kind: "var", var: "k" }
						}
					}
				],
				where: [
					{
						kind: "compute",
						fn: "matches",
						args: [{ kind: "var", var: "t" }, literal(pattern)]
					}
				],
				head: {
					id: { kind: "var", var: "id" },
					t: { kind: "var", var: "t" },
					k: { kind: "var", var: "k" }
				},
				interiors: [],
				attach: []
			}
		]
	})

/**
 * The case's schema over one pattern in the shape `shape`: T, its text bounded, and S at its base; a row check of the
 * pattern, a row check of its guard, a key over the rows of T it keeps and a containment from them into S, each reading
 * T's field `keyed`; and above the base D, the rows of T the pattern keeps, a live derived relation over a closed T,
 * with a key over its id, one over its text and one over k, T's field `read`, and what T's writes state beside it
 * (Writes `above`). D's key over id is T's, which nothing judges; over a closed T its keys over t and over k are judged
 * over T's session delta, whose rows are selected by the pattern (physical/ddl/deltas.ts DeltaSelections), so the
 * selection's name reads the pattern by its language, and each key's check reads T, its field `read` among its
 * columns, so a rename of T or of that field renames what the checks read and nothing they ask
 * (deploy/diff/declared.ts restatedLaws).
 */
const schemaOver = (pattern: PatternValue, shape: Shape, bound: number): SchemaDesc => ({
	name: "Judged",
	relations: [
		{ kind: "derived", name: "D", level: 1, query: matching(pattern, shape) },
		...shape.writes.above(shape).relations
	],
	statements: [
		key(on("D", ["id"])),
		key(on("D", ["t"])),
		key(on("D", ["k"])),
		...shape.writes.above(shape).statements
	],
	bases: [
		{
			name: "Spelled",
			relations: [
				relation(
					shape.named,
					{
						id: f.integer,
						t: textWithin(bound),
						[shape.keyed]: f.integer,
						[shape.read]: f.integer
					},
					["id"]
				),
				relation("S", { u: f.integer }, ["u"])
			],
			statements: [
				check("Shaped", shape.named, matches(pattern)),
				check("Guarded", shape.named, guarded(pattern)),
				key(onWhere(shape.named, [shape.keyed], matches(pattern))),
				contained(onWhere(shape.named, [shape.keyed], matches(pattern)), on("S", ["u"])),
				...shape.writes.opening
			],
			bases: []
		}
	]
})

/** The case's schema over `pattern`, T's text within `bound`, in the shape every case installs first. */
const schemaOf = (pattern: PatternValue, bound: number): SchemaDesc =>
	schemaOver(pattern, installedShape, bound)

/** The names a declared rename may give T's field u: the dictionary's admitted names whose conversion no field of T
 * holds. */
const renameTargets = nonEmpty(
	Arr.filter(admittedNames, (n) => !Arr.contains(["id", "t", "u"], n.converted)),
	"an admitted name no field of T converts to"
)

/** The names a declared rename may give T: the dictionary's admitted names whose conversion no relation holds. */
const relationTargets = nonEmpty(
	Arr.filter(admittedNames, (n) => !Arr.contains(["t", "s", "d"], n.converted)),
	"an admitted name no relation converts to"
)

/**
 * A case of a declared rename: a pattern over a family's alphabet, the bound of T's text over it (boundOver), and
 * the name the rename gives.
 */
interface RenameCase {
	readonly pattern: PatternValue
	readonly bound: number
	readonly to: string
}

/** A rename case whose name is one of `targets`. */
const renameCaseOver =
	(targets: Arr.NonEmptyReadonlyArray<{ readonly declared: string }>): Gen<RenameCase> =>
	(source) => {
		const { alphabet } = source.draw(element(families))
		const drawn = source.draw(admittedPatternOver(alphabet))
		return {
			pattern: spelled(drawn),
			bound: boundOver(drawn),
			to: source.draw(element(targets)).declared
		}
	}

/**
 * The cases of a rename of T's field u, aimed at their one situation by themselves: every case declares u's rename, so
 * it renames u.
 */
export const renameCases = aimed(renameCaseOver(renameTargets), {
	renamed: renameCaseOver(renameTargets)
})

/** The cases of a rename of T, aimed at their one situation by themselves: every case declares T's rename. */
export const relationRenameCases = aimed(renameCaseOver(relationTargets), {
	renamed: renameCaseOver(relationTargets)
})

/** What a draft drafts: its statements and the steps it runs over stored rows, and the installation it drafts. */
interface Drafted {
	readonly statements: ReadonlyArray<SqlStatement>
	readonly rowSteps: ReadonlyArray<string>
	readonly installation: Installation
}

/**
 * The draft from the snapshot `first` installed of the case's schema over `pattern` in the shape `shape`, under the
 * declared rename `rename`, as `grizzle generate --rename` drafts it.
 */
const renamedOver = (
	first: Installed,
	pattern: PatternValue,
	shape: Shape,
	rename: Rename
): Drafted => {
	const schema = schemaOver(pattern, shape, first.bound)
	const declared: Declarations = { writes: [], renames: [rename], drops: [] }
	const codes = succeeded(draftCodes(schema, fromSnapshot(first.snapshot), declared))
	const installation = compile(schema, { ...asDrafted, codes: installedCodes(codes) })
	const { plan } = succeeded(
		generate({
			installation,
			ordinal: draftedAt(2),
			previous: fromSnapshot(first.snapshot),
			declared,
			name: "renamed"
		})
	)
	return { statements: statementsOf(plan.steps), rowSteps: rowStepsOf(plan.steps), installation }
}

/** The declared rename of T's field u to `to`. */
const fieldRename = (to: string): Rename => ({
	kind: "field",
	from: { kind: "field", relation: parsedName("T"), field: parsedName("u") },
	to: { kind: "field", relation: parsedName("T"), field: parsedName(to) }
})

/** The draft over `pattern` from `first`'s snapshot with T's field u renamed to `to`, declared, its laws reading `to`. */
export const fieldRenamedOver = (first: Installed, pattern: PatternValue, to: string): Drafted =>
	renamedOver(first, pattern, { named: "T", keyed: to, read: to, writes: closedT }, fieldRename(to))

/** The draft over `pattern` from `first`'s snapshot with T renamed to `to`, declared, its laws reading it. */
export const relationRenamedOver = (first: Installed, pattern: PatternValue, to: string): Drafted =>
	renamedOver(
		first,
		pattern,
		{ named: to, keyed: "u", read: "u", writes: closedT },
		{
			kind: "relation",
			from: { kind: "relation", relation: parsedName("T") },
			to: { kind: "relation", relation: parsedName(to) }
		}
	)

/**
 * The draft over `pattern`, T's text within `bound`, from the snapshot of its schema installed with T mutable
 * (mutableT), with T's field u renamed to `to`, declared, and a field u new to T, whose name the rename took: T's keyed
 * selection and containment read `to`, the field they read, and D's k reads the new u, a field the first
 * installation's checks never read.
 */
export const nameTakenOver = (pattern: PatternValue, bound: number, to: string): Drafted =>
	renamedOver(
		installedOver(schemaOver(pattern, { ...installedShape, writes: mutableT }, bound), bound),
		pattern,
		{ named: "T", keyed: to, read: "u", writes: mutableT },
		fieldRename(to)
	)

/**
 * Each check of `installation` whose violation query reads T's field `field`, as a draft's step over stored rows names
 * it (renames.fixtures.ts rowStepsOf), by the stored columns it reads (deploy/snapshot/violation.ts MigrationCheck
 * `reads`).
 */
export const checksReading = (installation: Installation, field: string): ReadonlyArray<string> => {
	const column = storedColumnKey(
		nameKey(installation.names.relation("T")),
		installation.names.column("T", field)
	)
	const checks = lawChecks(installation)
	return Arr.flatMap([...checks.migrations, ...checks.rules], (c) =>
		c.reads.has(column) ? [`the violation query of ${c.law}`] : []
	)
}

/** The case's schema over `pattern` and T's text within `bound` compiled, and its snapshot, installed from nothing. */
interface Installed {
	readonly installation: Installation
	readonly snapshot: DeploySnapshot
	readonly bound: number
}

export const installedOf = (pattern: PatternValue, bound: number): Installed =>
	installedOver(schemaOf(pattern, bound), bound)

/** The schema `schema`, T's text within `bound`, compiled, and its snapshot, installed from nothing. */
const installedOver = (schema: SchemaDesc, bound: number): Installed => {
	const installation = compile(schema, asDrafted)
	const { snapshot } = succeeded(
		generate({
			installation,
			ordinal: draftedAt(1),
			previous: fromEmpty,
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
			ordinal: draftedAt(2),
			previous: fromSnapshot(first.snapshot),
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
