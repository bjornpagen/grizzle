import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { sameContent } from "#compiler/core/canonical.ts"
import type { DeclaredEntryName } from "#compiler/core/causes.ts"
import { CompileError, malformedBy, undeclaredRelation } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import { builtMark } from "#compiler/core/phantom.ts"
import { hasProperties, isList } from "#compiler/core/record.ts"
import {
	type AdmittedClosedRelation,
	builtNode,
	type FieldDesc,
	type FunctionDesc,
	type RelationDesc,
	type RosterDesc,
	type SchemaBases,
	type SchemaDesc,
	type StatementDesc,
	type VariantFieldDesc,
	basesApart,
	levelOrder,
	levelRelations,
	schemaLevelDesc
} from "#compiler/ir/desc.ts"
import { registeredField } from "#compiler/scalar/registry.ts"
import { type DeclaredEntries, mergedDeclared } from "#compiler/schema/declared-entries.ts"
import { fragmentName, fragmentReach } from "#compiler/schema/fragment.ts"
import { functionDescOf } from "#compiler/schema/function.ts"
import { declaredEntriesOf } from "#compiler/schema/law-entries.ts"
import { levelsUnder } from "#compiler/schema/level-walk.ts"
import { isLevelOver, type Level, levelOf, refuseCrossing } from "#compiler/schema/level.ts"
import {
	type BuiltArguments,
	type BuiltSchemaContent,
	emptyLevelName,
	levelContent,
	type SchemaContent,
	sameLevel
} from "#compiler/schema/levels.ts"
import { type CanonicalStatement, ownBuilt } from "#compiler/schema/own.ts"
import {
	builderLoc,
	builderRefusal,
	frozenTuple,
	malformed,
	ownedDesc,
	ownedEntry,
	ownedEntryOf,
	type OwnedEntries,
	ownValue,
	querySchemaOf,
	requireDeclaredName
} from "#compiler/schema/protocol.ts"
import {
	basesRecord,
	basesStatements,
	levelListed,
	levelRecord,
	levelRecordOver
} from "#compiler/schema/record.ts"
import {
	type DeclaredMeaning,
	type DerivedDraft,
	type OrdinaryRelationDesc,
	relationDescOf,
	rosterHandlesOf,
	slotOwnerOf
} from "#compiler/schema/relation.ts"
import type { AnyDerived } from "#compiler/types/derived/derived.ts"
import type { AnyVariant } from "#compiler/types/fields/field.ts"
import type { AnyFunction } from "#compiler/types/schema/function.ts"
import type { AnyRecords } from "#compiler/types/schema/records.ts"
import type { AnyClosed, AnyRelation } from "#compiler/types/schema/relation.ts"
import type {
	AnyFragment,
	AnySchema,
	BasesRelations,
	BasesStatements,
	Declared,
	EmptyLevel,
	Extension,
	Fragment,
	FragmentsIn,
	LawNameAt,
	Schema,
	StatementsBelow,
	StatementsByName,
	StatementsReadBack
} from "#compiler/types/schema/schema.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"

export const schemaDescOf = (value: unknown): SchemaDesc | undefined => ownedDesc(value, "schema")

/**
 * The arguments a schema value's builder was called with, its name aside (levels.ts BuiltArguments), or undefined for
 * a value no schema builder made.
 */
export const builtArgumentsOf = (value: unknown): BuiltArguments | undefined =>
	ownedEntry(value, "schema")?.content.arguments

/** A relation, roster or closed relation a level's or a fragment's list declares: its value and its Description. */
interface RelationItem {
	readonly kind: "relation"
	readonly value: unknown
	readonly desc: OrdinaryRelationDesc | RosterDesc | AdmittedClosedRelation
}

/**
 * One item of a level's or a fragment's list, read once, where the list is admitted (listItem): a relation, roster or
 * closed relation; a derived relation, its value, its draft, and its definition, whose level derivedAt reads; a fragment, its value and content; a function, its
 * Description; or a variant, its Description (variant(...)).
 */
type ListItem =
	| RelationItem
	| {
			readonly kind: "derived"
			readonly value: unknown
			readonly desc: DerivedDraft
			readonly definition: AnyDerived["definition"]
	  }
	| ({ readonly kind: "fragment" } & ListedFragment)
	| { readonly kind: "function"; readonly desc: FunctionDesc }
	| { readonly kind: "variant"; readonly desc: VariantFieldDesc }

/**
 * A name's declaration in a level or a fragment, the first its list makes: a relation, roster or closed relation
 * (RelationItem), or a derived relation, its value and the Description its level places it with (derivedAt).
 */
type LevelDeclaration =
	| RelationItem
	| {
			readonly kind: "derived"
			readonly value: unknown
			readonly desc: Extract<RelationDesc, { readonly kind: "derived" }>
	  }

/**
 * A name declared twice differently: `later` refused, `earlier` the schema's declaration it differs from, both where
 * they were written.
 */
const declaredTwice: (later: DeclaredMeaning, earlier: RelationDesc) => never = (
	later,
	earlier
) => {
	throw CompileError.make({
		_tag: "DuplicateIdentity",
		at: later.desc.loc,
		duplicate: { kind: "relation", name: later.desc.name, earlier: earlier.loc }
	})
}

/**
 * Whether `d` means what the schema's declaration of its name, `prior`, does: a relation's, roster's or closed
 * relation's Description is the declaration's (sameContent, the semantic identity, which no source location is part
 * of), and a derived relation's draft is the definition the declaration holds, which decides what it reads, and so its
 * level.
 */
const means = (prior: RelationDesc, d: DeclaredMeaning): boolean => {
	switch (d.kind) {
		case "relation":
			return sameContent(prior, d.desc)
		case "derived":
			return prior.kind === "derived" && sameContent(prior.query, d.desc.query)
	}
}

/**
 * Whether `d` is the first declaration of its name in the schema, `declared` its level's so far and `below` every
 * level's below it (ir/desc.ts levelRelations). A name is one meaning: a later declaration of a name is the same
 * declaration where it means what the first one does (means), so it is recorded once, where it is first declared, at
 * the lowest level, and is refused (DuplicateIdentity) where it differs, the first one its earlier. A level's
 * Description lists only the relations it introduces.
 */
