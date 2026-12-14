import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import type { WellFormedText } from "@bjornpagen/grizzle-text/decode"
import { type NameRecord, nameRecord } from "#compiler/core/brand.ts"
import {
	arrayText,
	catchCompileError,
	catchRefusal,
	KeyLedger,
	refuseWith,
	sameContent,
	unwrap
} from "#compiler/core/canonical.ts"
import type {
	DeclaredKeyFault,
	OrdinaryWhy,
	RoleRule,
	SchemaFault,
	SchemaGap
} from "#compiler/core/causes.ts"
import type { SessionsLimit } from "#compiler/core/connections.ts"
import {
	CompileError,
	type KeyRefusal,
	type LevelReach,
	malformedBy,
	undeclaredRelation
} from "#compiler/core/errors.ts"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { type IdentityDigest, schemaFingerprint } from "#compiler/core/fingerprint.ts"
import {
	admitSchemaName,
	type DeclaredName,
	DeclaredNamespace,
	type Identity,
	identifierOf,
	conversionOf,
	identity,
	type HeldName,
	type InstallationKey,
	installedSchema,
	type SchemaName
} from "#compiler/core/identity.ts"
import {
	type ColumnIdent,
	type ConstraintName,
	FieldId,
	type IdentityKind,
	LoginName,
	RoleName,
	type RelationIdent,
	type SchemaFingerprint
} from "#compiler/core/ids.ts"
import { labeledChildLoc, SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type NonEmptyCanonicalSet, nonEmptyNameSet } from "#compiler/core/set.ts"
import type { Sla } from "#compiler/core/sla.ts"
import {
	isDrawnType,
	type AdmittedClosedRelation,
	bareDesc,
	candidateKeyFields,
	closedIdBase,
	type BodyPlaceholderDesc,
	type BodySpellingDesc,
	type CompareOp,
	conjunctsOf,
	type ContextDesc,
	type DomainFieldDesc,
	declaredNaming,
	decodeRoleOver,
	definitionFields,
	descIdentities,
	descIdentity,
	descText,
	descTextOver,
	exprChildren,
	type ExprDesc,
	type FieldDesc,
	fieldTermsOf,
	type FunctionDesc,
	type FunctionTypeDesc,
	fieldTypes,
	heldRelation,
	leadsWithHeading,
	type LevelPlace,
	levelOrder,
	levelsBelow,
	levelUnder,
	levelWithin,
	type LiteralDesc,
	type LoginDesc,
	nestedFields,
	type QueryDesc,
	type RelationDesc,
	type RelationNaming,
	type RoleDesc,
	type RoleEntryDesc,
	type RosterDesc,
	type RosterNaming,
	type SchemaDesc,
	schemaLevelDesc,
	type SchemaRelationDesc,
	type SelectionDesc,
	type SideDesc,
	type SlotsDesc,
	type StatementDesc,
	type TermDesc,
	termText,
	type UnitDesc,
	type UnitBorrows,
	type UnitFieldDesc,
	type VariantFieldDesc,
	type WriteMode,
	type Writing,
	writtenNames,
	type Located,
	type TransitionDesc,
	type TransitionLawDesc,
	type TransitionSideDesc,
	type TransitionTargetDesc,
	transitionFields,
	transitionsOf
} from "#compiler/ir/desc.ts"
import type { Inserts } from "#compiler/ir/law.ts"
import type { OwnedSchema } from "#compiler/ir/products.ts"
import type { DeclaredKey } from "#compiler/ir/rel.ts"
import { Roster } from "#compiler/ir/scalar.ts"
import { compatible } from "#compiler/scalar/compute/types.ts"
import { isNaturalDesc, naturalDescriptor } from "#compiler/scalar/natural.ts"
import { declaredCapabilities, scalarTypeOf } from "#compiler/scalar/registry.ts"
import {
	type DeclaredEntries,
	derivedStatement,
	mergedDeclared,
	mergedEntry,
	noDeclaredEntries
} from "#compiler/schema/declared-entries.ts"
import { type WritableEntry, writableEntry } from "#compiler/schema/entry.ts"
import {
	canonicalFunctions,
	type OwnedFunction,
	ownFunctions
} from "#compiler/schema/function-own.ts"
import { levelsOfContent } from "#compiler/schema/level-walk.ts"
import type { SchemaContent } from "#compiler/schema/levels.ts"
import { type KeyLayout, keyLayout } from "#compiler/schema/representability.ts"
import { headTypes, ownersOf, type UnitOwner } from "#compiler/schema/scope.ts"
import { foreignInput, rowOnlyRefusal } from "#compiler/schema/terms.ts"
import { attachesHeading, inputTexts, queryUses } from "#compiler/schema/walk.ts"
import type { StatedEntry } from "#compiler/types/changeset/changeset.ts"

/** A schema's description malformed as its owning reads it, refused at `loc` (SchemaFault). */
function refuseSchema(loc: SourceLoc, fault: SchemaFault): never {
	return refuseWith({ _tag: "MalformedDescription", at: loc, what: { kind: "schema", fault } })
}

/** What a schema's owning does not support, refused at `loc` (SchemaGap). */
function refuseSchemaGap(loc: SourceLoc, gap: SchemaGap): never {
	return refuseWith({ _tag: "UnsupportedOperation", at: loc, capability: { kind: "schema", gap } })
}

/**
 * An owned field: `named` is its column's identity at the naming door and `column` that identity's identifier; `writing`
 * says how it is written, by its caller unless PostgreSQL generates it from its row.
 */
interface OwnedField {
	readonly id: FieldId
	readonly name: DeclaredName
	readonly desc: FieldDesc
	readonly writing: Writing
	readonly named: Identity<"column">
	readonly column: ColumnIdent
}

/** An owned key: its relation's primary key, or a candidate key over it. */
export type OwnedKey = OwnedKeyOf<true, "primaryKey"> | OwnedKeyOf<false, "key">

/** An owned key (OwnedKey), `Primary` whether it is its relation's primary key. */
export interface OwnedKeyOf<Primary extends boolean, Named extends "primaryKey" | "key"> {
	readonly fields: DeclaredKey
	readonly primary: Primary
	/** The key's identity at the naming door, a primary key's or a candidate key's over its fields in declared order. */
	readonly named: Identity<Named>
	/** The constraint identifier, the identity's. */
	readonly constraint: ConstraintName
	readonly loc: SourceLoc
}

/** An owned row check: its identity at the naming door and its constraint identifier, the identity's. */
export interface OwnedCheck {
	readonly named: Identity<"check">
	readonly constraint: ConstraintName
}

/** What an owned closed relation or derived relation holds before its kind: its declared name, level and location. */
type OwnedBase = Omit<Owning<"closedRelation" | "derived">, "kind" | "desc">

/**
 * An owned relation of kind K, its name as the schema's namespace took it, N: a declared name, or, for an ordinary
 * relation or a roster, a name a library derives (ir/desc.ts RelationNaming, RosterNaming), which no readable identity
 * takes. `level` is the schema level that declares it: 0 for the root schema, n for its n-th extension.
 */
interface Owning<K extends RelationDesc["kind"], N extends HeldName = DeclaredName> {
	readonly name: N
	readonly kind: K
	readonly level: number
	readonly desc: Extract<SchemaRelationDesc, { readonly kind: K }>
	readonly loc: SourceLoc
}

/**
 * A stored relation's or roster's names (Owner #storedNames, #rosterNames): its name as the schema's namespace took it,
 * and the identities at the naming door of what it installs, its table or domain (`named`), and of its whole view, each
 * as its naming names it.
 */
interface NamedBy<K extends "table" | "rosterDomain"> {
	readonly name: HeldName
	readonly named: Identity<K>
	readonly whole: Identity<"wholeView">
}

/**
 * What an installed relation is named by: `named` its table's or roster domain's identity at the naming door, and
 * `ident` that identity's identifier. A closed relation installs no relation of its own, and a derived relation none
 * by its name: the table that holds its rows, where one does, is its canonical relation's, named by the digest of its
 * canonical form (analysis/derived/canonical.ts; core/identity.ts view), a hashed name no declared name meets.
 */
interface Installed<K extends "table" | "rosterDomain"> {
	readonly named: Identity<K>
	readonly ident: RelationIdent
}

export type OwnedRelation =
	| (Owning<"relation", HeldName> &
			Installed<"table"> & {
				/** Its whole view's identity, named by its naming as its table is (NamedBy). */
				readonly whole: Identity<"wholeView">
				readonly fields: NameRecord<OwnedField>
				/** Its primary key, then each key statement's key over it, in statement order. */
				readonly keys: readonly [
					OwnedKeyOf<true, "primaryKey">,
					...ReadonlyArray<OwnedKeyOf<false, "key">>
				]
				/** Each row check statement's check over it, in statement order. */
				readonly checks: ReadonlyArray<OwnedCheck>
				readonly mutable: boolean
				readonly inserts: Inserts
			})
	| (Owning<"closed", HeldName> &
			Installed<"rosterDomain"> & {
				/** Its whole view's identity, named by its naming as its domain is (NamedBy). */
				readonly whole: Identity<"wholeView">
				/**
				 * The roster its handles type, its handles' digest taken once here, which every reading of the owned schema
				 * types a closed id over it by.
				 */
				readonly roster: Roster
				/** Its one field, its handle under `id`. */
				readonly fields: NameRecord<OwnedField>
			})
	| (Owning<"closedRelation"> & {
			readonly fields: NameRecord<OwnedField>
	  })
	| (Owning<"derived"> & {
			readonly reads: ReadonlyArray<string>
	  })

/**
 * An owned domain: its declared name, its type-level brand, its descriptor, and its level, the lowest level of a
 * stored relation whose fields hold its values (the root's for natural, which every schema owns): the lowest level
 * whose schema, owned alone, owns it, and so states its law. Ownership names no installed object for it: its domain is
 * named by the domain's physical definition, which only the installation's names spell (physical/ddl/names.ts
 * InstallNames.domainNamed), so domains of one definition share one domain.
 */
export interface OwnedDeclaredDomain {
	readonly name: DeclaredName
	readonly desc: DomainFieldDesc
	/** The descriptor's canonical text (ir/desc.ts descText), read once where ownership met it. */
	readonly text: string
	readonly loc: SourceLoc
	readonly level: number
}

/**
 * An owned variant (ir/scalar.ts VariantType): its declared name, its descriptor, where it is listed, and its level, the
 * level whose list lists it (SchemaDesc variants), as a roster's is the level that declares it. Its name is one of the schema's one namespace of
 * relations, rosters, domains and variants, since the installation names its domain by it (core/identity.ts
 * identity.variantDomain), and one name is one declaration.
 */
export interface OwnedVariant {
	readonly name: DeclaredName
	readonly desc: VariantFieldDesc
	readonly loc: SourceLoc
	readonly level: number
}

/**
 * Ownership: a SchemaDesc to an OwnedSchema.
 *
 * own() is the first compiler pass over a schema. It turns the Description the builders recorded, or one a caller
 * deserialized, into the owned product: canonical fields with stable FieldIds, closed facts, declarations and their
 * source locations, the derived PostgreSQL identifiers, and the schema fingerprint. It is pure, returns a Result, and
 * never throws. It refuses, each with its source location:
 *
 * - a malformed description, or a statement naming a relation, field or handle no level declares
 *   (MalformedDescription), including a derived relation outside an extension, a derived level that disagrees with
 *   what the definition reads, a definition that reads its own level or above, and a definition that reads a parameter
 *   or a context;
 * - a relation, closed relation or domain name reused with a conflicting descriptor (DuplicateIdentity);
 * - a roster handle longer than a name's 63 bytes, and a closed relation's row value of a closedId field, at
 *   any domain depth, or a selection or row check literal compared with one, that is not a handle of its roster
 *   (MalformedDescription);
 * - a side term pred of a field that is not natural, a selection or row check that reads anything but its own row,
 *   and a key over a closed relation (MalformedDescription);
 * - a key over a field of a type with no equality, and a side that reads one, as bytes is (UnsupportedOperation,
 *   scalar/registry.ts declaredCapabilities);
 * - a family, tree, fold or mutable statement over anything but ordinary relations (a derived relation's
 *   rows are its definition's, which no write draws), its slots' owner one with a field of its count, and a roster
 *   (MalformedDescription); a key's, a check's or a containment's side may read a derived relation, its terms and
 *   selection fields of the definition's heading, and the theory reads the rule over its definition
 *   (analysis/theory/query.ts);
 * - a primary or candidate key whose index entry can exceed PostgreSQL's limit (UnrepresentableKey, representability.ts),
 *   which ownership carries in `unrepresentable` and the compile refuses where it ends, with every other such key;
 * - a declared name the naming door's rule refuses (MalformedDescription, core/identity.ts parseDeclaredName, and
 *   parseSchemaName for the schema's), and two names of one namespace that convert to one identifier
 *   (IdentifierCollision with both locations, core/identity.ts DeclaredNamespace), a role's views included.
 *
 * Semantic identity excludes allocation order, callback identity, aliases and source locations.
 * Equivalent declarations agree: a relation, closed relation or statement declared twice identically is one
 * declaration, and the canonical description sorts each level's relations by name and its statements by identity
 * digest (ir/desc.ts descIdentity), and a closed relation holds its rows as a set by key (ir/desc.ts
 * AdmittedClosedRelation). A statement is canonicalized first: a check's and a selection's conjunctions and
 * disjunctions have their operands in canonical order, each comparison its canonical orientation and each IN list its
 * values in canonical order, so that reordered but equal declarations share one text. Roster order is kept, because it
 * is comparison order. The fingerprint hashes that canonical description (core/fingerprint.ts schemaFingerprint).
 * PostgreSQL identifiers are part of the installation artifact, not of the fingerprint.
 *
 * The owned schema: the frozen schema product (desc and fingerprint, ir/products.ts) with what ownership resolved
 * beside it.
 */
export interface Owned extends OwnedSchema {
	readonly name: string
	/**
	 * Each level of the schema, root first and the schema itself last: its declared name, the identity at the naming door
	 * of the PostgreSQL schema its relations install in, and its own fingerprint, the owned fingerprint of the schema
	 * whose top it is. An owned relation's `level` indexes it. The root's schema also holds what is the installation's
	 * own, every level's alike: its migrations ledger, its functions and its domain and text domains.
	 */
	readonly levels: NonEmptyReadonlyArray<OwnedLevel>
	/** Every relation of every level, by its name: a record of no prototype, so a name a statement, a role or a query
	 * reads it by is a relation's or none, never a member every object inherits. */
	readonly relations: NameRecord<OwnedRelation>
	/**
	 * Every statement of every level, deduplicated, each at its location in the decoded description, with its level and
	 * its catalog entry (StatedStatement), once at each lowest level that writes it (one in a tower), in canonical order:
	 * level by level, by identity within one, so a level's own schema, owned alone, states a subsequence of them, its
	 * levels' (ir/desc.ts levelOrder), a prefix in a tower. An index into them (a law's source and statements) is this
	 * owning's: a reader of two ownings' laws reads them by law identity, never by index.
	 */
	readonly statements: ReadonlyArray<StatedStatement>
	/**
	 * Each statement's index in `statements` by its canonical text (CanonicalStatement text): the owned statement a declared
	 * statement of any level is, which a law's `statements` name, its first copy where two levels beside one another
	 * both write it, whose laws are one.
	 */
	readonly statementAt: ReadonlyMap<string, number>
	/** Every unit the schema's levels declare, by its name, each with the stored relations under it (OwnedUnit). */
	readonly units: ReadonlyMap<string, OwnedUnit>
	/** The unit each stored relation under one sits under, by the relation's name: one unit at most a relation. */
	readonly unitOf: ReadonlyMap<string, UnitMember>
	/**
	 * The catalog entries the schema's declarations declare for the laws no statement states: a relation's primary key's,
	 * a generated field's, a refined text's pattern law's and a domain's (schema/declared-entries.ts DeclaredEntries).
	 */
	readonly declared: DeclaredEntries
	/**
	 * Every domain the schema's levels declare, by its declared name (OwnedDeclaredDomain): a record of no prototype, so a
	 * name a field, a query or a served parameter reads it by is a domain's or none, never a member every object inherits.
	 */
	readonly domains: NameRecord<OwnedDeclaredDomain>
	/** Every variant a level lists, by its declared name (OwnedVariant), a record of no prototype. */
	readonly variants: NameRecord<OwnedVariant>
	/** Every function a level declares, by its declared name (schema/function-own.ts). */
	readonly functions: Readonly<Record<string, OwnedFunction>>
	/** Every field of every relation and closed relation, sorted. */
	readonly fieldIds: ReadonlyArray<FieldId>
	/**
	 * The declared keys whose index entry no index holds, in the order ownership met them (ownKey): owned all the same,
	 * so the compile goes on to meet every other such key and refuses them all where it ends (core/canonical.ts
	 * KeyLedger), each stage's ledger starting from these.
	 */
	readonly unrepresentable: ReadonlyArray<KeyRefusal>
}

/**
 * A statement of an owned schema (Owned.statements): what ownership admitted (OwnedStatement); its level, the lowest
 * level that states it, whose schema, owned alone, states it and so every law it states (deploy/snapshot/build.ts
 * levelsOf); and its catalog entry, the entry its author declares for the laws it states (law(...)), or none, so each
 * law's is derived (types/changeset StatedEntry).
 */
export interface StatedStatement {
	readonly statement: OwnedStatement
	readonly level: number
	readonly entry: StatedEntry
}

/**
 * One level of an owned schema (Owned.levels), with the places of the levels below it (ir/desc.ts LevelPlace), which
 * every reader of a level's place reads through levelWithin and levelUnder.
 */
export interface OwnedLevel extends LevelPlace {
	readonly name: string
	/** The level's declared name as a schema's rule admits it, which an installation's key leads (installationsOf). */
	readonly level: SchemaName
	readonly fingerprint: SchemaFingerprint
	readonly loc: SourceLoc
}

/** A statement's side beside the terms it pairs: its relation and its selection. */
export type SideScope = Omit<SideDesc, "terms">

