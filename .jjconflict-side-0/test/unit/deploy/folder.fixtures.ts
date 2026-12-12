/** What the properties of folder.test.ts read: its spaces, models and helpers. */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import {
	aimed,
	array,
	boolean,
	codePoint,
	constant,
	element,
	finite,
	type Gen,
	int,
	map,
	shuffled,
	type Size,
	steeredAt,
	string,
	subarray,
	weighted,
	type Weighted
} from "@bjornpagen/testing/gen"
import { matching } from "@bjornpagen/testing/pattern"
import { regex } from "arkregex"
import { Array as Arr, Number as Num, Option, Record as Rec, String as Str } from "effect"
import type { Json } from "#compiler/core/canonical.ts"
import type { Named } from "#compiler/core/errors.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import { admittedIdentifier } from "#compiler/core/identity.ts"
import { type LawId, SchemaFingerprint } from "#compiler/core/ids.ts"
import { jsonText, trusted, trustedJson } from "#compiler/core/trusted.ts"
import type { Declarations, Rename } from "#compiler/deploy/diff/plan.ts"
import { fileNameMaxBytes } from "#compiler/deploy/ledger/layout.ts"
import {
	type DraftedFile,
	type DraftedStep,
	type FolderLaws,
	metaFileName,
	type MigrationMeta,
	provedRecord,
	type RecordedFiles
} from "#compiler/deploy/render/folder.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { closed, mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { placeholderToken } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { Id } from "#test/support/ids.ts"
import { parsedName } from "#test/support/kernel/naming.ts"

const words = regex("^[a-z0-9]+(?:[_-][a-z0-9]+)*$")

export const isWordsOracle = (text: string): boolean => words.test(text)

/** A canonical numeral of a positive integer: no leading zero, of one to five digits or of past a double's exact range. */
const canonicalGen: Gen<string> = weighted([
	[4, matching(regex("^[1-9][0-9]{0,4}$"))],
	[1, matching(regex("^[1-9][0-9]{15,40}$"))]
])

/**
 * An ordinal's numeral, or a near miss: a canonical numeral (canonicalGen), one written with leading zeros, zero, none,
 * or one character in it that is no ASCII digit.
 */
const ordinalTextGen: Gen<string> = weighted([
	[6, canonicalGen],
	[2, (source) => `${source.draw(matching(regex("^0{1,3}$")))}${source.draw(canonicalGen)}`],
	[1, element(["0", "00", ""])],
	[
		2,
		(source) => {
			const digits = source.draw(canonicalGen)
			const at = source.draw(int(0, digits.length - 1))
			const ch = source.draw(element(["a", "-", " ", "٣", "+", "."]))
			return `${Str.slice(0, at)(digits)}${ch}${Str.slice(at + 1)(digits)}`
		}
	]
])

/** The longest folder name, the bound a name is drawn around: one file name's bytes. */
export const nameBound = fileNameMaxBytes

/** Lowercase words: one to four, each of one to six ASCII letters and digits, joined by `_` or `-`. */
const plainWordsGen: Gen<string> = matching(regex("^[a-z0-9]{1,6}(?:[_-][a-z0-9]{1,6}){0,3}$"))

/** Lowercase words, or a near miss: empty, a separator first, last or doubled, an uppercase letter, a space, a dot, a
 * letter outside ASCII; and names of a folder name's whole bound, which an ordinal before them takes past it. */
const wordsGen: Gen<string> = weighted([
	[4, plainWordsGen],
	[
		3,
		(source) => {
			const w = source.draw(matching(regex("^[a-z0-9]{1,6}(?:[_-][a-z0-9]{1,6}){0,2}$")))
			const odd = source.draw(element(["", "_", "-", "__", "_-", "A", " ", ".", "é", "Z9"]))
			const where = source.draw(element(["start", "end", "middle"]))
			return where === "start" ? `${odd}${w}` : where === "end" ? `${w}${odd}` : `${w}${odd}${w}`
		}
	],
	[1, string(codePoint(0x61, 0x7a), { min: nameBound - 8, max: nameBound })]
])

/** The separator after a folder name's ordinal: its own `_`, or a near miss. */
const folderSeparatorGen: Gen<string> = weighted([
	[3, constant("_")],
	[1, constant("-")],
	[1, constant("")],
	[1, constant(" ")],
	[1, constant("x")]
])

const folderNameGen: Gen<string> = (source) =>
	`${source.draw(ordinalTextGen)}${source.draw(folderSeparatorGen)}${source.draw(wordsGen)}`

/** A name of `bytes` letters. */
const lettersGen = (bytes: number): Gen<string> =>
	string(codePoint(0x61, 0x7a), { min: bytes, max: bytes })

