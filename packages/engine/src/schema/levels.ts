import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { sameContent } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import {
	type DomainFieldDesc,
	type FieldDesc,
	nestedFields,
	type RelationDesc,
	type SchemaDesc,
	type VariantFieldDesc
} from "#compiler/ir/desc.ts"
import { type DeclaredEntries, noDeclaredEntries } from "#compiler/schema/declared-entries.ts"
import { levelsOfContent, levelsUnder } from "#compiler/schema/level-walk.ts"
import {
	type CanonicalStatement,
	canonicalStatementOf,
	naturalDomain,
	type Owned,
	visitDeclaredFields
} from "#compiler/schema/own.ts"
import type { RoleLevel } from "#compiler/schema/world.ts"
import type { AnyDerived } from "#compiler/types/derived/derived.ts"
import type { AnyVariant } from "#compiler/types/fields/field.ts"
import type { AnyFunction } from "#compiler/types/schema/function.ts"
import type { AnyRecords } from "#compiler/types/schema/records.ts"
import type { AnyClosed, AnyRelation } from "#compiler/types/schema/relation.ts"
import type { AnyFragment, AnySchema } from "#compiler/types/schema/schema.ts"
import type { Statement } from "#compiler/types/schema/statements.ts"

/**
 * Schema levels: a schema is itself, every schema its extends chain reaches, and the empty level below its root
 * (LevelsOf, emptyLevel).
 *
 * A level is its content, not its name or its declaration order: the content ownership's canonical description holds
 * (own.ts own), each level's relations by name and its statements by canonical text. A schema value's content is read
 * once, when schema(...) or schema.extend(...) builds it, from the descriptions its relations carry and its own
 * statements' canonical texts, over the content of the level below; every level check compares contents by structure
 * (core/canonical.ts sameContent), never by an encoding of them.
 *
 * The content of one level of a schema and of every level below it, as its description's bases are: each relation the
 * level declares that no level below declares alike, by name with its description; the canonical text of each
 * statement the level writes that no level below writes; and the levels it is over, its bases. Two schemas are one
 * content exactly when their levels are, level for level (sameLevel), whatever name places them and whatever order a
 * level lists its bases in.
 */
export interface SchemaContent {
	readonly relations: ReadonlyMap<string, RelationDesc>
	readonly statements: ReadonlySet<string>
	/**
	 * Each statement the level writes, in the order its description holds them, in canonical form with its canonical
	 * text, read once where the statement was built or entered: what ownership reads the level's statements by.
	 */
	readonly canonical: ReadonlyArray<CanonicalStatement>
	/** The levels it is over, as its description lists them (ir/desc.ts SchemaBases): none for a root. */
	readonly bases: ReadonlyArray<SchemaContent>
	/**
	 * The catalog entries the level's declarations declare for the laws no statement states (law(...),
	 * law-entries.ts declaredEntriesOf), its listed fragments' among them: no part of the level's identity, which
	 * sameLevel reads, and none for a level read from its description.
	 */
	readonly entries: DeclaredEntries
	/**
	 * The content of each fragment the level's list holds (schema.ts fragmentBuilder), in list order: each is a level of
	 * every schema whose levels list it (isLevelOf), and a schema's build holds every statement of its levels to it
	 * (schema.ts reachesListed, fragment.ts fragmentReach). It is no part of the level's identity (sameLevel), since a
	 * listed fragment's relations and statements are the level's own; a level read from its description lists none, and
	 * a fragment's own content none.
	 */
	readonly fragments: ReadonlyArray<SchemaContent>
	/**
	 * The records the level lists whole (program/records.ts records), every relation in its list and every law among its
	 * statements (schema.ts recordsListed), in list order, each by its value, its identity: how a read or an insert of
	 * them finds the level lists them (listsRecords), and a login's served file the records its base lists. It is no
	 * part of the level's identity (sameLevel), as its fragments are not; a level read from its description lists none.
	 */
	readonly records: ReadonlyArray<AnyRecords>
	/**
	 * Every domain a relation of the level or of a level below declares a field by, by name, natural's in every level's:
	 * its descriptor (own.ts visitDeclaredFields, the walk ownership collects a schema's domains by), the one ownership
	 * holds for it (own.ts OwnedDeclaredDomain), since ownership refuses two declarations of one name whose descriptors differ
	 * (DuplicateIdentity). Read once, at the build, over the level below's: what records(...) types a domain column by
	 * (program/records.ts), so no reader owns a level to look a domain up. No part of the level's identity (sameLevel):
	 * it is its relations'.
	 */
	readonly domains: ReadonlyMap<string, DomainFieldDesc>
	/**
	 * Every variant the level or a level below lists, by name: its descriptor, its arms' checks with it, the one
	 * ownership holds for it (own.ts OwnedVariant): what records(...) types a variant column by (program/records.ts), so
	 * a record's field of a variant is the variant's one declaration. Part of the level's identity (sameLevel), as its
	 * relations are.
	 */
	readonly variants: ReadonlyMap<string, VariantFieldDesc>
}

