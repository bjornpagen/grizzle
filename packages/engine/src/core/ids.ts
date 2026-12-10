import { nominal } from "#compiler/core/brand.ts"

/**
 * Branded identifiers of the owned graph.
 *
 * Every identifier is a string with a nominal brand, so a NodeId never stands where a VarId is expected. Brands carry
 * no runtime behavior. Two families exist:
 *
 * - Derived identities, computed from declared names: FieldId (relation identity plus logical field), ParamId (the
 *   parameter's declared name), the installed identifiers (Identifier of a kind, LawId among them), which the naming
 *   door (core/identity.ts) alone mints, and the content digest SchemaFingerprint.
 * - Allocated identities, fresh per construction: NodeId, ExprId, VarId, OccurrenceId and ScopeId. Their spelling is
 *   allocation order and carries no meaning; fingerprints rename them canonically (fingerprint.ts), so semantic
 *   identity never depends on allocation order.
 */
declare const fieldIdBrand: unique symbol
declare const occurrenceIdBrand: unique symbol
declare const varIdBrand: unique symbol
declare const scopeIdBrand: unique symbol
declare const paramIdBrand: unique symbol
declare const nodeIdBrand: unique symbol
declare const exprIdBrand: unique symbol
declare const schemaFingerprintBrand: unique symbol
declare const storedRelationNameBrand: unique symbol
declare const entryNameBrand: unique symbol
declare const loginNameBrand: unique symbol
declare const roleNameBrand: unique symbol
declare const programNameBrand: unique symbol

export type FieldId = string & { readonly [fieldIdBrand]: true }
export type OccurrenceId = string & { readonly [occurrenceIdBrand]: true }
export type VarId = string & { readonly [varIdBrand]: true }
export type ScopeId = string & { readonly [scopeIdBrand]: true }
export type ParamId = string & { readonly [paramIdBrand]: true }
export type NodeId = string & { readonly [nodeIdBrand]: true }
export type ExprId = string & { readonly [exprIdBrand]: true }
/**
 * The kinds of identity the naming door mints an identifier for (core/identity.ts), one per kind of catalog object
 * grizzle installs, declared or derived.
 */
export type IdentityKind =
	| "schema"
	| "table"
	| "view"
	| "column"
	| "decodedColumn"
	| "lawColumn"
	| "domain"
	| "textDomain"
	| "paramDomain"
	| "rosterDomain"
	| "rosterConstant"
	| "rosterLive"
	| "bitsDomain"
	| "digestDomain"
	| "variantRow"
	| "variantDomain"
	| "variantAttribute"
	| "closedConstant"
	| "libraryFunction"
	| "rowFunction"
	| "head"
	| "headKey"
	| "stamp"
	| "unitHead"
	| "unitHeadKey"
	| "unitStamp"
	| "headInstant"
	| "headStamper"
	| "clockGuard"
	| "clockMoveGuard"
	| "clockTrigger"
	| "clockMoveTrigger"
	| "primaryKey"
	| "key"
	| "check"
	| "generatedCheck"
	| "rangeCheck"
	| "normCheck"
	| "dateCheck"
	| "integerCheck"
	| "exactCheck"
	| "boundCheck"
	| "subsetCheck"
	| "domainCheck"
	| "foreignKey"
	| "accessIndex"
	| "hashRow"
	| "derivedKey"
	| "law"
	| "patternLaw"
	| "variantLaw"
	| "generatedLaw"
	| "login"
	| "role"
	| "roleSchema"
	| "roleView"
	| "roleViewInstance"
	| "wholeSchema"
	| "wholeView"
	| "filter"
	| "keyProbe"
	| "uniqueProbe"
	| "policy"
	| "ledger"
	| "ledgerKey"
	| "ledgerCheck"
	| "ledgerFiles"
	| "ledgerFilesKey"
	| "ledgerFilesCheck"
	| "ledgerFilesFolder"
	| "ledgerHead"
	| "ledgerHeadKey"
	| "sessions"
	| "sessionsKey"
	| "sessionsColumn"
	| "ledgerHeadCheck"
	| "ledgerHeadFolder"
	| "ledgerFileName"
	| "proofs"
	| "proofsKey"
	| "immutableGuard"
	| "immutableTrigger"
	| "immutableTruncateTrigger"
	| "sealLaw"
	| "sealGuard"
	| "sealTrigger"
	| "founding"
	| "foundingKey"
	| "founder"
	| "lawTrigger"
	| "lawFunction"
	| "ruleCapture"
	| "heldCapture"
	| "captureTrigger"
	| "rowProbe"
	| "rowProbeBlock"
	| "rowProbeTrigger"
	| "ruleJudge"
	| "dataStepRecheck"
	| "ruleJudgePart"
	| "ruleNetting"
	| "ruleNettedRow"
	| "ruleJudgeBlock"
	| "storedUpkeep"
	| "ruleDelta"
	| "ruleDeltaSelection"
	| "ruleLog"
	| "ruleLogSlot"
	| "ruleRows"
	| "ruleRowsCleared"
	| "refusal"
	| "borrow"
	| "snapshotGuard"
	| "sessionSeal"
	| "claimsEntry"
	| "claimsReader"
	| "aside"
	| "roleAside"
	| "swap"
	| "liveSource"
	| "liveSecret"
	| "declaredFunction"
	| "rowType"
	| "functionOwner"