/**
 * The folder names the grammar's property draws: folderNameGen, aimed at each situation: a folder's name; no folder's;
 * a canonical ordinal and words that fill the bound exactly, and a byte past it, which the words grammar admits and the
 * bound refuses; and an ordinal written with a leading zero before plain words.
 */
export const folderNameSpace = steeredAt(folderNameGen, {
	"a folder name": (source) => `${source.draw(canonicalGen)}_${source.draw(plainWordsGen)}`,
	"no folder name": (source) => `${source.draw(ordinalTextGen)}-${source.draw(plainWordsGen)}`,
	"a name at the bound": (source) => {
		const ordinal = source.draw(canonicalGen)
		return `${ordinal}_${source.draw(lettersGen(nameBound - ordinal.length - 1))}`
	},
	"a name past the bound": (source) => {
		const ordinal = source.draw(canonicalGen)
		return `${ordinal}_${source.draw(lettersGen(nameBound - ordinal.length))}`
	},
	"an ordinal with a leading zero": (source) =>
		`0${source.draw(canonicalGen)}_${source.draw(plainWordsGen)}`
})

/** The situations of a drawn folder name, each reached by its aim in folderNameSpace on every draw. */
export const folderNameSituations = [
	"a folder name",
	"no folder name",
	"a name at the bound",
	"a name past the bound",
	"an ordinal with a leading zero"
] as const

/**
 * A chain's ordinals and a name, drawn: a chain of zero to forty folders whose first ordinal is a canonical numeral
 * (canonicalGen), each next one more, so a chain crosses a power of ten (9 to 10, 99 to 100) and passes a double's exact
 * range; and a migration name, words or a near miss (wordsGen).
 */
interface OrdinalCase {
	readonly first: bigint
	readonly length: number
	readonly name: string
}

const ordinalCaseGen: Gen<OrdinalCase> = (source) => ({
	first: BigInt(
		source.draw(
			weighted([
				[3, constant("1")],
				[2, element(["8", "9", "98", "99", "9007199254740990"])],
				[2, canonicalGen]
			])
		)
	),
	length: source.draw(int(0, 40)),
	name: source.draw(wordsGen)
})

/** What a chain drawn with a name reaches. */
export type OrdinalFeature =
	| "a chain of none"
	| "a chain across a power of ten"
	| "a name admitted"
	| "a name refused"
	| "a folder name past the bound refused"

/** The chains drawn with names, aimed at each situation (OrdinalFeature). */
export const ordinalSpace = aimed(ordinalCaseGen, {
	"a chain of none": (source) => ({ first: 1n, length: 0, name: source.draw(plainWordsGen) }),
	"a chain across a power of ten": (source) => ({
		first: BigInt(source.draw(element(["8", "9", "98", "99", "999999999999999999998"]))),
		length: source.draw(int(3, 40)),
		name: source.draw(plainWordsGen)
	}),
	"a name admitted": (source) => ({
		first: 1n,
		length: source.draw(int(1, 12)),
		name: source.draw(plainWordsGen)
	}),
	"a name refused": (source) => ({
		first: 1n,
		length: source.draw(int(1, 12)),
		name: `${source.draw(plainWordsGen)} ${source.draw(plainWordsGen)}`
	}),
	"a folder name past the bound refused": (source) => ({
		first: 1n,
		length: source.draw(int(1, 12)),
		name: source.draw(lettersGen(nameBound - 1))
	})
})

/** The phases a drafted file is named after. */
const draftedPhases = ["structure", "setup", "backfill_rows"] as const

/**
 * Ordinals past the ledger's integer column, each a near miss of its greatest, 2147483647: one more, with leading zeros
 * besides; past an exact double, two apart that a double reads alike; and past a double's range, which reads as Infinity.
 */
export const pastOrdinals = [
	"2147483648",
	"0002147483648",
	"9007199254740993",
	"9007199254740992",
	Str.repeat(400)("1")
] as const

/** A drafted file's name, or a near miss: a one-digit, zero, signed, hexadecimal or non-ASCII ordinal, another
 * separator, a phase that is no words, another extension. */
const fileNameGen: Gen<string> = (source) => {
	const ordinal = source.draw(
		weighted([
			[4, matching(regex("^[0-9]{2,3}$"))],
			[2, element(["1", "9", "00", "000", "+12", "0x1", "1e2", " 12", "١٢"])],
			[1, element(pastOrdinals)]
		])
	)
	const separator = source.draw(
		weighted([
			[3, constant("-")],
			[1, constant("_")],
			[1, constant("")]
		])
	)
	const phase = source.draw(
		weighted([
			[3, element(draftedPhases)],
			[1, wordsGen]
		])
	)
	const extension = source.draw(
		weighted([
			[3, constant(".sql")],
			[1, constant(".SQL")],
			[1, constant(".sql.bak")],
			[1, constant("")]
		])
	)
	return `${ordinal}${separator}${phase}${extension}`
}