/**
 * A built schema's content (schema.ts schema(...) and schema.extend(...)): its level's, and the schema owned once
 * (own.ts ownBuilt), or the refusal ownership met, which the value holds from where it is first read: every reader of a
 * built schema's Owned reads this one, shared by reference: records(...) over the schema, its compile
 * (program/schema.ts compiledSchema), its artifacts, describe, a role over it and a login's compile, so no reader owns a
 * built schema again, and a program of many records over one schema owns it once, not once a records. Ownership owns a
 * level and every level below it whole, so it waits for its first reader: a schema.extend chain of 34 levels, metis's,
 * whose records read 5, owns those 5 and not every level it built.
 */
export interface BuiltSchemaContent extends SchemaContent {
	readonly owned: () => Result.Result<Owned, CompileError>
	readonly arguments: BuiltArguments
}

/**
 * The arguments a built schema's builder was called with, its name aside, each as given and in order: a root's list
 * and statements (schema(...)), or a level's bases, list and statements (schema.extend). The value's record of relations
 * and the level's description keep no fragment and no function value of the list; these keep every declaration, so
 * the level is built again from them under another name whole, as a test installs a fixture under an allocated name.
 */
export type BuiltArguments =
	| {
			readonly kind: "root"
			readonly relations: ReadonlyArray<
				AnyRelation | AnyClosed | AnyVariant | AnyFragment | AnyFunction
			>
			readonly statements: ReadonlyArray<Statement>
	  }
	| {
			readonly kind: "extend"
			readonly bases: NonEmptyReadonlyArray<AnySchema>
			readonly relations: ReadonlyArray<
				AnyRelation | AnyClosed | AnyVariant | AnyDerived | AnyFragment | AnyFunction
			>
			readonly statements: ReadonlyArray<Statement>
	  }

/** A relation a level declares: its name and its description, a derived relation's as the level holds it. */
export interface LevelRelation {
	readonly name: string
	readonly desc: RelationDesc
}

/** Whether a level `bases` reach writes the statement of canonical text `text`. */
const writtenBelow = (bases: ReadonlyArray<SchemaContent>, text: string): boolean =>
	levelsUnder(bases).some((at) => at.statements.has(text))

/** The declarations a level's content holds by name (SchemaContent domains and variants). */
type LevelDeclarations = Pick<SchemaContent, "domains" | "variants">

/** Adds the declaration `desc` to `added` under its name where neither `held` nor `added` holds one by it yet. */
const addFirst = <D extends { readonly name: string }>(
	held: ReadonlyMap<string, D>,
	added: Map<string, D>,
	desc: D
): void => {
	if (!held.has(desc.name) && !added.has(desc.name)) {
		added.set(desc.name, desc)
	}
}

/** The map `held` with each of `added`, which it does not hold, `held` itself where `added` holds none. */
const heldWith = <D>(
	held: ReadonlyMap<string, D>,
	added: ReadonlyMap<string, D>
): ReadonlyMap<string, D> => (added.size === 0 ? held : new Map([...held, ...added]))