const declaresFirst = (
	declared: Map<string, LevelDeclaration>,
	below: ReadonlyMap<string, RelationDesc>,
	d: DeclaredMeaning
): boolean => {
	const prior = below.get(d.desc.name) ?? declared.get(d.desc.name)?.desc
	if (prior !== undefined && !means(prior, d)) {
		declaredTwice(d, prior)
	}
	return prior === undefined
}

/** Records the relation `d` in its level where it is the first declaration of its name there (declaresFirst). */
const declaresRelation = (
	declared: Map<string, LevelDeclaration>,
	below: ReadonlyMap<string, RelationDesc>,
	d: RelationItem
): void => {
	if (declaresFirst(declared, below, d)) {
		declared.set(d.desc.name, d)
	}
}

/**
 * Every relation a statement was built over is the schema's declaration of its name, each read once, where the
 * statement was built (statements.ts relationsOver): a statement's Description names each by name alone, so one built
 * over another relation of a declared name would be read as a statement over the declared one. One of a name no level
 * declares is refused as the statement's.
 */
const statementsDeclared = (
	statements: ReadonlyArray<WrittenStatement>,
	declared: ReadonlyMap<string, LevelDeclaration>,
	below: ReadonlyMap<string, RelationDesc>
): void => {
	for (const s of statements) {
		for (const d of s.over) {
			const prior = below.get(d.desc.name) ?? declared.get(d.desc.name)?.desc
			if (prior === undefined) {
				throw new CompileError(undeclaredRelation(s.loc, d.desc.name))
			}
			if (!means(prior, d)) {
				declaredTwice(d, prior)
			}
		}
	}
}

/**
 * Records `fn` in its level where it is the first declaration of its name, `declared` the level's functions so far and
 * `below` every level's below it: a later declaration whose Description is the first one's (sameContent) is that one,
 * recorded once, at the lowest level, and one that differs is refused (DuplicateIdentity), as a relation's is.
 */
const declaresFunction = (
	declared: Map<string, FunctionDesc>,
	below: ReadonlyMap<string, FunctionDesc>,
	fn: FunctionDesc
): void => {
	const prior = below.get(fn.name) ?? declared.get(fn.name)
	if (prior === undefined) {
		declared.set(fn.name, fn)
		return
	}
	if (!sameContent(prior, fn)) {
		throw CompileError.make({
			_tag: "DuplicateIdentity",
			at: fn.loc,
			duplicate: { kind: "function", name: fn.name, earlier: prior.loc }
		})
	}
}

/**
 * Every function `desc` and the levels below it declare, by name, the lowest level's declaration of a name, as
 * levelRelations holds a relation's: a level records no function a level below declares (declaresFunction).
 */
const levelFunctions = (desc: SchemaDesc): Map<string, FunctionDesc> => {
	const out = new Map<string, FunctionDesc>()
	for (const level of levelOrder(desc)) {
		for (const fn of level.functions ?? []) {
			out.getOrInsert(fn.name, fn)
		}
	}
	return out
}

/**
 * Every variant `desc` and the levels below it list, by name, the lowest level's listing of a name, as levelFunctions
 * holds a function's: a level records no variant a level below lists (declaresVariant).
 */
const levelVariants = (desc: SchemaDesc): Map<string, VariantFieldDesc> => {
	const out = new Map<string, VariantFieldDesc>()
	for (const level of levelOrder(desc)) {
		for (const v of level.variants ?? []) {
			out.getOrInsert(v.name, v)
		}
	}
	return out
}

/**
 * Records `v` in its level where it is the first listing of its name, `listed` the level's variants so far and `below`
 * every level's below it: a later listing whose Description is the first one's (sameContent) is that one, recorded
 * once, at the lowest level, and one that differs is refused (DuplicateIdentity), as a function's is.
 */
const declaresVariant = (
	listed: Map<string, VariantFieldDesc>,
	below: ReadonlyMap<string, VariantFieldDesc>,
	v: VariantFieldDesc,
	loc: SourceLoc
): void => {
	const prior = below.get(v.name) ?? listed.get(v.name)
	if (prior === undefined) {
		listed.set(v.name, v)
		return
	}
	if (!sameContent(prior, v)) {
		throw CompileError.make({
			_tag: "DuplicateIdentity",
			at: loc,
			duplicate: { kind: "variant", name: v.name, earlier: loc }
		})
	}
}

/** The variant a list item is, its Description, or undefined for any other value (variant(...)'s descriptor). */
const variantDescOf = (value: unknown): VariantFieldDesc | undefined => {
	const described = registeredField(value)
	return described?.ok === true && described.value.desc.kind === "variant"
		? described.value.desc
		: undefined
}

/** A closed id's roster, through any depth of domains; none for any other field. */
const closedIdRoster = (desc: FieldDesc): string | undefined =>
	desc.kind === "closedId"
		? desc.roster
		: desc.kind === "domain"
			? closedIdRoster(desc.base)
			: undefined

/**
 * Each closed relation of a level's declarations held to the schema's declarations, `rosters` the schema's relations by
 * name, the level's own among them: closed.relation() admitted its rows against the rosters its closed-id fields were
 * built over and the closed relations whose counts number its slots, so each of those rosters' handles must be one of
 * the schema's roster of that name, and each slot's closed relation the schema's of that name (sameContent), and then
 * each row's is. A field over a roster or a slot over a relation the schema does not declare is ownership's refusal.
 */
const heldToRosters = (
	label: string,
	declarations: Iterable<LevelDeclaration>,
	rosters: ReadonlyMap<string, RelationDesc>
): void => {
	for (const { value, desc } of declarations) {
		const fields = hasProperties(value) ? value["fields"] : undefined
		if (desc.kind !== "closedRelation" || !hasProperties(fields)) {
			continue
		}
		for (const [field, type] of Object.entries(desc.fields)) {
			const owner = slotOwnerOf(fields[field])
			const ownerDeclared = owner === undefined ? undefined : rosters.get(owner.name)
			if (
				owner !== undefined &&
				ownerDeclared !== undefined &&
				!sameContent(ownerDeclared, owner)
			) {
				throw malformed(
					`${label} relation ${desc.name}`,
					`a slot of the schema's closed relation ${owner.name}; its field ${field} is a slot of another closed relation of that name`
				)
			}
			const roster = closedIdRoster(type)
			const declared = roster === undefined ? undefined : rosters.get(roster)
			const carried = rosterHandlesOf(fields[field])
			if (declared?.kind !== "closed" || carried === undefined) {
				continue
			}
			const held = new Set<string>(declared.handles)
			const stray = carried.find((handle) => !held.has(handle))
			if (stray !== undefined) {
				throw malformed(
					`${label} relation ${desc.name}`,
					`a closed relation over the schema's roster ${declared.name}; its field ${field} is over another roster of that name, which holds ${JSON.stringify(stray)}`
				)
			}
		}
	}
}