/** One name a folder holds: a drafted file's, a near miss, or meta.json. */
const folderEntryGen: Gen<string> = weighted([
	[6, fileNameGen],
	[1, constant(metaFileName)]
])

/**
 * A folder holding one ordinal twice: two drafted files of one positive ordinal under phases apart, the second's ordinal
 * spelled as the first's or with one more leading zero, among other drawn names. Each twin is a file's name by the
 * grammar alone, so only the repeated ordinal refuses a folder whose other names are files' too, which independently
 * drawn names hardly ever give.
 */
const ordinalTwiceGen: Gen<ReadonlyArray<string>> = (source) => {
	const ordinal = Str.padStart(2, "0")(String(source.draw(int(1, 99))))
	const first = source.draw(int(0, draftedPhases.length - 1))
	const second = (first + source.draw(int(1, draftedPhases.length - 1))) % draftedPhases.length
	const twins = [
		`${ordinal}-${defined(draftedPhases[first], "a drafted phase")}.sql`,
		`${source.draw(element([ordinal, `0${ordinal}`]))}-${defined(draftedPhases[second], "a drafted phase")}.sql`
	]
	const others = source.draw(array(folderEntryGen, { min: 0, max: 3 }))
	const at = source.draw(int(0, others.length))
	return [...others.slice(0, at), ...twins, ...others.slice(at)]
}

export const fileOrdinalOracle = (name: string): number | undefined => {
	const match = regex("^([0-9]{2,})-(.+)\\.sql$").exec(name)
	if (match === null) {
		return undefined
	}
	const [, digits = "", phase = ""] = match
	if (!isWordsOracle(phase)) {
		return undefined
	}
	const n = BigInt(digits)
	return n > 0n && n <= 2147483647n ? Number(n) : undefined
}

/** The refined payloads a closed relation's rows draw. */
const slugs = ["free", "pro-plan", "team", "x1"] as const

type Slug = (typeof slugs)[number]

/** Tier's handles, in their codes' order: a history appends, never reorders. */
const tierHandles = ["Free", "Pro", "Team"] as const

/** The labels of Tier's handles before and after a migration: a payload changed, a handle appended, or both. */
interface Labels {
	readonly before: ReadonlyArray<Slug>
	readonly after: ReadonlyArray<Slug>
}

export type LabelFeature = "a refined payload changed alone" | "a handle appended" | "both at once"

const labelsGen: Gen<Labels> = (source) => {
	const before = [source.draw(element(slugs)), source.draw(element(slugs))]
	const relabeled = Arr.map(before, (label) =>
		source.draw(boolean) ? source.draw(element(slugs)) : label
	)
	const grown = source.draw(boolean)
	const after = grown ? [...relabeled, source.draw(element(slugs))] : relabeled
	const same = !grown && Arr.every(Arr.zip(before, after), ([a, b]) => a === b)
	return {
		before,
		after: same ? [...after, source.draw(element(slugs))] : after
	}
}

/** Two labels and one of them, drawn: the labels before, and the place of a label the migration changes. */
const relabeledGen: Gen<readonly [ReadonlyArray<Slug>, ReadonlyArray<Slug>]> = (source) => {
	const before = [source.draw(element(slugs)), source.draw(element(slugs))]
	const at = source.draw(int(0, 1))
	const was = defined(before[at], "the label it changes")
	const to = source.draw(
		element(
			nonEmpty(
				Arr.filter(slugs, (slug) => slug !== was),
				"another slug"
			)
		)
	)
	return [before, Arr.map(before, (label, i) => (i === at ? to : label))] as const
}

/**
 * labelsGen aimed at each situation: one label changed to another slug and none appended; the labels kept and one
 * appended; one changed and one appended.
 */
export const labelsSpace = aimed(labelsGen, {
	"a refined payload changed alone": map(relabeledGen, ([before, after]): Labels => ({
		before,
		after
	})),
	"a handle appended": (source): Labels => {
		const before = [source.draw(element(slugs)), source.draw(element(slugs))]
		return { before, after: [...before, source.draw(element(slugs))] }
	},
	"both at once": (source): Labels => {
		const [before, after] = source.draw(relabeledGen)
		return { before, after: [...after, source.draw(element(slugs))] }
	}
})