/** A term of a statement's left side with the term of its right side at its position: a contained's left and right. */
export interface SidePair {
	readonly left: TermDesc
	readonly right: TermDesc
}

/** A transition side's scope: its transition and its selection, its terms paired apart (OwnedTransitionLaw). */
export type TransitionSideScope = Omit<TransitionSideDesc, "terms">

/** What a containment from a transition is in, its scope: a relation's side's, or another transition side's. */
export type TransitionTargetScope =
	| { readonly kind: "relation"; readonly scope: SideScope }
	| { readonly kind: "transition"; readonly scope: TransitionSideScope }

/**
 * A law over a transition as ownership admitted it (ir/desc.ts TransitionLawDesc): each transition it reads an ordinary
 * open relation's keyed by scalars, a step's relation kept and with a field to change (`#transitionHeading`), every
 * field it reads one of the transition's heading; a containment's two sides of one width, their terms paired by
 * position once (pairSides).
 */
export type OwnedTransitionLaw =
	| Exclude<TransitionLawDesc, { readonly kind: "contained" }>
	| {
			readonly kind: "contained"
			readonly left: TransitionSideScope
			readonly right: TransitionTargetScope
			readonly pairs: NonEmptyReadonlyArray<SidePair>
	  }

/** The relation of each transition an owned law over transitions reads, each once, its subject's first. */
export const ownedTransitionRelations = (
	law: OwnedTransitionLaw
): NonEmptyReadonlyArray<string> => {
	switch (law.kind) {
		case "empty":
		case "check":
			return [law.source.relation]
		case "key":
			return [law.side.source.relation]
		case "contained": {
			const subject = law.left.source.relation
			const target = law.right
			return target.kind === "transition" && target.scope.source.relation !== subject
				? [subject, target.scope.source.relation]
				: [subject]
		}
	}
}

/** The relation a law over a transition reads as a side: a containment's target where it is a relation's side. */
export const ownedTargetRelations = (law: OwnedTransitionLaw): ReadonlyArray<string> =>
	law.kind === "contained" && law.right.kind === "relation" ? [law.right.scope.relation] : []

/**
 * What ownership made of a key statement. A key over a whole relation whose terms are all fields is a candidate key of
 * the relation, its identity minted, which the relation's keys hold beside its primary key. A key over a selection or
 * with a pred term constrains only the facts its side reads, so it is no key of the relation: it is a law over the
 * side, which the law model lowers from the statement's side. A key over a derived relation is `projected` too: the
 * theory states no law of one whose fields hold a key its definition proves, its whole heading's or its groups', live
 * or stored (analysis/derived/analyze.ts provesKey), which ownership, before any definition is analyzed, cannot know.
 */
export type OwnedKeyLaw =
	| { readonly kind: "candidate"; readonly key: OwnedKeyOf<false, "key"> }
	| { readonly kind: "projected" }

/**
 * A statement as ownership admitted it. A statement over two sides holds their scopes and their terms paired by
 * position, which ownership parsed once from two sides of one width (pairSides), so no later pass pairs two sides by
 * position. A family, a tree and a fold are their Descriptions, whose families the theory resolves.
 */
export type OwnedStatement =
	| Extract<StatementDesc, { readonly kind: "mutable" | "race" | "unit" | "series" }>
	| (Located & { readonly kind: "transition"; readonly law: OwnedTransitionLaw })
	| (Extract<StatementDesc, { readonly kind: "key" }> & { readonly key: OwnedKeyLaw })
	| (Omit<Extract<StatementDesc, { readonly kind: "check" }>, "name"> & {
			readonly name: DeclaredName
			readonly check: OwnedCheck
	  })
	| (Omit<Extract<StatementDesc, { readonly kind: "contained" }>, "left" | "right"> & {
			readonly left: SideScope
			readonly right: SideScope
			readonly pairs: NonEmptyReadonlyArray<SidePair>
	  })
	| Extract<StatementDesc, { readonly kind: "family" | "tree" | "fold" }>

/**
 * Every identity ownership minted, each once, in relation name order: each relation's and its fields', sequences', keys'
 * and checks'. A level's schema and a declared domain are the installation's to name. The installation's census and
 * its comments read them (physical/install/comments.ts).
 */
export const ownedIdentities = (owned: Owned): ReadonlyArray<Identity<IdentityKind>> =>
	Object.values(owned.relations).flatMap(relationIdentities)

/**
 * The identities ownership minted for `r`: the relation PostgreSQL installs for it (Installed), then its fields', then
 * its keys' and checks'. A closed relation installs no relation of its own and a derived relation none and no field,
 * since its table, where one holds it, is its canonical relation's, named by its canonical form
 * (analysis/derived/canonical.ts).
 */
const relationIdentities = (r: OwnedRelation): ReadonlyArray<Identity<IdentityKind>> => {
	switch (r.kind) {
		case "relation":
			return [
				r.named,
				...Object.values(r.fields).map((f) => f.named),
				...r.keys.map((k) => k.named),
				...r.checks.map((c) => c.named)
			]
		case "closed":
			return [r.named, ...Object.values(r.fields).map((f) => f.named)]
		case "closedRelation":
			return Object.values(r.fields).map((f) => f.named)
		case "derived":
			return []
	}
}

/** The fields of `r`'s heading ownership minted: a derived relation's are its definition's, which it mints none of. */
const ownedFields = (r: OwnedRelation): ReadonlyArray<OwnedField> =>
	r.kind === "derived" ? [] : Object.values(r.fields)

/**
 * Whether `relations` holds `name` as an ordinary relation declared mutable: no other relation's rows change in place.
 */
const isMutableRelation = (
	relations: Readonly<Record<string, OwnedRelation>>,
	name: string
): boolean => {
	const r = relations[name]
	return r?.kind === "relation" && r.mutable
}

/**
 * The rosters a schema declares, in name order, each its declared name and its live handles in declared order: what
 * the installation's codebook holds codes for (ir/codes.ts draftCodebook).
 */
export const rostersOf = (owned: Owned): ReadonlyArray<Roster> =>
	Object.values(owned.relations).flatMap((r) => (r.kind === "closed" ? [r.roster] : []))

/**
 * A stored relation's keys, its primary key first, each over a set of fields no earlier key of it holds. Two keys over
 * one set hold apart the same rows, whatever order each lists the fields in: they are one law, which one index
 * enforces (ir/law.ts KeyColumnSet), so a second is refused, MalformedDescription at its statement.
 */
const distinctKeys = <Keys extends NonEmptyReadonlyArray<OwnedKey>>(
	relation: string,
	keys: Keys
): Keys => {
	const bySet = new TupleMap<NonEmptyCanonicalSet<string>, OwnedKey>()
	for (const key of keys) {
		const set = nonEmptyNameSet(key.fields)
		const held = bySet.get(set)
		if (held !== undefined) {
			refuseSchema(key.loc, {
				kind: "keyHeld",
				relation,
				key: key.fields,
				primary: held.primary,
				held: held.fields
			})
		}
		bySet.set(set, key)
	}
	return keys
}

/**
 * A unit as ownership resolved it (ir/desc.ts UnitDesc): its name, its key, the lowest level that states it, every
 * stored relation that sits under it, each relation under one unit at most, and whether it is sealed at founding.
 */
export type OwnedUnit = OpenUnit | SealedUnit

/** What every unit holds, sealed or not (OwnedUnit). */
interface UnitParts {
	readonly name: string
	readonly heading: NonEmptyReadonlyArray<UnitFieldDesc>
	readonly level: number
	readonly loc: SourceLoc
	/** Each relation under it, in relation name order. */
	readonly members: ReadonlyArray<UnitMember>
	/** How its calls borrow it (ir/desc.ts UnitBorrows): each key alone, or, a bulk unit's, escalating. */
	readonly borrows: UnitBorrows
}

/** A unit whose rows any write of it may add, under its borrow. */
export interface OpenUnit extends UnitParts {
	readonly sealed: false
}

/**
 * A unit sealed at founding (unit.sealed(...)): every row of every relation under it at a key is inserted by one
 * transaction, the one that inserted the first of them there, which founds the unit at the key, its relations closed
 * (analysis/theory/frozen.ts foundedAt), a law PostgreSQL holds (physical/ddl/seal.ts). Its entry is the catalog entry
 * its statement's author declares for the seal's law (law(...)), or none.
 */
export interface SealedUnit extends UnitParts {
	readonly sealed: true
	readonly entry: StatedEntry
}

/**
 * A stored relation under a unit: the unit's name, and the relation's fields that hold the unit's key, one per field of
 * its heading, in its order: its primary key's first. The isolation checker reads which unit a write or a read of the
 * relation stands in from here, as the stored derived relations' admission does, and neither derives it again.
 */
export interface UnitMember {
	readonly unit: string
	readonly relation: string
	readonly fields: NonEmptyReadonlyArray<FieldName>
}

/**
 * The fields of `relation`'s primary key that hold the key `heading` names, its first, in the heading's order, where they
 * are the heading's by name and type in any order (ir/desc.ts leadsWithHeading); none where it does not lead with them. Only a stored relation
 * has rows a write adds: a closed relation's are its declaration's, and a derived relation's its definition's.
 */
const leadingFields = (
	relation: OwnedRelation,
	heading: NonEmptyReadonlyArray<UnitFieldDesc>
): NonEmptyReadonlyArray<FieldName> | undefined => {
	switch (relation.kind) {
		case "relation":
			return leadsWithHeading(heading, relation.desc.primaryKey, (f) => relation.fields[f]?.desc)
				? mapNonEmpty(heading, (f) => statedFieldName(f.field))
				: undefined
		case "closed":
		case "closedRelation":
		case "derived":
			return undefined
	}
}

/**
 * Whether one unit's heading holds the other's, each field by name and type: the two would nest, since a key can lead
 * with the shorter's fields and then the longer's rest.
 */
const nests = (
	a: NonEmptyReadonlyArray<UnitFieldDesc>,
	b: NonEmptyReadonlyArray<UnitFieldDesc>
): boolean => {
	const [short, long] = a.length <= b.length ? [a, b] : [b, a]
	const types = new Map(long.map((f) => [f.field, f.type] as const))
	return leadsWithHeading(
		short,
		short.map((f) => f.field),
		(f) => types.get(f)
	)
}

/**
 * The units a schema's unit statements declare, each with the stored relations under it (OwnedUnit), and the rules they
 * keep, so that a unit is a partition of rows into locks, each row under one lock at most, which every process that
 * writes or reads the row takes alike:
 *
 * - one name is one unit: two unit statements of one name and two headings are refused, where one statement stated twice
 *   is one statement;
 * - no unit's heading holds another's, by name and type: a relation keyed by the longer would sit under
 *   both, and a lock on the inner key would not exclude a holder of the outer one (two names over one heading alike);
 * - a unit is stated at or below the level of every relation under it, since a process over that level compiles its
 *   writes alone, holding no level above it, and would take none of the unit's locks;
 * - every relation under a sealed unit is closed: founded is closed and sealed.
 *
 * A unit may hold no relation at its own level, whose members a level above it declares: whether it holds one is the
 * installation's, every level of it known, so the installation's compile refuses one that holds none
 * (physical/install/compile.ts admittedSettings), never a level owned alone, a login's base.
 *
 * And the rule every series statement keeps: its relation is immutable, so its numbers only grow by appends.
 */
const ownUnits = (
	statements: ReadonlyArray<StatedStatement>,
	places: ReadonlyArray<LevelPlace>,
	relations: Readonly<Record<string, OwnedRelation>>,
	levelName: (level: number) => string
): {
	readonly units: ReadonlyMap<string, OwnedUnit>
	readonly unitOf: ReadonlyMap<string, UnitMember>
} => {
	const declared = statements.flatMap(
		({
			statement: st,
			level,
			entry
		}): ReadonlyArray<{
			readonly st: UnitDesc
			readonly level: number
			readonly entry: StatedEntry
		}> => (st.kind === "unit" ? [{ st, level, entry }] : [])
	)
	for (const [i, a] of declared.entries()) {
		for (const b of declared.slice(i + 1)) {
			if (a.st.name === b.st.name) {
				refuseSchema(
					b.st.loc,
					a.st.sealed === b.st.sealed
						? {
								kind: "unitHeadings",
								unit: b.st.name,
								first: a.st.heading.map((f) => f.field),
								second: b.st.heading.map((f) => f.field)
							}
						: { kind: "unitSealing", unit: b.st.name }
				)
			}
			if (nests(a.st.heading, b.st.heading)) {
				refuseSchema(b.st.loc, {
					kind: "unitNesting",
					unit: b.st.name,
					other: a.st.name,
					otherHeading: a.st.heading.map((f) => f.field),
					heading: b.st.heading.map((f) => f.field)
				})
			}
		}
	}
	const unitOf = new Map<string, UnitMember>()
	const units = new Map<string, OwnedUnit>()
	for (const { st, level, entry } of declared) {
		const members: Array<UnitMember> = []
		for (const name of Object.keys(relations).toSorted(compareStrings)) {
			const r = defined(relations[name], "a relation of its schema")
			const fields = leadingFields(r, st.heading)
			if (fields === undefined) {
				continue
			}
			if (!levelWithin(places, level, r.level)) {
				refuseSchema(st.loc, {
					kind: "unitLevel",
					unit: st.name,
					relation: name,
					key: fields,
					relationLevel: levelName(r.level),
					level: levelName(level)
				})
			}
			const member: UnitMember = Object.freeze({ unit: st.name, relation: name, fields })
			members.push(member)
			unitOf.set(name, member)
		}
		const parts: UnitParts = {
			name: st.name,
			heading: st.heading,
			level,
			loc: st.loc,
			members: Object.freeze(members),
			borrows: st.borrows
		}
		units.set(
			st.name,
			Object.freeze(st.sealed ? { ...parts, sealed: true, entry } : { ...parts, sealed: false })
		)
	}
	for (const { statement: st } of statements) {
		if (st.kind === "mutable" && !unitOf.has(st.relation)) {
			refuseWith({
				_tag: "Refused",
				at: st.loc,
				refusal:
					"mutable over a relation under a unit, whose every change is a write its unit's borrow holds alone: declare the unit its primary key leads with, unit(name, { …its leading key fields }), or keep it closed and record each change as an inserted fact"
			})
		}
		const under = st.kind === "mutable" ? unitOf.get(st.relation) : undefined
		if (st.kind === "mutable" && under !== undefined && units.get(under.unit)?.sealed === true) {
			refuseWith({
				_tag: "Refused",
				at: st.loc,
				refusal:
					"mutable over a relation under a sealed unit, whose every row is inserted by the transaction that founds its unit: a sealed unit's relations are closed, so keep it closed and record each change as an inserted fact, or declare its unit unsealed"
			})
		}
		if (st.kind === "series" && isMutableRelation(relations, st.relation)) {
			refuseSchema(st.loc, { kind: "seriesImmutable", relation: st.relation })
		}
	}
	return { units, unitOf }
}

/**
 * A field `name` of the relation `relation` declared at `loc` into its columns' namespace (core/identity.ts
 * DeclaredNamespace), a closed id's with its decoded column (declareClosedId), whose fit and uniqueness the namespace
 * refuses: the name, parsed, or its refusal.
 */
const declareField = (
	columns: DeclaredNamespace,
	name: string,
	desc: FieldDesc,
	relation: string,
	loc: SourceLoc
): DeclaredName =>
	unwrap(
		closedIdBase(desc) === undefined
			? columns.declare(name, "field", loc)
			: columns.declareClosedId(name, relation, loc)
	)

/** `name` declared, a `kind` at `loc`, into `namespace` (core/identity.ts DeclaredNamespace): the name, parsed, or its
 * refusal. */
const declareName = (
	namespace: DeclaredNamespace,
	name: string,
	kind: string,
	loc: SourceLoc
): DeclaredName => unwrap(namespace.declare(name, kind, loc))

/**
 * A relation's or roster's name declared, a `kind` at `loc`, into `namespace` by its naming (ir/desc.ts RelationNaming,
 * RosterNaming): a declared name, or a name a library derives, at any length (DeclaredNamespace declareDerived), which
 * converts into the namespace as a declared one does; the name, parsed, or its refusal.
 */
const declareNamed = (
	namespace: DeclaredNamespace,
	name: string,
	naming: RelationNaming | RosterNaming,
	kind: string,
	loc: SourceLoc
): Result.Result<HeldName, CompileError> => {
	switch (naming.kind) {
		case "declared":
			return namespace.declare(name, kind, loc)
		case "derived":
			return namespace.declareDerived(name, kind, loc)
	}
}

/** An owned relation's naming: an ordinary relation's and a roster's its Description states, every other kind's
 * declared. */
const namingOf = (relation: OwnedRelation): RelationNaming | RosterNaming => {
	switch (relation.kind) {
		case "relation":
		case "closed":
			return relation.desc.naming
		case "closedRelation":
		case "derived":
			return declaredNaming
	}
}

/**
 * An owned relation's name declared again, a `kind` at `loc`, into another namespace of the schema's names (a role's
 * relations, the installation's types) by its naming (declareNamed): its name, or its refusal.
 */
export const declareRelation = (
	namespace: DeclaredNamespace,
	relation: OwnedRelation,
	kind: string,
	loc: SourceLoc
): Result.Result<HeldName, CompileError> =>
	declareNamed(namespace, relation.name, namingOf(relation), kind, loc)

/**
 * The whole view of an owned relation at the naming door, in its level's schema of whole views: a stored relation's or
 * a roster's as its naming names it (NamedBy), any other's by its declared name.
 */
export const wholeViewOf = (relation: OwnedRelation): Identity<"wholeView"> => {
	switch (relation.kind) {
		case "relation":
		case "closed":
			return relation.whole
		case "closedRelation":
		case "derived":
			return identity.wholeView(relation.name)
	}
}

const textOf = (value: unknown): WellFormedText => unwrap(descText(value))

/**
 * natural as every schema owns it (Owner #collectFields), its descriptor a domain's, its canonical text read once,
 * where the module loads, so no schema's ownership encodes it again.
 */