declare const identifierBrand: unique symbol
/**
 * An installed PostgreSQL identifier of an identity of kind K: minted by the naming door alone (core/identity.ts
 * identifierOf), or admitted at a decode boundary. An identifier of one kind stands where a union of kinds is expected.
 */
export type Identifier<K extends IdentityKind> = string & { readonly [identifierBrand]: K }

/** The kinds of law identity: a theory law's, a text pattern's, a variant's or a sealed unit's, each of which a law
 * function, a refusal, a domain's CHECK or a seal guard raises. */
type RaisedLawKind = "law" | "patternLaw" | "variantLaw" | "sealLaw"
/**
 * A law's identifier, the snapshot's, its constraints' and its law function's: a theory law's, a text pattern's, a
 * variant's or a sealed unit's, which a law function, a write statement's refusal, a domain's CHECK or a seal guard
 * raises. An outcome names the law by its description instead
 * (types/changeset Law).
 */
export type LawId = Identifier<RaisedLawKind>
/**
 * A generated field's law's identifier: its column's NOT NULL refuses the law, and no constraint, function or
 * fingerprinted part of a snapshot names it. An outcome names it beside the law's description (types/changeset
 * RefusedLaw), as it names a LawId.
 */
export type GeneratedLawId = Identifier<"generatedLaw">
/**
 * The table of a stored relation, the domain of a roster, the table of a stored derived relation, a relation's
 * whole view, which every role holding it whole reads it through, or a role's query entry's view.
 */
export type RelationIdent = Identifier<
	"table" | "rosterDomain" | "view" | "wholeView" | "roleView" | "roleViewInstance"
>
/** The column of a field, a derived view's head name, or a law column. */
export type ColumnIdent = Identifier<"column" | "lawColumn">
/**
 * What a violation reports as its constraint: a table constraint, a derived relation's unique index, a domain
 * constraint, a rule over a query's trigger, a sealed unit's member's seal trigger, or the law identity a write
 * statement's refusal raises (LawId).
 */
export type ConstraintName = Identifier<
	| "primaryKey"
	| "key"
	| "check"
	| "generatedCheck"
	| "rangeCheck"
	| "normCheck"
	| "dateCheck"
	| "integerCheck"
	| "exactCheck"
	| "boundCheck"
	| "subsetCheck"
	| "domainCheck"
	| "foreignKey"
	| "derivedKey"
	| "lawTrigger"
	| "sealTrigger"
	| RaisedLawKind
>
/** A non-unique access index the index engine creates. */
export type IndexName = Identifier<"accessIndex">
/**
 * A declared domain, a structural text domain, a parameter's pattern domain, a roster's domain, a set's domain over a
 * roster, the installation's digest domain, or a variant's domain over its composite.
 */
export type DomainName = Identifier<
	| "domain"
	| "textDomain"
	| "paramDomain"
	| "rosterDomain"
	| "bitsDomain"
	| "digestDomain"
	| "variantDomain"
>
export type SchemaFingerprint = string & { readonly [schemaFingerprintBrand]: true }

/**
 * An ordinary relation's declared name, the only kind of relation a ChangeSet writes: what its table, its key laws and a
 * write's statements name it by. Minted only where the checked schema resolves the relation (analysis/schema.ts), so
 * a query entry's name never stands where a stored relation's is required.
 */
export type StoredRelationName = string & { readonly [storedRelationNameBrand]: true }
/**
 * A role's query entry's declared name: what a program writes its facts through, and what a refusal states them in.
 * Minted only where the entry is admitted writable (schema/entry.ts writableEntry), so it never stands where a stored
 * relation's name is required.
 */