/** A schema of Tier and TierLabel, a closed relation whose refined payload a slug is, each handle's label `labels`. */
export const labelSchema = (labels: ReadonlyArray<Slug>) => {
	const Slug = str.regex("^[a-z][a-z0-9-]*$")
	const handles = nonEmpty(Arr.take(tierHandles, labels.length), "Tier's handles")
	const Tier = closed.ordered("Tier", handles)
	const TierLabel = closed.relation(
		"TierLabel",
		{ tier: closedId(Tier), label: Slug },
		["tier"],
		Arr.map(handles, (tier, i) => ({ tier, label: defined(labels[i], "a handle's label") }))
	)
	return schema("Labels", [Tier, TierLabel], [])
}

/** What a meta.json value is short of.
 * A key of meta.json, of either kind of folder. */
type MetaKey =
	| "schemaName"
	| "schema"
	| "source"
	| "target"
	| "snapshot"
	| "laws"
	| "kind"
	| "declared"
	| "files"

/** A drafted record short of its proof: a statement whose presence decides something, a loss's or a confirmed one,
 * written as another drafted statement, which a review could not tell apart from it and generate refuses; or one
 * holding a placeholder, which no diff drafts and generate takes for its own defect. */
type RecordMiss =
	| "a loss written as another statement"
	| "a confirmed statement written twice"
	| "a decision holding a placeholder"

type Fault =
	| { readonly kind: "none" }
	| { readonly kind: "not an object"; readonly value: unknown }
	| { readonly kind: "field"; readonly key: MetaKey; readonly value: unknown }
	| { readonly kind: "removed"; readonly key: MetaKey }

const fingerprintGen = matching(regex("^[0-9a-f]{64}$"))

const fileNames = ["01-setup.sql", "05-publish.sql"] as const

/** The renames and drops a draft declares, from small pools of each kind (`--rename`, `--drop`). */
const declaredGen: Gen<Declarations> = (source) => ({
	writes: [],
	renames: source.draw(
		subarray<Rename>([
			{
				kind: "relation",
				from: { kind: "relation", relation: parsedName("Old") },
				to: { kind: "relation", relation: parsedName("New") }
			},
			{
				kind: "field",
				from: { kind: "field", relation: parsedName("Kept"), field: parsedName("a") },
				to: { kind: "field", relation: parsedName("Kept"), field: parsedName("b") }
			},
			{
				kind: "handle",
				from: { kind: "handle", roster: parsedName("Kind"), handle: "Low" },
				to: { kind: "handle", roster: parsedName("Kind"), handle: "Lesser" }
			}
		])
	),
	drops: source.draw(
		subarray<Named>([
			{ kind: "relation", relation: parsedName("Gone") },
			{ kind: "field", relation: parsedName("Kept"), field: parsedName("c") },
			{ kind: "handle", roster: parsedName("Kind"), handle: "High" }
		])
	)
})

/** The loss a schema's first migration states when its directory holds an abandoned schema: their rows. */
const abandonedLoss = (statement: string): DraftedStep => ({
	kind: "loss",
	loses: {
		schema: `"repro"`,
		abandoned: [{ schema: `"repro_old"`, directory: "repro_old" }]
	},
	statement
})

/** A draft's files as generate drafts them, every statement by its text: statements spelt each apart from every other,
 * one holding a placeholder, a confirmed group of two, and in Setup the loss of an abandoned schema's rows where the
 * draft starts its schema beside one; the first file's transaction under no advice, the second's under advice of its
 * data steps' plans. */
const draftedOf = (lossDrawn: boolean): ReadonlyArray<DraftedFile> => {
	let n = 0
	const fresh = (verb: string): string => {
		n++
		return `ALTER TABLE "repro"."t${n}" ${verb}`
	}
	return [
		{
			name: fileNames[0],
			steps: [
				...(lossDrawn ? [abandonedLoss(`CREATE SCHEMA "repro${n}"`)] : []),
				{ kind: "statement", statement: fresh("ADD COLUMN") },
				{ kind: "statement", statement: fresh(`ALTER COLUMN "a" SET DEFAULT ${placeholderToken}`) }
			],
			locks: 1,
			advice: ""
		},
		{
			name: fileNames[1],
			steps: [
				{ kind: "statement", statement: fresh("OWNER") },
				{ kind: "confirm", statements: [fresh("RENAME ASIDE"), fresh("RENAME ASIDE")] }
			],
			locks: 1,
			advice: "SEQ_SCAN(r1)"
		}
	]
}