const naturalOwned = ((): {
	readonly desc: DomainFieldDesc
	readonly text: string
	readonly loc: SourceLoc
} => {
	const desc = naturalDescriptor.desc
	if (desc.kind !== "domain") {
		defect("natural is a domain")
	}
	return { desc, text: textOf(desc), loc: SourceLoc("natural", []) }
})()

/** natural's domain descriptor, which every schema holds whatever its fields (Owner #collectFields). */
export const naturalDomain: DomainFieldDesc = naturalOwned.desc

/** A transition side's scope (TransitionSideScope): its transition and its selection. */
const transitionScopeOf = (side: TransitionSideDesc): TransitionSideScope => ({
	source: side.source,
	selection: side.selection
})

const scopeOf = (side: SideDesc): SideScope => ({
	relation: side.relation,
	selection: side.selection
})

/** The terms of a statement's two sides paired by position (OwnedStatement): sides of one width. */
const pairSides = (
	left: { readonly terms: NonEmptyReadonlyArray<TermDesc> },
	right: { readonly terms: NonEmptyReadonlyArray<TermDesc> },
	s: StatementEntry
): NonEmptyReadonlyArray<SidePair> => {
	const unequal = (): never =>
		refuseWith({ _tag: "Refused", at: s.desc.loc, refusal: "the sides' field types differ" })
	if (right.terms.length > left.terms.length) {
		unequal()
	}
	return mapNonEmpty(left.terms, (l, i) => {
		const r = right.terms[i]
		return r === undefined ? unequal() : { left: l, right: r }
	})
}

interface RelationEntry {
	readonly desc: SchemaRelationDesc
	readonly level: number
}

/** A relation that stores facts: an ordinary or a closed relation, never a derived one. */
type StoredRelationDesc = Exclude<SchemaRelationDesc, { readonly kind: "derived" }>

/** A relation a law names, with its heading: a stored relation declared at the law's level or below. */
interface LawRelationEntry {
	readonly desc: StoredRelationDesc
	readonly level: number
	readonly heading: Readonly<Record<string, FieldDesc>>
}

/** A law's relation that is an ordinary relation, whose facts its callers write. */
interface OrdinaryEntry extends LawRelationEntry {
	readonly desc: OrdinaryRelationOf
}

/** The relation a rule's side reads: a stored relation with its heading, or a derived one with its definition's fields. */
type SideRelationEntry =
	| { readonly kind: "stored"; readonly entry: LawRelationEntry }
	| { readonly kind: "derived"; readonly name: string; readonly fields: ReadonlySet<string> }

interface StatementEntry {
	readonly desc: StatementDesc
	readonly level: number
	readonly text: string
	/** The statement's identity digest (ir/desc.ts descIdentity): its place in a level's canonical order. */
	readonly identity: IdentityDigest
	/** The catalog entry its author declares for its laws, each written copy's merged (mergedEntry), or none. */
	readonly entry: StatedEntry
}

/** The entries of a map in name order, as `[...map.keys()].sort()` orders the names. */
const byName = <V>(map: ReadonlyMap<string, V>): ReadonlyArray<readonly [string, V]> =>
	[...map].toSorted(([a], [b]) => compareStrings(a, b))

/** A roster's heading: its handle, under `id`. */
const rosterHeading = (desc: RosterDesc): Readonly<Record<string, FieldDesc>> => ({
	id: { kind: "closedId", roster: desc.name, only: undefined }
})

/** A stored relation's heading: an ordinary or closed relation's fields' types, a roster's handle. */
const headingOf = (
	desc: Exclude<RelationDesc, { readonly kind: "derived" }>
): Readonly<Record<string, FieldDesc>> => {
	switch (desc.kind) {
		case "relation":
			return fieldTypes(desc.fields)
		case "closed":
			return rosterHeading(desc)
		case "closedRelation":
			return desc.fields
	}
}

/**
 * Visits every descriptor a relation's declaration types a field by, field by field in heading order, each at any depth
 * (ir/desc.ts nestedFields) with its field's name and its field's own descriptor: the one walk ownership checks a
 * schema's fields and collects its domains by (Owner #collectFields) and a level's content collects the domains it
 * holds by (levels.ts levelContent). A derived relation's declaration types none: its fields are its definition's.
 */
export const visitDeclaredFields = (
	desc: RelationDesc,
	visit: (field: string, nested: FieldDesc, declared: FieldDesc) => void
): void => {
	if (desc.kind === "derived") {
		return
	}
	for (const [field, declared] of Object.entries(headingOf(desc))) {
		nestedFields(declared, (nested) => visit(field, nested, declared))
	}
}

/** The field descriptor a body's spelling names: a variant spelling's variant, a handle's code's closed id. */
const spellingField = (spelling: BodySpellingDesc): FieldDesc => {
	switch (spelling.kind) {
		case "code":
		case "attribute":
		case "of":
			return spelling.variant
		case "handleCode":
			return spelling.closedId
	}
}

/** Every field descriptor a declared function's signature and body name: its arguments', its result's and its rows'
 * fields', each heading's and each spelling's (spellingField). */
const functionFields = (fn: FunctionDesc): ReadonlyArray<FieldDesc> => {
	const typed = (t: FunctionTypeDesc): ReadonlyArray<FieldDesc> =>
		t.kind === "value" ? [t.type] : t.heading.flatMap((h) => typed(h.type))
	const named = (p: BodyPlaceholderDesc): ReadonlyArray<FieldDesc> => {
		switch (p.kind) {
			case "rowType":
				return p.rowType.flatMap((h) => typed(h.type))
			case "spelling":
				return [spellingField(p.spelling)]
		}
	}
	return [
		...fn.args.flatMap((a) => typed(a.type)),
		...typed(fn.returns),
		...fn.body.named.flatMap(named)
	]
}

/** An ordinary relation's Description. */
type OrdinaryRelationOf = Extract<RelationDesc, { readonly kind: "relation" }>

/** The roster a closed relation's closed-id field `field` is over, through any depth of domains. */
const fieldRosterOf = (r: AdmittedClosedRelation, field: string): string | undefined => {
	const desc = r.fields[field]
	return desc === undefined ? undefined : closedIdBase(desc)?.roster
}

const isHandle = (roster: StoredRelationDesc, value: LiteralDesc): boolean =>
	roster.kind === "closed" && isRosterHandle(roster, value)

const isRosterHandle = (roster: RosterDesc, value: LiteralDesc): boolean =>
	typeof value === "string" && roster.handles.some((handle) => handle === value)

/** How a closed relation's fields are written: by its declaration, which is its one caller. */
const callerWritten: Writing = Object.freeze({ kind: "caller" })

/** Each comparison's mirror: the operator that holds of the same two operands written the other way round. */
const mirrorOf: { readonly [Op in CompareOp]: CompareOp } = {
	eq: "eq",
	ne: "ne",
	lt: "gt",
	le: "ge",
	gt: "lt",
	ge: "le"
}

/** Whether an operand is a bare literal, which takes the type of the term it meets and so never stands first. */
const isBare = (e: ExprDesc): boolean => e.kind === "literal" && e.type === undefined

/**
 * A canonical form with its canonical text (ir/desc.ts descText), read once where the form is made: a form made of
 * canonical parts is written from their texts (ir/desc.ts descTextOver), so no part is encoded twice.
 */
interface Canonical<T> {
	readonly form: T
	readonly text: WellFormedText
}

/** A form that is canonical as it is, with its text. */
const asIs = <T>(form: T): Canonical<T> => ({ form, text: textOf(form) })

/** A form made of canonical parts: each member `parts` names holds one, written from the text `parts` maps it to. */
const madeOf = <T>(form: T, parts: ReadonlyMap<string, WellFormedText>): Canonical<T> => ({
	form,
	text: unwrap(descTextOver(form, parts))
})

/**
 * The canonicalizer's rules, each a rewrite of a predicate that keeps its meaning, so two spellings of one predicate are
 * one form, of one text, law name and SQL. No operation of a row check raises (scalar/compute/registry.ts Totality), so
 * no order the rules choose carries meaning:
 * - `orientation`: a comparison in the one orientation of the two that mean it (`comparison`);
 * - `connectives`: a conjunction's or a disjunction's operands in canonical text order;
 * - `conjuncts`: a selection's conjuncts flattened (ir/desc.ts conjunctsOf), each once, in canonical text order, a
 *   conjunction being the set of its conjuncts;
 * - `inValues`: an IN list's values each once, in canonical text order;
 * - `inOfOne`: an IN list of one value the equality with it, which it means (`x IN (v)` is `x = v`, NULL where either
 *   is, and PostgreSQL stores it as `=`).
 *
 * The canonical form is every rule's, and every snapshot a draft reads holds its statements in it: grizzle writes no
 * other, and a format whose canonical form gains a rule has its record converted.
 */
interface Canonicalizer {
	readonly selection: (selection: SelectionDesc) => SelectionDesc
	readonly statement: (s: StatementDesc) => CanonicalStatement
}

/** The canonicalizer: each rule applied, recursively, every other part kept as written. */
const canonicalizer = (): Canonicalizer => {
	/**
	 * A comparison in the one orientation of the two that mean it, under `orientation`: a bare literal stands second; of
	 * two operands that may stand either way, eq and ne put them in canonical text order, and an ordering is stated as lt
	 * or le. Each of PostgreSQL's comparison operators has its mirror as its commutator: both are NULL when either operand
	 * is, and both read NaN as above every other float, so the two orientations mean the same.
	 */
	const comparison = (
		expr: Extract<ExprDesc, { readonly kind: "compare" }>
	): Canonical<ExprDesc> => {
		const left = predicate(expr.left)
		const right = predicate(expr.right)
		const swapped =
			isBare(left.form) !== isBare(right.form)
				? isBare(left.form)
				: expr.op === "eq" || expr.op === "ne"
					? compareStrings(left.text, right.text) > 0
					: expr.op === "gt" || expr.op === "ge"
		const [first, second] = swapped ? [right, left] : [left, right]
		return madeOf(
			Object.freeze({
				...expr,
				op: swapped ? mirrorOf[expr.op] : expr.op,
				left: first.form,
				right: second.form
			}),
			new Map([
				["left", first.text],
				["right", second.text]
			])
		)
	}

	/** A predicate under the rules, recursively. No other term is rewritten: a computation's operands keep their meaning
	 * by position. */
	const predicate = (expr: ExprDesc): Canonical<ExprDesc> => {
		switch (expr.kind) {
			case "and":
			case "or": {
				const each = mapNonEmpty(expr.args, predicate)
				const ordered = sortNonEmpty(each, (a, b) => compareStrings(a.text, b.text))
				const args = mapNonEmpty(ordered, (a) => a.form)
				Object.freeze(args)
				return madeOf(
					Object.freeze({ ...expr, args }),
					new Map([["args", arrayText(ordered.map((a) => a.text))]])
				)
			}
			case "not": {
				const arg = predicate(expr.arg)
				return madeOf(Object.freeze({ ...expr, arg: arg.form }), new Map([["arg", arg.text]]))
			}
			case "compare":
				return comparison(expr)
			case "in": {
				const written = expr.values.map((v) => [textOf(v), v] as const)
				const values = [...new Map(written)].toSorted(([a], [b]) => compareStrings(a, b))
				const [only, ...others] = values
				if (only !== undefined && others.length === 0) {
					return comparison(
						Object.freeze({
							kind: "compare",
							op: "eq",
							left: expr.arg,
							right: Object.freeze({ kind: "literal", value: only[1] })
						})
					)
				}
				const arg = predicate(expr.arg)
				return madeOf(
					Object.freeze({
						...expr,
						arg: arg.form,
						values: Object.freeze(values.map(([, v]) => v))
					}),
					new Map([
						["arg", arg.text],
						["values", arrayText(values.map(([text]) => text))]
					])
				)
			}
			case "var":
			case "field":
			case "value":
			case "parent":
			case "param":
			case "literal":
			case "compute":
			case "cast":
			case "guarded":
			case "base":
			case "retype":
			case "cond":
			case "cases":
			case "variant":
			case "when":
			case "between":
			case "allen":
			case "pointIn":
			case "absent":
			case "exists":
			case "closedAt":
			case "closedRow":
			case "closedHas":
			case "call":
				return asIs(expr)
		}
	}

	/** A selection under the rules with its text: each conjunct's predicate, and its conjuncts' own
	 * conjuncts, each once, in the order of their canonical texts, so two selections of one set of conjuncts are one
	 * selection, and one of none reads every fact. */
	const selection = (s: SelectionDesc): Canonical<SelectionDesc> => {
		const each = [
			...new Map(
				s.conjuncts
					.flatMap(conjunctsOf)
					.map(predicate)
					.map((c) => [c.text, c.form] as const)
			)
		].toSorted(([a], [b]) => compareStrings(a, b))
		return madeOf(
			Object.freeze({ conjuncts: Object.freeze(each.map(([, conjunct]) => conjunct)) }),
			new Map([["conjuncts", arrayText(each.map(([text]) => text))]])
		)
	}

	/** A side under the rules, a relation's or a transition's: its selection's. */
	const side = <S extends { readonly selection: SelectionDesc }>(s: S): Canonical<S> => {
		const chosen = selection(s.selection)
		return madeOf(
			Object.freeze({ ...s, selection: chosen.form }),
			new Map([["selection", chosen.text]])
		)
	}

	/** A statement under the rules: a check's predicate and each side's selection. Equivalent declarations then have one
	 * canonical text, one fingerprint, and are one declaration. */
	const canonicalStatement = (s: StatementDesc): Canonical<StatementDesc> => {
		switch (s.kind) {
			case "check": {
				const p = predicate(s.predicate)
				return madeOf(Object.freeze({ ...s, predicate: p.form }), new Map([["predicate", p.text]]))
			}
			case "key": {
				const one = side(s.side)
				return madeOf(Object.freeze({ ...s, side: one.form }), new Map([["side", one.text]]))
			}
			case "contained": {
				const left = side(s.left)
				const right = side(s.right)
				return madeOf(
					Object.freeze({ ...s, left: left.form, right: right.form }),
					new Map([
						["left", left.text],
						["right", right.text]
					])
				)
			}
			case "fold": {
				const step = side(s.step)
				return madeOf(Object.freeze({ ...s, step: step.form }), new Map([["step", step.text]]))
			}
			case "transition": {
				const law = transitionLaw(s.law)
				return madeOf(Object.freeze({ ...s, law: law.form }), new Map([["law", law.text]]))
			}
			case "mutable":
			case "race":
			case "family":
			case "tree":
			case "unit":
			case "series":
				return asIs(s)
		}
	}

	/** A law over a transition under the rules: a check's predicate and each side's selection, as a relation's law's. */
	const transitionLaw = (law: TransitionLawDesc): Canonical<TransitionLawDesc> => {
		switch (law.kind) {
			case "empty":
				return asIs(law)
			case "check": {
				const p = predicate(law.predicate)
				return madeOf(
					Object.freeze({ ...law, predicate: p.form }),
					new Map([["predicate", p.text]])
				)
			}
			case "key": {
				const one = side(law.side)
				return madeOf(Object.freeze({ ...law, side: one.form }), new Map([["side", one.text]]))
			}
			case "contained": {
				const left = side(law.left)
				const right = ((): Canonical<TransitionTargetDesc> => {
					const target = law.right
					switch (target.kind) {
						case "relation": {
							const one = side(target.side)
							return madeOf(
								Object.freeze({ ...target, side: one.form }),
								new Map([["side", one.text]])
							)
						}
						case "transition": {
							const one = side(target.side)
							return madeOf(
								Object.freeze({ ...target, side: one.form }),
								new Map([["side", one.text]])
							)
						}
					}
				})()
				return madeOf(
					Object.freeze({ ...law, left: left.form, right: right.form }),
					new Map([
						["left", left.text],
						["right", right.text]
					])
				)
			}
		}
	}

	return Object.freeze({
		selection: (s: SelectionDesc) => selection(s).form,
		statement: (s: StatementDesc) =>
			Object.freeze({ ...canonicalStatement(s), entry: derivedStatement })
	})
}

/** The canonical form: every rule's. */
const everyRule = canonicalizer()

/** A selection in canonical form. */
export const canonicalSelection = everyRule.selection

/**
 * A statement in canonical form and that form's canonical text: equal statements, however written, have one, and a
 * schema keeps one statement of each (Owner's collectStatements, schema/levels.ts levelContent). Beside them, outside
 * both and so outside the statement's identity, the catalog entry its author declares for the laws it states
 * (law(...), statements.ts lawBuilder), or none, so each law's is derived (types/changeset StatedEntry).
 */
export interface CanonicalStatement {
	readonly form: StatementDesc
	readonly text: string
	readonly entry: StatedEntry
}

/** A statement's canonical form and text (CanonicalStatement), read once where the statement is built or enters, with
 * no entry declared. */
export const canonicalStatementOf = everyRule.statement

/** The row's fields an expression references, added to `out`; a variable, value, parameter or literal holds none. */
const fieldRefs = (expr: ExprDesc, out: Set<string>): Set<string> => {
	if (expr.kind === "field") {
		out.add(expr.field)
	}
	for (const c of exprChildren(expr)) {
		fieldRefs(c.term, out)
	}
	return out
}

/** A statement as a diagnostic names it: its kind and the relations it is over. */
export const statementLabel = (s: StatementDesc): string => {
	switch (s.kind) {
		case "key":
			return `key (${s.side.terms.map(termText).join(", ")}) of ${s.side.selection.conjuncts.length === 0 ? "" : "selected "}${s.side.relation}`
		case "mutable":
			return `mutable ${s.relation}`
		case "race":
			return `race ${s.relation}`
		case "transition":
			return transitionLawLabel(s.law)
		case "check":
			return `check ${s.name}`
		case "contained":
			return `contained ${s.left.relation} in ${s.right.relation}`
		case "family":
			return `${s.order} ${s.member.relation} in ${s.slots.owner}.${s.slots.count}`
		case "tree":
			return `tree ${s.member.relation}`
		case "fold":
			return `fold ${s.monoid} of ${s.step.relation} into ${s.end.relation}`
		case "unit":
			return `unit ${s.name}`
		case "series":
			return `series ${s.relation}`
	}
}