/** The list of relations a caller handed in. */
const relationValues = (
	relations: unknown,
	label: string,
	what: string
): ReadonlyArray<unknown> => {
	if (!isList(relations)) {
		throw malformed(label, what)
	}
	return relations
}

/**
 * The catalog entries a level's list declares (law-entries.ts declaredEntriesOf), its relations' and its listed
 * fragments' together: two declarations of one law that declare two entries are refused (MalformedDescription), since
 * one law has one name.
 */
const levelEntries = (
	values: ReadonlyArray<unknown>,
	fragments: ReadonlyArray<FragmentContent>,
	label: string
): DeclaredEntries => {
	const conflict = (entry: DeclaredEntryName): never => {
		throw malformedBy(builderLoc(label, []), {
			kind: "schema",
			fault: { kind: "catalogEntry", entry }
		})
	}
	return mergedDeclared(
		[declaredEntriesOf(values, conflict), ...fragments.map((f) => f.level.entries)],
		conflict
	)
}

/** The list of statements a caller handed in. */
const statementValues = (statements: unknown, label: string): ReadonlyArray<unknown> => {
	if (!isList(statements)) {
		throw malformed(label, "a list of statements")
	}
	return statements
}

/**
 * A statement of a level or a fragment: its Description and the canonical form its builder read (statements.ts
 * ownedStatement).
 */
export interface LevelStatement {
	readonly desc: StatementDesc
	readonly canonical: CanonicalStatement
}

/**
 * One value of a level's or a fragment's list of statements: the statements it states, a mirrors' the two containments
 * it is sugar for; where it was written, its first statement's location; and the meaning of each relation it was built
 * over (statements.ts relationsOver), which the schema's build holds to its declarations once (statementsDeclared).
 */
interface WrittenStatement {
	readonly stated: ReadonlyArray<LevelStatement>
	readonly loc: SourceLoc
	readonly over: ReadonlyArray<DeclaredMeaning>
}

/**
 * Each value of a level's or a fragment's list of statements, read with the canonical forms it carries from its build:
 * a statement states itself, and a mirrors(...) value the two containments it is sugar for, which the schema expands in
 * place.
 */
const statementList = (
	statements: ReadonlyArray<unknown>,
	label: string
): ReadonlyArray<WrittenStatement> =>
	statements.map((s, i): WrittenStatement => {
		if (isList(s)) {
			throw malformed(`${label} statement ${i}`, "a statement, not a list")
		}
		const owned = ownedEntryOf(s)
		if (owned?.kind === "expansion") {
			const [left, right] = owned.desc.statements
			const [leftCanonical, rightCanonical] = owned.content.canonical
			return {
				stated: [
					{ desc: left, canonical: leftCanonical },
					{ desc: right, canonical: rightCanonical }
				],
				loc: left.loc,
				over: owned.content.over
			}
		}
		if (owned?.kind === "statement") {
			return {
				stated: [{ desc: owned.desc, canonical: owned.content.canonical }],
				loc: owned.desc.loc,
				over: owned.content.over
			}
		}
		throw malformed(
			`${label} statement ${i}`,
			"a statement built by key, mutable, race, check, contained, mirrors, unit, unit.sealed, series, ordered, counted, tree or fold"
		)
	})

/**
 * What a schema builder's admission core reads of its arguments: the level's Description, its content, the name and
 * value of each relation it declares, in list order, its record's entries, and the statements of each fragment it lists
 * first (listsFirst), in list order, which the value holds apart (Schema `listed`).
 */
interface AdmittedLevel {
	readonly desc: SchemaDesc
	readonly content: SchemaContent
	readonly names: ReadonlyArray<readonly [string, unknown]>
	readonly listed: ReadonlyArray<Statement>
}

/**
 * A query's records' Description: its stem, which names it in diagnostics, and where records(...) was called
 * (program/records.ts records).
 */
export interface RecordsDesc {
	readonly name: string
	readonly loc: SourceLoc
}

/**
 * What a query's records were built with, read once at their build (ownRecords): their relations, root first, and
 * their laws, each attachment's over its parent, the values a level lists and states them by.
 */
export interface RecordsContent {
	readonly relations: ReadonlyArray<object>
	readonly laws: ReadonlyArray<object>
}

/**
 * The records each records' relation and each records' law belongs to (ownRecords), by the value: what a level's list
 * and statements are read against (recordsListed). WeakMaps, so they hold nothing alive.
 */
const recordsOfRelation = new WeakMap<object, AnyRecords>()
const recordsOfLaw = new WeakMap<object, AnyRecords>()

/**
 * Owns `value`, a query's records (program/records.ts records), of `relations`, root first, and `laws`, as kind
 * "records" with its Description and content, each relation and law held as the records', which a level lists whole
 * or not at all (recordsListed).
 */
export const ownRecords = <R extends AnyRecords>(
	value: R,
	desc: RecordsDesc,
	relations: ReadonlyArray<object>,
	laws: ReadonlyArray<object>
): R => {
	for (const relation of relations) {
		recordsOfRelation.set(relation, value)
	}
	for (const law of laws) {
		recordsOfLaw.set(law, value)
	}
	ownValue({
		kind: "records",
		value,
		desc,
		content: Object.freeze({
			relations: Object.freeze([...relations]),
			laws: Object.freeze([...laws])
		})
	})
	return value
}