/** A draft's files as generate records them (provedRecord). */
const recordOf = (lossDrawn: boolean): RecordedFiles =>
	succeeded(provedRecord(draftedOf(lossDrawn)), "a drafted record proved").files

/** An installed identifier's spelling: a PostgreSQL schema's, an owner's, a constraint's or a law's. */
const identGen: Gen<string> = matching(regex("^[a-z][a-z0-9_]{0,8}$"))

/** One kind of owner's constraint names, by owner, to the laws each serves, one or two. */
const ownedLawsGen: Gen<
	Readonly<Record<string, Readonly<Record<string, Arr.NonEmptyReadonlyArray<LawId>>>>>
> = (source) =>
	Rec.fromEntries(
		source.draw(
			array(
				(owner) =>
					[
						owner.draw(identGen),
						Rec.fromEntries(
							owner.draw(
								array(
									(named) =>
										[
											named.draw(identGen),
											[
												admittedIdentifier<"law">(named.draw(identGen)),
												...named.draw(
													array((law) => admittedIdentifier<"law">(law.draw(identGen)), {
														min: 0,
														max: 1
													})
												)
											] as const
										] as const,
									{ min: 0, max: 3 }
								)
							)
						)
					] as const,
				{ min: 0, max: 3 }
			)
		)
	)

/** A folder's laws: its levels' schemas and its constraint-to-law map. */
const lawsGen: Gen<FolderLaws> = (source) => ({
	schemas: source.draw(array(identGen, { min: 1, max: 3 })),
	constraintToLaw: { tables: source.draw(ownedLawsGen), domains: source.draw(ownedLawsGen) }
})

/** A custom migration starts from and reaches one snapshot, and it drafts nothing, so it records no files. */
const metaGen: Gen<MigrationMeta> = (source) => source.draw(metaOf(boolean, declaredGen, boolean))

/** A meta whose kind is custom where `custom` draws true, its declarations `declared`'s, its record a loss's where `loss`
 * draws true. */
const metaOf =
	(custom: Gen<boolean>, declared: Gen<Declarations>, loss: Gen<boolean>): Gen<MigrationMeta> =>
	(source) => {
		const fields = {
			schemaName: source.draw(matching(regex("^[A-Z][A-Za-z0-9]{0,8}$"))),
			schema: source.draw(identGen)
		}
		const from = SchemaFingerprint(source.draw(fingerprintGen))
		const laws = source.draw(lawsGen)
		const target = SchemaFingerprint(source.draw(fingerprintGen))
		const isCustom = source.draw(custom)
		const declarations = source.draw(declared)
		const files = recordOf(source.draw(loss))
		return isCustom
			? { kind: "custom", ...fields, snapshot: from, laws }
			: { kind: "drafted", ...fields, source: from, target, laws, declared: declarations, files }
	}

/** A meta and a fault of it, or none (faultGen). */
const metaCaseGen: Gen<readonly [MigrationMeta, Fault]> = (source) => {
	const meta = source.draw(metaGen)
	return [meta, source.draw(faultGen(meta))] as const
}

/** Declarations as declaredGen draws them, its first rename added where it draws none of either kind. */
const someDeclared: Gen<Declarations> = map(declaredGen, (d) =>
	d.renames.length + d.drops.length > 0
		? d
		: {
				...d,
				renames: [
					{
						kind: "relation",
						from: { kind: "relation", relation: parsedName("Old") },
						to: { kind: "relation", relation: parsedName("New") }
					}
				]
			}
)

/** No fault: the meta.json as written. */
const noFault: Fault = { kind: "none" }

/** metaCaseGen aimed at each situation: a drafted meta, unfaulted, whose record holds a loss, or which declares. */
export const metaSpace = aimed(metaCaseGen, {
	"a drafted meta with a loss, read": map(
		metaOf(constant(false), declaredGen, constant(true)),
		(meta) => [meta, noFault] as const
	),
	"declarations, read": map(
		metaOf(constant(false), someDeclared, boolean),
		(meta) => [meta, noFault] as const
	)
})

/** The values a field must not hold, by field: a custom migration's meta holds no declarations or files at all. */
const wrong: Arr.NonEmptyReadonlyArray<{
	readonly key: MetaKey
	readonly values: Arr.NonEmptyReadonlyArray<unknown>
}> = [
	{ key: "schemaName", values: ["", 7, null, ["Work"]] },
	{ key: "schema", values: ["", false, {}] },
	{ key: "source", values: ["", 1, null] },
	{ key: "target", values: ["", [], null] },
	{ key: "snapshot", values: ["", 2, null] },
	{ key: "laws", values: [null, {}, [], "laws"] },
	{ key: "kind", values: ["Drafted", "", true, 0, null] },
	{
		key: "declared",
		values: [
			null,
			{},
			{ renames: [], drops: [{ kind: "type", type: "x" }] },
			{ renames: [{}], drops: [] }
		]
	},
	{ key: "files", values: [null, {}, [{ name: "", steps: [] }], [{ name: "01-setup.sql" }]] }
]