/**
 * The domains and the variants of a level that declares `relations` and lists `variants` over the levels `bases`
 * (SchemaContent domains and variants): its bases', natural alone and no variant at a root; each variant the level
 * lists; and each domain the level's relations' fields or its variants' arms declare that none below does, each
 * relation's in name order, its fields' in heading order, then each variant's arms' in list order, the first
 * declaration's descriptor. Its one base's own map where the level declares no new one.
 */
const declarationsOver = (
	relations: ReadonlyArray<LevelRelation>,
	variants: ReadonlyArray<VariantFieldDesc>,
	bases: ReadonlyArray<SchemaContent>
): LevelDeclarations => {
	const [first, ...more] = bases
	const domains =
		first === undefined
			? new Map([[naturalDomain.name, naturalDomain]])
			: more.reduce((held, b) => heldWith(held, b.domains), first.domains)
	const addedDomains = new Map<string, DomainFieldDesc>()
	const addDomain = (nested: FieldDesc): void => {
		if (nested.kind === "domain") {
			addFirst(domains, addedDomains, nested)
		}
	}
	for (const r of relations.toSorted((a, b) => (a.name < b.name ? -1 : 1))) {
		visitDeclaredFields(r.desc, (_field, nested) => addDomain(nested))
	}
	for (const v of variants) {
		nestedFields(v, addDomain)
	}
	return {
		domains: heldWith(domains, addedDomains),
		variants: heldWith(
			bases.reduce<ReadonlyMap<string, VariantFieldDesc>>(
				(held, b) => heldWith(held, b.variants),
				new Map()
			),
			new Map(variants.map((v) => [v.name, v] as const))
		)
	}
}

/**
 * The content of a level that declares `relations`, lists `variants` and writes `statements`, each in canonical form with its text
 * (own.ts CanonicalStatement), over the levels `bases`, its list holding the fragments of content `fragments` and the
 * records `records`; a fragment's own content is a root level's that lists no fragment.
 */
export const levelContent = (
	relations: ReadonlyArray<LevelRelation>,
	variants: ReadonlyArray<VariantFieldDesc>,
	statements: ReadonlyArray<CanonicalStatement>,
	bases: ReadonlyArray<SchemaContent>,
	fragments: ReadonlyArray<SchemaContent>,
	records: ReadonlyArray<AnyRecords>,
	entries: DeclaredEntries
): SchemaContent => {
	const own = new Map(relations.map((r) => [r.name, r.desc] as const))
	const texts = new Set(statements.flatMap((s) => (writtenBelow(bases, s.text) ? [] : [s.text])))
	return Object.freeze({
		relations: own,
		statements: texts,
		canonical: Object.freeze(statements),
		bases: Object.freeze([...bases]),
		fragments: Object.freeze([...fragments]),
		records: Object.freeze([...records]),
		entries,
		...declarationsOver(relations, variants, bases)
	})
}

/** The content of each description read, by the description: a level two levels are over is read once. */
const readContents = new WeakMap<SchemaDesc, SchemaContent>()

/**
 * The content of a schema description no builder made, read where it enters (program/schema.ts parseSchemaInput): each
 * level's relations and its statements' canonical texts read from their descriptions, which a built schema's relations
 * and statements carry instead.
 */
export const contentOfDesc = (desc: SchemaDesc): SchemaContent =>
	readContents.getOrInsertComputed(desc, () =>
		levelContent(
			desc.relations.map((r) => ({ name: r.name, desc: r })),
			desc.variants ?? [],
			desc.statements.map(canonicalStatementOf),
			desc.bases.map(contentOfDesc),
			[],
			[],
			noDeclaredEntries
		)
	)

/**
 * Whether two levels and every level below each are one content, level for level: the same relations by name, each
 * pair one content (core/canonical.ts sameContent), the same statement texts, over levels below that are one content.
 * One level met twice is one content at once, so a level is read only where the two differ.
 */