/**
 * The records a level's or a fragment's list and statements state, in list order, each whole: a level that lists any
 * of a records' relations or states any of its laws lists every relation of it (`...R.relations`) and states every law
 * (`...R.rules`), or is refused (MalformedDescription), naming the records and what it lacks, so no records' relations
 * install without their laws, nor its laws without their relations. The level's content records the records it states
 * (levels.ts SchemaContent `records`), which their read, their insert and a served file read.
 */
const recordsListed = (
	values: ReadonlyArray<unknown>,
	statements: ReadonlyArray<unknown>,
	label: string
): ReadonlyArray<AnyRecords> => {
	const listed = new Set(values)
	const stated = new Set(statements)
	const touched = new Set<AnyRecords>()
	for (const value of values) {
		const records = hasProperties(value) ? recordsOfRelation.get(value) : undefined
		if (records !== undefined) {
			touched.add(records)
		}
	}
	for (const statement of statements) {
		const records = hasProperties(statement) ? recordsOfLaw.get(statement) : undefined
		if (records !== undefined) {
			touched.add(records)
		}
	}
	for (const records of touched) {
		const content = ownedEntry(records, "records")?.content
		if (content === undefined) {
			continue
		}
		const missing = [
			...content.relations.flatMap((r) =>
				listed.has(r) ? [] : [`its relation ${relationDescOf(r, label).name}`]
			),
			...content.laws.flatMap((law, i) =>
				stated.has(law) ? [] : [`its law ${i + 1} of ${content.laws.length}`]
			)
		]
		if (missing.length > 0) {
			throw malformed(
				label,
				`the records ${records.name} whole, every relation of them listed (...${records.name}.relations) and every law stated (...${records.name}.rules); it lacks ${missing.join(", ")}`
			)
		}
	}
	return [...touched]
}

/**
 * A fragment's Description: its name in diagnostics, which its relations give it (fragment.ts fragmentName), since it
 * declares none, and where it was built.
 */
export interface FragmentDesc {
	readonly name: string
	readonly loc: SourceLoc
}

/**
 * What a fragment was built with, read once at its build: its content, a root level's that lists no fragment (levels.ts
 * SchemaContent), which is its identity; each of its relations' declarations, in list order; and its statements.
 */
export interface FragmentContent {
	readonly level: SchemaContent
	readonly declarations: ReadonlyArray<RelationItem>
	/** The variants the fragment lists, in list order, each name once: a level that lists the fragment lists them. */
	readonly variants: ReadonlyArray<VariantFieldDesc>
	readonly statements: ReadonlyArray<LevelStatement>
}

/** A fragment a list lists: its value, whose statements a level writes, and its content. */
interface ListedFragment {
	readonly value: AnyFragment
	readonly content: FragmentContent
}

/**
 * The fragment a list item is, its value, Description and content, or undefined for any other item: a level's list
 * declares a fragment's relations at its place, in the fragment's order, and writes its statements.
 */
const listedFragment = (
	value: unknown
):
	| {
			readonly value: AnyFragment
			readonly desc: FragmentDesc
			readonly content: FragmentContent
	  }
	| undefined => ownedEntry(value, "fragment")

/**
 * The item of a list `value` is (ListItem): a fragment, a function or a derived relation by what its build owned it
 * with, and any other value a relation, roster or closed relation, a JavaScript look-alike's admitted as a built one is
 * and anything else refused, at `label` (relation.ts relationDescOf).
 */
const listItem = (value: unknown, label: string): ListItem => {
	const fragment = listedFragment(value)
	if (fragment !== undefined) {
		return { kind: "fragment", value: fragment.value, content: fragment.content }
	}
	const fn = functionDescOf(value)
	if (fn !== undefined) {
		return { kind: "function", desc: fn }
	}
	const variant = variantDescOf(value)
	if (variant !== undefined) {
		return { kind: "variant", desc: variant }
	}
	const derived = ownedEntry(value, "derived")
	if (derived !== undefined) {
		return {
			kind: "derived",
			value,
			desc: derived.desc,
			definition: derived.value.definition
		}
	}
	return { kind: "relation", value, desc: relationDescOf(value, label) }
}

/**
 * Whether a level's list lists the fragment of content `level` first, `held` the fragments it listed before and
 * `below` the level below: a fragment's identity is its content (sameLevel), so one listed again, in the list or over a
 * level below that lists it, is the one listed first, its statements written once. Its relations are still declared at
 * its place, as a relation's second declaration is.
 */
const listsFirst = (
	level: SchemaContent,
	held: ReadonlyArray<ListedFragment>,
	bases: ReadonlyArray<SchemaContent>
): boolean =>
	!held.some((f) => sameLevel(f.content.level, level)) &&
	!levelsUnder(bases).some((at) => at.fragments.some((f) => sameLevel(f, level)))

/**
 * Each fragment a level lists, and each a level below it lists, is the level's as it was built: no statement of the
 * schema, at any of its levels or of another fragment it lists, decides how one of the fragment's relations is written
 * unless it is one of the fragment's own (fragment.ts fragmentReach). A level's own fragments are held to its own
 * statements and every level's below it; a lower level's fragments were held to the statements at and below their
 * level when it was built, so here to the level's own statements alone.
 */
const reachesListed = (
	fragments: ReadonlyArray<FragmentContent>,
	bases: ReadonlyArray<SchemaContent>,
	statements: ReadonlyArray<LevelStatement>
): void => {
	const own: ReadonlyArray<CanonicalStatement> = statements.map((st) => st.canonical)
	const written: Array<CanonicalStatement> = [...own]
	for (const at of levelsUnder(bases)) {
		for (const f of at.fragments) {
			fragmentReach(f, own)
		}
		appendAll(written, at.canonical)
	}
	for (const f of fragments) {
		fragmentReach(f.level, written)
	}
}

/** The names and values of a level's declarations, in the order its list first declares each. */
const namesOf = (
	declared: ReadonlyMap<string, LevelDeclaration>
): ReadonlyArray<readonly [string, unknown]> =>
	[...declared].map(([name, d]) => [name, d.value] as const)

const noRelations: ReadonlyMap<string, RelationDesc> = new Map()

const noFunctions: ReadonlyMap<string, FunctionDesc> = new Map()
const noVariants: ReadonlyMap<string, VariantFieldDesc> = new Map()

/** A root schema's bases, none, frozen as every list a built schema holds. */
const noBases: readonly [] = Object.freeze([] as const)