/** A drafted record's near miss, made from a valid one: the first decision's statement drafted again as a plain
 * statement (writtenAgain), or every confirmed group's first statement holding a placeholder (decidedPlaceholder); none
 * where the record holds no such decision. */
const missed = (
	files: ReadonlyArray<DraftedFile>,
	miss: RecordMiss
): ReadonlyArray<DraftedFile> | undefined => {
	switch (miss) {
		case "a loss written as another statement":
			return writtenAgain(files, (step) => (step.kind === "loss" ? [step.statement] : []))
		case "a confirmed statement written twice":
			return writtenAgain(files, (step) => (step.kind === "confirm" ? [step.statements[0]] : []))
		case "a decision holding a placeholder":
			return decidedPlaceholder(files)
	}
}

/** `files` with the first statement `decided` reads of their steps drafted again as a plain statement, last in the
 * first file; none where no step holds one. */
const writtenAgain = (
	files: ReadonlyArray<DraftedFile>,
	decided: (step: DraftedStep) => ReadonlyArray<string>
): ReadonlyArray<DraftedFile> | undefined => {
	const [statement] = Arr.flatMap(files, (f) => Arr.flatMap(f.steps, decided))
	const [top, ...rest] = files
	return statement === undefined || top === undefined
		? undefined
		: [{ ...top, steps: [...top.steps, { kind: "statement", statement }] }, ...rest]
}

/** A confirmed statement holding a placeholder, `placeholderDecision`, and a plain one, `filledAlike`: neither written as
 * the other, a value against a placeholder each way round, yet one written statement, `UPDATE "repro"."t" SET "a" = 2,
 * "b" = 1`, fills both, so a review could not tell the decision apart. No diff drafts it: every decision it drafts holds
 * no placeholder. */
const placeholderDecision = `UPDATE "repro"."t" SET "a" = ${placeholderToken}, "b" = 1`
const filledAlike = `UPDATE "repro"."t" SET "a" = 2, "b" = ${placeholderToken}`

/** `files` with every confirmed group's first statement holding a placeholder (placeholderDecision), and a plain
 * statement filled alike (filledAlike) last in the first file; none where no group is confirmed. */
const decidedPlaceholder = (
	files: ReadonlyArray<DraftedFile>
): ReadonlyArray<DraftedFile> | undefined => {
	const [top, ...rest] = files
	if (
		top === undefined ||
		!Arr.some(files, (f) => Arr.some(f.steps, (s) => s.kind === "confirm"))
	) {
		return undefined
	}
	const first: DraftedFile = {
		...top,
		steps: [...top.steps, { kind: "statement", statement: filledAlike }]
	}
	return Arr.map([first, ...rest], (f) => ({
		...f,
		steps: Arr.map(f.steps, (s): DraftedStep =>
			s.kind === "confirm"
				? { kind: "confirm", statements: [placeholderDecision, ...Arr.drop(s.statements, 1)] }
				: s
		)
	}))
}

const recordMisses: Arr.NonEmptyReadonlyArray<RecordMiss> = [
	"a loss written as another statement",
	"a confirmed statement written twice",
	"a decision holding a placeholder"
]

/** The faults of a meta: a field holding a wrong value, or one of its keys removed. */
const faultGen = (meta: MigrationMeta): Gen<Fault> => {
	const removable = Arr.filter(wrong, (w) => w.key in meta)
	const arms: Arr.NonEmptyReadonlyArray<Weighted<Fault>> = [
		[3, constant({ kind: "none" })],
		[
			1,
			map(element<unknown>([[], null, 3, "meta"]), (value): Fault => ({
				kind: "not an object",
				value
			}))
		],
		[
			4,
			(source): Fault => {
				const w = source.draw(element(wrong))
				return { kind: "field", key: w.key, value: source.draw(element(w.values)) }
			}
		],
		[
			2,
			Arr.isReadonlyArrayNonEmpty(removable)
				? map(element(removable), (w): Fault => ({ kind: "removed", key: w.key }))
				: constant({ kind: "none" })
		]
	]
	return weighted(arms)
}

/**
 * A meta.json edited by hand: the faulted value in place of the meta, under this grizzle's format and the seal grizzle
 * wrote for the original, as its meta.json `written` records it, null among its faults.
 */
