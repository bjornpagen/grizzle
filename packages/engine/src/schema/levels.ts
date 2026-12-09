import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { sameContent } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type {
	DomainFieldDesc,
	RelationDesc,
	SchemaDesc,
	VariantFieldDesc
} from "#compiler/ir/desc.ts"
import { type DeclaredEntries, noDeclaredEntries } from "#compiler/schema/declared-entries.ts"
import { decidingStatement } from "#compiler/schema/fragment.ts"
import {
	type CanonicalStatement,
	canonicalStatementOf,
	naturalDomain,
	type Owned,
	visitDeclaredFields
} from "#compiler/schema/own.ts"
import type { RoleLevel } from "#compiler/schema/world.ts"
import type { AnyDerived } from "#compiler/types/derived/derived.ts"
import type { AnyFunction } from "#compiler/types/schema/function.ts"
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
 * The content of one level of a schema and of every level below it, as its description's extends chain is: each
 * relation the level declares that no level below declares alike, by name with its description; the canonical text of
 * each statement the level writes that no level below writes; and the level below. Two schemas are one content exactly
 * when their levels are, level for level (sameLevel), whatever name places them.
 */
export interface SchemaContent {
	readonly relations: ReadonlyMap<string, RelationDesc>
	readonly statements: ReadonlySet<string>
	/**
	 * Each statement the level writes, in the order its description holds them, in canonical form with its canonical
	 * text, read once where the statement was built or entered: what ownership reads the level's statements by.
	 */
	readonly canonical: ReadonlyArray<CanonicalStatement>
	readonly below: SchemaContent | undefined
	/**
	 * The catalog entries the level's declarations declare for the laws no statement states (law(...),
	 * law-entries.ts declaredEntriesOf), its listed fragments' among them: no part of the level's identity, which
	 * sameLevel reads, and none for a level read from its description.
	 */
	readonly entries: DeclaredEntries
	/**
	 * The content of each fragment the level's list holds (schema.ts fragmentBuilder), in list order, which a schema's
	 * build holds every statement of its levels to (schema.ts reachesListed, fragment.ts fragmentReach). It is no part
	 * of the level's identity (sameLevel), since a listed fragment's relations and statements are the level's own, and
	 * no part of which levels the level holds (isLevelOf), which reads content alone; a level read from its description
	 * lists none, and a fragment's own content none.
	 */
	readonly fragments: ReadonlyArray<SchemaContent>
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
	 * Every variant a relation of the level or of a level below declares a field by, by name: its descriptor, its arms'
	 * checks with it, the one ownership holds for it (own.ts OwnedVariant), read as `domains` is, by the same walk: what
	 * records(...) types a variant column by (program/records.ts), so a record's field of a variant is the variant's one
	 * declaration. No part of the level's identity (sameLevel): it is its relations'.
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
 * and statements (schema(...)), or a level's base, list and statements (schema.extend). The value's record of relations
 * and the level's description keep no fragment and no function value of the list; these keep every declaration, so
 * the level is built again from them under another name whole, as a test installs a fixture under an allocated name.
 */
export type BuiltArguments =
	| {
			readonly kind: "root"
			readonly relations: ReadonlyArray<AnyRelation | AnyClosed | AnyFragment | AnyFunction>
			readonly statements: ReadonlyArray<Statement>
	  }
	| {
			readonly kind: "extend"
			readonly base: AnySchema
			readonly relations: ReadonlyArray<
				AnyRelation | AnyClosed | AnyDerived | AnyFragment | AnyFunction
			>
			readonly statements: ReadonlyArray<Statement>
	  }

/** A relation a level declares: its name and its description, a derived relation's as the level holds it. */
export interface LevelRelation {
	readonly name: string
	readonly desc: RelationDesc
}

/** Whether a level below declares the relation alike: under its name, with its content. */
const declaredBelow = (below: SchemaContent | undefined, relation: LevelRelation): boolean => {
	for (let at = below; at !== undefined; at = at.below) {
		const declared = at.relations.get(relation.name)
		if (declared !== undefined && sameContent(declared, relation.desc)) {
			return true
		}
	}
	return false
}

/** Whether a level below writes the statement of canonical text `text`. */
const writtenBelow = (below: SchemaContent | undefined, text: string): boolean => {
	for (let at = below; at !== undefined; at = at.below) {
		if (at.statements.has(text)) {
			return true
		}
	}
	return false
}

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
 * The domains and the variants of a level that declares `relations` over the level `below` (SchemaContent domains
 * and variants): the level below's, natural alone and no variant at a root, and each the level's relations declare that
 * none below does, each relation's in name order, its fields' in heading order, the first declaration's descriptor. The
 * level below's own map where the level declares no new one.
 */
const declarationsOver = (
	relations: ReadonlyArray<LevelRelation>,
	below: SchemaContent | undefined
): LevelDeclarations => {
	const domains = below?.domains ?? new Map([[naturalDomain.name, naturalDomain]])
	const variants = below?.variants ?? new Map<string, VariantFieldDesc>()
	const addedDomains = new Map<string, DomainFieldDesc>()
	const addedVariants = new Map<string, VariantFieldDesc>()
	for (const r of relations.toSorted((a, b) => (a.name < b.name ? -1 : 1))) {
		visitDeclaredFields(r.desc, (_field, nested) => {
			if (nested.kind === "domain") {
				addFirst(domains, addedDomains, nested)
			}
			if (nested.kind === "variant") {
				addFirst(variants, addedVariants, nested)
			}
		})
	}
	return {
		domains: heldWith(domains, addedDomains),
		variants: heldWith(variants, addedVariants)
	}
}

/**
 * The content of a level that declares `relations` and writes `statements`, each in canonical form with its text
 * (own.ts CanonicalStatement), over the level `below`, its list holding the fragments of content `fragments`; a
 * fragment's own content is a root level's that lists none.
 */
export const levelContent = (
	relations: ReadonlyArray<LevelRelation>,
	statements: ReadonlyArray<CanonicalStatement>,
	below: SchemaContent | undefined,
	fragments: ReadonlyArray<SchemaContent>,
	entries: DeclaredEntries
): SchemaContent => {
	const own = new Map(
		relations.flatMap((r) => (declaredBelow(below, r) ? [] : [[r.name, r.desc] as const]))
	)
	const texts = new Set(statements.flatMap((s) => (writtenBelow(below, s.text) ? [] : [s.text])))
	return Object.freeze({
		relations: own,
		statements: texts,
		canonical: Object.freeze(statements),
		below,
		fragments: Object.freeze([...fragments]),
		entries,
		...declarationsOver(relations, below)
	})
}

/** The content of the level `desc` extends, none for a root (contentOfDesc). */
const contentBelow = (desc: SchemaDesc): SchemaContent | undefined => {
	const [base] = desc.bases
	return base === undefined ? undefined : contentOfDesc(base)
}

/**
 * The content of a schema description no builder made, read where it enters (program/schema.ts parseSchemaInput): each
 * level's relations and its statements' canonical texts read from their descriptions, which a built schema's relations
 * and statements carry instead.
 */
export const contentOfDesc = (desc: SchemaDesc): SchemaContent =>
	levelContent(
		desc.relations.map((r) => ({ name: r.name, desc: r })),
		desc.statements.map(canonicalStatementOf),
		contentBelow(desc),
		[],
		noDeclaredEntries
	)

/**
 * Whether two levels and every level below each are one content, level for level: the same relations by name, each
 * pair one content (core/canonical.ts sameContent), the same statement texts, over levels below that are one content.
 * One level met twice is one content at once, so a level is read only where the two differ.
 */
export const sameLevel = (a: SchemaContent | undefined, b: SchemaContent | undefined): boolean => {
	for (let x = a, y = b; x !== y; x = x.below, y = y.below) {
		if (
			x === undefined ||
			y === undefined ||
			x.relations.size !== y.relations.size ||
			x.statements.size !== y.statements.size ||
			![...x.statements].every((text) => y.statements.has(text)) ||
			![...x.relations].every(([name, desc]) => {
				const other = y.relations.get(name)
				return other !== undefined && sameContent(desc, other)
			})
		) {
			return false
		}
	}
	return true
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
export const emptyLevel: SchemaContent = levelContent([], [], undefined, [], noDeclaredEntries)

/**
 * Whether `lower` is one of the levels of `higher`, compared by content whatever name places them (as
 * types/schema/schema.ts IsLevelOf states at the type level): the one level check every entry point shares (role
 * admission of a query entry, ChangeSet building, workload(...), login(...), a query's and a ChangeSet's compilation
 * against the Db's schema, program/schema.ts levelSchema). A level of several levels is one where some level of
 * `higher`, with every level below it, is it (sameLevel). A root level, a fragment's or a root schema's, is one where
 * it is held whole (`holdsRoot`): a program over it reads and writes its relations alone, under its statements, so it
 * means there what it means over it wherever some level of `higher` declares its relations alike and writes its
 * statements, and none at or below that level that is none of its own decides how one of its relations is written
 * (fragment.ts decidingStatement). A fragment's listing level holds it so, as fragment.ts fragmentReach holds where a
 * schema is built; so does every level the empty level, and a level of one content as another, built or decoded, since
 * the rule reads content alone, so sameLevel is a congruence of it and highestLevel reads it in any order.
 */
export const isLevelOf = (lower: SchemaContent, higher: SchemaContent): boolean => {
	if (lower.below === undefined) {
		return holdsRoot(higher, lower)
	}
	for (let at: SchemaContent | undefined = higher; at !== undefined; at = at.below) {
		if (sameLevel(at, lower)) {
			return true
		}
	}
	return false
}

/**
 * Whether some level of `higher`, with every level below it, holds the root level `root` whole: declares each of its
 * relations alike and writes each of its statements, and writes no statement that is none of its own and decides how one
 * of its relations is written (fragment.ts decidingStatement). The levels below hold fewer statements, so the one
 * level read is the lowest that declares and writes all of them: each relation and statement of the root is held at
 * the lowest level that holds it (levelContent), the root's at the highest of those.
 */
const holdsRoot = (higher: SchemaContent, root: SchemaContent): boolean => {
	const chain: Array<SchemaContent> = []
	for (let at: SchemaContent | undefined = higher; at !== undefined; at = at.below) {
		chain.push(at)
	}
	const lowest = (holds: (level: SchemaContent) => boolean): number => chain.findLastIndex(holds)
	const depths = [
		...[...root.relations].map(([name, desc]) =>
			lowest((level) => {
				const declared = level.relations.get(name)
				return declared !== undefined && sameContent(declared, desc)
			})
		),
		...[...root.statements].map((text) => lowest((level) => level.statements.has(text)))
	]
	if (depths.includes(-1)) {
		return false
	}
	const statements = chain
		.slice(depths.reduce((highest, depth) => Math.min(highest, depth), chain.length))
		.flatMap((level) => level.canonical)
	return decidingStatement(root, statements) === undefined
}