/**
 * The bases an extension's list is admitted over: the levels of its bases, at least one, and every relation, function
 * and variant of them and the levels below them, by name, the lowest level's declaration of each (levelRelations,
 * levelFunctions, levelVariants), one declaration of each name across every base (basesDeclared).
 */
interface ExtensionBase {
	readonly levels: NonEmptyReadonlyArray<Extract<Level, { readonly kind: "schema" }>>
	readonly relations: ReadonlyMap<string, RelationDesc>
	readonly functions: ReadonlyMap<string, FunctionDesc>
	readonly variants: ReadonlyMap<string, VariantFieldDesc>
}

/**
 * What a list is admitted as: a root level's, which declares no derived relation; an extension's, over its base; or a
 * fragment's, which declares relations and closed relations alone.
 */
type ListOver =
	| { readonly kind: "root" }
	| ({ readonly kind: "extend" } & ExtensionBase)
	| { readonly kind: "fragment" }

/** What a fragment's list holds, and nothing else. */
const fragmentItems =
	"a relation, closed relation or variant: a fragment declares no derived relation, which reads a level below its own, and no function, and lists no fragment"

/** What a list declares (admitList). */
interface ListDeclarations {
	/** Each name's first declaration, in list order. */
	readonly declared: ReadonlyMap<string, LevelDeclaration>
	readonly functions: ReadonlyArray<FunctionDesc>
	/** Each variant the list or a fragment it lists lists first (declaresVariant), in list order. */
	readonly variants: ReadonlyArray<VariantFieldDesc>
	/** The fragments the list lists first (listsFirst), in list order. */
	readonly fragments: ReadonlyArray<ListedFragment>
}

/**
 * The derived relation `item` an extension's list declares, `base` the extension's base. Its definition is a query
 * over a level of the schema it extends, refused before what it reads, a relation of its own level, which it may name,
 * being no level below, and whether or not an alike definition of its name stands before it: the level is the one its
 * query was built over (query/build/state.ts defineDesc's schema), what its type reads it from (types/schema/schema.ts
 * DerivedAt), which no Description holds. A JavaScript look-alike of a query (protocol.ts queryDescOf) is over no level,
 * its reads held to the levels below alone. The first declaration of its name reads only the levels below, and is
 * recorded at its derived level, one more than the highest derived level it reads, 1 over base relations only.
 */
const derivedAt = (
	declared: Map<string, LevelDeclaration>,
	base: ExtensionBase,
	item: Extract<ListItem, { readonly kind: "derived" }>,
	label: string
): void => {
	const draft = item.desc
	const first = declaresFirst(declared, base.relations, item)
	const over = levelOf(querySchemaOf(item.definition))
	if (over !== undefined && !base.levels.some((level) => isLevelOver(over, level))) {
		refuseCrossing(
			[...base.levels, over],
			builderLoc(`${label} derived ${draft.name}`, []),
			"derived"
		)
		throw builderRefusal(
			`${label} derived ${draft.name}`,
			"a derived definition is a query over a level of the schema it extends"
		)
	}
	if (!first) {
		return
	}
	let level = 1
	for (const read of draft.reads) {
		const lowerRead = base.relations.get(read)
		if (lowerRead === undefined) {
			throw malformed(
				`${label} derived ${draft.name}`,
				`a definition over the levels below it; it reads ${read}, which no level below declares`
			)
		}
		if (lowerRead.kind === "derived") {
			level = Math.max(level, lowerRead.level + 1)
		}
	}
	declared.set(draft.name, {
		kind: "derived",
		value: item.value,
		desc: builtNode({
			kind: "derived",
			name: draft.name,
			query: draft.query,
			level,
			loc: draft.loc
		})
	})
}

/**
 * A level's or a fragment's list admitted, each item read once (listItem) and taken by its kind, as the list `over`
 * admits it: a relation is declared at its place (declaresFirst); a fragment declares its relations at its place, in
 * its own order, and its level holds it where the list lists it first (listsFirst); a function is declared once
 * (declaresFunction); and a derived relation, which an extension alone declares, is placed at its derived level
 * (derivedAt). A fragment's list holds relations and closed relations alone.
 */
const admitList = (
	values: ReadonlyArray<unknown>,
	over: ListOver,
	label: string
): ListDeclarations => {
	const below = over.kind === "extend" ? over.relations : noRelations
	const declared = new Map<string, LevelDeclaration>()
	const functions = new Map<string, FunctionDesc>()
	const variants = new Map<string, VariantFieldDesc>()
	const belowVariants = over.kind === "extend" ? over.variants : noVariants
	const fragments: Array<ListedFragment> = []
	for (const [i, value] of values.entries()) {
		const at = `${label} relation ${i}`
		const item = listItem(value, at)
		switch (item.kind) {
			case "relation":
				declaresRelation(declared, below, item)
				break
			case "fragment":
				if (over.kind === "fragment") {
					throw malformed(at, fragmentItems)
				}
				for (const d of item.content.declarations) {
					declaresRelation(declared, below, d)
				}
				for (const v of item.content.variants) {
					declaresVariant(variants, belowVariants, v, builderLoc(at, [v.name]))
				}
				if (
					listsFirst(
						item.content.level,
						fragments,
						over.kind === "extend" ? over.levels.map((level) => level.content) : []
					)
				) {
					fragments.push(item)
				}
				break
			case "function":
				if (over.kind === "fragment") {
					throw malformed(at, fragmentItems)
				}
				declaresFunction(
					functions,
					over.kind === "extend" ? over.functions : noFunctions,
					item.desc
				)
				break
			case "variant":
				declaresVariant(variants, belowVariants, item.desc, builderLoc(at, [item.desc.name]))
				break
			case "derived":
				switch (over.kind) {
					case "root":
						throw malformed(
							at,
							"a relation, closed relation, function or fragment: a derived relation is declared in schema.extend"
						)
					case "fragment":
						throw malformed(at, fragmentItems)
					case "extend":
						derivedAt(declared, over, item, label)
						break
				}
				break
		}
	}
	return {
		declared,
		functions: [...functions.values()],
		variants: [...variants.values()],
		fragments
	}
}