export const handEdited = (written: string, value: unknown): string =>
	jsonText(
		trusted<Json>({
			[formatKey]: formatOf.meta,
			meta: value,
			seal: trustedJson<{ readonly seal: string }>(written).seal
		})
	)

export const faultedMeta = (meta: MigrationMeta, fault: Fault): unknown => {
	const fields: Readonly<Record<string, unknown>> = { ...meta }
	switch (fault.kind) {
		case "none":
			return meta
		case "not an object":
			return fault.value
		case "field":
			return { ...meta, [fault.key]: fault.value }
		case "removed":
			return Rec.fromEntries(Arr.filter(Rec.toEntries(fields), ([k]) => k !== fault.key))
	}
}

export type MetaFeature = "a drafted meta with a loss, read" | "declarations, read"

const namesGen = weighted<ReadonlyArray<string>>([
	[4, array(folderEntryGen, { min: 0, max: 5 })],
	[1, ordinalTwiceGen]
])

/** What a folder's names reach: no file, files in order, a name the grammar refuses, an ordinal held twice. */
export type NamesFeature =
	| "no file"
	| "files in order"
	| "a file's name refused"
	| "an ordinal twice refused"
	| "an ordinal past the ledger's integer refused"

/** Drafted files of distinct positive ordinals of `ordinals`, each under a drafted phase, in a drawn order. */
const filesOfGen =
	(ordinals: Gen<ReadonlyArray<number>>): Gen<ReadonlyArray<string>> =>
	(source) =>
		Arr.map(
			source.draw(ordinals),
			(ordinal) =>
				`${Str.padStart(2, "0")(String(ordinal))}-${source.draw(element(draftedPhases))}.sql`
		)

/** Distinct ordinals of 1 to 99, in a drawn order. */
const ordinalsGen = (size: Size): Gen<ReadonlyArray<number>> =>
	shuffled(Arr.makeBy(99, Num.increment), size)

/** Names beside meta.json or not, at a drawn place among them. */
const besideMeta =
	(names: Gen<ReadonlyArray<string>>): Gen<ReadonlyArray<string>> =>
	(source) => {
		const drawn = source.draw(names)
		const at = source.draw(int(0, drawn.length))
		return source.draw(boolean) ? [...drawn.slice(0, at), metaFileName, ...drawn.slice(at)] : drawn
	}

/**
 * namesGen aimed at each situation: meta.json or nothing; drafted files of distinct ordinals; those beside a one-digit
 * ordinal's, which the grammar refuses; and those beside two files of one ordinal none of them holds, under phases apart.
 */
export const namesSpace = aimed(namesGen, {
	"no file": map(boolean, (meta): ReadonlyArray<string> => (meta ? [metaFileName] : [])),
	"files in order": besideMeta(filesOfGen(ordinalsGen({ min: 1, max: 5 }))),
	"a file's name refused": besideMeta((source) => {
		const files = source.draw(filesOfGen(ordinalsGen({ min: 0, max: 4 })))
		const at = source.draw(int(0, files.length))
		const refused = `${source.draw(int(1, 9))}-${source.draw(element(draftedPhases))}.sql`
		return [...files.slice(0, at), refused, ...files.slice(at)]
	}),
	"an ordinal past the ledger's integer refused": besideMeta((source) => {
		const files = source.draw(filesOfGen(ordinalsGen({ min: 0, max: 4 })))
		const at = source.draw(int(0, files.length))
		const past = `${source.draw(element(pastOrdinals))}-${source.draw(element(draftedPhases))}.sql`
		return [...files.slice(0, at), past, ...files.slice(at)]
	}),
	"an ordinal twice refused": besideMeta((source) => {
		const [twice, ...others] = source.draw(ordinalsGen({ min: 1, max: 4 }))
		const ordinal = Str.padStart(2, "0")(String(defined(twice, "the ordinal held twice")))
		const first = source.draw(int(0, draftedPhases.length - 1))
		const second = (first + source.draw(int(1, draftedPhases.length - 1))) % draftedPhases.length
		const twins = [
			`${ordinal}-${defined(draftedPhases[first], "a drafted phase")}.sql`,
			`${source.draw(element([ordinal, `0${ordinal}`]))}-${defined(draftedPhases[second], "a drafted phase")}.sql`
		]
		const files = source.draw(filesOfGen(constant(others)))
		const at = source.draw(int(0, files.length))
		return [...files.slice(0, at), ...twins, ...files.slice(at)]
	})
})

/** A draft's files, a near miss of its proof planted or none (missed): what generate's proof of a record reads. */
interface ProofCase {
	readonly files: ReadonlyArray<DraftedFile>
	readonly miss: Option.Option<RecordMiss>
}