/**
 * The relation a law over a transition keeps, empty(name, exited(R)): one whose writes it decides, since no write of R
 * compiles that removes a row of it (write/frontend/compile.ts). Every other law over a transition is judged at COMMIT
 * and decides no write.
 */
export const keptBy = (law: TransitionLawDesc | OwnedTransitionLaw): ReadonlyArray<string> =>
	law.kind === "empty" && law.source.kind === "exited" ? [law.source.relation] : []

/** A law over a transition as a diagnostic names it: its kind, its name where it has one, and what it reads. */
const transitionLawLabel = (law: TransitionLawDesc): string => {
	const spelled = (t: TransitionDesc): string => `${t.kind}(${t.relation})`
	switch (law.kind) {
		case "empty":
		case "check":
			return `${law.kind} ${law.name} over ${spelled(law.source)}`
		case "key":
			return `key over ${spelled(law.side.source)}`
		case "contained":
			return `contained ${spelled(law.left.source)} in ${law.right.kind === "relation" ? law.right.side.relation : spelled(law.right.side.source)}`
	}
}

/**
 * A primary key's layout, or its fault where it is a range alone: PostgreSQL's PRIMARY KEY needs a column before WITHOUT
 * OVERLAPS (42601), and an exclusion constraint is no primary key, so only a candidate key can be a range alone.
 */
const primaryLayout = (layout: KeyLayout): Result.Result<KeyLayout, DeclaredKeyFault> =>
	layout.kind === "range" && layout.fields.length === 1
		? Result.err({ kind: "rangeAlone", field: layout.gist.range })
		: Result.ok(layout)

/**
 * The key over `keyFields` of the ordinary relation `name` described by `r`, its primary key or a candidate key as `role`
 * says, with the identity minted for it: refused when it names a field `r` lacks; where its index entry is
 * unrepresentable, the key refused in `keys` (UnrepresentableKey), and owned all the same, so ownership goes on to meet
 * every other such key.
 */
const ownKey = <Primary extends boolean, Named extends "primaryKey" | "key">(
	keys: KeyLedger,
	name: string,
	r: RelationDesc & { readonly kind: "relation" },
	keyFields: NonEmptyReadonlyArray<string>,
	role: { readonly primary: Primary; readonly named: Identity<Named> },
	loc: SourceLoc
): OwnedKeyOf<Primary, Named> => {
	const layout = keyLayout(
		keyFields.map((field) => {
			const decl = r.fields[field]
			if (decl === undefined) {
				return refuseWith({
					_tag: "MalformedDescription",
					at: loc,
					what: { kind: "analysis", fault: { kind: "keyField", relation: name, field } }
				})
			}
			if (!declaredCapabilities(decl.type).includes("equality")) {
				return refuseSchemaGap(loc, { kind: "keyEquality", relation: name, field })
			}
			return { field, desc: decl.type }
		})
	)
	const verdict: Result.Result<KeyLayout, DeclaredKeyFault> = role.primary
		? Result.flatMap(layout, primaryLayout)
		: layout
	if (!verdict.ok) {
		keys.refuse({
			kind: "declaredKey",
			at: loc,
			relation: name,
			key: keyFields,
			fault: verdict.error
		})
	}
	return {
		fields: mapNonEmpty(keyFields, statedFieldName),
		primary: role.primary,
		named: role.named,
		constraint: identifierOf(role.named),
		loc
	}
}

/**
 * The client schema of the level declared `name` at `loc` in the installation of key `key`, `<key>_<level>`
 * (core/identity.ts installedSchema): refused when the name breaks a schema name's rule (admitSchemaName) or the key
 * and the name pass PostgreSQL's identifiers, IdentifierTooLong past them and MalformedDescription otherwise.
 */
export const schemaInstallation = (
	key: InstallationKey,
	name: string,
	loc: SourceLoc
): Result.Result<Identity<"schema">, CompileError> =>
	Result.flatMap(admitSchemaName(name, loc), (level) =>
		catchCompileError(() => installedSchema(key, level, loc))
	)

/** The field a selection's conjunct fixes to a literal, `field = literal` either way round; none for any other. */
const fixedField = (e: ExprDesc): string | undefined => {
	if (e.kind !== "compare" || e.op !== "eq") {
		return undefined
	}
	if (e.left.kind === "field" && e.right.kind === "literal") {
		return e.left.field
	}
	return e.left.kind === "literal" && e.right.kind === "field" ? e.right.field : undefined
}

/**
 * Whether `fields` holds `name` as a range, through any depth of domains: a containment pairing one is a coverage law.
 */
const rangedField = (
	fields: Readonly<Record<string, { readonly type: FieldDesc }>>,
	name: string
): boolean => {
	const field = fields[name]
	return field !== undefined && bareDesc(field.type).kind === "range"
}

/**
 * Whether a side of an ordinary relation reads its facts by fields of no range, every fact or a selection of them: the
 * side a foreign key's columns are, each column a field of the row or, selected, a generated column PostgreSQL computes
 * from it.
 */
const fieldSide = (side: SideDesc, entry: RelationEntry): boolean => {
	const fields = fieldTermsOf(side.terms)
	const desc = entry.desc
	return (
		fields !== undefined &&
		desc.kind === "relation" &&
		!fields.some((f) => rangedField(desc.fields, f.field))
	)
}

/**
 * The levels of a canonical description, root first, each with its declared name admitted by a schema's rule and its
 * fingerprint, which `fingerprinted` gives the chain of levels. Two levels whose names convert alike are
 * IdentifierCollision, since every installation installs them under one schema, its key's and their conversion.
 */
const ownedLevels = (
	canonical: SchemaDesc,
	fingerprinted: LevelFingerprints
): NonEmptyReadonlyArray<OwnedLevel> => {
	const schemas = new Map<string, SchemaDesc>()
	const order = levelOrder(canonical)
	const places = levelsBelow(order)
	return mapNonEmpty(fingerprinted(order), ({ level, fingerprint }, i): OwnedLevel => {
		const schemaName = unwrap(admitSchemaName(level.name, level.loc))
		const ident = conversionOf(schemaName)
		const prior = schemas.get(ident)
		if (prior !== undefined) {
			refuseWith({
				_tag: "IdentifierCollision",
				at: level.loc,
				other: prior.loc,
				identifier: ident,
				what: "the installation's schema",
				declaration: `schema ${level.name}`,
				otherDeclaration: `schema ${prior.name}`
			})
		}
		schemas.set(ident, level)
		return {
			name: level.name,
			level: schemaName,
			fingerprint,
			loc: level.loc,
			below: defined(places[i], "a level's place").below
		}
	})
}

/** The chain of an owned schema's levels, root first, each with its fingerprint. */
type LevelFingerprints = (
	levels: NonEmptyReadonlyArray<SchemaDesc>
) => NonEmptyReadonlyArray<{ readonly level: SchemaDesc; readonly fingerprint: SchemaFingerprint }>

/**
 * Each level's fingerprint hashed over its canonical description (core/fingerprint.ts schemaFingerprint), in the
 * Descriptions' one identity digests (ir/desc.ts descIdentities), reading each part they share once: a base, which the
 * level above holds among its bases, and a query its relations read by many paths, and a part a ChangeSet over the
 * schema digested. What `grizzle generate` and `grizzle check` record and verify.
 */
const hashedLevels: LevelFingerprints = (levels) =>
	mapNonEmpty(levels, (level) => ({
		level,
		fingerprint: unwrap(schemaFingerprint(descIdentities, level))
	}))

/** A level of a schema as its installation's snapshot records it: its declared name and its fingerprint. */
/**
 * Each level's fingerprint as the installation's snapshot records it at the level's position: the fingerprints a layer
 * serves under, which `grizzle generate` hashed and recorded, so the layer hashes none. The snapshot is trusted as the
 * one generate wrote for the schema, which check, drift and migrate verify, so nothing of it is compared with the
 * schema here; a position it records no level at is MalformedDescription, since no fingerprint stands there.
 */
const recordedLevels =
	(recorded: ReadonlyArray<SchemaFingerprint>): LevelFingerprints =>
	(levels) =>
		mapNonEmpty(levels, (level, at) => {
			const fingerprint = recorded[at]
			if (fingerprint === undefined) {
				return refuseSchema(level.loc, {
					kind: "snapshotLevels",
					at,
					schema: level.name,
					recorded: recorded.length
				})
			}
			return { level, fingerprint }
		})

/**
 * The PostgreSQL schemas an owned schema's levels install in, in the installation of key `key`, root first: each
 * `<key>_<level>` (core/identity.ts installedSchema), IdentifierTooLong where one passes PostgreSQL's identifiers.
 */
export const installationsOf = (
	owned: Owned,
	key: InstallationKey
): Result.Result<NonEmptyReadonlyArray<Identity<"schema">>, CompileError> =>
	catchCompileError(() => mapNonEmpty(owned.levels, (l) => installedSchema(key, l.level, l.loc)))

/** A row check's predicate over its row alone, or its refusal naming the input it reads beside it (schema/terms.ts). */
const requireRowOnly = (
	d: Extract<StatementDesc, { readonly kind: "check" }>,
	s: StatementEntry
): void => {
	const foreign = foreignInput(d.predicate)
	if (foreign !== undefined) {
		refuseWith(
			rowOnlyRefusal(
				foreign,
				s.desc.loc,
				(what) => `check ${d.name} over its row only, not ${what}`
			).reason
		)
	}
}

/** The candidate keys and row checks the statements state over one relation, in statement order. */
interface RelationLaws {
	readonly keys: ReadonlyArray<OwnedKeyOf<false, "key">>
	readonly checks: ReadonlyArray<OwnedCheck>
}