/**
 * A level's admission once its arguments are read, `over` the level below it, if any: its list admitted (admitList),
 * each closed relation it declares held to the schema's rosters (heldToRosters), its statements held to the schema's
 * declarations (statementsDeclared), its own and its fragments' held to every fragment of the schema (reachesListed),
 * and its Description and content built, the content holding each relation as the Description does.
 */
const admitLevel = (
	over: Exclude<ListOver, { readonly kind: "fragment" }>,
	name: string,
	values: ReadonlyArray<unknown>,
	statements: unknown,
	label: string
): AdmittedLevel => {
	const below = over.kind === "extend" ? over.relations : noRelations
	const baseContents: ReadonlyArray<SchemaContent> =
		over.kind === "extend" ? over.levels.map((level) => level.content) : []
	const list = admitList(values, over, label)
	const relations = [...list.declared.values()].map((d) => d.desc)
	heldToRosters(
		label,
		list.declared.values(),
		new Map([...below, ...relations.map((d) => [d.name, d] as const)])
	)
	const written = statementValues(statements, label)
	const records = recordsListed(values, written, label)
	const own = statementList(written, label)
	statementsDeclared(own, list.declared, below)
	const listedContent = list.fragments.map((f) => f.content)
	const stmts = [...own.flatMap((s) => s.stated), ...listedContent.flatMap((f) => f.statements)]
	reachesListed(listedContent, baseContents, stmts)
	const bases: SchemaBases<SchemaDesc> =
		over.kind === "extend" ? over.levels.map((level) => level.desc) : []
	const desc = schemaLevelDesc({
		name,
		relations,
		statements: stmts.map((s) => s.desc),
		functions: list.functions,
		variants: list.variants,
		bases,
		loc: builderLoc(label, [name])
	})
	return {
		desc,
		content: levelContent(
			desc.relations.map((r) => ({ name: r.name, desc: r })),
			list.variants,
			stmts.map((s) => s.canonical),
			baseContents,
			listedContent.map((f) => f.level),
			records,
			levelEntries(values, listedContent, label)
		),
		names: namesOf(list.declared),
		listed: Object.freeze(list.fragments.flatMap((f) => f.value.statements))
	}
}

/**
 * The admission cores of schema(...) and schema.extend(...): a JavaScript caller's arguments checked and
 * described, the one path a schema's Description is built by.
 */
export const admitSchema = (
	name: unknown,
	relations: unknown,
	statements: unknown,
	extra: ReadonlyArray<unknown>
): AdmittedLevel => {
	const label = `schema ${typeof name === "string" ? name : "?"}`
	const schemaName = requireDeclaredName(name, label, "schema")
	if (extra.length > 0) {
		throw malformed(label, "schema(name, relations, statements): three arguments")
	}
	const values = relationValues(
		relations,
		label,
		"a list of relations, closed relations, variants, functions and fragments"
	)
	return admitLevel({ kind: "root" }, schemaName, values, statements, label)
}

/**
 * A built schema's content: its level's, the schema owned once, held by the value from its first read, and the
 * arguments its builder was called with (levels.ts BuiltSchemaContent), over the content of the levels below, each the
 * content its own value carries.
 */
const builtContent = (admitted: AdmittedLevel, called: BuiltArguments): BuiltSchemaContent =>
	Object.freeze({
		...admitted.content,
		owned: once(() => ownBuilt({ desc: admitted.desc, content: admitted.content })),
		arguments: Object.freeze(called)
	})

/**
 * schema(name, relations, statements). The relations are a list, held by name (record.ts levelRecord), each name's one
 * declaration; the statements a frozen copy, held by name and read back whole (types/schema/schema.ts
 * StatementsReadBack), which is Statements for every tuple a call writes.
 */
const rootSchema = <
	const Name extends string,
	const Relations extends ReadonlyArray<
		AnyRelation | AnyClosed | AnyVariant | AnyFragment | AnyFunction
	>,
	const Statements extends ReadonlyArray<Statement>
>(
	name: Name,
	relations: Relations,
	statements: Statements & StatementsReadBack<Statements, Declared<Relations>>,
	extra: ReadonlyArray<unknown>
): Schema<
	Name,
	Declared<Relations>,
	StatementsByName<Statements, Declared<Relations>>,
	never,
	FragmentsIn<Relations>,
	StatementsBelow<never>,
	Declared<Relations>,
	LawNameAt<Statements[number]>
> =>
	rootSchemaOver<Name, Relations, Statements>(
		name,
		relations,
		statements,
		admitSchema(name, relations, statements, extra)
	)

/** A root schema's value over its admitted level: its name, relations and statements as its builder holds them. */
const rootSchemaOver = <
	const Name extends string,
	const Relations extends ReadonlyArray<
		AnyRelation | AnyClosed | AnyVariant | AnyFragment | AnyFunction
	>,
	const Statements extends ReadonlyArray<Statement>
>(
	name: Name,
	relations: Relations,
	statements: Statements & StatementsReadBack<Statements, Declared<Relations>>,
	admitted: AdmittedLevel
): Schema<
	Name,
	Declared<Relations>,
	StatementsByName<Statements, Declared<Relations>>,
	never,
	FragmentsIn<Relations>,
	StatementsBelow<never>,
	Declared<Relations>,
	LawNameAt<Statements[number]>
> => {
	const read: StatementsReadBack<Statements, Declared<Relations>> = statements
	return ownValue({
		kind: "schema",
		value: {
			...builtMark,
			kind: "schema",
			name,
			relations: levelRecord<Relations>(admitted.names),
			statements: frozenTuple(read),
			listed: levelListed<Relations>(admitted.listed),
			bases: noBases
		},
		desc: admitted.desc,
		content: builtContent(admitted, {
			kind: "root",
			relations: Object.freeze([...relations]),
			statements: Object.freeze([...statements])
		})
	})
}

/**
 * The bases a JavaScript caller's list holds: at least one schema built by schema(...) or schema.extend, an antichain,
 * each level once and none a level of another (ir/desc.ts basesApart, the decoder's rule): a level over a base is over
 * every level below it, so a base below another adds nothing, and is refused rather than read as nothing. A base that
 * is no list, the spelling before the list, is refused by the rule the types name (schema.extend takes its bases as a
 * list).
 */