/** A draft's files, with a loss or none, a near miss planted where the draft holds the decision it needs. */
const proofCaseGen: Gen<ProofCase> = (source) => {
	const drafted = draftedOf(source.draw(boolean))
	const planted = source.draw(boolean)
		? Option.some(source.draw(element(recordMisses)))
		: Option.none<RecordMiss>()
	return Option.match(planted, {
		onNone: (): ProofCase => ({ files: drafted, miss: Option.none() }),
		onSome: (miss): ProofCase => {
			const files = missed(drafted, miss)
			return files === undefined
				? { files: drafted, miss: Option.none() }
				: { files, miss: Option.some(miss) }
		}
	})
}

/** What a draft's record comes to as generate proves it (provedRecord). */
export type ProofFeature =
	| RecordMiss
	| "a record proved, each statement by its digest"
	| "a placeholder kept by its text"
	| "a confirmed group left out"

/** The situations of a draft's proof, each reached by a case of proofSpace. */
export const proofSituations: Arr.NonEmptyReadonlyArray<ProofFeature> = [
	...recordMisses,
	"a record proved, each statement by its digest",
	"a placeholder kept by its text",
	"a confirmed group left out"
]

/** Every draft's files proofCaseGen draws, a near miss of each kind planted or none. */
export const proofSpace = finite(proofCaseGen)

/** A drafted meta of a record: its other fields fixed, as no reader of its record reads them. */
export const draftedMetaOf = (files: RecordedFiles): MigrationMeta => ({
	kind: "drafted",
	schemaName: "Repro",
	schema: "repro",
	source: SchemaFingerprint(Str.repeat(64)("0")),
	target: SchemaFingerprint(Str.repeat(64)("1")),
	laws: { schemas: ["repro"], constraintToLaw: { tables: {}, domains: {} } },
	declared: { writes: [], renames: [], drops: [] },
	files
})

/** A drafted file as a reviewer writes it who decides against every confirmed group of it: every statement in its
 * place, a loss's written in, each confirmed group left out whole (writtenText). */
export const confirmedLeftOut = (file: DraftedFile): string =>
	writtenText({ ...file, steps: Arr.filter(file.steps, (s) => s.kind !== "confirm") })

/** A drafted file as a reviewer writes it: every statement in its place, a loss's written in, a confirmed group kept, a
 * placeholder filled by `1`, each ended by a semicolon. */
export const writtenText = (file: DraftedFile): string =>
	Arr.join(
		Arr.flatMap(file.steps, (s): ReadonlyArray<string> => {
			switch (s.kind) {
				case "statement":
					return [Str.replaceAll(placeholderToken, "1")(s.statement)]
				case "loss":
					return [s.statement]
				case "confirm":
					return s.statements
			}
		}),
		";\n"
	)

/**
 * Where a draft adds a field: to a relation of the schema's root level, or of the level over it, whose PostgreSQL schema
 * is its own (snapshot/types.ts levelSchemaOf).
 */
export type LevelFeature = "the root's relation" | "the upper level's relation"

/** A field added to a relation of a level, the field's name drawn from a few. */
interface LevelField {
	readonly at: LevelFeature
	readonly field: "body" | "count" | "rank"
}

export const levelFieldGen: Gen<LevelField> = (source) => ({
	at: source.draw(element<LevelFeature>(["the root's relation", "the upper level's relation"])),
	field: source.draw(element(["body", "count", "rank"] as const))
})

/**
 * A schema of two levels, NamingRoot holding Note and NamingUpper over it holding Memo, each mutable in a unit of its own
 * (so no guard function of its changes with it), the relation `at` names holding
 * the field `field` beside its id where `added`.
 */
export const levelSchema = (f: LevelField, added: boolean) => {
	const noteField = f.at === "the root's relation" && added
	const memoField = f.at === "the upper level's relation" && added
	const note = relation(
		"Note",
		noteField ? { doc: int4, id: Id, [f.field]: int4 } : { doc: int4, id: Id },
		["doc", "id"]
	)
	const memo = relation(
		"Memo",
		memoField ? { memoDoc: int4, id: Id, [f.field]: int4 } : { memoDoc: int4, id: Id },
		["memoDoc", "id"]
	)
	const root = schema(
		"NamingRoot",
		[note],
		[unit("NoteDoc", { doc: int4 }, "keyed"), mutable(note)]
	)
	return schema.extend(
		[root],
		"NamingUpper",
		[memo],
		[unit("MemoDoc", { memoDoc: int4 }, "keyed"), mutable(memo)]
	)
}