export type EntryName = string & { readonly [entryNameBrand]: true }
/**
 * A relation a role writes through, by the name its facts are stated in: a whole entry's, its stored relation's own,
 * or a query entry's.
 */
export type RoleRelationName = StoredRelationName | EntryName

/**
 * A login's name, as login(...) admits it and its Description holds it (ir/desc.ts LoginDesc): distinct from a role's
 * and a program's, so a record or a map keyed by a (login, role) or a (login, program) pair cannot transpose them.
 */
export type LoginName = string & { readonly [loginNameBrand]: true }
/** A role's name, as role(...) admits it and its Description holds it (ir/desc.ts RoleDesc). */
export type RoleName = string & { readonly [roleNameBrand]: true }
/** A workload program's name, as workload(...) admits it (program/workload/value.ts WorkloadProgram). */
export type ProgramName = string & { readonly [programNameBrand]: true }

/** Unchecked brand constructors: the caller asserts the spelling is already an identifier of that kind. */
export const OccurrenceId = nominal<string, OccurrenceId>()
export const VarId = nominal<string, VarId>()
export const ScopeId = nominal<string, ScopeId>()
export const ParamId = nominal<string, ParamId>()
export const NodeId = nominal<string, NodeId>()
export const ExprId = nominal<string, ExprId>()
export const SchemaFingerprint = nominal<string, SchemaFingerprint>()
/** The claims behind the name mints, unchecked: the name is the admitted name of a login, a role or a program. */
const loginClaim: (name: string) => asserts name is LoginName = () => undefined
const roleClaim: (name: string) => asserts name is RoleName = () => undefined
const programClaim: (name: string) => asserts name is ProgramName = () => undefined

/**
 * The mints of the name brands, where login(...), role(...) and workload(...) admit a name (and where ownership declares
 * it, a DeclaredName as well): each keeps the brands its name already carries, so an owned login's name is its declared
 * name and its LoginName at once.
 */
export const LoginName = <S extends string>(name: S): S & LoginName => {
	loginClaim(name)
	return name
}
export const RoleName = <S extends string>(name: S): S & RoleName => {
	roleClaim(name)
	return name
}
export const ProgramName = <S extends string>(name: S): S & ProgramName => {
	programClaim(name)
	return name
}
export const StoredRelationName = nominal<string, StoredRelationName>()
export const EntryName = nominal<string, EntryName>()

/**
 * A FieldId is the injective pair (relation, field): '%' and '.' are percent-escaped in each component, so the one
 * unescaped '.' separates them and distinct pairs never share a spelling: a stable canonical field ID from the
 * relation identity and the logical field identity.
 */
const escapeComponent = (component: string): string =>
	component.replaceAll("%", "%25").replaceAll(".", "%2E")

/** A FieldId from its spelling, as a decoder admits one. */
const spelledFieldId = nominal<string, FieldId>()
export const FieldId = (relation: string, field: string): FieldId =>
	spelledFieldId(`${escapeComponent(relation)}.${escapeComponent(field)}`)

/**
 * The allocated kinds and the prefix of their spelling. A prefix is not a classifier: user text can spell "n1" too,
 * so fingerprinting classifies allocated identifiers by position, never by pattern (fingerprint.ts).
 */
export const allocatedKinds = {
	node: "n",
	expr: "e",
	var: "v",
	occurrence: "o",
	scope: "s"
} as const
type AllocatedKind = keyof typeof allocatedKinds

export interface IdSupply {
	readonly node: () => NodeId
	readonly expr: () => ExprId
	readonly var: () => VarId
	readonly occurrence: () => OccurrenceId
	readonly scope: () => ScopeId
	/** How many identifiers of each kind have been handed out. */
	readonly issued: () => Readonly<Record<AllocatedKind, number>>
}

/**
 * A fresh supply per construction. Each kind counts from 1 independently; the supply is local mutable state owned
 * by one builder or pass run, never shared through module scope.
 */
export const makeIdSupply = (): IdSupply => {
	const counts: Record<AllocatedKind, number> = {
		node: 0,
		expr: 0,
		var: 0,
		occurrence: 0,
		scope: 0
	}
	const next = (kind: AllocatedKind): string => {
		counts[kind] += 1
		return `${allocatedKinds[kind]}${counts[kind]}`
	}
	return {
		node: () => NodeId(next("node")),
		expr: () => ExprId(next("expr")),
		var: () => VarId(next("var")),
		occurrence: () => OccurrenceId(next("occurrence")),
		scope: () => ScopeId(next("scope")),
		issued: () => ({ ...counts })
	}
}