const basesOf = (bases: unknown): NonEmptyReadonlyArray<OwnedEntries["schema"]> => {
	if (!isList(bases)) {
		throw builderRefusal(
			"schema.extend",
			"schema.extend takes its bases as a list: schema.extend([base], name, relations, statements)"
		)
	}
	const entries = bases.flatMap((base) => {
		const entry = ownedEntry(base, "schema")
		return entry === undefined ? [] : [entry]
	})
	if (!isNonEmpty(entries) || entries.length !== bases.length) {
		throw malformed(
			"schema.extend",
			"[base, ...bases], at least one base schema built by schema(...) or schema.extend"
		)
	}
	if (entries.some((e) => e.desc.name === emptyLevelName)) {
		throw builderRefusal(
			"schema.extend",
			"schema.extend extends a schema: the empty level is below every root, the base of none"
		)
	}
	refuseCrossing(
		entries.map((e) => ({ kind: "schema", desc: e.desc }) as const),
		builderLoc("schema.extend", []),
		"base"
	)
	if (!basesApart(entries.map((e) => e.desc))) {
		throw builderRefusal(
			"schema.extend",
			"schema.extend's bases are an antichain over one root: each level once, none a level of another, every one over the installation's one root schema"
		)
	}
	return entries
}

/**
 * Every declaration of the levels of `bases` by name, `of` each base's (levelRelations, levelFunctions,
 * levelVariants): one declaration of each name across every base, a level two bases share declaring it for both. Two
 * bases declaring one name apart, whose Descriptions differ (sameContent), claim it twice, which is DuplicateIdentity at
 * the later base's declaration with the earlier's location, `at` a declaration's (a variant's is its base's, as a
 * variant's Description holds none).
 */
const basesDeclared = <D extends { readonly name: string }>(
	bases: NonEmptyReadonlyArray<SchemaDesc>,
	of: (desc: SchemaDesc) => ReadonlyMap<string, D>,
	kind: "relation" | "function" | "variant",
	at: (d: D, base: SchemaDesc) => SourceLoc
): ReadonlyMap<string, D> => {
	const [first, ...more] = bases
	const out = new Map([...of(first)].map(([name, d]) => [name, { d, base: first }] as const))
	for (const base of more) {
		for (const [name, d] of of(base)) {
			const prior = out.getOrInsert(name, { d, base })
			if (prior.d !== d && !sameContent(prior.d, d)) {
				throw CompileError.make({
					_tag: "DuplicateIdentity",
					at: at(d, base),
					duplicate: { kind, name, earlier: at(prior.d, prior.base) }
				})
			}
		}
	}
	return new Map([...out].map(([name, { d }]) => [name, d] as const))
}

const admitExtend = (
	bases: unknown,
	name: unknown,
	relations: unknown,
	statements: unknown,
	extra: ReadonlyArray<unknown>
): AdmittedLevel => {
	const levels = basesOf(bases)
	const descs = mapNonEmpty(levels, (level) => level.desc)
	const label = `schema.extend ${descs.map((d) => d.name).join(", ")} ${typeof name === "string" ? name : "?"}`
	const levelName = requireDeclaredName(name, label, "schema")
	if (extra.length > 0) {
		throw malformed(
			label,
			"schema.extend([base, ...bases], name, relations, statements): four arguments"
		)
	}
	const values = relationValues(
		relations,
		label,
		"a list of relations, closed and derived relations, variants, functions and fragments"
	)
	return admitLevel(
		{
			kind: "extend",
			levels: mapNonEmpty(levels, (level) => ({
				kind: "schema",
				value: level.value,
				desc: level.desc,
				content: level.content
			})),
			relations: basesDeclared(descs, levelRelations, "relation", (d) => d.loc),
			functions: basesDeclared(descs, levelFunctions, "function", (d) => d.loc),
			variants: basesDeclared(descs, levelVariants, "variant", (_, base) => base.loc)
		},
		levelName,
		values,
		statements,
		label
	)
}

/**
 * A level named `name` over its bases, `[base, ...bases]`: relations, derived relations among them, and statements;
 * the value holds its bases' relations, each base's over the next, then each relation of its own list no base declares
 * (record.ts levelRecordOver), and its bases' statements before its own, each once, its own read back whole as the
 * root's are over the record SpelledOver they are spelled over (types/schema/schema.ts Extension), and its bases. The
 * value states no refusal, `never`, as a builder's value states no phantom, so it stands under the refusal its
 * instantiation states (Extended).
 */
const extend = <
	Base extends AnySchema,
	More extends ReadonlyArray<AnySchema>,
	const Name extends string,
	const Relations extends ReadonlyArray<
		AnyRelation | AnyClosed | AnyVariant | AnyDerived | AnyFragment | AnyFunction
	>,
	const Statements extends ReadonlyArray<Statement>,
	SpelledOver
>(
	bases: readonly [Base, ...More],
	name: Name,
	relations: Relations,
	statements: Statements & StatementsReadBack<Statements, SpelledOver>,
	extra: ReadonlyArray<unknown>
): Extension<Base, More, Name, Relations, Statements, SpelledOver, never> => {
	const admitted = admitExtend(bases, name, relations, statements, extra)
	const below = basesStatements(bases)
	const added: StatementsReadBack<Statements, SpelledOver> = statements
	const all: readonly [
		...BasesStatements<Base, More>,
		...StatementsReadBack<Statements, SpelledOver>
	] = [...below, ...added]
	Object.freeze(all)
	const listed: ReadonlyArray<
		(Base | More[number])["listed"][number] | FragmentsIn<Relations>["statements"][number]
	> = Object.freeze([
		...new Set(bases.flatMap((base) => base.listed)),
		...levelListed<Relations>(admitted.listed)
	])
	return ownValue({
		kind: "schema",
		value: {
			...builtMark,
			kind: "schema",
			name,
			relations: levelRecordOver<BasesRelations<Base, More>, Relations>(
				basesRecord(bases),
				admitted.names
			),
			statements: all,
			listed,
			bases: frozenTuple(bases)
		},
		desc: admitted.desc,
		content: builtContent(admitted, {
			kind: "extend",
			bases,
			relations: Object.freeze([...relations]),
			statements: Object.freeze([...statements])
		})
	})
}