export const sameLevel = (a: SchemaContent, b: SchemaContent): boolean => {
	/** The pairs met, each true until it is found otherwise, so a pair two paths reach is compared once. */
	const met = new Map<SchemaContent, Map<SchemaContent, boolean>>()
	const same = (x: SchemaContent, y: SchemaContent): boolean => {
		if (x === y) {
			return true
		}
		const known = met.get(x)?.get(y)
		if (known !== undefined) {
			return known
		}
		met.getOrInsertComputed(x, () => new Map()).set(y, true)
		const verdict =
			x.relations.size === y.relations.size &&
			x.statements.size === y.statements.size &&
			x.variants.size === y.variants.size &&
			x.bases.length === y.bases.length &&
			[...x.variants].every(([name, desc]) => {
				const listed = y.variants.get(name)
				return listed !== undefined && sameContent(desc, listed)
			}) &&
			[...x.statements].every((text) => y.statements.has(text)) &&
			[...x.relations].every(([name, desc]) => {
				const other = y.relations.get(name)
				return other !== undefined && sameContent(desc, other)
			}) &&
			x.bases.every((xb) => y.bases.some((yb) => same(xb, yb))) &&
			y.bases.every((yb) => x.bases.some((xb) => same(xb, yb)))
		met.getOrInsertComputed(x, () => new Map()).set(y, verdict)
		return verdict
	}
	return same(a, b)
}

/**
 * Whether two roles are one level (world.ts RoleLevel): one Description but for its base, which each names, over bases
 * of one name and one content (sameLevel). One role met twice is one level at once.
 */
export const sameRoleLevel = (a: RoleLevel, b: RoleLevel): boolean =>
	a === b ||
	(a.desc.base.name === b.desc.base.name &&
		sameLevel(a.base, b.base) &&
		sameContent({ ...a.desc, base: undefined }, { ...b.desc, base: undefined }))

/**
 * The empty level: no relation, no statement, nothing below it, the level below every root (schema/api.ts
 * schema.empty). It is a level of every level (isLevelOf), and a role holds it whole whatever it holds (world.ts
 * RoleLevel whole), vacuously, so a program over it, a read of no relation, runs on every role and reads nothing the
 * role does not hold. Every level of its content is it, whatever name a schema of no relation places it under.
 */
export const emptyLevel: SchemaContent = levelContent([], [], [], [], [], [], noDeclaredEntries)

/**
 * The empty level's name: no declared name (core/identity.ts DeclaredNamespace), so no schema(...) a caller builds is
 * named so, and its type's key (types/schema/schema.ts LevelKeyOf, EmptyLevel) is no root's. It is the root of no
 * installation (schema/level.ts installationOf): a level of every one, which installs nothing.
 */
export const emptyLevelName = "(empty level)"

/**
 * Whether `lower` is one of the levels of `higher`, higher itself, a level its extends chain reaches, a fragment one of
 * those lists, or the empty level below its root (emptyLevel), each compared by content whatever name places it: the
 * one level check every entry point shares (role admission of a query entry, ChangeSet building, workload(...),
 * login(...), a query's and a ChangeSet's compilation against the Db's schema, program/schema.ts levelSchema).
 *
 * Which levels a schema holds is the rule types/schema/schema.ts LevelsOf states at the type level, and the two state
 * one rule: a schema's levels are what its value was built from, its bases and the fragments its levels list, never
 * every root that some level of it holds whole. A root schema of another's relations (a schema built apart from it
 * over the same relation values) is no level of it at either, so a program written over the one is refused over the
 * other. Membership by content alone would need the type layer to compare relation records structurally across every
 * level at each reader of a level, which LevelsOf's walk of the extends chain, by phantom, never does; so the engine
 * reads the type layer's rule, by content where the types read by name.
 */
export const isLevelOf = (lower: SchemaContent, higher: SchemaContent): boolean =>
	levelsOfContent(higher).some(
		(at) => sameLevel(at, lower) || at.fragments.some((f) => sameLevel(f, lower))
	) || sameLevel(emptyLevel, lower)

/**
 * Whether the level `level` lists the records `records`: one of its levels (isLevelOf's, levelsOfContent) or a fragment
 * one of them lists holds them among its records, by identity. What a read and an insert of records require of the
 * level they are over (program/records.ts stateOf).
 */
export const listsRecords = (level: SchemaContent, records: AnyRecords): boolean =>
	levelsOfContent(level).some(
		(at) => at.records.includes(records) || at.fragments.some((f) => f.records.includes(records))
	)