class Owner {
	readonly #schemaName: string
	readonly #levels: NonEmptyReadonlyArray<SchemaDesc>
	/** Each level's place (ir/desc.ts levelsBelow): what every rule over two levels reads, by levelWithin and levelUnder. */
	readonly #places: ReadonlyArray<LevelPlace>
	readonly #relations = new Map<string, RelationEntry>()
	readonly #statements: Array<StatementEntry> = []
	/** The identity digests of the statements, each part they share digested once (StatementEntry identity). */
	/** Each ordinary relation's namespace of row checks, filled as its check statements are owned. */
	readonly #checkNames = new Map<string, DeclaredNamespace>()
	/**
	 * Each domain by its name: its first descriptor, that descriptor's canonical text, where it was first used, and the
	 * lowest level of a relation that uses it (OwnedDeclaredDomain `level`).
	 */
	readonly #domains = new Map<
		string,
		{
			readonly desc: DomainFieldDesc
			readonly text: string
			readonly loc: SourceLoc
			readonly level: number
		}
	>()
	/**
	 * Each variant by its name: its descriptor, that descriptor's canonical text, where it is listed, and the level that
	 * lists it (OwnedVariant `level`).
	 */
	readonly #variants = new Map<
		string,
		{
			readonly desc: VariantFieldDesc
			readonly text: string
			readonly loc: SourceLoc
			readonly level: number
		}
	>()
	readonly #mutable = new Set<string>()
	/** Each raced relation, by the race statement that races it (#checkRaces). */
	readonly #raced = new Map<string, StatementEntry>()
	/** The statements over a transition of a relation (StatementDesc empty), each judged open once every mutable is read. */
	readonly #transitions: Array<{
		readonly entry: StatementEntry
		readonly law: TransitionLawDesc
	}> = []

	/**
	 * Each level's statements, root first, as the level writes them, each in canonical form with its canonical text
	 * (CanonicalStatement): read once where each statement was built or entered.
	 */
	readonly #written: NonEmptyReadonlyArray<ReadonlyArray<CanonicalStatement>>
	/** The catalog entries the levels' declarations declare for the laws no statement states (Owned declared). */
	readonly #lawEntries: DeclaredEntries

	/** The declared keys whose index entry no index holds, each refused here as ownership meets it (ownKey). */
	readonly #keys: KeyLedger

	constructor(
		desc: SchemaDesc,
		written: NonEmptyReadonlyArray<ReadonlyArray<CanonicalStatement>>,
		keys: KeyLedger,
		declared: DeclaredEntries
	) {
		this.#levels = levelOrder(desc)
		this.#places = levelsBelow(this.#levels)
		this.#schemaName = desc.name
		this.#written = written
		this.#keys = keys
		this.#lawEntries = declared
	}

	run(fingerprinted: LevelFingerprints): Owned {
		this.#collectRelations()
		this.#collectVariants()
		this.#checkDerived()
		this.#collectFields()
		this.#collectStatements()
		/** Each statement checked in the order its levels write them, so the first fault met is the first written, then in
		 * canonical order (level, then identity), which every product of the statements follows: a relation's keys and
		 * checks, the units, and `statements`, so a schema built and its description owned again agree. */
		const checked = this.#statements.map((s) => {
			const statement = this.#checkStatement(s)
			return {
				text: s.text,
				identity: s.identity,
				stated: { statement, level: s.level, entry: s.entry }
			}
		})
		const ordered = checked.toSorted(
			(a, b) => a.stated.level - b.stated.level || compareStrings(a.identity, b.identity)
		)
		const statements = ordered.map((s): StatedStatement => s.stated)
		this.#checkRaces(statements)
		this.#checkTransitions()
		const relations = this.#ownRelations(statements)
		const { units, unitOf } = ownUnits(statements, this.#places, relations, (level) =>
			this.#levelName(level)
		)
		for (const s of this.#statements) {
			this.#checkLevels(s, (relation) => this.#mutable.has(relation) || unitOf.has(relation))
		}
		const domains = this.#ownDomains()
		const variants = this.#ownVariants()
		const functions = unwrap(ownFunctions(this.#levels))
		const canonical = this.#canonicalDesc()
		const levels = ownedLevels(canonical, fingerprinted)
		const fingerprint = lastNonEmpty(levels).fingerprint
		const fieldIds = Object.values(relations)
			.flatMap((r) => ownedFields(r).map((f) => f.id))
			.toSorted()
		return {
			desc: canonical,
			fingerprint,
			name: this.#schemaName,
			levels,
			relations,
			statements,
			statementAt: ordered.reduce(
				(at, s, i) => at.set(s.text, at.get(s.text) ?? i),
				new Map<string, number>()
			),
			units,
			unitOf,
			declared: this.#lawEntries,
			domains,
			variants,
			functions,
			fieldIds,
			unrepresentable: this.#keys.met()
		}
	}

	/**
	 * Each relation a level declares: a derived one only above the base. Each name is one level's, the one that
	 * introduces it (ir/desc.ts levelsApart), so each is one declaration.
	 */
	#collectRelations(): void {
		for (const [level, schema] of this.#levels.entries()) {
			for (const r of schema.relations) {
				if (r.kind === "derived" && level === 0) {
					refuseSchema(r.loc, { kind: "extendedDerived", relation: r.name })
				}
				this.#relations.set(r.name, { desc: r, level })
			}
		}
	}

	/**
	 * Each variant a level lists (SchemaDesc variants), at that level: its roster and every roster its arms' fields name
	 * of its level or below, its arms' domains owned at its level, a nested variant one a level at or below its own lists,
	 * and no arm's field a pattern. A level lists no variant a level below lists (schema/schema.ts declaresVariant), so
	 * each name is one level's, one declaration.
	 */
	#collectVariants(): void {
		for (const [level, schema] of this.#levels.entries()) {
			for (const v of schema.variants ?? []) {
				const loc = labeledChildLoc(schema.loc, v.name, `variant ${v.name}`)
				const prior = this.#variants.get(v.name)
				if (prior !== undefined) {
					refuseWith({
						_tag: "DuplicateIdentity",
						at: loc,
						duplicate: { kind: "variant", name: v.name, earlier: prior.loc }
					})
				}
				this.#variants.set(v.name, { desc: v, text: textOf(v), loc, level })
			}
		}
		for (const v of this.#variants.values()) {
			nestedFields(v.desc, (d) => {
				if (d.kind === "closedId" || d.kind === "bit") {
					this.#rosterAt(d.roster, v.level, v.loc, d.kind === "closedId" ? "closedId" : "bits")
				}
				if (d.kind === "pattern") {
					refuseSchema(v.loc, { kind: "patternField" })
				}
				if (d.kind === "callPattern") {
					refuseSchema(v.loc, { kind: "patternColumnField" })
				}
				if (d.kind === "variant") {
					this.#variantAt(d, v.level, v.loc)
				}
				if (d.kind === "domain") {
					this.#ownDomain(d, v.loc, v.level)
				}
			})
		}
		for (const [level, schema] of this.#levels.entries()) {
			for (const fn of schema.functions ?? []) {
				for (const d of functionFields(fn)) {
					nestedFields(d, (nested) => {
						if (nested.kind === "variant") {
							this.#variantAt(nested, level, fn.loc)
						}
					})
				}
			}
		}
	}

	/**
	 * The variant `d` names, where a level at or below `level` lists it under its name with this descriptor (OwnedVariant):
	 * a field, an arm's field or a query holds only a variant the schema lists, so every variant a statement names is
	 * installed (physical/ddl/variants.ts addVariants), and one name is one declaration.
	 */
	#variantAt(d: VariantFieldDesc, level: number, loc: SourceLoc): void {
		const declared = this.#variants.get(d.name)
		if (declared === undefined) {
			return refuseSchema(loc, { kind: "unlistedVariant", variant: d.name })
		}
		if (declared.text !== textOf(d)) {
			return refuseWith({
				_tag: "DuplicateIdentity",
				at: loc,
				duplicate: { kind: "variant", name: d.name, earlier: declared.loc }
			})
		}
		if (!levelWithin(this.#places, declared.level, level)) {
			refuseSchema(loc, { kind: "variantAbove", variant: d.name })
		}
	}

	#relation(name: string, loc: SourceLoc, definition: string): RelationEntry {
		const entry = this.#relations.get(name)
		if (entry === undefined) {
			return refuseSchema(loc, { kind: "undeclaredRead", definition, name })
		}
		return entry
	}

	/** A relation the statement `s` names, which some level of the schema declares. */
	#statementRelation(name: string, s: StatementEntry): RelationEntry {
		const entry = this.#relations.get(name)
		if (entry === undefined) {
			return refuseWith(undeclaredRelation(s.desc.loc, name))
		}
		return entry
	}

	/**
	 * Derived definitions read no parameter and no context: no session's claims stand at the COMMIT that keeps a stored
	 * relation, so no context fact reaches a derived definition. Each matches every derived relation it reads by its
	 * name, as the query builder writes it, whether or not the installation stores that relation (the lowering reads a
	 * live one through its definition, ir/derived.ts servedDag). Each is one level above the highest derived level it
	 * reads.
	 */
	#checkDerived(): void {
		for (const entry of this.#relations.values()) {
			const r = entry.desc
			if (r.kind !== "derived") {
				continue
			}
			const uses = queryUses(r.query)
			if (uses.inputs.length > 0) {
				refuseSchema(entry.desc.loc, {
					kind: "parameterless",
					relation: r.name,
					inputs: inputTexts(uses.inputs)
				})
			}
			if (uses.contexts.size > 0) {
				refuseSchema(entry.desc.loc, {
					kind: "contextless",
					relation: r.name,
					contexts: [...uses.contexts.keys()].toSorted(compareStrings)
				})
			}
			let level = 1
			for (const read of uses.relations) {
				const lower = this.#relation(read, entry.desc.loc, r.name)
				if (!levelUnder(this.#places, lower.level, entry.level)) {
					refuseSchema(entry.desc.loc, { kind: "definitionLevel", relation: r.name, read })
				}
				if (lower.desc.kind === "derived") {
					level = Math.max(level, lower.desc.level + 1)
				}
			}
			if (level !== r.level) {
				refuseSchema(entry.desc.loc, {
					kind: "derivedLevel",
					relation: r.name,
					level,
					declared: r.level
				})
			}
		}
	}

	/**
	 * Fields: closed references and sets resolve to declared rosters of the field's level or below, domain names
	 * are not reused with a conflicting descriptor, and str.pattern types a closed relation's own field alone. A derived relation's fields are its definition's, which derived
	 * analysis reads. How many columns a table holds is PostgreSQL's limit, checked where the installation emits the
	 * table (physical/ddl/context.ts). natural is every schema's first, whatever its fields: it is the type of every
	 * count (scalar/aggregate.ts countOverload), and every query over the schema may count.
	 */
	/**
	 * A domain a declaration at `level` types a value by, at `loc`: a relation's field, or a derived definition's cast
	 * or typed literal, whose heading's field it may type (analysis/derived/fields.ts inferredFields), so every domain a
	 * derived relation's field can carry is the schema's, its domain installed. One name holds one domain, at the lowest
	 * level that declares it.
	 */
	#ownDomain(
		d: Extract<FieldDesc, { readonly kind: "domain" }>,
		loc: SourceLoc,
		level: number
	): void {
		const prior = this.#domains.get(d.name)
		if (prior === undefined) {
			this.#domains.set(d.name, { desc: d, text: textOf(d), loc, level })
		} else if (prior.text !== textOf(d)) {
			refuseWith({
				_tag: "DuplicateIdentity",
				at: loc,
				duplicate: { kind: "domain", name: d.name, earlier: prior.loc }
			})
		} else if (levelUnder(this.#places, level, prior.level)) {
			this.#domains.set(d.name, { ...prior, level })
		}
	}

	#collectFields(): void {
		this.#domains.set(naturalOwned.desc.name, { ...naturalOwned, level: 0 })
		const ordered = [...this.#relations.values()].toSorted((a, b) =>
			a.desc.name < b.desc.name ? -1 : 1
		)
		for (const entry of ordered) {
			if (entry.desc.kind === "derived") {
				for (const d of queryUses(entry.desc.query).domains) {
					this.#ownDomain(
						d,
						labeledChildLoc(entry.desc.loc, "query", `derived ${entry.desc.name}`),
						entry.level
					)
				}
				continue
			}
			const locOf = (field: string): SourceLoc =>
				labeledChildLoc(entry.desc.loc, field, `field ${entry.desc.name}.${field}`)
			visitDeclaredFields(entry.desc, (field, d, desc) => {
				if (d.kind === "closedId" || d.kind === "bit") {
					this.#rosterAt(
						d.roster,
						entry.level,
						locOf(field),
						d.kind === "closedId" ? "closedId" : "bits"
					)
				}
				if (d.kind === "pattern" && (entry.desc.kind !== "closedRelation" || d !== desc)) {
					refuseSchema(locOf(field), { kind: "patternField" })
				}
				if (d.kind === "callPattern") {
					refuseSchema(locOf(field), { kind: "patternColumnField" })
				}
				if (d.kind === "variant") {
					this.#variantAt(d, entry.level, locOf(field))
				}
				if (d.kind === "domain") {
					this.#ownDomain(d, locOf(field), entry.level)
				}
			})
			switch (entry.desc.kind) {
				case "relation":
				case "closed":
					break
				case "closedRelation":
					this.#checkKeySlots(entry, entry.desc)
					break
			}
		}
	}

	/**
	 * Each slot of a closed relation's key names fin(O, n) over a closed relation O of its level or below and a natural
	 * field n of O beside O's key, and O's key pairs with the relation's first key fields, roster for roster in order:
	 * those fields are the owner prefix, which every slot follows and every slot's O shares the length of. That an
	 * owner's count bounds each row's slot code is a law of the codes, checked when the installation packs the relation.
	 */
	#checkKeySlots(entry: RelationEntry, r: AdmittedClosedRelation): void {
		let prefix: number | undefined
		for (const slot of r.slots) {
			const loc = labeledChildLoc(entry.desc.loc, slot.field, `slot ${r.name}.${slot.field}`)
			const declared = this.#relations.get(slot.fin.owner)
			if (declared?.desc.kind !== "closedRelation") {
				return refuseSchema(loc, { kind: "slotOwner", fin: slot.fin })
			}
			if (!levelWithin(this.#places, declared.level, entry.level)) {
				return refuseSchema(loc, { kind: "slotAbove", fin: slot.fin })
			}
			const owner = declared.desc
			const count = owner.fields[slot.fin.count]
			if (count === undefined || owner.key.includes(slot.fin.count) || !isNaturalDesc(count)) {
				return refuseSchema(loc, { kind: "slotCount", fin: slot.fin, owner: owner.name })
			}
			const paired = owner.key.every((field, i) => {
				const own = r.key[i]
				const roster = own === undefined ? undefined : fieldRosterOf(r, own)
				return roster !== undefined && roster === fieldRosterOf(owner, field)
			})
			if (!paired || r.key.indexOf(slot.field) < owner.key.length) {
				return refuseSchema(loc, {
					kind: "slotKey",
					fin: slot.fin,
					key: owner.key,
					relation: r.name
				})
			}
			if (prefix !== undefined && prefix !== owner.key.length) {
				return refuseSchema(loc, {
					kind: "slotPrefix",
					relation: r.name,
					fin: slot.fin,
					fields: owner.key.length,
					prefix
				})
			}
			prefix = owner.key.length
		}
	}

	/** The roster `roster` a field of `entry` reads, declared at the field's level or below. */
	#rosterAt(
		roster: string,
		level: number,
		loc: SourceLoc,
		former: "closedId" | "bits"
	): RosterDesc {
		const declared = this.#relations.get(roster)
		if (declared?.desc.kind !== "closed") {
			return refuseSchema(loc, { kind: "rosterUndeclared", former, roster })
		}
		if (!levelWithin(this.#places, declared.level, level)) {
			refuseSchema(loc, { kind: "rosterAbove", former, roster })
		}
		return declared.desc
	}

	/**
	 * Each statement a level writes, in its canonical form, kept once at each lowest level that writes it, a level no
	 * other level writing it is below, however many levels or lists above write it: once in a tower, and once at each of
	 * two levels beside one another that both write it, each stating it of its own, as each owned alone does. Each copy
	 * holds the catalog entry any copy at or above it declares: two whose authors declare two entries are refused
	 * (MalformedDescription), since one statement's laws have one name. Levels are read in level order, so a copy's
	 * lowest levels are met before any level above them.
	 */
	#collectStatements(): void {
		const at = new Map<string, Array<number>>()
		for (const [level, statements] of this.#written.entries()) {
			for (const { form, text, entry } of statements) {
				const copies = at.getOrInsertComputed(text, () => [])
				const below = copies.filter((known) =>
					levelWithin(
						this.#places,
						defined(this.#statements[known], "a statement kept is at its index").level,
						level
					)
				)
				if (below.length === 0) {
					copies.push(this.#statements.length)
					this.#statements.push({
						desc: form,
						level,
						text,
						identity: unwrap(descIdentity(form)),
						entry
					})
					continue
				}
				for (const known of below) {
					const first = defined(this.#statements[known], "a statement kept is at its index")
					const merged = mergedEntry(first.entry, entry)
					if (merged === undefined) {
						refuseSchema(form.loc, { kind: "statementTwice", statement: statementLabel(form) })
					}
					this.#statements[known] = { ...first, entry: merged }
				}
			}
		}
	}

	/**
	 * A relation a statement names, declared at the statement's level or below: a stored relation, or a derived one,
	 * which a key's, a check's and a containment's side may read (`#sideRelation`).
	 */
	#declared(name: string, s: StatementEntry): RelationEntry {
		const entry = this.#statementRelation(name, s)
		if (!levelWithin(this.#places, entry.level, s.level)) {
			refuseSchema(s.desc.loc, { kind: "higherLevel", statement: statementLabel(s.desc), name })
		}
		return entry
	}

	/**
	 * A stored relation a statement names, declared at the statement's level or below: a family, a tree, a fold and
	 * mutable name the rows grizzle writes, which a derived relation's definition states.
	 */
	#lawRelation(name: string, s: StatementEntry): LawRelationEntry {
		const entry = this.#declared(name, s)
		const desc = entry.desc
		if (desc.kind === "derived") {
			return refuseSchema(s.desc.loc, {
				kind: "derivedStatement",
				statement: statementLabel(s.desc),
				name
			})
		}
		return { desc, level: entry.level, heading: headingOf(desc) }
	}

	/**
	 * The relation a key's, a check's or a containment's side reads: a stored relation, or a derived relation, read by
	 * its definition's heading, whose fields' types the theory reads (analysis/theory/query.ts).
	 */
	#sideRelation(name: string, s: StatementEntry): SideRelationEntry {
		const entry = this.#declared(name, s)
		const desc = entry.desc
		return desc.kind === "derived"
			? { kind: "derived", name, fields: new Set(definitionFields(desc.query)) }
			: { kind: "stored", entry: { desc, level: entry.level, heading: headingOf(desc) } }
	}

	#ordinary(name: string, s: StatementEntry, why: OrdinaryWhy): OrdinaryEntry {
		const entry = this.#lawRelation(name, s)
		const desc = entry.desc
		if (desc.kind !== "relation") {
			return refuseSchema(s.desc.loc, {
				kind: "ordinary",
				statement: statementLabel(s.desc),
				name,
				why
			})
		}
		return { ...entry, desc }
	}

	#requireFields(entry: LawRelationEntry, fields: ReadonlyArray<string>, s: StatementEntry): void {
		this.#requireFieldsIn(entry.desc.name, entry.heading, fields, s)
	}

	/** Each of `fields` is a field of `heading`, the heading of `name`, a relation's or a transition's. */
	#requireFieldsIn(
		name: string,
		heading: Readonly<Record<string, FieldDesc>>,
		fields: Iterable<string>,
		s: StatementEntry
	): void {
		for (const f of fields) {
			if (!Object.hasOwn(heading, f)) {
				refuseSchema(s.desc.loc, {
					kind: "statementField",
					statement: statementLabel(s.desc),
					relation: name,
					field: f
				})
			}
		}
	}

	/**
	 * A key's or a containment's side as ownership admits it: a side of a stored relation (`#checkSide`), or of a derived
	 * relation, each term's field one of its definition's heading and its selection a predicate over that heading's
	 * fields alone; the theory types the terms, the selection and every handle it compares (analysis/theory/query.ts).
	 */
	#checkRuleSide(side: SideDesc, s: StatementEntry): SideRelationEntry {
		const read = this.#sideRelation(side.relation, s)
		if (read.kind === "stored") {
			this.#checkSide(side, s)
			return read
		}
		const requireField = (field: string): void => {
			if (!read.fields.has(field)) {
				refuseSchema(s.desc.loc, {
					kind: "statementField",
					statement: statementLabel(s.desc),
					relation: side.relation,
					field
				})
			}
		}
		for (const t of side.terms) {
			requireField(t.field)
		}
		for (const conjunct of side.selection.conjuncts) {
			const foreign = foreignInput(conjunct)
			if (foreign !== undefined) {
				refuseWith(
					rowOnlyRefusal(
						foreign,
						s.desc.loc,
						(what) =>
							`${statementLabel(s.desc)} selects ${side.relation} by its row only, not ${what}`
					).reason
				)
			}
			for (const f of fieldRefs(conjunct, new Set())) {
				requireField(f)
			}
		}
		return read
	}

	/**
	 * A law side as ownership admits it: over a stored relation of the statement's level or below, each term a field of
	 * its heading and each pred term's field natural, and its selection a predicate over its own row, every field it
	 * reads the relation's and every handle it compares with a closedId field one of its roster's.
	 */
	#checkSide(side: SideDesc, s: StatementEntry): LawRelationEntry {
		const entry = this.#lawRelation(side.relation, s)
		this.#checkSideOver(side.relation, entry.heading, side, s)
		return entry
	}

	/**
	 * A side over the heading of `name`, a stored relation's or a transition's (`#checkSide`): each term a field of it
	 * with equality, each pred term's field natural, and its selection a predicate over its own row, every field it
	 * reads one of the heading and every handle it compares with a closedId field one of its roster's.
	 */
	#checkSideOver(
		name: string,
		heading: Readonly<Record<string, FieldDesc>>,
		side: {
			readonly terms: NonEmptyReadonlyArray<TermDesc>
			readonly selection: SelectionDesc
		},
		s: StatementEntry
	): void {
		this.#requireFieldsIn(
			name,
			heading,
			side.terms.map((t) => t.field),
			s
		)
		for (const t of side.terms) {
			const desc = heading[t.field]
			if (desc !== undefined && !declaredCapabilities(desc).includes("equality")) {
				refuseSchemaGap(s.desc.loc, {
					kind: "sideEquality",
					statement: statementLabel(s.desc),
					relation: name,
					field: t.field
				})
			}
			if (t.kind === "pred" && (desc === undefined || !isNaturalDesc(desc))) {
				refuseSchema(s.desc.loc, {
					kind: "predNatural",
					statement: statementLabel(s.desc),
					relation: name,
					field: t.field
				})
			}
		}
		for (const conjunct of side.selection.conjuncts) {
			this.#rowOnly(conjunct, name, s)
			this.#requireFieldsIn(name, heading, fieldRefs(conjunct, new Set()), s)
			this.#checkPredicateHandles(conjunct, heading, s)
		}
	}

	/** A predicate a statement states over a row of `name` alone, or its refusal naming the input it reads beside it. */
	#rowOnly(predicate: ExprDesc, name: string, s: StatementEntry): void {
		const foreign = foreignInput(predicate)
		if (foreign !== undefined) {
			refuseWith(
				rowOnlyRefusal(
					foreign,
					s.desc.loc,
					(what) => `${statementLabel(s.desc)} reads ${name} by its row only, not ${what}`
				).reason
			)
		}
	}

	/**
	 * The heading of a transition a law reads (ir/desc.ts TransitionDesc), refused unless its relation is an ordinary
	 * relation keyed by scalars (`rangeTransition`; whether it is open, `#checkTransitions` judges once every statement
	 * is read), and a step's relation has a field outside its key (`stepOfKey`) and no key field spelled as old_<f> or
	 * new_<f> of another field (`stepNames`): the heading its laws read (schema/statements.ts transitionFields).
	 */
	#transitionHeading(t: TransitionDesc, s: StatementEntry): Readonly<Record<string, FieldDesc>> {
		const entry = this.#ordinary(t.relation, s, "transition")
		const key = entry.desc.primaryKey
		const refuse = (kind: "rangeTransition" | "stepOfKey" | "stepNames"): never =>
			refuseSchema(s.desc.loc, { kind, statement: statementLabel(s.desc), relation: t.relation })
		if (key.some((f) => rangedField(entry.desc.fields, f))) {
			refuse("rangeTransition")
		}
		const heading = transitionFields(t.kind, key, entry.heading)
		if (t.kind === "step") {
			const payload = Object.keys(entry.heading).filter((f) => !key.includes(f))
			if (payload.length === 0) {
				refuse("stepOfKey")
			}
			if (Object.keys(heading).length !== key.length + 2 * payload.length) {
				refuse("stepNames")
			}
		}
		return heading
	}

	/**
	 * A law over a transition as ownership admits it (OwnedTransitionLaw): every transition it reads by its heading
	 * (`#transitionHeading`), a check's predicate over its row alone and its fields, a side's terms and selection over
	 * the transition's heading (`#checkSideOver`), and a containment's target a relation's side (`#checkRuleSide`) or
	 * another transition's, the two sides paired by position.
	 */
	#transitionLaw(law: TransitionLawDesc, s: StatementEntry): OwnedTransitionLaw {
		const spelled = (t: TransitionDesc): string => `${t.kind}(${t.relation})`
		switch (law.kind) {
			case "empty":
				this.#transitionHeading(law.source, s)
				return law
			case "check": {
				const heading = this.#transitionHeading(law.source, s)
				this.#rowOnly(law.predicate, spelled(law.source), s)
				this.#requireFieldsIn(spelled(law.source), heading, fieldRefs(law.predicate, new Set()), s)
				this.#checkPredicateHandles(law.predicate, heading, s)
				return law
			}
			case "key": {
				const t = law.side.source
				this.#checkSideOver(spelled(t), this.#transitionHeading(t, s), law.side, s)
				return law
			}
			case "contained": {
				const left = law.left
				this.#checkSideOver(spelled(left.source), this.#transitionHeading(left.source, s), left, s)
				const right = law.right
				switch (right.kind) {
					case "relation":
						this.#checkRuleSide(right.side, s)
						return {
							kind: "contained",
							left: transitionScopeOf(left),
							right: { kind: "relation", scope: scopeOf(right.side) },
							pairs: pairSides(left, right.side, s)
						}
					case "transition": {
						const t = right.side.source
						this.#checkSideOver(spelled(t), this.#transitionHeading(t, s), right.side, s)
						return {
							kind: "contained",
							left: transitionScopeOf(left),
							right: { kind: "transition", scope: transitionScopeOf(right.side) },
							pairs: pairSides(left, right.side, s)
						}
					}
				}
			}
		}
	}

	/** The closed relation `heading`'s field `field` references, a closedId descriptor through any depth of domains. */
	#rosterOf(heading: Readonly<Record<string, FieldDesc>>, field: string): RosterDesc | undefined {
		const desc = heading[field]
		const base = desc === undefined ? undefined : closedIdBase(desc)
		if (base === undefined) {
			return undefined
		}
		const roster = this.#relations.get(base.roster)?.desc
		return roster?.kind === "closed" ? roster : undefined
	}

	/**
	 * A row check's literals compared with a closedId field, at any domain depth, are handles of its roster. Only a
	 * comparison, a range and a set membership compare a field with literals.
	 */
	#checkPredicateHandles(
		predicate: ExprDesc,
		heading: Readonly<Record<string, FieldDesc>>,
		s: StatementEntry
	): void {
		const check = (term: ExprDesc, values: ReadonlyArray<LiteralDesc>) => {
			if (term.kind !== "field") {
				return
			}
			const roster = this.#rosterOf(heading, term.field)
			if (roster === undefined) {
				return
			}
			for (const value of values) {
				if (!isHandle(roster, value)) {
					refuseSchema(s.desc.loc, {
						kind: "handleValue",
						statement: statementLabel(s.desc),
						field: term.field,
						roster: roster.name,
						value: JSON.stringify(value)
					})
				}
			}
		}
		const literal = (e: ExprDesc): ReadonlyArray<LiteralDesc> =>
			e.kind === "literal" ? [e.value] : []
		switch (predicate.kind) {
			case "compare":
				check(predicate.left, literal(predicate.right))
				check(predicate.right, literal(predicate.left))
				return
			case "between":
				check(predicate.arg, [...literal(predicate.low), ...literal(predicate.high)])
				return
			case "in":
				check(predicate.arg, predicate.values)
				return
			case "and":
			case "or":
				for (const arg of predicate.args) {
					this.#checkPredicateHandles(arg, heading, s)
				}
				return
			case "not":
				this.#checkPredicateHandles(predicate.arg, heading, s)
				return
			case "var":
			case "field":
			case "value":
			case "parent":
			case "param":
			case "literal":
			case "compute":
			case "cast":
			case "guarded":
			case "base":
			case "retype":
			case "cond":
			case "cases":
			case "when":
			case "allen":
			case "pointIn":
			case "absent":
			case "exists":
			case "closedAt":
			case "closedRow":
			case "closedHas":
			case "call":
			case "variant":
				return
		}
	}

	/**
	 * A statement at a level reaches an ordinary relation of a level below it only where every write of the relation,
	 * whatever level its login is compiled over, meets the law by an object PostgreSQL runs on the relation's table and
	 * needs nothing of the law in its own compile: a process over a lower level holds none of the levels above it and
	 * compiles its writes alone (docs/schema.md "Levels"), and meets each such law as one above it (types/changeset Law
	 * `above`). So:
	 *
	 * - a row check over the lower relation, its CHECK on the relation's table;
	 * - a containment between stored relations, any of its sides below, the lower sides' terms fields of no range,
	 *   selected or not, into a target that holds a key (`#keyOf`), so its foreign key is the law (laws/model/plan.ts
	 *   containmentDischarge), its selections' and fixed fields' law columns generated columns PostgreSQL computes on the
	 *   row however it is written; or into a closed relation's or a roster's key, whose law its source's roster domain, a
	 *   CHECK on the source's table reading the closed side's constant, or nothing where the source's types prove it,
	 *   holds on every write of the source (laws/model/plan.ts intoClosed). A lower source's target is one no write changes, neither mutable nor in a unit, whose
	 *   rows a unit's delete removes: a write below inserting a source row meets a target row PostgreSQL's foreign key
	 *   check holds and nothing removes, where into a changing target the law is held by triggers whose witness, or by a
	 *   check a replaced row would fail, the inserting write must borrow, which a compile below cannot know
	 *   (`changing`). No write's borrows read a containment stated above its source (program/isolation/input.ts
	 *   nativeReferences);
	 * - a rule over a query: a containment one of whose sides is a derived relation, or a key or a check over one, held by
	 *   deferred triggers PostgreSQL runs at COMMIT.
	 *
	 * Every other reach is LevelRefused with the rule it breaks (core/errors.ts LevelReach): a key, mutable, race, series,
	 * a family, a tree or a fold over a lower relation decides how its writes are written and how the lower level's own
	 * containments into it lower (`decides`), and a lower side read
	 * by a pred or range term or into a target no key holds is no foreign key (`terms`). A roster's, a closed relation's
	 * and a derived relation's rows no write changes.
	 */
	#checkLevels(s: StatementEntry, changes: (relation: string) => boolean): void {
		const lower = (relation: string): RelationEntry | undefined => {
			const entry = this.#relations.get(relation)
			return entry?.desc.kind === "relation" && levelUnder(this.#places, entry.level, s.level)
				? entry
				: undefined
		}
		const refuseLevel = (relation: string, entry: RelationEntry, reach: LevelReach): never =>
			refuseWith({
				_tag: "LevelRefused",
				at: s.desc.loc,
				statement: statementLabel(s.desc),
				level: this.#levelName(s.level),
				relation,
				below: this.#levelName(entry.level),
				reach
			})
		const decides = (relations: ReadonlyArray<string>): void => {
			for (const relation of relations) {
				const entry = lower(relation)
				if (entry !== undefined) {
					refuseLevel(relation, entry, "decides")
				}
			}
		}
		const d = s.desc
		const derived = (relation: string): boolean =>
			this.#relations.get(relation)?.desc.kind === "derived"
		switch (d.kind) {
			case "contained": {
				if (derived(d.left.relation) || derived(d.right.relation)) {
					return
				}
				const source = lower(d.left.relation)
				const target = lower(d.right.relation)
				if (source !== undefined && !fieldSide(d.left, source)) {
					refuseLevel(d.left.relation, source, "terms")
				}
				if (source === undefined && target === undefined) {
					return
				}
				if (
					!this.#keyOf(d.right, target ?? this.#statementRelation(d.right.relation, s), s.level)
				) {
					const [relation, entry] =
						target === undefined ? [d.left.relation, source] : [d.right.relation, target]
					refuseLevel(relation, defined(entry, "a lower side of the containment"), "terms")
				}
				if (source !== undefined && changes(d.right.relation)) {
					refuseLevel(d.left.relation, source, "changing")
				}
				return
			}
			case "key":
				return decides([d.side.relation])
			case "mutable":
			case "race":
			case "series":
				return decides([d.relation])
			case "transition":
				return decides(keptBy(d.law))
			case "unit":
				return
			case "check":
				return
			case "family":
			case "tree":
				return decides([d.member.relation, d.slots.owner])
			case "fold":
				return decides([d.family.owner, d.step.relation, d.end.relation])
		}
	}

	/** The declared name of the level at `index`. */
	#levelName(index: number): string {
		const level = this.#levels[index]
		if (level === undefined) {
			defect(`ownership's level ${index} is one of the schema's levels`)
		}
		return level.name
	}

	/**
	 * Whether `side` holds a key of `entry`: its terms fields, and its fields and the fields its selection fixes, each by a
	 * conjunct `field = literal`, together holding a key of the relation. An ordinary relation's key is its primary key or
	 * a candidate key a key statement at `level` or below declares, none of its fields a range, and the UNIQUE over them a
	 * foreign key into it references is that key's own, or one over a superkey of it or over its selected columns, which
	 * refuses nothing the key admits. A closed relation's key is its declared key, and a roster's its handle `id`: a
	 * containment into either lowers to its roster's domain or to a CHECK on its source reading the closed side's
	 * constant (laws/model/plan.ts intoClosed), which PostgreSQL runs on every write of the source whatever its compile,
	 * and to nothing where the source's types prove it. Its other conjuncts narrow the facts it reads and hold nothing
	 * apart.
	 */
	#keyOf(side: SideDesc, entry: RelationEntry, level: number): boolean {
		const terms = candidateKeyFields({ ...side, selection: { conjuncts: [] } })
		const fixed = side.selection.conjuncts.flatMap((c) => {
			const field = fixedField(c)
			return field === undefined ? [] : [field]
		})
		if (terms === undefined) {
			return false
		}
		const fields = [...new Set([...terms, ...fixed])]
		const held = (key: ReadonlyArray<string>): boolean => key.every((f) => fields.includes(f))
		const desc = entry.desc
		switch (desc.kind) {
			case "closedRelation":
				return held(desc.key)
			case "closed":
				return held(["id"])
			case "derived":
				return false
			case "relation":
				break
		}
		if (fields.some((f) => rangedField(desc.fields, f))) {
			return false
		}
		return (
			held(desc.primaryKey) ||
			this.#statements.some((k) => {
				if (
					k.desc.kind !== "key" ||
					k.desc.side.relation !== side.relation ||
					!levelWithin(this.#places, k.level, level)
				) {
					return false
				}
				const declared = candidateKeyFields(k.desc.side)
				return declared !== undefined && held(declared)
			})
		)
	}

	/** The statement as ownership admits it (OwnedStatement). */
	#checkStatement(s: StatementEntry): OwnedStatement {
		const d = s.desc
		switch (d.kind) {
			case "key": {
				const read = this.#checkRuleSide(d.side, s)
				if (read.kind === "derived") {
					return { ...d, key: { kind: "projected" } }
				}
				const entry = read.entry
				if (entry.desc.kind !== "relation") {
					refuseSchema(s.desc.loc, { kind: "keyedOrdinary", relation: d.side.relation })
				}
				const fieldsOf = entry.desc.fields
				if (
					d.side.terms.some((t) => t.kind === "field" && fieldsOf[t.field]?.type.kind === "bit")
				) {
					refuseWith({
						_tag: "Refused",
						at: d.loc,
						refusal: "a key lists no set: a set's bit string is too wide for an index entry"
					})
				}
				const fields = candidateKeyFields(d.side)
				return {
					...d,
					key:
						fields === undefined
							? { kind: "projected" }
							: {
									kind: "candidate",
									key: ownKey(
										this.#keys,
										d.side.relation,
										entry.desc,
										fields,
										{ primary: false, named: identity.key(d.side.relation, fields) },
										d.loc
									)
								}
				}
			}
			case "mutable":
				this.#ordinary(d.relation, s, "mutable")
				this.#mutable.add(d.relation)
				return d
			case "transition": {
				const law = this.#transitionLaw(d.law, s)
				this.#transitions.push({ entry: s, law: d.law })
				return { kind: "transition", law, loc: d.loc }
			}
			case "race": {
				const entry = this.#ordinary(d.relation, s, "race")
				this.#checkRacedKey(entry.desc, s)
				this.#raced.set(d.relation, s)
				return d
			}
			case "unit":
				return d
			case "series": {
				const entry = this.#ordinary(d.relation, s, "series")
				const [field, ...rest] = entry.desc.primaryKey
				const decl = entry.desc.fields[d.field]
				if (field !== d.field || rest.length > 0 || decl === undefined || !isDrawnType(decl.type)) {
					refuseWith({
						_tag: "Refused",
						at: d.loc,
						refusal:
							"a series' relation is keyed by one field alone, the series' numbers, of a type grizzle draws: natural or a domain over an integer"
					})
				}
				return d
			}
			case "check": {
				const read = this.#sideRelation(d.relation, s)
				if (read.kind === "derived") {
					return this.#derivedCheck(d, read, s)
				}
				const entry = this.#ordinary(d.relation, s, "check")
				requireRowOnly(d, s)
				this.#requireFields(entry, [...fieldRefs(d.predicate, new Set())], s)
				this.#checkPredicateHandles(d.predicate, entry.heading, s)
				return this.#namedCheck(d)
			}
			case "contained": {
				this.#checkRuleSide(d.left, s)
				this.#checkRuleSide(d.right, s)
				return {
					kind: d.kind,
					left: scopeOf(d.left),
					right: scopeOf(d.right),
					pairs: pairSides(d.left, d.right, s),
					loc: d.loc
				}
			}
			case "family": {
				const member = this.#ordinary(d.member.relation, s, "member")
				this.#checkSide(d.member, s)
				this.#checkSlots(d.slots, s)
				if (!levelWithin(this.#places, member.level, this.#lawRelation(d.slots.owner, s).level)) {
					refuseSchema(s.desc.loc, { kind: "ownerLevel", statement: statementLabel(d) })
				}
				return d
			}
			case "tree": {
				const tree = this.#ordinary(d.member.relation, s, "tree")
				this.#checkSide(d.member, s)
				this.#checkSlots(d.slots, s)
				if (d.slots.owner !== d.member.relation) {
					refuseSchema(s.desc.loc, {
						kind: "countedOwn",
						statement: statementLabel(d),
						owner: d.slots.owner
					})
				}
				this.#requireFields(tree, d.root, s)
				return d
			}
			case "fold": {
				this.#checkSlots(d.family, s)
				this.#checkSide(d.step, s)
				this.#checkSide(d.end, s)
				return d
			}
		}
	}

	/**
	 * A row check over a derived relation's facts: its predicate over the definition's heading alone, and its name
	 * declared in the derived relation's check namespace. The triggers that hold it on the tables it reads are named by its
	 * law (laws/model/model.ts RuleTrigger), never by its name, which is unique in no table's namespace.
	 */
	#derivedCheck(
		d: Extract<StatementDesc, { readonly kind: "check" }>,
		read: Extract<SideRelationEntry, { readonly kind: "derived" }>,
		s: StatementEntry
	): OwnedStatement {
		requireRowOnly(d, s)
		for (const f of fieldRefs(d.predicate, new Set())) {
			if (!read.fields.has(f)) {
				refuseSchema(s.desc.loc, {
					kind: "statementField",
					statement: statementLabel(d),
					relation: d.relation,
					field: f
				})
			}
		}
		return this.#namedCheck(d)
	}

	/**
	 * A row check with its name declared in its relation's check namespace, an ordinary relation's or a derived one's, and
	 * its constraint's identity at the naming door.
	 */
	#namedCheck(d: Extract<StatementDesc, { readonly kind: "check" }>): OwnedStatement {
		const checks =
			this.#checkNames.get(d.relation) ?? DeclaredNamespace.of(`relation ${d.relation}'s check`)
		this.#checkNames.set(d.relation, checks)
		const name = declareName(checks, d.name, "check", d.loc)
		const named = identity.check(d.relation, name)
		return { ...d, name, check: { named, constraint: identifierOf(named) } }
	}

	/** The slots of a count: its owner an ordinary relation of the statement's level or below, and its count a field. */
	/**
	 * A raced relation's primary key, which every insertion into it races at: one with a payload beside it, since at a
	 * key that is the whole heading every row met is an exact repeat; no range, whose exclusion constraint PostgreSQL
	 * arbitrates by DO NOTHING alone, which yields no row met; and no field the database or grizzle draws, so no
	 * insertion meets stored rows at another key (write/insert/unique.ts generatedArbiter).
	 */
	#checkRacedKey(r: OrdinaryRelationOf, s: StatementEntry): void {
		const key = r.primaryKey
		if (Object.keys(r.fields).every((f) => key.includes(f))) {
			refuseSchema(s.desc.loc, {
				kind: "wholeKey",
				statement: statementLabel(s.desc),
				relation: r.name
			})
		}
		const ranges = key.filter((f) => rangedField(r.fields, f))
		if (ranges.length > 0) {
			refuseSchema(s.desc.loc, {
				kind: "rangeKey",
				statement: statementLabel(s.desc),
				relation: r.name,
				fields: ranges
			})
		}
		const drawn = key.filter((f) => {
			const writing = r.fields[f]?.writing.kind
			return writing === "drawn"
		})
		if (drawn.length > 0) {
			refuseSchema(s.desc.loc, {
				kind: "drawnKey",
				statement: statementLabel(s.desc),
				relation: r.name,
				fields: drawn
			})
		}
	}

	/**
	 * Each law over a transition against the schema's other statements: every transition it reads is an open relation's,
	 * its rows changed or deleted under its unit, since a closed relation's facts never change (`closedTransition`); and
	 * every step it reads is of a relation the schema keeps, empty(name, exited(R)) (`stepUnkept`), so a key's every
	 * change is a step, never a delete and an insert again that no step law reads.
	 */
	#checkTransitions(): void {
		const kept = new Set(this.#transitions.flatMap((t) => keptBy(t.law)))
		for (const { entry, law } of this.#transitions) {
			for (const t of transitionsOf(law)) {
				const refuse = (kind: "closedTransition" | "stepUnkept"): never =>
					refuseSchema(entry.desc.loc, {
						kind,
						statement: statementLabel(entry.desc),
						relation: t.relation
					})
				if (!this.#mutable.has(t.relation)) {
					refuse("closedTransition")
				}
				if (t.kind === "step" && !kept.has(t.relation)) {
					refuse("stepUnkept")
				}
			}
		}
	}

	/**
	 * Each raced relation against the statements beside its race: never mutable, since a row an insertion met could
	 * change after, and never a family's member or owner, whose members grizzle writes under the owner the insertion
	 * states.
	 */
	#checkRaces(statements: ReadonlyArray<StatedStatement>): void {
		const families = new Set(
			statements.flatMap(({ statement: s }) =>
				s.kind === "family" || s.kind === "tree" ? [s.member.relation, s.slots.owner] : []
			)
		)
		for (const [relation, s] of this.#raced) {
			if (this.#mutable.has(relation)) {
				refuseSchema(s.desc.loc, {
					kind: "mutableInsertion",
					statement: statementLabel(s.desc),
					relation
				})
			}
			if (families.has(relation)) {
				refuseSchema(s.desc.loc, {
					kind: "familyInsertion",
					statement: statementLabel(s.desc),
					relation
				})
			}
		}
	}

	#checkSlots(slots: SlotsDesc, s: StatementEntry): void {
		const owner = this.#ordinary(slots.owner, s, "slots")
		this.#requireFields(owner, [slots.count], s)
	}

	/** The schema's one namespace of relations, derived relations, rosters, domains and variants (PostgreSQL's relation
	 * and type namespaces, which grizzle treats as one). */
	readonly #schemaNames = DeclaredNamespace.of("relation, roster, domain and variant")

	/** The installation's internals schema's names, where each variant's domain stands beside the words grizzle fixes
	 * there (DeclaredNamespace.internals). */
	readonly #internalsNames = DeclaredNamespace.internals("variant")

	/** The relations, each owning the keys and checks `statements` state over it, read off them once by relation. */
	#ownRelations(statements: ReadonlyArray<StatedStatement>): NameRecord<OwnedRelation> {
		const keys = new Map<string, Array<OwnedKeyOf<false, "key">>>()
		const checks = new Map<string, Array<OwnedCheck>>()
		const add = <A>(by: Map<string, Array<A>>, relation: string, item: A): void => {
			by.getOrInsertComputed(relation, () => []).push(item)
		}
		for (const { statement: s } of statements) {
			if (s.kind === "key" && s.key.kind === "candidate") {
				add(keys, s.side.relation, s.key.key)
			} else if (s.kind === "check") {
				add(checks, s.relation, s.check)
			}
		}
		return nameRecord(
			byName(this.#relations).map(
				([name, entry]) =>
					[
						name,
						this.#ownRelation(
							{ keys: keys.get(name) ?? [], checks: checks.get(name) ?? [] },
							name,
							entry
						)
					] as const
			)
		)
	}

	/**
	 * One relation's owned identifiers: its table, roster domain or stored table, and what each kind owns besides.
	 * A closed relation installs no relation of its own.
	 */
	#ownRelation(laws: RelationLaws, declared: string, entry: RelationEntry): OwnedRelation {
		const r = entry.desc
		/** The relation's base under its declared name, a `kind` of the schema's namespace (OwnedBase). */
		const owningAs = (kind: string): OwnedBase => ({
			name: declareName(this.#schemaNames, declared, kind, r.loc),
			level: entry.level,
			loc: r.loc
		})
		switch (r.kind) {
			case "relation":
				return this.#ownStored(laws, declared, entry, r)
			case "closed": {
				const { name, named, whole } = this.#rosterNames(declared, r)
				return {
					name,
					level: entry.level,
					loc: r.loc,
					kind: r.kind,
					desc: r,
					roster: Roster.of(name, r.order, r.handles),
					named,
					ident: identifierOf(named),
					whole,
					fields: this.#closedFields(name, entry, rosterHeading(r))
				}
			}
			case "closedRelation": {
				const owning = owningAs("closed relation")
				return {
					...owning,
					kind: r.kind,
					desc: r,
					fields: this.#closedFields(owning.name, entry, r.fields)
				}
			}
			case "derived": {
				const owning = owningAs("relation")
				const reads = [...queryUses(r.query).relations].toSorted(compareStrings)
				return {
					...owning,
					kind: r.kind,
					desc: r,
					reads
				}
			}
		}
	}

	/**
	 * A stored relation's name declared into the schema's namespace by its naming (ir/desc.ts RelationNaming), and its
	 * table's and whole view's identities at the naming door: a declared name's, readable, its conversion; a name a
	 * library derives, any length, declared as a derived name so it still meets every name that converts alike, its
	 * table and whole view hashed over that name, which the namespace keeps unique, spelled after its naming's stem and
	 * path.
	 */
	#storedNames(declared: string, r: OrdinaryRelationOf): NamedBy<"table"> {
		switch (r.naming.kind) {
			case "declared": {
				const name = declareName(this.#schemaNames, declared, "relation", r.loc)
				return { name, named: identity.table(name), whole: identity.wholeView(name) }
			}
			case "derived": {
				const spelling = [r.naming.stem, ...r.naming.path]
				const name = unwrap(this.#schemaNames.declareDerived(declared, "relation", r.loc))
				return {
					name,
					named: identity.derivedTable(name, spelling),
					whole: identity.derivedWholeView(name, spelling)
				}
			}
		}
	}

	/**
	 * A roster's name declared into the schema's namespace by its naming (ir/desc.ts RosterNaming), and its domain's and
	 * whole view's identities at the naming door: a declared name's, readable, its conversion; a name a library derives,
	 * any length, declared as a derived name so it still meets every name that converts alike, its domain and whole view
	 * hashed over that name and spelled after it.
	 */
	#rosterNames(declared: string, r: RosterDesc): NamedBy<"rosterDomain"> {
		switch (r.naming.kind) {
			case "declared": {
				const name = declareName(this.#schemaNames, declared, "roster", r.loc)
				return { name, named: identity.rosterDomain(name), whole: identity.wholeView(name) }
			}
			case "derived": {
				const name = unwrap(this.#schemaNames.declareDerived(declared, "roster", r.loc))
				return {
					name,
					named: identity.derivedRosterDomain(name),
					whole: identity.derivedWholeView(name, [name])
				}
			}
		}
	}

	/** A stored relation's columns, keys and row checks. */
	#ownStored(
		laws: RelationLaws,
		declared: string,
		entry: RelationEntry,
		r: OrdinaryRelationOf
	): OwnedRelation {
		const { name, named: table, whole } = this.#storedNames(declared, r)
		const columns = DeclaredNamespace.columns(`relation ${name}'s field`)
		const fields = nameRecord(
			Object.entries(r.fields).map(([declaredField, decl]) => {
				const field = declareField(
					columns,
					declaredField,
					decl.type,
					name,
					labeledChildLoc(entry.desc.loc, declaredField, `field ${name}.${declaredField}`)
				)
				const named = identity.column(field)
				return [
					field,
					{
						id: FieldId(name, field),
						name: field,
						desc: decl.type,
						writing: decl.writing,
						named,
						column: identifierOf(named)
					}
				] as const
			})
		)
		const primary = ownKey(
			this.#keys,
			name,
			r,
			r.primaryKey,
			{ primary: true, named: identity.primaryKey(name) },
			labeledChildLoc(entry.desc.loc, "primaryKey", `primary key of ${name}`)
		)
		return {
			name,
			level: entry.level,
			loc: r.loc,
			kind: r.kind,
			desc: r,
			named: table,
			ident: identifierOf(table),
			whole,
			fields,
			keys: distinctKeys(name, [primary, ...laws.keys]),
			checks: laws.checks,
			mutable: this.#mutable.has(name),
			inserts: this.#raced.has(name) ? "race" : "repeatable"
		}
	}

	/** A roster's or closed relation's fields, `name` its name: every one fixed when the schema compiles. */
	#closedFields(
		name: HeldName,
		entry: RelationEntry,
		heading: Readonly<Record<string, FieldDesc>>
	): NameRecord<OwnedField> {
		const columns = DeclaredNamespace.columns(`closed relation ${name}'s field`)
		return nameRecord(
			Object.entries(heading).map(([declared, desc]) => {
				const field = declareField(
					columns,
					declared,
					desc,
					name,
					labeledChildLoc(entry.desc.loc, declared, `field ${name}.${declared}`)
				)
				const named = identity.column(field)
				return [
					field,
					{
						id: FieldId(name, field),
						name: field,
						desc,
						writing: callerWritten,
						named,
						column: identifierOf(named)
					}
				] as const
			})
		)
	}

	/** Each domain by its declared name, a domain's name its type-level brand alone (OwnedDeclaredDomain). */
	#ownDomains(): NameRecord<OwnedDeclaredDomain> {
		const names = DeclaredNamespace.of("domain")
		return nameRecord(
			byName(this.#domains).map(([declared, c]) => {
				const name = declareName(names, declared, "domain", c.loc)
				return [name, { name, desc: c.desc, text: c.text, loc: c.loc, level: c.level }] as const
			})
		)
	}

	/**
	 * Each variant by its declared name (OwnedVariant), each name declared in the schema's one namespace beside its
	 * relations, rosters and domains, and in the internals schema's, where its domain stands beside the words grizzle
	 * fixes, so no variant's domain takes another object's name.
	 */
	#ownVariants(): NameRecord<OwnedVariant> {
		return nameRecord(
			byName(this.#variants).map(([declared, v]) => {
				const name = declareName(this.#schemaNames, declared, "variant", v.loc)
				declareName(this.#internalsNames, declared, "variant", v.loc)
				return [name, { name, desc: v.desc, loc: v.loc, level: v.level }] as const
			})
		)
	}

	/**
	 * The canonical description: each level's relations by name, less those an equal lower declaration already holds,
	 * and its statements deduplicated in canonical order.
	 */
	#canonicalDesc(): SchemaDesc {
		const canonicalLevel = (
			level: number,
			schema: SchemaDesc,
			bases: ReadonlyArray<SchemaDesc>
		): SchemaDesc => {
			const relations = schema.relations
				.filter((r) => this.#relations.get(r.name)?.level === level)
				.toSorted((a, b) => compareStrings(a.name, b.name))
			const statements = this.#statements
				.filter((s) => s.level === level)
				.toSorted((a, b) => compareStrings(a.identity, b.identity))
				.map((s) => s.desc)
			return schemaLevelDesc({
				name: schema.name,
				relations,
				statements,
				functions: canonicalFunctions(schema),
				variants: [...this.#variants.values()]
					.filter((v) => v.level === level)
					.toSorted((a, b) => compareStrings(a.desc.name, b.desc.name))
					.map((v) => v.desc),
				bases,
				loc: schema.loc
			})
		}
		/** Each level's canonical description, by its place, each over its bases' (levelsBelow, its bases the levels
		 * below it no other level below it is over), in level order, so a level's bases are built before it. */
		const canonical: Array<SchemaDesc> = []
		for (const [i, schema] of this.#levels.entries()) {
			const below = defined(this.#places[i], "a level's place").below
			const bases = [...below]
				.filter((b) => ![...below].some((o) => levelUnder(this.#places, b, o)))
				.toSorted((a, b) => a - b)
				.map((b) => defined(canonical[b], "a base's canonical level, built before it"))
			canonical.push(canonicalLevel(i, schema, bases))
		}
		return defined(canonical.at(-1), "a schema has a level")
	}
}

/**
 * Whether the owned schema `level` is a level of the owned schema `schema`: one of the schema's levels is the level's
 * top, by its name and its fingerprint, which hashes every level below it, as two ownings of one schema agree
 * (ownLogin). A login and its roles may be over any level of the schema an installation installs
 * (physical/install/compile.ts admittedSettings).
 */
export const isOwnedLevelOf = (level: Owned, schema: Owned): boolean =>
	schema.levels.some((at) => at.fingerprint === level.fingerprint && at.name === level.name)

/**
 * The place among `schema`'s levels of each level of `level`, a level of it (isOwnedLevelOf), by name: a level's own
 * levels are a subsequence of the levels of every schema it is a level of (ir/desc.ts levelOrder), never a prefix where
 * levels above it stand beside one another, so a reader of a level's levels in an installation reads them by this.
 */
export const levelPlacesIn = (level: Owned, schema: Owned): NonEmptyReadonlyArray<number> => {
	const at = new Map(schema.levels.map((l, i) => [l.name, i] as const))
	return mapNonEmpty(level.levels, (l) =>
		defined(at.get(l.name), `level ${l.name} of ${level.name}, a level of ${schema.name}`)
	)
}

/** Every Owned that own() returned. An Owned is what own() built, never a value that merely has its keys. */
const owners = new WeakMap<object, Owned>()

/** The Owned that own() built, when `input` is one; undefined for any other value. */
export const ownedOf = (input: unknown): Owned | undefined =>
	typeof input === "object" && input !== null ? owners.get(input) : undefined

/**
 * Owns a schema description: one decoded at a boundary, or an Owned's own, each statement put in canonical form here.
 */
export const own = (desc: SchemaDesc): Result.Result<Owned, CompileError> =>
	ownWith(
		desc,
		mapNonEmpty(levelOrder(desc), (level) => level.statements.map(everyRule.statement)),
		() => noDeclaredEntries,
		hashedLevels
	)

/** A schema value's built schema: its description and its content (levels.ts SchemaContent), read at its build. */
interface BuiltLevels {
	readonly desc: SchemaDesc
	readonly content: SchemaContent
}

/** Each level's statements in canonical form as a built schema's content carries them, root first (writtenOf). */
const writtenOf = (built: BuiltLevels): NonEmptyReadonlyArray<ReadonlyArray<CanonicalStatement>> =>
	mapNonEmpty(orderedContents(built), (content) => content.canonical)

/**
 * Each level of a built schema's content in its description's level order (ir/desc.ts levelOrder), root first: a
 * content holds no name, so each is read beside its description, a level's bases and its content's bases one list in
 * one order, each level once.
 */
const orderedContents = (built: BuiltLevels): NonEmptyReadonlyArray<SchemaContent> => {
	const contents = new Map<string, SchemaContent>()
	const pair = (desc: SchemaDesc, content: SchemaContent): void => {
		if (!contents.has(desc.name)) {
			contents.set(desc.name, content)
			for (const [i, base] of desc.bases.entries()) {
				pair(base, defined(content.bases[i], "a content's base, at its description's base"))
			}
		}
	}
	pair(built.desc, built.content)
	return mapNonEmpty(levelOrder(built.desc), (desc) =>
		defined(contents.get(desc.name), "a level's content, by its name")
	)
}

/**
 * The catalog entries a built schema's levels declare for the laws no statement states, every level's together
 * (levels.ts SchemaContent entries): two levels that declare two entries for one law are refused
 * (MalformedDescription), since one law has one name.
 */
const declaredOf = (built: BuiltLevels): DeclaredEntries => {
	const levels: Array<DeclaredEntries> = []
	for (const at of levelsOfContent(built.content)) {
		levels.push(at.entries)
	}
	return mergedDeclared(levels, (what) =>
		refuseSchema(built.desc.loc, { kind: "catalogEntry", entry: what })
	)
}

/**
 * own() of a schema schema(...) or schema.extend built: each level's statements read in the canonical form and text
 * its level content carries from their build (levels.ts SchemaContent.canonical), none put in canonical form again.
 * The value calls it once, at the first read of its Owned, and holds the result (levels.ts BuiltSchemaContent), which
 * every reader takes: nothing owns a built schema twice.
 */
export const ownBuilt = (built: BuiltLevels): Result.Result<Owned, CompileError> =>
	ownWith(built.desc, writtenOf(built), () => declaredOf(built), hashedLevels)

/**
 * ownBuilt(), each level's fingerprint taken from its installation's snapshot (`recorded`, root first) rather than
 * hashed: what DbLayer.make owns its login's base with, serving under the fingerprints `grizzle generate` recorded.
 */
export const ownServed = (
	built: BuiltLevels,
	recorded: ReadonlyArray<SchemaFingerprint>
): Result.Result<Owned, CompileError> =>
	ownWith(built.desc, writtenOf(built), () => declaredOf(built), recordedLevels(recorded))

/**
 * Owns `desc`, each level's statements in canonical form in `written` (root first, as levelOrder gives its levels),
 * each level's fingerprint as `fingerprinted` gives it. A declared key whose index entry no index holds is owned all the
 * same and carried in the Owned's `unrepresentable`, refused where the compile ends (core/canonical.ts settled), or in
 * place of a refusal of another kind ownership meets after it (metFirst).
 */
const ownWith = (
	desc: SchemaDesc,
	written: NonEmptyReadonlyArray<ReadonlyArray<CanonicalStatement>>,
	declared: () => DeclaredEntries,
	fingerprinted: LevelFingerprints
): Result.Result<Owned, CompileError> => {
	const keys = new KeyLedger([])
	return Result.map(
		keys.first(catchRefusal(() => new Owner(desc, written, keys, declared()).run(fingerprinted))),
		(owned) => {
			owners.set(owned, owned)
			return owned
		}
	)
}

/**
 * A role relation as ownership admitted it: a whole entry with the base's owned relation, or a query entry with its
 * decoded entry and the base relations and the contexts its definition reads.
 */
export type OwnedEntry =
	| {
			readonly kind: "whole"
			readonly name: HeldName
			readonly relation: OwnedRelation
			readonly loc: SourceLoc
	  }
	| OwnedWorldEntry

/** A role's query entry as ownership admitted it (OwnedEntry), whose view is its query's. */
export interface OwnedWorldEntry {
	readonly kind: "world"
	readonly name: DeclaredName
	readonly entry: Exclude<RoleEntryDesc, { readonly kind: "whole" }>
	readonly query: QueryDesc
	readonly reads: ReadonlyArray<string>
	readonly contexts: ReadonlyArray<string>
	readonly loc: SourceLoc
}

/**
 * One entry of a role's insert or write list as ownership admitted it, under its list's mode (ir/desc.ts WriteMode),
 * an open relation's alone under `write`: "whole", a whole entry of an ordinary relation, which writes its table as it
 * is; "rows", a query entry the writable-entry analysis admits, with its analysis, whose writes the table's row
 * security holds to the entry's membership.
 */
export type OwnedWrite =
	| {
			readonly kind: "whole"
			readonly name: string
			readonly mode: WriteMode
			readonly relation: Extract<OwnedRelation, { readonly kind: "relation" }>
			readonly loc: SourceLoc
	  }
	| {
			readonly kind: "rows"
			readonly name: string
			readonly mode: WriteMode
			readonly entry: OwnedWorldEntry
			readonly writable: WritableEntry<string, string, LiteralDesc>
			readonly loc: SourceLoc
	  }

/**
 * How the contexts a query entry matches stand against the contexts its role declares (RoleDesc.contexts), the only
 * ones its Db's claims hold facts of: the first it matches, in name order, that the role does not declare
 * (`undeclared`), or declares by another Description (`another`); none when it matches declared ones alone. Ownership
 * (ownRoleOf) and the builder (schema/world.ts admitRole) each refuse a break in their own error's form.
 */
type EntryContextBreak = {
	readonly kind: "undeclared" | "another"
	readonly context: string
}

export const entryContextBreak = (
	declared: ReadonlyArray<ContextDesc>,
	matched: ReadonlyMap<string, ContextDesc>
): EntryContextBreak | undefined => {
	for (const [name, c] of [...matched].toSorted(([a], [b]) => compareStrings(a, b))) {
		const held = declared.find((d) => d.name === name)
		if (held === undefined) {
			return { kind: "undeclared", context: name }
		}
		if (!sameContent(held, c)) {
			return { kind: "another", context: name }
		}
	}
	return undefined
}

/**
 * The owned role: its name, its base's Owned, its relations by name, its insert and write lists as admitted entries by
 * name in name order, each under its mode, whether it holds every relation of its base whole (a full role, whose base
 * is among its levels), and the contexts it declares, by name, in name order: the facts its Db's claims hold, and the
 * only contexts its query entries and programs match.
 */
export interface OwnedRole {
	readonly name: DeclaredName & RoleName
	readonly loc: SourceLoc
	readonly base: Owned
	/** Its entries by name, a record of no prototype (Owned relations). */
	readonly relations: NameRecord<OwnedEntry>
	readonly writes: ReadonlyMap<string, OwnedWrite>
	readonly full: boolean
	/** Its contexts by name, a record of no prototype. */
	readonly contexts: NameRecord<ContextDesc>
	/**
	 * The units its claims bind (schema/scope.ts), each by its owner, in unit name order: its world holds every member of
	 * each at the keys its owner finds alone, which every read on the role means.
	 */
	readonly scope: ReadonlyArray<OwnedScope>
	/**
	 * The derived relations of its base it reads in full, in name order: every relation PostgreSQL holds that each one's
	 * definition reads, at any depth through the derived relations it names, is a whole entry of the role, and no entry
	 * of the role bears its name. A role holds no derived relation; it reads each through the relations its definition
	 * reads, and from its stored table where it is one of these (analysis/schema.ts CheckedSchema), the table's rows then
	 * being exactly the definition's over the rows the role sees.
	 */
	readonly wholeDerived: ReadonlyArray<string>
}

/** A unit a role's claims bind (OwnedRole `scope`): the unit as ownership resolved it, and its owner. */
export interface OwnedScope {
	readonly unit: OwnedUnit
	readonly owner: UnitOwner
}

/** The owned login: its name, its base's Owned and its owned roles in name order. */
export interface OwnedLogin {
	readonly name: DeclaredName & LoginName
	readonly loc: SourceLoc
	readonly base: Owned
	readonly roles: ReadonlyArray<OwnedRole>
	/** The login's CONNECTION LIMIT, as it declares it (ir/desc.ts LoginDesc `connections`). */
	readonly connections: SessionsLimit
	/** The most any one call of the login may take, as it declares it (ir/desc.ts LoginDesc `sla`). */
	readonly sla: Sla
}

const ownRoleOf = (desc: RoleDesc, base: Owned): OwnedRole => {
	const label = `role ${desc.name}`
	/** The role's refusal at `loc` for breaking `rule`. A function declaration, so control flow knows it never returns. */
	function broken(loc: SourceLoc, rule: RoleRule): never {
		refuseWith({ _tag: "RoleRefused", at: loc, role: desc.name, rule })
	}
	/** A role's name is a declared name: its PostgreSQL role and its schema are `<key>__<name>`, its installation's key
	 * leading it. Its login's ownership holds it apart from the login's other names. */
	const roleName = RoleName(declareName(DeclaredNamespace.of("role"), desc.name, "role", desc.loc))
	const held = new Map<string, OwnedEntry>()
	/**
	 * The role's relations, one name each: a query entry's view in the role's schema named by its declared name, and a
	 * whole entry by its base relation's, declared by that relation's naming (declareRelation).
	 */
	const views = DeclaredNamespace.of(`${label}'s relation`)
	for (const e of desc.relations) {
		if (e.kind === "whole") {
			const relation = base.relations[e.name]
			if (relation === undefined) {
				refuseWith({
					_tag: "Refused",
					at: e.loc,
					refusal: "a whole entry is a relation of the base under its own name"
				})
			}
			if (relation.kind === "derived") {
				refuseWith({
					_tag: "Refused",
					at: e.loc,
					refusal:
						"a role holds no derived relation: it reads one through the relations its definition reads"
				})
			}
			held.set(e.name, {
				kind: "whole",
				name: unwrap(declareRelation(views, relation, "relation", e.loc)),
				relation,
				loc: e.loc
			})
			continue
		}
		const entryName = declareName(views, e.name, "relation", e.loc)
		if (e.query.stage.kind === "order") {
			broken(e.loc, { kind: "entryOrdered", entry: e.name })
		}
		const uses = queryUses(e.query)
		if (uses.inputs.length > 0) {
			broken(e.loc, {
				kind: "entryParameters",
				entry: e.name,
				parameters: inputTexts(uses.inputs)
			})
		}
		for (const read of uses.relations) {
			if (base.relations[read] === undefined) {
				broken(e.loc, { kind: "entryOutsideBase", entry: e.name, relation: read })
			}
		}
		if (attachesHeading(e.query)) {
			broken(e.loc, { kind: "entryAttaches", entry: e.name })
		}
		if (uses.approximates) {
			broken(e.loc, { kind: "entryApproximate", entry: e.name })
		}
		const contextBreak = entryContextBreak(desc.contexts, uses.contexts)
		if (contextBreak?.kind === "undeclared") {
			broken(e.loc, { kind: "entryContext", entry: e.name, context: contextBreak.context })
		}
		if (contextBreak?.kind === "another") {
			refuseWith({
				_tag: "DuplicateIdentity",
				at: e.loc,
				duplicate: { kind: "context", name: contextBreak.context, earlier: desc.loc }
			})
		}
		held.set(e.name, {
			kind: "world",
			name: entryName,
			entry: e,
			query: e.query,
			reads: [...uses.relations].toSorted(compareStrings),
			contexts: [...uses.contexts.keys()].toSorted(compareStrings),
			loc: e.loc
		})
	}
	const relations = nameRecord(held)
	const targets = new Map<string, string>()
	/** The base relation `relation` written by `entry` under `mode`: once across both lists, and an open one under
	 * write. */
	const target = (relation: string, entry: string, mode: WriteMode): void => {
		const prior = targets.get(relation)
		if (prior !== undefined) {
			broken(desc.loc, { kind: "writeTwice", relation, entries: [prior, entry] })
		}
		if (mode === "write" && !isMutableRelation(base.relations, relation)) {
			broken(desc.loc, { kind: "writeClosed", entry, relation })
		}
		targets.set(relation, entry)
	}
	const admitted = new Map<string, OwnedWrite>()
	for (const { name: w, mode } of writtenNames(desc)) {
		const r = relations[w]
		if (r === undefined) {
			broken(desc.loc, { kind: "writeOutside", name: w })
		}
		if (r.kind === "whole") {
			const relation = r.relation
			if (relation.kind !== "relation") {
				broken(desc.loc, {
					kind: "writeKind",
					name: w,
					entryKind: relation.kind === "closedRelation" ? "closed" : relation.kind
				})
			}
			target(w, w, mode)
			admitted.set(w, { kind: "whole", name: w, mode, relation, loc: r.loc })
			continue
		}
		const analyzed = writableEntry(base.desc, r.entry)
		if (!analyzed.ok) {
			broken(r.loc, { kind: "writeUnwritable", entry: w, why: analyzed.error.reason })
		}
		target(analyzed.value.target, w, mode)
		admitted.set(w, {
			kind: "rows",
			name: w,
			mode,
			entry: r,
			writable: analyzed.value,
			loc: r.loc
		})
	}
	const full = Object.values(base.relations).every(
		(r) => !heldRelation(r.desc) || relations[r.name]?.kind === "whole"
	)
	const seesWhole = seesWholeOver(base, relations)
	const wholeDerived = Object.values(base.relations)
		.flatMap((r) =>
			r.kind === "derived" && relations[r.name] === undefined && seesWhole(r.name) ? [r.name] : []
		)
		.toSorted(compareStrings)
	const ownedContexts = nameRecord(
		[...desc.contexts]
			.toSorted((a, b) => compareStrings(a.name, b.name))
			.map((c) => [c.name, c] as const)
	)
	const scoped = ownersOf(base.desc, desc.scope)
	if (!scoped.ok) {
		refuseWith({ _tag: "ScopeRefused", at: desc.loc, role: desc.name, rule: scoped.error.rule })
	}
	/** A field's type as its value carries it (scalar/registry.ts scalarTypeOf), the base's rosters resolving a code. */
	const rosters = new Map(rostersOf(base).map((r) => [r.closed, r] as const))
	const typeOf = (field: FieldDesc) => {
		const typed = scalarTypeOf(
			field,
			{ kind: "builder", roster: (name) => rosters.get(name) },
			desc.loc
		)
		return typed.ok ? typed.value : undefined
	}
	const scope = new Map<string, OwnedScope>()
	for (const owner of scoped.value) {
		const query = owner.query
		const unit = defined(base.units.get(owner.unit), "the unit an owner's scope keys it by")
		for (const f of unit.heading) {
			const keyed = typeOf(f.type)
			/** Each arm's head binds the unit's key at a type one variable binds beside the unit's own (types.ts
			 * compatible): the owner's keys are the unit's, compared at the unit's equality. */
			const apart = headTypes(base.desc, owner, f.field).some((t) => {
				const bound = t === undefined ? undefined : typeOf(t)
				return bound === undefined || keyed === undefined || !compatible(bound, keyed)
			})
			if (apart) {
				refuseWith({
					_tag: "ScopeRefused",
					at: desc.loc,
					role: desc.name,
					rule: { kind: "unitType", unit: unit.name, field: f.field }
				})
			}
		}
		const contextBreak = entryContextBreak(desc.contexts, queryUses(query).contexts)
		if (contextBreak?.kind === "undeclared") {
			refuseWith({
				_tag: "OutsideRole",
				at: desc.loc,
				role: desc.name,
				access: {
					kind: "context",
					context: contextBreak.context,
					declared: desc.contexts.map((c) => c.name)
				}
			})
		}
		if (contextBreak?.kind === "another") {
			refuseWith({
				_tag: "DuplicateIdentity",
				at: desc.loc,
				duplicate: { kind: "context", name: contextBreak.context, earlier: desc.loc }
			})
		}
		for (const read of [...queryUses(query).relations].toSorted(compareStrings)) {
			if (relations[read]?.kind !== "whole") {
				refuseWith({
					_tag: "OutsideRole",
					at: desc.loc,
					role: desc.name,
					access: { kind: "read", relation: read, base: base.name }
				})
			}
		}
		scope.set(unit.name, { unit, owner })
	}
	return {
		name: roleName,
		loc: desc.loc,
		base,
		relations,
		writes: new Map([...admitted].toSorted(([a], [b]) => compareStrings(a, b))),
		full,
		contexts: ownedContexts,
		scope: [...scope.values()].toSorted((a, b) => compareStrings(a.unit.name, b.unit.name)),
		wholeDerived
	}
}

/**
 * Whether a role over `base` holding `relations` sees every row of a relation: a held relation it holds whole, a closed
 * relation every role reads, a derived relation every relation of whose definition it sees so (OwnedRole
 * `wholeDerived`), each relation's answer read once.
 */
const seesWholeOver = (
	base: Owned,
	relations: Readonly<Record<string, OwnedEntry>>
): ((relation: string) => boolean) => {
	const seen = new Map<string, boolean>()
	const seesWhole = (relation: string): boolean => {
		const known = seen.get(relation)
		if (known !== undefined) {
			return known
		}
		const r = base.relations[relation]
		const whole =
			r === undefined
				? false
				: r.kind === "derived"
					? r.reads.every(seesWhole)
					: !heldRelation(r.desc) || relations[relation]?.kind === "whole"
		seen.set(relation, whole)
		return whole
	}
	return seesWhole
}

/**
 * Whether the role `role` sees every row of a relation of its base (`seesWholeOver`): a relation whose rows a canonical
 * relation's table holds, read by every relation its definition reads (analysis/derived/canonical.ts), is a table the
 * role may read where it sees each of those whole, the rows it holds then a function of rows it sees.
 */
export const roleSeesWhole = (role: OwnedRole): ((relation: string) => boolean) =>
	seesWholeOver(role.base, role.relations)

/**
 * Owns a role description, its base first.
 *
 * ownRole is ownership of a role: its base owned first, then every rule of a role's relations and its insert and write
 * lists checked against it, each a RoleRefused naming the rule it breaks (core/causes.ts RoleRule), or Refused for a rule the
 * types name too: a whole entry names a relation of the base under its own name; a query entry is a Query over the base that reads no parameter; a written entry is a whole ordinary
 * relation or a query entry the writable-entry analysis admits, at most one per base relation across both lists, and
 * one under the write list writes an open relation (writeClosed); and each context a query entry matches is one the role declares (entryContext), by the
 * declared descriptor (DuplicateIdentity). The relations' names are declared names of one namespace, the role's schema of views
 * (core/identity.ts DeclaredNamespace: MalformedDescription, or IdentifierCollision for two that convert alike). A
 * query entry's heading and types are the checker's, against the base (analysis/schema.ts CheckedSchema roleOver), and its heading's
 * names are its view's columns (analysis/derived/world.ts). ownLogin owns each role and checks they share the login's
 * base (LoginRefused), under names that convert apart from each other's and the login's (IdentifierCollision), the login's
 * name kept to the declared-name rule (MalformedDescription), as each role's own is.
 */
export const ownRole = (desc: RoleDesc): Result.Result<OwnedRole, CompileError> =>
	Result.flatMap(own(desc.base), (base) => ownBuiltRole(desc, base))

/**
 * A login over its owned base and its roles, each owned over that base: the login's name and its roles' are one
 * namespace of declared names, since each is the PostgreSQL role `<key>__<name>`, each role's own name kept to the
 * rule by its ownership.
 */
const ownLoginOf = (
	desc: LoginDesc,
	base: Owned,
	ownRoles: () => ReadonlyArray<OwnedRole>
): OwnedLogin => {
	const label = `login ${desc.name}`
	const names = DeclaredNamespace.of(`${label}'s and its roles'`)
	const loginName = LoginName(declareName(names, desc.name, "login", desc.loc))
	const roles = ownRoles()
	for (const r of roles) {
		declareName(names, r.name, "role", r.loc)
	}
	return {
		name: loginName,
		loc: desc.loc,
		base,
		roles: roles.toSorted((a, b) => compareStrings(a.name, b.name)),
		connections: desc.connections,
		sla: desc.sla
	}
}

/**
 * Owns a login description: its base, then each role over its own base, which must be the login's (LoginRefused): a
 * description from outside the builders, whose roles nothing has held to its base.
 */
export const ownLogin = (desc: LoginDesc): Result.Result<OwnedLogin, CompileError> =>
	Result.flatMap(own(desc.base), (base) =>
		catchRefusal(() =>
			ownLoginOf(desc, base, () =>
				desc.roles.map((d) => {
					const r = unwrap(ownRole(d))
					if (r.base.fingerprint !== base.fingerprint || r.base.name !== base.name) {
						refuseWith({
							_tag: "LoginRefused",
							at: r.loc,
							login: desc.name,
							rule: { kind: "roleBase", role: r.name, base: base.name }
						})
					}
					return r
				})
			)
		)
	)

/**
 * Owns the description of a login login(...) built over `base`, its base owned: login(...) held each of its roles to
 * that base, so each role is owned over it, and the base is owned once for the login and all its roles.
 */
export const ownBuiltLogin = (
	desc: LoginDesc,
	base: Owned
): Result.Result<OwnedLogin, CompileError> =>
	catchRefusal(() => ownLoginOf(desc, base, () => desc.roles.map((r) => ownRoleOf(r, base))))

/**
 * Owns the description of a role role(...) built over `base`, its base owned: role(...) built it over that base, and
 * the role's value owns it so, once, over the Owned its base schema's value carries (schema/world.ts BuiltRoleLevel).
 */
export const ownBuiltRole = (desc: RoleDesc, base: Owned): Result.Result<OwnedRole, CompileError> =>
	catchRefusal(() => ownRoleOf(desc, base))

/**
 * The description of the full role `name` over a schema description: every relation of every level a role holds
 * whole (desc.ts heldRelation), writing its ordinary relations, each closed one by its insert list and each open one by
 * its write list, and declaring no context.
 */
export const fullRoleDesc = (
	base: SchemaDesc,
	name: string,
	loc: SourceLoc
): Result.Result<RoleDesc, CompileError> =>
	Result.flatMap(own(base), (owned) => {
		const relations = Object.values(owned.relations)
			.filter((r) => heldRelation(r.desc))
			.toSorted((a, b) => compareStrings(a.name, b.name))
		const [first, ...rest] = relations.map((r): RoleEntryDesc => ({
			kind: "whole",
			name: r.name,
			loc
		}))
		if (first === undefined) {
			return Result.err(malformedBy(loc, { kind: "schema", fault: { kind: "emptyBase" } }))
		}
		return decodeRoleOver(base, {
			name,
			relations: [first, ...rest],
			insert: relations.filter((r) => r.kind === "relation" && !r.mutable).map((r) => r.name),
			write: relations.filter((r) => r.kind === "relation" && r.mutable).map((r) => r.name),
			contexts: [],
			scope: [],
			loc
		})
	})