/**
 * The admission core of fragment(...): a JavaScript caller's arguments checked and described, as a root level's are
 * (admitLevel) but for its name, which it has none of. Its list holds relations and closed relations alone (admitList):
 * a derived relation needs a level below it to read, and a fragment lists no fragment.
 */
const admitFragment = (
	relations: unknown,
	statements: unknown,
	extra: ReadonlyArray<unknown>
): {
	readonly desc: FragmentDesc
	readonly content: FragmentContent
	readonly names: ReadonlyArray<readonly [string, unknown]>
} => {
	const label = "fragment"
	if (extra.length > 0) {
		throw malformed(label, "fragment(relations, statements): two arguments")
	}
	const values = relationValues(
		relations,
		label,
		"a list of relations, closed relations and variants"
	)
	const list = admitList(values, { kind: "fragment" }, label)
	const declarations = [...list.declared.values()].flatMap((d) =>
		d.kind === "relation" ? [d] : []
	)
	heldToRosters(
		label,
		declarations,
		new Map(declarations.map((d) => [d.desc.name, d.desc] as const))
	)
	const stated = statementValues(statements, label)
	const records = recordsListed(values, stated, label)
	const written = statementList(stated, label)
	statementsDeclared(written, list.declared, noRelations)
	const stmts = written.flatMap((s) => s.stated)
	const level = levelContent(
		declarations.map((d) => ({ name: d.desc.name, desc: d.desc })),
		list.variants,
		stmts.map((s) => s.canonical),
		[],
		[],
		records,
		levelEntries(values, [], label)
	)
	return {
		desc: Object.freeze({
			name: fragmentName(level),
			loc: builderLoc(label, [])
		}),
		content: Object.freeze({
			level,
			declarations: Object.freeze(declarations),
			variants: Object.freeze(list.variants),
			statements: Object.freeze(stmts)
		}),
		names: namesOf(list.declared)
	}
}

/**
 * fragment(relations, statements): relations and the statements over them, which no schema declares as its own until
 * a schema lists the fragment among its relations, a library's declarations an application composes with its own. The
 * relations are a list, held by name (record.ts levelRecord), and the statements a frozen copy read back whole, as a
 * root schema holds its own (schema(...)). Its identity is its content (levels.ts SchemaContent): a fragment listed
 * twice, or reached through two libraries, is one. A schema that lists it declares its relations and writes its
 * statements at the level whose list holds it, and holds it as one of its levels (levels.ts isLevelOf), so a query or a
 * ChangeSet written over the fragment is a program of every schema that lists it, compiled there by generate as any
 * program over a level is. No statement of such a schema may decide how a relation of the fragment is written unless it
 * is the fragment's own (fragment.ts fragmentReach).
 */
export const fragmentBuilder = <
	const Relations extends ReadonlyArray<AnyRelation | AnyClosed | AnyVariant>,
	const Statements extends ReadonlyArray<Statement>
>(
	relations: Relations,
	statements: Statements & StatementsReadBack<Statements, Declared<Relations>>,
	extra: ReadonlyArray<unknown>
): Fragment<
	Declared<Relations>,
	StatementsByName<Statements, Declared<Relations>>,
	LawNameAt<Statements[number]>
> => {
	const admitted = admitFragment(relations, statements, extra)
	const read: StatementsReadBack<Statements, Declared<Relations>> = statements
	return ownValue({
		kind: "fragment",
		value: {
			...builtMark,
			kind: "fragment",
			relations: levelRecord<Relations>(admitted.names),
			statements: frozenTuple(read)
		},
		desc: admitted.desc,
		content: admitted.content
	})
}

/**
 * schema and schema.extend.
 *
 * `schema(name, relations, statements)` records a list of relations and closed relations, held by name, and the
 * statements, which the type captures as a tuple. `schema.extend([base], name, relations, statements)` is a level of
 * its own over `base`: relations, derived relations among them, and statements, under its own name, which places its
 * relations in a PostgreSQL schema of their own; its Description records the base under `bases`. A level and every
 * level below it are one installation (schema/own.ts).
 *
 * A derived relation is declared only in an extension, and its definition reads only the levels below it: every
 * relation it names must be a relation of the base or a lower level, never one of its own level, so a dependency cycle
 * cannot be written. Its derived level is one more than the highest derived level it reads, 1 over base relations only
 * (ir/desc.ts RelationDesc).
 *
 * A level's list may hold fragments (fragment(...)): each declares its relations at its place in the list, in its own
 * order, and writes its statements after the level's own, and is one of the schema's levels. A statement of the schema
 * that decides how one of a listed fragment's relations is written, at any level or in another fragment, is refused
 * (FragmentRefused) unless it is one of the fragment's own.
 *
 * Relations are a list, not a record keyed by name: each relation carries its own name, and a record's key, which
 * repeated it, let a JavaScript spread of two records drop one of two declarations of a name before any builder saw it.
 * A list of two libraries' relations is their concatenation, which drops nothing, and the build holds every name to one
 * meaning: within the level, against every level below, and for every relation a statement was built over. Two
 * declarations of one name whose Descriptions agree are one declaration; with conflicting Descriptions the name is
 * claimed twice, which is DuplicateIdentity, at the later declaration with the earlier's location. Every other check of
 * the schema as a whole is ownership's (own.ts).
 *
 * Each builder is the one implementation of its value: its admission core first, then the literal of its arguments,
 * frozen copies, owned with the Description, so the value has its public type (types/schema/schema.ts Schema) by
 * construction. Its type parameters are as wide as that value allows; the typed facade (schema/api.ts) is a view that
 * narrows them to the public signatures.
 */
export const schemaBuilder: typeof rootSchema & { readonly extend: typeof extend } = Object.freeze(
	Object.assign(rootSchema, { extend })
)

/**
 * schema.empty: the empty level, no relation and no statement, the level below every root (schema/levels.ts
 * emptyLevel), admitted as a root is but under its own name, which no caller's schema takes, and which schema.extend
 * refuses as a base (basesOf).
 */
export const emptySchema: EmptyLevel = rootSchemaOver(
	emptyLevelName,
	[],
	[],
	admitLevel({ kind: "root" }, emptyLevelName, [], [], "schema.empty")
)
