import { stronglyConnected } from "@bjornpagen/grizzle-text/base/graph"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import type { PatternSource } from "@bjornpagen/grizzle-text/regex/parse"
import type { LawHolding, TriggerLaw } from "#compiler/analysis/isolation/facts.ts"
import { type TheoryIndex, theoryIndex } from "#compiler/analysis/physical/evidence.ts"
import {
	type CheckedSchema,
	checkedReality,
	type RealityReading,
	type RealityWorld
} from "#compiler/analysis/schema.ts"
import { ViolationBuilder } from "#compiler/analysis/theory/build.ts"
import { lawDescription } from "#compiler/analysis/theory/description.ts"
import type { ResolvedConjunct, ResolvedTerm, TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import {
	coversOf,
	type ProbeSide,
	type Proofs,
	type Proved,
	lawProofs,
	type QueryRule,
	type Touches,
	touchedOn,
	touches,
	witnesses
} from "#compiler/analysis/theory/query.ts"
import { ownSpelling, type Spelling } from "#compiler/analysis/theory/spelling.ts"
import {
	buildTheory,
	type EvidencedTheory,
	type PrimaryKeyLaw,
	type Theory,
	theoryEvidence,
	typingEnv
} from "#compiler/analysis/theory/theory.ts"
import type { StoredUpkeep } from "#compiler/analysis/theory/unit.ts"
import { catchRefusal, KeyLedger, refuseWith, unwrap } from "#compiler/core/canonical.ts"
import { CompileError, type KeyRefusal, malformedDescription } from "#compiler/core/errors.ts"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import {
	type DeclaredName,
	identifierOf,
	type Identity,
	identity,
	type KeyColumnName,
	type KeySide,
	type LawColumnStatement,
	type RulePart
} from "#compiler/core/identity.ts"
import type {
	ColumnIdent,
	ConstraintName,
	DomainName,
	IdentityKind,
	LawId,
	RelationIdent
} from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { blockSize, itemIdBytes, pageHeaderBytes } from "#compiler/core/page.ts"
import type { CellSide } from "#compiler/ir/cells.ts"
import { type CopyHops, copyHopsOf } from "#compiler/ir/copies.ts"
import { mergeDags } from "#compiler/ir/dag.ts"
import { type ExprDesc, mapExprChildren } from "#compiler/ir/desc.ts"
import type { ExistenceConstraint } from "#compiler/ir/evidence.ts"
import {
	type ExprSpec,
	identityValueOf,
	predicateTable,
	type ScalarExpr,
	storedColumn,
	type TypedLiteral
} from "#compiler/ir/expr.ts"
import type { Family } from "#compiler/ir/family.ts"
import {
	type NativePair,
	isPrimaryKey,
	columnKey,
	lawColumnGuard,
	declaredKeyOf,
	type DomainCheck,
	type DomainNative,
	familyKey,
	fieldColumn,
	type GeneratedColumnValue,
	generatedColumnValue,
	type FieldColumn,
	generationOf,
	type KeyShape,
	isRangeField,
	keyTuple,
	type LawColumnRef,
	type LawColumnValue,
	type LawField,
	type LawRelation,
	mapLawColumnValue,
	type NativeColumn,
	type TableNative,
	type NativeOf,
	type RangeKeySpec,
	rangeKeySet,
	reverseColumns,
	type RelationInfo,
	type RowGuard,
	scalarKeySet,
	type TheoryRelation,
	type TheoryTable,
	type KeyTuple,
	sameNativeColumn,
	type StoredDerivedRelation
} from "#compiler/ir/law.ts"
import type { ConstraintLaws, ConstraintEntry, TableConstraintKind } from "#compiler/ir/products.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { type DomainInfo, regexRefOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { existenceConstraints } from "#compiler/laws/model/catalog.ts"
import { type GenerationBasis, generationBases } from "#compiler/laws/model/generation.ts"
import { keyOf } from "#compiler/laws/model/names.ts"
import {
	breaksKey,
	type CheckPredicate,
	heldField,
	type LawColumnPlan,
	type LawPlan,
	type NativePlan,
	type PlannedRule,
	type PlannedColumn,
	type PlannedRangeKey,
	type PrimaryKeyPlan,
	primaryKeyPlan,
	Recognizer,
	type ReferenceChoice,
	referenceChoice,
	reverseIndexOf,
	type ReverseIndexPlan,
	type RuleDischarge,
	type RuleHolder,
	type TargetKey,
	termGuards,
	uniqueOrder
} from "#compiler/laws/model/plan.ts"
import { rowColumn, wideRow } from "#compiler/laws/model/rows.ts"
import { type RelationLaws, relationLaws } from "#compiler/laws/model/uniques.ts"
import {
	lowerPredicate,
	lowerTerm,
	lowerTypedPredicate,
	typePredicateUnder
} from "#compiler/scalar/compute/lower.ts"
import { type ClosedRelations, type LeafDesc, noParams } from "#compiler/scalar/compute/typing.ts"
import { guardedTerm } from "#compiler/scalar/natural.ts"
import type { MatcherTable } from "#compiler/scalar/regex/matcher.ts"
import {
	type CompilePatterns,
	compileMatchers,
	tablePatterns,
	typePatterns
} from "#compiler/scalar/regex/patterns.ts"
import type { Owned, OwnedDeclaredDomain } from "#compiler/schema/own.ts"
import { noServedReach } from "#compiler/schema/reach.ts"
import { alignUp, maxAlign } from "#compiler/schema/representability.ts"
import type { RecordedLaw } from "#compiler/types/changeset/changeset.ts"

/**
 * The largest heap tuple, MaxHeapTupleSize, its header and alignment padding included: a row of a stored relation's
 * table must fit one otherwise empty page beside its line pointer, and a fixed-width column is never moved out of line,
 * so a row whose fixed-width columns, its generated cells and selected terms among them, can pass it cannot be stored.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one heap tuple, its header and alignment padding included: one row of a stored relation's table
 * @derivation htup_details.h's MaxHeapTupleSize, "#define MaxHeapTupleSize (BLCKSZ - MAXALIGN(SizeOfPageHeaderData +
 *   sizeof(ItemIdData)))"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/access/htup_details.h#L755, verified
 *   2026-11-20): a page less its header and the one line pointer that points at the tuple, rounded up to the greatest
 *   alignment, since a heap page has no special space
 * @from {@link blockSize}, {@link maxAlign}, {@link pageHeaderBytes}, {@link itemIdBytes}
 */
export const heapTupleMaxBytes = blockSize - alignUp(pageHeaderBytes + itemIdBytes, maxAlign)

/** The native objects installed as a table constraint: keys, CHECKs and references. */
export type ConstraintNativeKind =
	| "PrimaryKey"
	| "Unique"
	| "WithoutOverlaps"
	| "TableCheck"
	| "ClosedCheck"
	| "ForeignKey"
	| "PeriodForeignKey"

/** A law column as the law model plans it, and the identity it is minted with. */
interface PlannedLawColumn {
	readonly named: Identity<"lawColumn">
	readonly plan: LawColumnPlan
}

/** A table native with the identity its installed name was minted from, its namespace, and its owner: the table
 * identifier. Each namespace holds exactly its kinds of object: a table constraint, a law column, or an object the law
 * model names nothing for. A table constraint
 * carries the description of the law its violation reports. */
export type NamedNative =
	| {
			readonly object: NativeOf<ConstraintNativeKind>
			readonly namespace: "constraint"
			readonly named: Identity<
				"primaryKey" | "key" | "derivedKey" | "check" | "generatedCheck" | "foreignKey"
			>
			readonly owner: RelationIdent
			readonly described: RecordedLaw
			readonly role: ConstraintRole
	  }
	| {
			readonly object: NativeOf<"LawColumn">
			readonly namespace: "column"
			readonly named: Identity<"lawColumn">
			/** What the column is, as the law model planned it, which its identity is minted from (lawColumnIdentity) and a
			 * draft restates under the previous snapshot's names (restate.ts). */
			readonly plan: LawColumnPlan
			readonly owner: RelationIdent
	  }
	| { readonly object: NativeOf<"ReverseIndex">; readonly namespace: "unnamed" }

/**
 * What a constraint native is to its relation's declared keys, decided once where it is named (`#name`): a declared
 * candidate key's own object, its UNIQUE over the key's set or its WITHOUT OVERLAPS, with the key (`candidate`), named
 * by the identity ownership named the key by; or none of them (`other`): a primary key's, which its relation holds
 * (NamedPrimaryKey), a key's over a projected side, a CHECK or a foreign key.
 */
export type ConstraintRole = { readonly kind: "candidate"; readonly key: KeyShape } | OtherRole

/** A constraint native that is no declared candidate key's own object (ConstraintRole). */
interface OtherRole {
	readonly kind: "other"
}

const otherRole: OtherRole = Object.freeze({ kind: "other" })

/** A primary key's native object: a PRIMARY KEY, or a primary key WITHOUT OVERLAPS. */
export type PrimaryNative =
	| NativeOf<"PrimaryKey">
	| (NativeOf<"WithoutOverlaps"> & {
			readonly key: Extract<RangeKeySpec, { readonly kind: "primary" }>
	  })

/** A relation's primary key as installed: its native object, named by the identity ownership named it by, and the
 * description of the law its violation reports. */
export interface NamedPrimaryKey {
	readonly object: PrimaryNative
	readonly namespace: "constraint"
	readonly named: Identity<"primaryKey">
	readonly owner: RelationIdent
	readonly described: RecordedLaw
	readonly role: OtherRole
}

/** An ordinary relation with its primary key as installed. */
export interface KeyedRelation {
	readonly relation: RelationInfo
	readonly primaryKey: NamedPrimaryKey
}

/** A native object as the model's dedup holds it, with every law it discharges and the law that first planned it: an
 * ordinary relation's primary key, seeded before every plan, or any other object. */
type Merged =
	| {
			readonly kind: "primary"
			readonly relation: RelationInfo
			readonly object: PrimaryNative
			readonly laws: [LawId, ...Array<LawId>]
			readonly law: TheoryLaw
	  }
	| {
			readonly kind: "native"
			readonly object: TableNative
			readonly laws: [LawId, ...Array<LawId>]
			readonly law: TheoryLaw
	  }

/**
 * A merged object as a later plan of it, `object`, leaves it: a foreign key immediate where that plan's is, else as it
 * was. Its identity holds no deferral (`nativeIdentity`), so a stated containment the schema-wide rule holds immediate
 * and a lowered rule's part deferred to COMMIT over its columns are one constraint, and an immediate one refuses every
 * state a deferred one over its columns does, earlier, so it holds both laws; its law list is the entry's own.
 */
const replanned = (entry: Merged, object: TableNative): Merged =>
	entry.kind === "native" &&
	entry.object.kind === "ForeignKey" &&
	entry.object.deferrable &&
	object.kind === "ForeignKey" &&
	!object.deferrable
		? { ...entry, object: { ...entry.object, deferrable: false } }
		: entry

/** A primary key's planned object as the model holds it, discharging `lawIds`, each column a field. */
const primaryNative = (
	plan: PrimaryKeyPlan,
	lawIds: NonEmptyReadonlyArray<LawId>
): PrimaryNative => {
	if (plan.kind === "PrimaryKey") {
		return { ...plan, lawIds }
	}
	return { kind: "WithoutOverlaps", relation: plan.relation, key: plan.key, lawIds }
}

/** A primary key named by the identity ownership named it by. */
const namedPrimaryKey = (object: PrimaryNative, described: RecordedLaw): NamedPrimaryKey => ({
	object,
	named: object.kind === "PrimaryKey" ? object.named : object.key.named,
	namespace: "constraint",
	owner: object.relation.ident,
	described,
	role: otherRole
})

/** A law a constraint discharges, with the description its violation reports. */
export interface ConstraintLawOf {
	readonly law: LawId
	readonly described: RecordedLaw
}

/**
 * One column of a stored table a domain types, with the law its field states of it, described: a declared domain's
 * the law of the domain down the field's chain whose domain it is, a text domain's the field's own pattern law. The
 * use carries its law whole, so whoever judges the column names the law without looking one up.
 */
export interface DomainUse {
	readonly table: RelationIdent
	readonly column: ColumnIdent
	readonly law: ConstraintLawOf
}

/**
 * A table's entry of the constraint-to-LawId map: the identifier a violation reports, the table that owns it, its kind
 * (ir/products.ts TableConstraintKind: a CHECK, a key's object, a foreign key, a sealed unit's member's seal trigger or a
 * rule's constraint trigger), and every law it discharges with its description, each once, in code point order of the
 * laws' identities (canonicalLaws), so a refusal naming them names them alike whatever order the schema states them in:
 * a merged family axis lists its former's law and every containment that rides it, and a key's index each law it
 * serves. A rule's trigger is one per table the rule reads, each its law and every containment riding its axis it
 * implies (RuleTrigger `implied`), and no native object: its violation is the rule's query, which no host judges. The
 * law model emits these, and the installation a `seal` entry of each seal trigger, its unit's seal law, which a write of
 * its table raises (physical/ddl/seal.ts sealConstraintLaws).
 */
export interface TableConstraintLaw {
	readonly kind: TableConstraintKind
	readonly name: ConstraintName
	readonly owner: RelationIdent
	readonly laws: NonEmptyReadonlyArray<ConstraintLawOf>
}

/** The kind of table constraint a law model native is installed as (TableConstraintKind). */
const nativeConstraintKind = (
	kind: ConstraintNativeKind
): Exclude<TableConstraintKind, "seal" | "trigger"> => {
	switch (kind) {
		case "TableCheck":
		case "ClosedCheck":
			return "check"
		case "PrimaryKey":
		case "Unique":
		case "WithoutOverlaps":
			return "unique"
		case "ForeignKey":
		case "PeriodForeignKey":
			return "foreignKey"
	}
}

/**
 * A domain's entry of the constraint-to-LawId map: its CHECK's identifier, the domain that owns it, every law a
 * violation of it can report, each once, in code point order of their identities (canonicalLaws), and the stored
 * columns it types, each with that use's law. PostgreSQL's report of a domain violation names no table or column, so
 * a host judging a write's refusal narrows the laws to the uses of the tables the statement wrote, and names every law
 * where it wrote none: a value cast to the domain elsewhere (a parameter, a context field, a carrier) can break any of
 * them. A text domain's laws are its uses' (one pattern law per stored field it types, and a text domain no stored
 * field types lists no entry), a variant domain's likewise; a declared domain's are the laws of every declared domain
 * of its definition, since domains of one definition share one installed domain, and its uses, possibly none (a
 * context field's or a parameter's domain), each name the law of the domain its column's chain names it by, one of
 * them. The installation, which names each domain by its definition, emits these.
 */
export interface DomainConstraintLaw {
	readonly kind: "domainConstraint"
	readonly name: ConstraintName
	readonly owner: DomainName
	readonly laws: NonEmptyReadonlyArray<ConstraintLawOf>
	readonly uses: ReadonlyArray<DomainUse>
}

/** One entry of the constraint-to-LawId map: a table's constraint or trigger, or a domain's CHECK. */
export type ConstraintLaw = TableConstraintLaw | DomainConstraintLaw

/**
 * A set of laws as a constraint's entry and the constraint map hold it: each once, in code point order of its
 * identities, one order whatever order the schema states the laws in.
 */
export const canonicalLaws = <L>(
	laws: NonEmptyReadonlyArray<L>,
	idOf: (law: L) => LawId
): NonEmptyReadonlyArray<L> => {
	const sorted = sortNonEmpty(laws, (a, b) => compareStrings(idOf(a), idOf(b)))
	const [first] = sorted
	return [
		first,
		...sorted.slice(1).filter((law, i) => idOf(law) !== idOf(defined(sorted[i], "the law before")))
	]
}

/** Every law a violation of `c` can break, by identity. */
const lawIdsOf = (c: ConstraintLaw): NonEmptyReadonlyArray<LawId> =>
	mapNonEmpty(c.laws, (l) => l.law)

/** One kind of owner's constraint names to their entries, each frozen as the map holds it. */
const frozenOwners = <E>(
	byOwner: ReadonlyMap<string, ReadonlyMap<string, E>>
): Readonly<Record<string, Readonly<Record<string, E>>>> =>
	Object.freeze(
		Object.fromEntries(
			[...byOwner].map(([owner, named]) => [owner, Object.freeze(Object.fromEntries(named))])
		)
	)

/** The laws of one owner's entries of one name, each once, in code point order (canonicalLaws), frozen. */
const canonicalIds = (laws: NonEmptyReadonlyArray<LawId>): NonEmptyReadonlyArray<LawId> =>
	Object.freeze(canonicalLaws(laws, (law) => law))

/**
 * The constraint map of a list of entries, by owner and name, each to every law a violation of it can break: the laws
 * of every entry of that owner and name, each once, in code point order (canonicalLaws), a table's with its kind. A
 * constraint name is scoped to its table or domain, so the entries of one owner and name are one constraint's, of one
 * kind.
 */
export const constraintLawMap = (entries: ReadonlyArray<ConstraintLaw>): ConstraintLaws => {
	const tables = new Map<string, Map<string, ConstraintEntry>>()
	const domains = new Map<string, Map<string, NonEmptyReadonlyArray<LawId>>>()
	for (const c of entries) {
		if (c.kind === "domainConstraint") {
			const named = domains.getOrInsertComputed(c.owner, () => new Map())
			named.set(c.name, canonicalIds(concatNonEmpty(named.get(c.name) ?? [], lawIdsOf(c))))
			continue
		}
		const named = tables.getOrInsertComputed(c.owner, () => new Map())
		const held = named.get(c.name)
		if (held !== undefined && held.kind !== c.kind) {
			defect(`the constraint ${c.name} of ${c.owner}, one constraint of one kind`)
		}
		named.set(
			c.name,
			Object.freeze({
				kind: c.kind,
				laws: canonicalIds(concatNonEmpty(held?.laws ?? [], lawIdsOf(c)))
			})
		)
	}
	return Object.freeze({ tables: frozenOwners(tables), domains: frozenOwners(domains) })
}

/**
 * Where a rule trigger is held (plan.ts RuleHolder), its probes' timing settled by the schema-wide deferral
 * (`#deferral`): by the set judge; or by its probes (physical/ddl/rules.ts addStatementProbes), a key its source names
 * and its target lacks refused at the statement's end where `immediate`, and parked for COMMIT where `deferred`.
 */
export type HeldBy =
	| { readonly kind: "judge" }
	| { readonly kind: "rows" }
	| { readonly kind: "probes"; readonly timing: "immediate" | "deferred" }

/**
 * A law judged at every COMMIT, held as `holder` says (plan.ts RuleHolder): by the set judge and the captures that feed
 * it (physical/ddl/rules.ts addRules), or by its own deferred row trigger on each table it reads (addRowProbes); a rule
 * over a query (analysis/theory/query.ts), or a containment the law model discharges to probes (plan.ts
 * ContainmentDischarge), with the rule it is judged as; its triggers' one name, minted from its law, which PostgreSQL
 * scopes to each table, the constraint its refusal names; and each ordinary relation it reads, what that relation's
 * writes can break of it and the function its row trigger there runs. A closed relation it reads changes with no
 * write, so it carries none.
 */
export interface RuleTrigger {
	readonly law: TheoryLaw
	/** The laws it discharges beside its own law's part (plan.ts ImpliedBy `rule`): containments riding its axis, every
	 * pair of which it states, so a state breaking one is refused under it. */
	readonly implied: ReadonlyArray<LawId>
	/** Its law as the borrow rules read it (`triggerLawsOver`): its witnesses and what holds its occurrences, made once. */
	readonly trigger: TriggerLaw
	readonly rule: QueryRule
	readonly holder: HeldBy
	/** The part of its law it judges (plan.ts PlannedRule `part`), which `named` is minted from with the law. */
	readonly part: RulePart
	readonly named: Identity<"lawTrigger">
	readonly tables: NonEmptyReadonlyArray<RuleTable>
	/** Each relation it reads whose occurrences a sibling covers (analysis/theory/query.ts coversOf), by name. */
	readonly covered: ReadonlyArray<CoveredRelation>
}

/** A rule of a law as a TupleMap key (RuleTrigger): its law and the part of it the rule judges. */
type RuleKey = readonly [LawId, RulePart["kind"], string]

const ruleKey = (law: LawId, part: RulePart): RuleKey => [
	law,
	part.kind,
	part.kind === "law" ? "" : part.axis
]

/**
 * A relation a rule over a query reads that its probes of the rows a write adds read no row of at some occurrence, a
 * sibling's rows pinning it (analysis/theory/query.ts Cover), or a sibling arm regaining what a negation of it withdraws
 * (Regained): the relation, each proof, and the sides of its writes a
 * block of the rule still reads (`sides`, ProbedSides, none where the judge holds no block of it), what generate records
 * beside the installation of why a law holds no block of a relation's added rows (deploy/snapshot/build.ts reportOf).
 */
export interface CoveredRelation {
	readonly relation: string
	readonly covers: NonEmptyReadonlyArray<Proved>
	readonly sides: ProbedSides
}

/** Which sides of a relation's writes (ProbeSide) a block of a rule reads: a subset of the two, one of its four. */
export type ProbedSides = "none" | ProbeSide | "both"

/** The sides a block reads (ProbedSides), by whether it reads the added side, then by whether it reads the removed. */
const probedSides = {
	true: { true: "both", false: "added" },
	false: { true: "removed", false: "none" }
} as const satisfies {
	readonly [Added in `${boolean}`]: { readonly [Removed in `${boolean}`]: ProbedSides }
}

/** One table a rule over a query reads, with what its writes can break of the rule and its trigger's function. */
export interface RuleTable {
	readonly relation: TheoryTable
	readonly touches: Touches
	readonly function: Identity<"lawFunction">
}

export interface LawModel {
	/** The owned schema the model specializes: every installed identifier a law reads (a table, a column, a roster's
	 * domain, a declared key or check) is the one ownership registered there. */
	readonly owned: Owned
	/** The theory with its DAG extended, and the evidence the laws it plans give, each containment's
	 * validity context the one its plans prove. */
	readonly theory: EvidencedTheory
	/** Every native object the model holds of the laws it plans (`compileLaws`), once each, in law order. */
	readonly natives: ReadonlyArray<NamedNative>
	/**
	 * Every family of the schema, a tree's included, with its axes and folds resolved (analysis/theory Theory.families):
	 * what the write planner draws and fills, the column order places, and the shell's apply reads. Each drawn law column
	 * it names (its ‹s›, a counted index, a hidden accumulator) is a LawColumn native of `natives` under
	 * the same identifier.
	 */
	readonly families: ReadonlyArray<Family>
	/** What a change of each owner carries into its families' members' copies (ir/copies.ts CopyHops), decided once from
	 * the theory's fill order: the statement that changes the owner writes them, under the role's grant of them. */
	readonly copies: CopyHops
	/** Each table constraint's and rule trigger's identifier with every law it discharges. */
	readonly constraints: ReadonlyArray<TableConstraintLaw>
	/** Every identity the law model mints beyond ownership's: its laws', its natives' and its law columns'. */
	readonly identities: ReadonlyArray<Identity<IdentityKind>>
	/** The laws held at every statement (`immediateOf`): each one the installation refuses a state breaking at the
	 * statement that breaks it, by its keys, CHECKs, domains and immediate foreign keys, no deferrable foreign key or rule
	 * trigger holding it until the COMMIT. A containment among them gives immediate evidence (theoryEvidence). */
	readonly immediate: ReadonlySet<LawId>
	/** The cycles of the foreign key graph its deferral reads (FkCycles), names only: what generate records for a login's
	 * compile to read. */
	readonly fkCycles: FkCycles
	/** The reference choice its recognizer read (plan.ts ReferenceChoice): what generate records for a login's compile,
	 * which chooses none of its own. */
	readonly references: ReferenceChoice
	/** Each containment's existence evidence a query may rely on, its law and the context its discharge holds it in
	 * (catalog.ts existenceConstraints): what every evidence catalog over the model reads. */
	readonly existence: ReadonlyArray<ExistenceConstraint>
	/** The theory's keys by relation and its closed relations by name, indexed once (analysis/physical/evidence.ts
	 * TheoryIndex): what every evidence catalog over the model resolves a key and a closed relation by. */
	readonly catalog: TheoryIndex
	/**
	 * The laws that read closed relations only, in law order, discharged once by the migration that installs them: each
	 * runs as its theory law's violation query (NormalizedLaw.violation), which reads the closed relations' rows and no
	 * installed constant, and installs nothing.
	 */
	readonly migrationLaws: ReadonlyArray<LawId>
	/**
	 * The containments of a lone closed-id field into its own roster's unselected id, in law order, discharged by the
	 * roster's domain, which types the field (plan.ts rosterPlan): the domain is installed per roster whatever laws
	 * there are, so each installs nothing.
	 */
	readonly rosterLaws: ReadonlyArray<LawId>
	/**
	 * Each declared domain's native, by its declared name, in law order: one for each domain law (analysis/theory/laws.ts
	 * `domain`), on no table, which the installation installs a domain for by its definition (physical/ddl/domains.ts
	 * addDomains).
	 */
	readonly domains: ReadonlyMap<DeclaredName, DomainNative>
	/** The rules over queries, in law order, with the triggers that discharge them at every COMMIT. */
	readonly rules: ReadonlyArray<RuleTrigger>
	/** Each ordinary relation by name, with its primary key and the unique objects its natives install (uniques.ts
	 * relationLaws): one per primary key the model seeds, so one per ordinary relation, in the theory's order of primary
	 * keys, level by level and by relation name within one. */
	readonly relations: ReadonlyMap<string, RelationLaws>
	/**
	 * Each ordinary relation's table's generation, by name, whoever updates it (generation.ts GenerationBasis): its
	 * stored generated columns with what each reads, and the columns an UPDATE may assign at all, read once here, which
	 * each compilation's UPDATEs project through their updater (generation.ts generations).
	 */
	readonly generations: ReadonlyMap<string, GenerationBasis>
	/** The checker's reading of the owned schema, whose relation handles the theory's laws read. */
	readonly checked: CheckedSchema<RealityWorld>
	/**
	 * Every admitted pattern the host evaluates against over the model (lawPatterns), each parse read from its checked
	 * schema's table, where the model compiles: what a write's host fill and its refusal's witness read per row, parsing
	 * none.
	 */
	readonly patterns: MatcherTable
	/**
	 * Every key and index the compile met whose entry no index holds, in the order it met them: ownership's declared keys
	 * (Owned `unrepresentable`), then each index the model plans that it judged so (plan.ts `judge`), each planned all
	 * the same. A reader that ends the compile here refuses them, all at once (core/canonical.ts settled); an
	 * installation carries them on (physical/install/plan.ts installBasis).
	 */
	readonly unrepresentable: ReadonlyArray<KeyRefusal>
}

/**
 * The relations a transaction that writes `written` changes by its COMMIT: they, and each stored derived relation the
 * rule judge's phase A keeps from them in the same COMMIT, whose upkeep, one of `upkeeps` (Theory `upkeeps`), reads one
 * of them, a stored relation over a stored one in turn (physical/ddl/rules.ts, each upkeep a stratum after those it
 * reads). A write of a holder meets the native objects of the stored relations kept from it, their UNIQUE and their
 * CHECK, as surely as its own table's, and breaks a rule over them as surely as one over its own rows: what a role's
 * writes can raise (program/schema.ts raisableOf) and which rules a model's judge holds at every COMMIT (Specializer
 * `changed`) are read over these.
 */
export const changedBy = (
	upkeeps: ReadonlyArray<StoredUpkeep>,
	written: ReadonlySet<string>
): ReadonlySet<string> => {
	const changed = new Set(written)
	for (let grew = true; grew;) {
		grew = false
		for (const upkeep of upkeeps) {
			if (!changed.has(upkeep.relation) && upkeep.reads.some((r) => changed.has(r.relation))) {
				changed.add(upkeep.relation)
				grew = true
			}
		}
	}
	return changed
}

/**
 * The laws of `model`'s theory nothing of the model discharges, in law order: no native object refuses a state
 * breaking it, at the statement or at the COMMIT (`enforcedOf`: a law column or a reverse index listing it refuses
 * nothing on its own), no roster's domain or declared domain types it, no rule trigger judges it and no migration
 * checks it. An installation's model, over every
 * write any program may make, has none: a law nothing holds accepts every state that breaks it (program/install.ts
 * installationOver).
 */
export const undischargedLaws = (model: LawModel): ReadonlyArray<LawId> => {
	const enforced = enforcedOf(model.natives, model.rules, typedLaws(model))
	const migrated = new Set(model.migrationLaws)
	return [...model.theory.primaryKeys.map((pk) => pk.law), ...model.theory.laws].flatMap((law) => {
		const at = enforced.get(law.id)
		return migrated.has(law.id) || (at !== undefined && at !== "support") ? [] : [law.id]
	})
}

/** The laws an installed type holds at every statement, by typing the columns that hold their values: each
 * containment a roster's domain discharges, and each declared domain's. */
const typedLaws = (model: Pick<LawModel, "rosterLaws" | "domains">): ReadonlyArray<LawId> => [
	...model.rosterLaws,
	...[...model.domains.values()].map((d) => d.law)
]

/**
 * The admitted patterns the host's evaluation of a write reads over the model: the field types and generated
 * expressions of every ordinary stored relation, which are the relations a write's rows are of, every family
 * fold's selections, and every constraint native's predicates the witness judges (runtime/write/fill.ts hostEvaluator,
 * runtime/write/witness.ts), each parse read from `compile`, the checked schema's table, which parsed every pattern its
 * fields and closed relations hold.
 */
const lawPatterns = (
	stored: ReadonlyArray<TheoryRelation>,
	families: ReadonlyArray<Family>,
	natives: ReadonlyArray<NamedNative>,
	compile: CompilePatterns
): MatcherTable => {
	const exprPatterns = (e: ScalarExpr): ReadonlyArray<PatternSource> =>
		tablePatterns(predicateTable(e))
	const nativePatterns = (n: NamedNative): ReadonlyArray<PatternSource> => {
		switch (n.object.kind) {
			case "TableCheck":
				return exprPatterns(n.object.predicate)
			case "ClosedCheck":
				return n.object.guard.flatMap((g) => exprPatterns(g.predicate))
			case "PrimaryKey":
			case "Unique":
			case "WithoutOverlaps":
			case "ForeignKey":
			case "PeriodForeignKey":
			case "LawColumn":
			case "ReverseIndex":
				return []
		}
	}
	return compileMatchers(
		[
			...stored.flatMap((r) =>
				r.fields.flatMap((f) => {
					const generation = generationOf(f)
					return [
						...typePatterns(f.type),
						...(generation === undefined ? [] : exprPatterns(generation))
					]
				})
			),
			...families.flatMap((f) => f.folds.flatMap((fold) => fold.where.flatMap(exprPatterns))),
			...natives.flatMap(nativePatterns)
		],
		compile
	)
}

/** A native object's identity (`nativeIdentity`) as a TupleMap key: a key's KeyColumnSet tuple, or any other object's
 * one key of its parts, which no KeyColumnSet tuple of two elements or more equals. */
type NativeIdentity = readonly [string, ...Array<string>]

/**
 * A native object's identity as the model's merge reads it, every law it discharges left out, so two plans of one
 * object are one object. A key, a primary key, a UNIQUE or a range key, is its KeyColumnSet (ir/law.ts keyTuple), what
 * it holds apart, whatever order a plan lists its columns in: the merge holds one key per KeyColumnSet, a primary key
 * and a UNIQUE over one set among them, and each later plan of it adds its law. Any other object is the key of its
 * parts (`keyOf`): its kind and what of it the database states, each handle by its name, each column by its name (a
 * field's, or a law column's identifier), an identity by its canonical text, a lowered predicate by its expression's
 * label, which names exactly one expression, a closed side by its number among the sides the recognizer built, one per
 * content (`sideOrdinal`, plan.ts closedSidesOf). A foreign key is its columns and its target's, never its deferral:
 * its name is read off its sides alone (`#name`), so two plans of it are one constraint, which the merge holds
 * immediate where any plan of it is (`replanned`).
 */
const nativeIdentity = (
	object: TableNative,
	sideOrdinal: (side: CellSide<TypedLiteral>) => number
): NativeIdentity => {
	switch (object.kind) {
		case "PrimaryKey":
			return keyTuple(
				scalarKeySet(
					object.relation.name,
					mapNonEmpty(object.columns, (field) => fieldColumn(field))
				)
			)
		case "Unique":
			return keyTuple(scalarKeySet(object.relation.name, object.columns))
		case "WithoutOverlaps":
			return keyTuple(rangeKeySet(object.relation.name, object.key.scalars, object.key.range))
		case "ReverseIndex":
		case "LawColumn":
		case "PeriodForeignKey":
		case "TableCheck":
		case "ClosedCheck":
		case "ForeignKey":
			return [partsKey(object, sideOrdinal)]
	}
}

/** A native object's identity as one key of its parts (see `nativeIdentity`): every object but a key. */
const partsKey = (
	object: Exclude<TableNative, { readonly kind: "PrimaryKey" | "Unique" | "WithoutOverlaps" }>,
	sideOrdinal: (side: CellSide<TypedLiteral>) => number
): string => {
	switch (object.kind) {
		case "ReverseIndex":
			return keyOf(
				object.kind,
				object.relation.name,
				object.method,
				columnNames(reverseColumns(object))
			)
		case "LawColumn":
			return keyOf(object.kind, object.relation.name, object.column)
		case "PeriodForeignKey":
			return keyOf(
				object.kind,
				object.relation.name,
				columnNames(object.pairs.map((p) => p.source)),
				columnNames([object.range.source]),
				object.target.name,
				columnNames(object.pairs.map((p) => p.target)),
				columnNames([object.range.target])
			)
		case "TableCheck":
			return object.check.kind === "declared"
				? keyOf(
						object.kind,
						object.relation.name,
						object.check.kind,
						object.check.name,
						object.check.named.canonical,
						object.predicate.id
					)
				: keyOf(object.kind, object.relation.name, object.check.kind, object.predicate.id)
		case "ClosedCheck":
			return keyOf(
				object.kind,
				object.relation.name,
				object.target.name,
				String(sideOrdinal(object.side)),
				[...object.keyPairs, ...object.payloadPairs].map((p) =>
					keyOf(columnNames([p.source]), p.target.name)
				),
				object.guard.map((g) => g.predicate.id)
			)
		case "ForeignKey":
			return keyOf(
				object.kind,
				object.relation.name,
				columnNames(object.pairs.map((p) => p.source)),
				object.target.name,
				columnNames(object.pairs.map((p) => p.target))
			)
	}
}

/** The names of a native's columns: a field's name, a law column's identifier. */
const columnNames = (columns: ReadonlyArray<NativeColumn>): ReadonlyArray<string> =>
	columns.map(columnKey)

/** A declared domain CHECK (`DomainCheck`): its base's refined text pattern, when the base is no domain, and
 * its predicate. */
export const domainCheck = (info: DomainInfo): DomainCheck => {
	const regex = info.base.domain === undefined ? regexRefOf(info.base) : undefined
	const predicate = info.predicate
	if (regex === undefined) {
		return predicate === undefined ? { kind: "unchecked" } : { kind: "predicate", predicate }
	}
	return predicate === undefined ? { kind: "pattern", regex } : { kind: "both", regex, predicate }
}

/**
 * The cycles of the foreign keys that order a write's statements (`#deferral`): each strongly connected component of
 * more than one relation, its relations' names in code point order, the components in the order of their first names.
 * A foreign key lies on a cycle exactly when it references its own relation or its two ends are in one of them
 * (`onCycleOf`). Names only: what generate records in the snapshot for a login's compile.
 */
export type FkCycles = ReadonlyArray<NonEmptyReadonlyArray<string>>

/** The cycles of the foreign key graph of `edges` (FkCycles): its strongly connected components (core/graph.ts
 * stronglyConnected) of more than one relation. */
const fkCyclesOf = (edges: ReadonlyArray<readonly [string, string]>): FkCycles => {
	const next = new Map<string, Array<string>>()
	for (const [a, b] of edges) {
		next.getOrInsertComputed(a, () => []).push(b)
		next.getOrInsertComputed(b, () => [])
	}
	return stronglyConnected([...next.keys()], (relation) =>
		defined(next.get(relation), `the references of ${relation}, a relation of the graph`)
	)
		.flatMap((relations) => {
			const sorted = relations.toSorted(compareStrings)
			return isNonEmpty(sorted) && sorted.length > 1 ? [sorted] : []
		})
		.toSorted((a, b) => compareStrings(a[0], b[0]))
}

/**
 * Whether a foreign key from `from` into `to` lies on one of `cycles`: it references its own relation, or both its ends
 * are in one component. Every foreign key the deferral asks about is an edge of the graph the cycles are of, so a
 * self-reference is a cycle of its own, which no component of more than one relation lists.
 */
const onCycleOf = (cycles: FkCycles): ((from: string, to: string) => boolean) => {
	const cycleOf = new Map(cycles.flatMap((c, i) => c.map((relation) => [relation, i] as const)))
	return (from, to) => {
		const own = cycleOf.get(from)
		return from === to || (own !== undefined && own === cycleOf.get(to))
	}
}

/**
 * Where a law model's whole-schema facts come from, its foreign key cycles (FkCycles) and its reference choice (plan.ts
 * ReferenceChoice): planned from every law of the schema, or recorded by generate in the snapshot (snapshot.json
 * derived.fkCycles and derived.references), which a login's compile reads, so that it chooses the installation's
 * references.
 */
export type CycleSource =
	| { readonly kind: "planned" }
	| {
			readonly kind: "recorded"
			readonly cycles: FkCycles
			readonly references: ReferenceChoice
	  }

/** The edges of the foreign key graph `plans` order a write's statements by (`#deferral`): every foreign key its family
 * does not fix deferred, from its relation to its target, and every containment its probes hold that the rule may
 * keep immediate (plan.ts ProbeTiming), from its source to its target, which orders a write's statements as a foreign
 * key does. A PERIOD foreign key is none: always deferred, it is checked
 * at the COMMIT, so it orders no statement (write/frontend/schedule.ts scheduleStratum) and closes no cycle. */
const fkEdges = (plans: ReadonlyArray<LawPlan>): ReadonlyArray<readonly [string, string]> =>
	plans.flatMap((plan) => [
		...plan.natives.flatMap((n): ReadonlyArray<readonly [string, string]> =>
			n.kind === "ForeignKey" && n.deferral !== "deferred" ? [[n.relation.name, n.target.name]] : []
		),
		...plan.rules.flatMap((r): ReadonlyArray<readonly [string, string]> =>
			r.holder.kind === "probes" && r.holder.timing !== "deferred" && r.rule.kind === "contained"
				? [[r.rule.from.relation, r.rule.to.relation]]
				: []
		)
	])

/** A foreign key the schema-wide deferral rule decides, as the rule asks about it: its relation, its target and the
 * target's fields it references as plain columns. */
interface DeferralQuery {
	readonly relation: TheoryRelation
	readonly target: TheoryRelation
	readonly targetFields: ReadonlyArray<LawField>
}

/**
 * The schema-wide deferral (`Recognizer.#deferral`): whether a foreign key lies on a cycle of the foreign keys that order
 * a write's statements, and whether the rule defers a foreign key it decides, on such a cycle or into a replaceable
 * target.
 */
interface Deferral {
	readonly onCycle: (from: string, to: string) => boolean
	readonly rule: (fk: DeferralQuery) => boolean
}

/** The target fields a planned reference's pairs meet as plain columns, which the deferral rule reads (DeferralQuery). */
const targetFieldsOf = (
	pairs: ReadonlyArray<NativePair<PlannedColumn, PlannedColumn>>
): ReadonlyArray<LawField> =>
	pairs.flatMap((p) => (p.target.kind === "field" ? [p.target.field] : []))

/** Whether a planned foreign key is installed deferrable: as its plan states, or as the schema-wide rule decides it. */
const deferrable = (
	n: Extract<NativePlan, { readonly kind: "ForeignKey" }>,
	deferral: Deferral
): boolean => {
	switch (n.deferral) {
		case "rule":
			return deferral.rule({
				relation: n.relation,
				target: n.target,
				targetFields: targetFieldsOf(n.pairs)
			})
		case "cycle":
			return deferral.onCycle(n.relation.name, n.target.name)
		case "immediate":
			return false
		case "deferred":
			return true
	}
}

/**
 * When an installed object refuses a state breaking a law it lists, earliest first: never on its own (`support`, a law
 * column or a reverse index, which the objects reading it refuse by), at the statement that breaks it, or at the
 * COMMIT.
 */
const enforcements = ["support", "statement", "commit"] as const

type Enforcement = (typeof enforcements)[number]

/** When `object` refuses a state breaking a law it lists (`Enforcement`): a key, a CHECK, a domain and an immediate
 * foreign key at the statement, a deferrable foreign key at the COMMIT. */
const enforcement = (object: TableNative): Enforcement => {
	switch (object.kind) {
		case "PrimaryKey":
		case "Unique":
		case "WithoutOverlaps":
		case "TableCheck":
		case "ClosedCheck":
			return "statement"
		case "ForeignKey":
			return object.deferrable ? "commit" : "statement"
		case "PeriodForeignKey":
			return "commit"
		case "LawColumn":
		case "ReverseIndex":
			return "support"
	}
}

/**
 * Each law the model's native objects and rule triggers list, with the latest its installation refuses a state breaking
 * it at (`Enforcement`): the latest of every object listing it, and the COMMIT where a rule trigger judges it. A law is
 * held once every object listing it has refused, so one deferrable foreign key beside any number of CHECKs holds it at
 * the COMMIT alone, and a law only law columns and reverse indexes list is held by none (`support`). What the laws held
 * at every statement (immediateOf) and the laws nothing discharges (undischargedLaws) are read off.
 */
const enforcedOf = (
	natives: ReadonlyArray<NamedNative>,
	rules: ReadonlyArray<RuleTrigger>,
	typed: ReadonlyArray<LawId>
): ReadonlyMap<LawId, Enforcement> => {
	const latest = new Map<LawId, Enforcement>()
	const listed = (law: LawId, at: Enforcement): void => {
		const known = latest.get(law) ?? at
		latest.set(law, enforcements.indexOf(known) > enforcements.indexOf(at) ? known : at)
	}
	for (const n of natives) {
		const at = enforcement(n.object)
		for (const law of n.object.lawIds) {
			listed(law, at)
		}
	}
	for (const law of typed) {
		listed(law, "statement")
	}
	for (const r of rules) {
		for (const law of [r.law.id, ...r.implied]) {
			listed(
				law,
				r.holder.kind === "probes" && r.holder.timing === "immediate" ? "statement" : "commit"
			)
		}
	}
	return latest
}

/** The laws held at every statement of a write transaction (`enforcedOf`): each its installation refuses at the latest at
 * the statement that breaks it. */
const immediateOf = (
	natives: ReadonlyArray<NamedNative>,
	rules: ReadonlyArray<RuleTrigger>,
	typed: ReadonlyArray<LawId>
): ReadonlySet<LawId> =>
	new Set(
		[...enforcedOf(natives, rules, typed)].flatMap(([law, at]) => (at === "statement" ? [law] : []))
	)

/** A plan's native object as the specializer materializes it: a declared row check with its predicate lowered into the
 * extension DAG over its relation's row (`ColumnLowering`), a generated CHECK with its predicate lowered there
 * (`#lowerCheck`), a law column with its value lowered there, a ClosedCheck with its guard lowered, a foreign key's
 * reverse index as the foreign key carries it (plan.ts Reversed), every other as its plan states it. */
type PlacedNative =
	| Exclude<
			NativePlan,
			{ readonly kind: "TableCheck" | "GeneratedCheck" | "LawColumn" | "ClosedCheck" }
	  >
	| ReverseIndexPlan
	| (Omit<Extract<NativePlan, { readonly kind: "TableCheck" }>, "predicate"> & {
			readonly predicate: ScalarExpr
	  })
	| (Omit<NativeOf<"ClosedCheck">, "lawIds" | "keyPairs" | "payloadPairs"> &
			Pick<Extract<NativePlan, { readonly kind: "ClosedCheck" }>, "keyPairs" | "payloadPairs">)
	| {
			readonly kind: "LoweredCheck"
			readonly relation: RelationInfo
			readonly predicate: ScalarExpr
	  }
	| {
			readonly kind: "LoweredColumn"
			readonly column: LawColumnPlan
			readonly value: LawColumnValue
	  }

/** One relation's row as the law columns on it read it: one scan, its leaf reader, and what is lowered over it. */
interface ColumnRow {
	readonly region: RelNode
	readonly leaf: (desc: LeafDesc, at: SourceLoc) => Result.Result<ExprSpec, CompileError>
	/** Each guard conjunct lowered, by its canonical text. */
	readonly guards: Map<string, ScalarExpr>
	/** Each law column's value, by its identity's canonical text. */
	readonly values: Map<string, LawColumnValue>
}

/**
 * The law columns' values lowered into the extension DAG in "check" mode, where no operation raises, over one scan of
 * each relation's row: each guard conjunct once per relation, by its canonical text, so two columns of one guard read
 * one expression and a UNIQUE over them states it once (uniques.ts); each column's value once per relation and
 * identity, reached from a root of its own. A term's column is guarded by its side's selection's conjuncts, then by
 * its term's own guard (scalar/natural.ts guardedTerm: pred(x) above zero); a constant is its literal under no guard; a
 * counted family's ‹p› is pred of its drawn index, read as that column by its identifier; a drawn column is the host's,
 * and lowers nothing.
 */
class ColumnLowering {
	readonly #ext: ViolationBuilder
	readonly #typing: ReturnType<typeof typingEnv>
	/**
	 * The closed relations a guard or a term may apply (CheckedSchema.closedReads), each pattern the held natives read
	 * admitted for the law model's lowering (nativeExprs).
	 */
	readonly #closed: ClosedRelations
	readonly #roots: Array<RelNode>
	/** The identifier of a law column, which a value reading another law column reads it by. */
	readonly #identifier: (plan: LawColumnPlan) => ColumnIdent
	readonly #rows = new Map<string, ColumnRow>()

	constructor(
		ext: ViolationBuilder,
		typing: ReturnType<typeof typingEnv>,
		closed: ClosedRelations,
		roots: Array<RelNode>,
		identifier: (plan: LawColumnPlan) => ColumnIdent
	) {
		this.#ext = ext
		this.#typing = typing
		this.#closed = closed
		this.#roots = roots
		this.#identifier = identifier
	}

	/**
	 * A ClosedCheck's guards: each conjunct of its source's selection lowered over the source's row, once per relation by
	 * its canonical text as a law column's guard is, with the fields it reads, reached from a root of their own.
	 */
	guards(
		relation: TheoryRelation,
		conjuncts: ReadonlyArray<ResolvedConjunct>,
		loc: SourceLoc
	): ReadonlyArray<RowGuard> {
		const row = this.#row(relation)
		const guards = conjuncts.map((c): RowGuard => ({
			predicate: this.#guard(row, c.predicate, c.text, loc),
			reads: c.reads
		}))
		if (isNonEmpty(guards)) {
			this.#roots.push(
				this.#ext.project(
					row.region,
					guards.map((g, i) => [`guard${i}`, g.predicate] as const)
				)
			)
		}
		return guards
	}

	/**
	 * A declared row check's predicate lowered over its relation's row, total, as its violation query lowers it, reached
	 * from a root of its own.
	 */
	check(relation: TheoryRelation, predicate: ExprDesc, loc: SourceLoc): ScalarExpr {
		const row = this.#row(relation)
		const lowered = unwrap(lowerPredicate(predicate, this.#env(row, loc, new Map()))).expr
		this.#roots.push(this.#ext.project(row.region, [["check", lowered]]))
		return lowered
	}

	value(plan: LawColumnPlan, named: Identity<"lawColumn">, loc: SourceLoc): LawColumnValue {
		if (plan.kind === "drawn") {
			return { kind: "drawn", draws: plan.draws }
		}
		const row = this.#row(plan.relation)
		const known = row.values.get(named.canonical)
		if (known !== undefined) {
			return known
		}
		const value = this.#lower(row, plan, loc)
		row.values.set(named.canonical, value)
		this.#roots.push(
			this.#ext.project(row.region, [
				...lawColumnGuard(value).map((g, i) => [`guard${i}`, g] as const),
				["term", value.term]
			])
		)
		return value
	}

	#lower(
		row: ColumnRow,
		plan: Exclude<LawColumnPlan, { readonly kind: "drawn" }>,
		loc: SourceLoc
	): GeneratedColumnValue {
		switch (plan.kind) {
			case "constant":
				return { kind: "total", term: this.#ext.typed(plan.value, plan.field.type) }
			case "term":
				return generatedColumnValue(
					termGuards(plan).map((c) => this.#guard(row, c.predicate, c.text, loc)),
					unwrap(
						lowerTerm(
							guardedTerm(plan.term, plan.term.column.type).term,
							this.#env(row, loc, new Map())
						)
					).expr
				)
			case "indexPred": {
				const index = this.#identifier(plan.index)
				const own = guardedTerm({ kind: "pred", field: index }, plan.field.type)
				const env = this.#env(row, loc, new Map([[index, plan.field.type]]))
				return generatedColumnValue(
					own.guard.map((g) => unwrap(lowerPredicate(g, env)).expr),
					unwrap(lowerTerm(own.term, env)).expr
				)
			}
		}
	}

	#guard(row: ColumnRow, predicate: ExprDesc, text: string, loc: SourceLoc): ScalarExpr {
		const known = row.guards.get(text)
		if (known !== undefined) {
			return known
		}
		const lowered = unwrap(lowerPredicate(predicate, this.#env(row, loc, new Map()))).expr
		row.guards.set(text, lowered)
		return lowered
	}

	/** The lowering environment over `row`, which also reads each law column of `lawColumns` by its identifier at the type
	 * of the values it holds. */
	#env(row: ColumnRow, loc: SourceLoc, lawColumns: ReadonlyMap<string, ScalarType>) {
		return {
			...this.#typing,
			closed: this.#closed,
			mode: "check" as const,
			loc,
			emit: (spec: ExprSpec) => this.#ext.expr(spec),
			params: noParams,
			leaf: (desc: LeafDesc, at: SourceLoc): Result.Result<ExprSpec, CompileError> => {
				const type = desc.kind === "field" ? lawColumns.get(desc.field) : undefined
				return desc.kind === "field" && type !== undefined
					? Result.ok(storedColumn(row.region.id, grizzleFieldName(desc.field), type))
					: row.leaf(desc, at)
			}
		}
	}

	#row(r: TheoryRelation): ColumnRow {
		const known = this.#rows.get(r.name)
		if (known !== undefined) {
			return known
		}
		const region = this.#ext.scan(r, r.fields, [])
		const row: ColumnRow = {
			region,
			leaf: (desc, at) => {
				const field =
					desc.kind === "field" ? r.fields.find((f) => f.name === desc.field) : undefined
				return field === undefined
					? Result.err(
							malformedDescription(at, `a field of ${r.name}, not a ${desc.kind} reference`)
						)
					: Result.ok(storedColumn(region.id, field.name, field.type))
			},
			guards: new Map(),
			values: new Map()
		}
		this.#rows.set(r.name, row)
		return row
	}
}

class Specializer {
	readonly theory: Theory
	readonly checked: CheckedSchema<RealityWorld>
	readonly owned: Owned
	/** Every ordinary relation of the schema, whose writes the model serves. */
	readonly ordinary: ReadonlySet<string>
	/** The relations their writes change by their COMMIT (`changedBy`): they and every stored derived relation kept from
	 * them, whose rules the judge holds as it holds a rule over their own rows. */
	readonly changed: ReadonlySet<string>
	readonly cycles: CycleSource
	/** The recognizer over every law of the theory. */
	readonly recognizer: Recognizer
	/** The typing environment every lowering of the model reads, each text pattern analyzed once in it. */
	readonly #typing: ReturnType<typeof typingEnv>
	readonly #minted: Array<Identity<IdentityKind>> = []
	/** Each law column's identity, which names its native once it is merged, by its relation and identifier. */
	readonly #lawColumns = new Map<string, Map<ColumnIdent, PlannedLawColumn>>()
	/** Every law by its id, a primary key's included: what a constraint's every law is described by. */
	readonly #laws: ReadonlyMap<LawId, TheoryLaw>
	/** What the probes of the rules over queries prove covers by: the theory's containments and keys, indexed once. */
	readonly #proofs: Proofs

	constructor(
		theory: Theory,
		checked: CheckedSchema<RealityWorld>,
		cycles: CycleSource,
		discharge: RuleDischarge,
		keys: KeyLedger
	) {
		this.theory = theory
		this.checked = checked
		this.owned = checked.owned
		this.ordinary = new Set(
			Object.values(checked.owned.relations).flatMap((r) => (r.kind === "relation" ? [r.name] : []))
		)
		this.changed = changedBy(theory.upkeeps, this.ordinary)
		this.cycles = cycles
		this.recognizer = new Recognizer(
			theory.laws,
			theory.families,
			theory.relations,
			discharge,
			cycles.kind === "planned"
				? referenceChoice(theory.laws, theory.relations, discharge, theory.regionFacts)
				: cycles.references,
			theory.regionFacts,
			keys,
			checked.owned.statements.map((st) => st.level)
		)
		this.#typing = typingEnv(checked.owned, checked.patterns)
		this.#laws = new Map([
			...theory.laws.map((l) => [l.id, l] as const),
			...theory.primaryKeys.map((pk) => [pk.law.id, pk.law] as const)
		])
		this.#proofs = lawProofs(theory)
	}

	/** The identifier of a law column, its identity kept to name its native. */
	#lawColumn(plan: LawColumnPlan): ColumnIdent {
		const named = lawColumnIdentity(plan)
		const own = this.#lawColumns.get(plan.relation.name) ?? new Map<ColumnIdent, PlannedLawColumn>()
		const column = identifierOf(named)
		if (!own.has(column)) {
			this.#named(named)
			own.set(column, { named, plan })
			this.#lawColumns.set(plan.relation.name, own)
		}
		return column
	}

	/** The law column `column` of `relation`, with the identity every law column the model names was minted with. */
	#planned(relation: Pick<LawRelation, "name">, column: ColumnIdent): PlannedLawColumn {
		const planned = this.#lawColumns.get(relation.name)?.get(column)
		if (planned === undefined) {
			defect(`the law column ${column} of ${relation.name}, minted as it is planned`)
		}
		return planned
	}

	/** The identity of the law column `column` of `relation`. */
	#lawColumnNamed(relation: Pick<LawRelation, "name">, column: ColumnIdent): Identity<"lawColumn"> {
		return this.#planned(relation, column).named
	}

	/** A planned column as its native reads it: a field, or a law column by its identifier. */
	#column<F extends LawField>(
		c: FieldColumn<F> | Extract<PlannedColumn, { readonly kind: "law" }>
	): FieldColumn<F> | LawColumnRef {
		switch (c.kind) {
			case "field":
				return c
			case "law":
				return { kind: "law", column: this.#lawColumn(c.column) }
		}
	}

	/** A native's columns as its name reads them: a field by its name, a law column by its identity. */
	#keyNames(
		relation: Pick<LawRelation, "name">,
		columns: ReadonlyArray<NativeColumn>
	): ReadonlyArray<KeyColumnName> {
		return columns.map((c): KeyColumnName =>
			c.kind === "field" ? c.field.name : this.#lawColumnNamed(relation, c.column)
		)
	}

	/** An identity the law model mints, kept for the installation's census and comments. */
	#named<K extends IdentityKind>(named: Identity<K>): Identity<K> {
		this.#minted.push(named)
		return named
	}

	run(): LawModel {
		const plans = this.theory.laws.map((law) => this.recognizer.plan(law))
		const fkCycles =
			this.cycles.kind === "planned" ? fkCyclesOf(fkEdges(plans)) : this.cycles.cycles
		const deferred = this.#deferral(fkCycles)
		const held = this.#held(plans)

		/** The extension DAG: each declared and generated CHECK's predicate and each law column's value. */
		const ext = new ViolationBuilder(SourceLoc(`schema ${this.owned.name}`, []))
		const roots: Array<RelNode> = []
		const columns = new ColumnLowering(ext, this.#typing, this.checked.closedReads, roots, (plan) =>
			this.#lawColumn(plan)
		)
		/** Each plan with its native objects, a generated CHECK's predicate and a law column's value lowered into the
		 * extension DAG. */
		const place = (n: NativePlan, plan: LawPlan): PlacedNative => {
			switch (n.kind) {
				case "GeneratedCheck": {
					const { filter, predicate } = this.#lowerCheck(
						ext,
						this.checked.closedReads,
						n.relation,
						n.check,
						plan.law.loc
					)
					roots.push(filter)
					return { kind: "LoweredCheck", relation: n.relation, predicate }
				}
				case "LawColumn":
					return {
						kind: "LoweredColumn",
						column: n.column,
						value: columns.value(n.column, lawColumnIdentity(n.column), plan.law.loc)
					}
				case "ClosedCheck":
					return { ...n, guard: columns.guards(n.relation, n.guard, plan.law.loc) }
				case "TableCheck":
					return { ...n, predicate: columns.check(n.relation, n.predicate, plan.law.loc) }
				case "PrimaryKey":
				case "Unique":
				case "ForeignKey":
				case "WithoutOverlaps":
				case "PeriodForeignKey":
					return n
			}
		}
		/** A held native as placed, and a foreign key's reverse index beside it where its relation is an ordinary one
		 * (`#held`) and a write changes its target (plan.ts ReverseProbe). */
		const placedOf = (n: NativePlan, plan: LawPlan): ReadonlyArray<PlacedNative> => {
			const own = place(n, plan)
			return (n.kind === "ForeignKey" || n.kind === "PeriodForeignKey") &&
				this.ordinary.has(n.relation.name)
				? [own, ...reverseIndexOf(n)]
				: [own]
		}
		const placed = plans.map((plan) => ({
			plan,
			natives: plan.natives.filter(held).flatMap((n) => placedOf(n, plan))
		}))
		/** A schema with no generated CHECK and no law column adds nothing to the DAG. */
		const merged =
			roots.length === 0
				? { dag: this.theory.dag, expr: (e: ScalarExpr) => e }
				: mergeDags(this.theory.dag, ext.b.build(roots), () => undefined)

		/** Native objects, merged by identity (`nativeIdentity`): each first seen with its law list, which every later plan
		 * of the same object extends, so the object holds every law it discharges once all plans are read, and a foreign
		 * key is immediate where any plan of it is (`replanned`), set again in its place. Each ordinary relation's primary
		 * key is seen first, with its own law, so a plan of a UNIQUE over its set extends it, and key laws are read before
		 * every other law, so a declared key's plan precedes every reference's plan of its KeyColumnSet: a key keeps the
		 * order its first plan gives it, a declared key the order its plan gives it (plan.ts keyedApart). */
		const byKey = new TupleMap<NativeIdentity, Merged>()
		for (const pk of this.theory.primaryKeys) {
			if (this.ordinary.has(pk.relation.name)) {
				this.#seed(byKey, pk)
			}
		}
		const implyingKey = this.#implyingKey()
		/** Key laws first, so an object a key law and another law both plan reports the key's law. */
		const keysFirst = [
			...placed.filter((p) => isKeyLaw(p.plan.law)),
			...placed.filter((p) => !isKeyLaw(p.plan.law))
		]
		const ordered = uniqueOrders(keysFirst, (c) => this.#column(c))
		/** Each key law's own object, the UNIQUE or primary key its plan places, which an implied key's law joins. */
		const keyObjects = new Map<LawId, Merged>()
		for (const { plan, natives: placedNatives } of keysFirst) {
			for (const native of placedNatives) {
				const n = native.kind === "Unique" ? ordered(native) : native
				const object = this.#materialize(n, plan, deferred, (e) => merged.expr(e))
				const key = nativeIdentity(object, (side) => this.recognizer.closedSideOrdinal(side))
				const known = byKey.get(key)
				const entry: Merged =
					known === undefined
						? ((): Merged => {
								const laws = this.#firstLaws(n, plan, implyingKey)
								return {
									kind: "native",
									object: { ...object, lawIds: laws },
									laws,
									law: this.#lawOf(laws[0])
								}
							})()
						: replanned(known, object)
				byKey.set(key, entry)
				if (!entry.laws.includes(plan.law.id)) {
					entry.laws.push(plan.law.id)
				}
				if (isKeyLaw(plan.law) && (n.kind === "Unique" || n.kind === "PrimaryKey")) {
					keyObjects.set(plan.law.id, keyObjects.get(plan.law.id) ?? entry)
				}
			}
		}
		/** Each implied law (plan.ts ImpliedBy) joins what discharges it, which refuses every state breaking it: an implied
		 * key the object of the key that implies it, a riding containment the rule of its family's judged axis. */
		const impliedRules = new TupleMap<RuleKey, Array<LawId>>()
		for (const plan of plans) {
			if (plan.discharge !== "implied") {
				continue
			}
			const by = plan.by
			switch (by.kind) {
				case "key":
					defined(
						keyObjects.get(by.law),
						`the object of the key ${by.law}, which discharges the implied key ${plan.law.id}`
					).laws.push(plan.law.id)
					break
				case "rule":
					impliedRules.getOrInsertComputed(ruleKey(by.law, by.part), () => []).push(plan.law.id)
					break
			}
		}

		/** Names and the constraint map, each object once, in the order it was first seen; each primary key with its
		 * relation. */
		const natives: Array<NamedNative> = []
		const keyed: Array<KeyedRelation> = []
		const constraints: Array<TableConstraintLaw> = []
		for (const entry of byKey.values()) {
			const described = lawDescription(entry.law)
			const named = this.#nameMerged(entry, described, keyed)
			natives.push(named)
			if (named.namespace === "constraint") {
				constraints.push({
					kind: nativeConstraintKind(named.object.kind),
					name: identifierOf(named.named),
					owner: named.owner,
					laws: canonicalLaws(
						mapNonEmpty(
							refusedLaws(entry, (law) => this.#lawOf(law)),
							(law) => ({
								law,
								described: lawDescription(this.#lawOf(law))
							})
						),
						(l) => l.law
					)
				})
			}
		}

		const rules = plans.flatMap((plan) =>
			plan.law.reads.isDisjointFrom(this.changed)
				? []
				: plan.rules.map((rule) =>
						this.#ruleTrigger(
							plan.law,
							rule,
							impliedRules.get(ruleKey(plan.law.id, rule.part)) ?? [],
							deferred
						)
					)
		)
		for (const r of rules) {
			for (const t of r.tables) {
				constraints.push({
					kind: "trigger",
					name: identifierOf(r.named),
					owner: t.relation.ident,
					laws: canonicalLaws(
						mapNonEmpty(
							[r.law, ...r.implied.map((law) => this.#lawOf(law))],
							(law): ConstraintLawOf => ({ law: law.id, described: lawDescription(law) })
						),
						(l) => l.law
					)
				})
			}
		}
		this.#refuseWideRows(natives)
		const rosterLaws = plans.flatMap((plan) => (plan.discharge === "roster" ? [plan.law.id] : []))
		const domains = new Map(
			plans.flatMap((plan) =>
				plan.discharge === "domain"
					? [[plan.domain.name, this.#domainNative(plan.domain, plan.law.id)] as const]
					: []
			)
		)
		const immediate = immediateOf(natives, rules, typedLaws({ rosterLaws, domains }))
		const evidence = theoryEvidence(this.theory.laws, immediate)
		return {
			owned: this.owned,
			theory: Object.freeze({ ...this.theory, dag: merged.dag, evidence }),
			natives,
			families: this.#plannedFamilies(),
			copies: copyHopsOf(this.theory.fill),
			constraints,
			identities: [...this.theory.laws.map((law) => law.named), ...this.#minted],
			immediate,
			fkCycles,
			references: this.recognizer.references,
			existence: existenceConstraints(evidence.containments),
			catalog: theoryIndex(evidence.keys, this.theory.relations),
			migrationLaws: plans.flatMap((plan) => (plan.discharge === "migration" ? [plan.law.id] : [])),
			rosterLaws,
			domains,
			rules,
			relations: relationLaws(keyed, natives),
			generations: generationBases(this.theory.relations, natives),
			checked: this.checked,
			patterns: lawPatterns(
				this.checked.stored.filter((r) => this.ordinary.has(r.name)),
				this.theory.families,
				natives,
				this.checked.patterns
			),
			unrepresentable: this.recognizer.keys.met()
		}
	}

	/** The families whose laws the model plans, a tree's included, in the theory's order: what a write draws, fills and
	 * orders by, each with its owner axis among the model's natives. */
	#plannedFamilies(): ReadonlyArray<Family> {
		const planned = new Set(
			this.theory.laws.flatMap((law) =>
				law.detail.kind === "family" || law.detail.kind === "tree"
					? [familyKey(law.detail.family.id)]
					: []
			)
		)
		return this.theory.families.filter((f) => planned.has(familyKey(f.id)))
	}

	/**
	 * Whether the model holds a planned native, decided by what the native is, so every plan of one object decides it
	 * alike and a held object discharges every law any plan gives it. It holds every native of an ordinary relation, which
	 * a write of it can break or a write's statements read; on every relation, each foreign key, PERIOD foreign key and
	 * CHECK of a containment into a closed relation, and each selection key, a law column of a field term under a selection a UNIQUE holds, with the
	 * UNIQUEs that hold one, which a query's probe reads (physical/ddl/names.ts selectionKeysOf); and a stored derived
	 * relation's UNIQUE and CHECK, since the judge's upkeep writes its rows at every COMMIT that changes what it reads.
	 * No other native: a key, a CHECK, another law column or a primary key of a relation that is neither ordinary nor a
	 * stored derived one has no table to hold it.
	 */
	#held(plans: ReadonlyArray<LawPlan>): (n: NativePlan) => boolean {
		const ordinary = this.ordinary
		const selected = (c: LawColumnPlan): boolean =>
			c.kind === "term" && c.term.kind === "field" && c.selection.conjuncts.length > 0
		const unique = new Set(
			plans.flatMap((plan) =>
				plan.natives.flatMap((n) =>
					n.kind === "Unique"
						? n.columns.flatMap((c) =>
								c.kind === "law" && selected(c.column)
									? [lawColumnIdentity(c.column).canonical]
									: []
							)
						: []
				)
			)
		)
		const selectionKey = (c: LawColumnPlan): boolean =>
			selected(c) && unique.has(lawColumnIdentity(c).canonical)
		return (n) => {
			switch (n.kind) {
				case "ForeignKey":
				case "PeriodForeignKey":
				case "ClosedCheck":
					return true
				case "LawColumn":
					return ordinary.has(n.column.relation.name) || selectionKey(n.column)
				case "Unique":
					return (
						n.relation.kind === "stored" ||
						ordinary.has(n.relation.name) ||
						n.columns.some((c) => c.kind === "law" && selectionKey(c.column))
					)
				case "TableCheck":
					return n.relation.kind === "stored" || ordinary.has(n.relation.name)
				case "PrimaryKey":
				case "GeneratedCheck":
				case "WithoutOverlaps":
					return ordinary.has(n.relation.name)
			}
		}
	}

	/**
	 * Refuses an ordinary relation whose rows can exceed one heap tuple (MaxHeapTupleSize, `heapTupleMaxBytes`): its
	 * fields and every law column on it, a generated one outside its guard NULL, each counted at the most it can take
	 * inline once every variable-length value that can be is moved out of line (rows.ts).
	 */
	#refuseWideRows(natives: ReadonlyArray<NamedNative>): void {
		const lawColumns = new Map<string, Array<NativeOf<"LawColumn">>>()
		for (const n of natives) {
			if (n.namespace !== "column") {
				continue
			}
			const own = lawColumns.getOrInsertComputed(n.object.relation.name, () => [])
			own.push(n.object)
		}
		for (const r of Object.values(this.theory.relations)) {
			if (r.kind !== "relation") {
				continue
			}
			const columns = [
				...r.fields.map((f) => rowColumn(f.desc, false)),
				...(lawColumns.get(r.name) ?? []).map((c) =>
					rowColumn(c.field.desc, c.value.kind === "guarded")
				)
			]
			const refused = wideRow(r.name, columns, heapTupleMaxBytes)
			if (refused !== undefined) {
				refuseWith({ _tag: "UnsupportedLawFamily", at: r.loc, capability: refused })
			}
		}
	}

	/**
	 * The triggers of a law the rule judge holds as `rule`: one name for the rule, minted from its law, and on each
	 * ordinary relation it reads, a function of its own. A check's own name is no trigger's: its triggers stand on every table it reads, beside
	 * each table's own constraints, so its name is unique in no table's namespace.
	 */
	#ruleTrigger(
		law: TheoryLaw,
		planned: PlannedRule,
		implied: ReadonlyArray<LawId>,
		deferral: Deferral
	): RuleTrigger {
		const { rule, part } = planned
		const holder = this.#heldBy(rule, planned.holder, deferral)
		const named = this.#named(identity.lawTrigger(law.named, part))
		const tables = [...law.reads].flatMap((name): ReadonlyArray<RuleTable> => {
			const relation = this.theory.relations[name]
			const touched = touches(rule, name, this.#proofs)
			return (relation?.kind === "relation" || relation?.kind === "stored") && touched !== undefined
				? [
						{
							relation,
							touches: touched,
							function: this.#named(identity.lawFunction(name, law.named, part, [...law.reads]))
						}
					]
				: []
		})
		const [first, ...rest] = tables
		if (first === undefined) {
			defect("a rule over a query discharged by triggers reads an ordinary relation")
		}
		const covered = [...law.reads].flatMap((name): ReadonlyArray<CoveredRelation> => {
			const [c, ...cs] = coversOf(rule, name, this.#proofs)
			const read = tables.find((t) => t.relation.name === name)
			const reads = (side: ProbeSide): boolean =>
				read !== undefined && touchedOn(read.touches, side) !== undefined
			const sides = probedSides[`${reads("added")}`][`${reads("removed")}`]
			return c === undefined ? [] : [{ relation: name, covers: [c, ...cs], sides }]
		})
		const trigger: TriggerLaw = {
			law: law.id,
			witnesses: witnesses(rule),
			held: lawHolding(rule)
		}
		return { law, implied, trigger, rule, holder, part, named, tables: [first, ...rest], covered }
	}

	/**
	 * Where a rule is held (HeldBy): its plan's holder, a probes holder's timing the rule's (ProbeTiming `rule`) settled as
	 * a foreign key's is (`#deferral`): deferred on a cycle of the references that order a write's statements or into a
	 * replaceable target, its target holding a field its terms do not name; else immediate.
	 */
	#heldBy(rule: QueryRule, holder: RuleHolder, deferral: Deferral): HeldBy {
		switch (holder.kind) {
			case "judge":
			case "rows":
				return holder
			case "probes": {
				if (holder.timing === "deferred" || rule.kind !== "contained") {
					return { kind: "probes", timing: "deferred" }
				}
				const relation = defined(
					this.theory.relations[rule.from.relation],
					"a probed rule's source"
				)
				if (relation.kind === "relation" && relation.mutable) {
					return { kind: "probes", timing: "deferred" }
				}
				const target = defined(this.theory.relations[rule.to.relation], "a probed rule's target")
				const named = new Set(rule.to.terms.map((t) => t.field))
				return {
					kind: "probes",
					timing: deferral.rule({
						relation,
						target,
						targetFields: target.fields.filter((f) => named.has(f.name))
					})
						? "deferred"
						: "immediate"
				}
			}
		}
	}

	/** The law `id` names, which the theory states. */
	#lawOf(id: LawId): TheoryLaw {
		return defined(this.#laws.get(id), `the law ${id}, which the theory states`)
	}

	/**
	 * The laws a native object first seen in `plan` discharges, the reported one first: a foreign key's every law its
	 * plan names (a family axis's former's first); a generated UNIQUE a key implies (`#implyingKey`), that key's law and
	 * then its own; any other, its plan's law.
	 */
	#firstLaws(
		n: PlacedNative,
		plan: LawPlan,
		implyingKey: (
			unique: Extract<PlacedNative, { readonly kind: "Unique" }>
		) => TheoryLaw | undefined
	): [LawId, ...Array<LawId>] {
		if (n.kind === "ForeignKey") {
			const [first, ...rest] = n.laws
			return [
				first,
				...rest.filter((l) => l !== first),
				...(n.laws.includes(plan.law.id) ? [] : [plan.law.id])
			]
		}
		const implying = n.kind === "Unique" ? implyingKey(n) : undefined
		return implying === undefined || implying.id === plan.law.id
			? [plan.law.id]
			: [implying.id, plan.law.id]
	}

	/**
	 * The key a generated UNIQUE's conflicts imply, by its relation's keys, the primary key first, then each declared key,
	 * each key over a stored derived relation's fields, by the relation its table is installed as, and each key over a
	 * projected side with no range term, in law order: the first every two rows the UNIQUE holds apart
	 * break (plan.ts breaksKey), its selection's conjuncts among the UNIQUE's columns' and its fields among those the rows
	 * agree at. A state the UNIQUE refuses breaks that key too, whatever index PostgreSQL checks first: the UNIQUE
	 * discharges the key's law beside its own and reports the key's, the law the state breaks (a superkey a reference's
	 * target needs, a fixed target's own columns, or a selected target's law columns over a key). Undefined when no key
	 * is implied.
	 */
	#implyingKey(): (
		unique: Extract<PlacedNative, { readonly kind: "Unique" }>
	) => TheoryLaw | undefined {
		const keys = new Map<string, Array<{ readonly key: TargetKey; readonly law: TheoryLaw }>>()
		const add = (relation: string, key: TargetKey, law: TheoryLaw): void => {
			keys.getOrInsertComputed(relation, () => []).push({ key, law })
		}
		const declared = (fields: NonEmptyReadonlyArray<LawField>): TargetKey => ({
			selection: { conjuncts: [] },
			terms: mapNonEmpty(fields, (f): ResolvedTerm => ({ kind: "field", field: f.name, column: f }))
		})
		for (const pk of this.theory.primaryKeys) {
			add(pk.relation.name, declared(pk.relation.primary.fields), pk.law)
		}
		for (const law of this.theory.laws) {
			if (law.detail.kind === "key" && !isPrimaryKey(law.detail.key)) {
				add(law.detail.relation, declared(law.detail.key.fields), law)
			}
		}
		for (const law of this.theory.laws) {
			if (law.detail.kind === "storedKey") {
				add(law.detail.rel.name, declared(law.detail.fields), law)
			}
		}
		for (const law of this.theory.laws) {
			if (
				law.detail.kind === "projectedKey" &&
				!law.detail.side.terms.some((t) => isRangeField(t.column))
			) {
				add(law.detail.side.relation, law.detail.side, law)
			}
		}
		return (unique) =>
			keys.get(unique.relation.name)?.find((k) => breaksKey(unique.columns, k.key))?.law
	}

	/** Seeds `byKey` with the primary key of `pk`'s relation, planned from its key and discharging its law. */
	#seed(byKey: TupleMap<NativeIdentity, Merged>, pk: PrimaryKeyLaw): void {
		const laws: [LawId, ...Array<LawId>] = [pk.law.id]
		const object = primaryNative(primaryKeyPlan(pk.relation, pk.relation.primary), laws)
		byKey.set(
			nativeIdentity(object, (side) => this.recognizer.closedSideOrdinal(side)),
			{
				kind: "primary",
				relation: pk.relation,
				object,
				laws,
				law: pk.law
			}
		)
	}

	/** The installed identifier of a merged object (`#name`), a primary key's kept with its relation in `keyed`. */
	#nameMerged(entry: Merged, described: RecordedLaw, keyed: Array<KeyedRelation>): NamedNative {
		if (entry.kind === "native") {
			return this.#name(entry.object, entry.law.named, described)
		}
		const primaryKey = namedPrimaryKey(entry.object, described)
		keyed.push({ relation: entry.relation, primaryKey })
		return primaryKey
	}

	/**
	 * The schema-wide deferral (see `compileLaws`). Its cycle graph holds every foreign key that orders a write's
	 * statements: the rule's own and every family axis its family does not fix deferred, an owner axis among them, which
	 * orders a family's members after their owner; never a PERIOD one, checked at the COMMIT (`fkEdges`). A law's key can
	 * close a cycle with an owner axis, so no order of the statements would keep both: every key on such a cycle is
	 * deferred, the owner axis whose deferral is the cycle's among them, and the rule's too, which also defers a key into
	 * a replaceable target. The edges depend on the plans alone, never on an evidence context.
	 */
	#deferral(cycles: FkCycles): Deferral {
		const onCycle = onCycleOf(cycles)
		return {
			onCycle,
			rule: (fk) =>
				onCycle(fk.relation.name, fk.target.name) ||
				fk.target.fields.some((c) => !fk.targetFields.includes(c))
		}
	}

	/**
	 * A generated CHECK predicate lowered in "check" mode over a scan of its table, each of its leaves read as its plan
	 * names it: a field, a law column by its identifier at the type of the values it holds, or a literal at its type.
	 * Each field is read at its own type, so a literal bound adopts the field's domain as in a declared row check;
	 * where that typing refuses (two domains compared, or arithmetic over a domain), the predicate is typed over the base
	 * types of every domain-typed leaf instead (`baseLeaves`), which is the same predicate on every stored value. The
	 * choice is the typing's verdict alone, which emits nothing (scalar/compute/lower.ts typePredicateUnder), so the
	 * predicate kept is lowered once, into the model's DAG, and no trial lowering is built.
	 */
	#lowerCheck(
		ext: ViolationBuilder,
		closed: ClosedRelations,
		r: RelationInfo,
		check: CheckPredicate,
		loc: SourceLoc
	): { readonly filter: RelNode; readonly predicate: ScalarExpr } {
		const typeOf = (name: string): ScalarType | undefined => {
			const leaf = check.leaves.get(name)
			return leaf === undefined ? r.fields.find((f) => f.name === name)?.type : leaf.type
		}
		const region = ext.scan(r, r.fields, [])
		const node = region.id
		const env = {
			...this.#typing,
			closed,
			mode: "check" as const,
			loc,
			emit: (spec: ExprSpec) => ext.expr(spec),
			params: noParams,
			leaf: (leaf: LeafDesc): Result.Result<ExprSpec, CompileError> => {
				if (leaf.kind !== "field") {
					return Result.err(
						malformedDescription(loc, `a field of ${r.name}, not a ${leaf.kind} reference`)
					)
				}
				const named = check.leaves.get(leaf.field)
				if (named === undefined) {
					const field = r.fields.find((f) => f.name === leaf.field)
					return field === undefined
						? Result.err(malformedDescription(loc, `a field of ${r.name}, not ${leaf.field}`))
						: Result.ok(storedColumn(node, field.name, field.type))
				}
				switch (named.kind) {
					case "law":
						return Result.ok(
							storedColumn(node, grizzleFieldName(this.#lawColumn(named.column)), named.type)
						)
					case "literal":
						return Result.ok({
							kind: "literal",
							value: named.literal,
							args: [],
							type: named.type,
							nonNull: "literal"
						})
				}
			}
		}
		const plain = typePredicateUnder(check.predicate, env)
		const typed = plain.ok ? plain : typePredicateUnder(baseLeaves(check.predicate, typeOf), env)
		const predicate = unwrap(Result.flatMap(typed, (t) => lowerTypedPredicate(t, env))).expr
		return { filter: ext.filter(region, predicate), predicate }
	}

	/** A declared domain's native: its base and its CHECK, as the domain's typing reads them, and its law. */
	#domainNative(domain: OwnedDeclaredDomain, law: LawId): DomainNative {
		const info = unwrap(this.#typing.domainInfo(domain.desc, domain.loc))
		return { law, base: info.base, check: domainCheck(info) }
	}

	#materialize(
		n: PlacedNative,
		plan: LawPlan,
		deferred: Deferral,
		renamed: (e: ScalarExpr) => ScalarExpr
	): TableNative {
		const lawIds: NonEmptyReadonlyArray<LawId> = [plan.law.id]
		switch (n.kind) {
			case "PrimaryKey":
				return { ...n, lawIds }
			case "WithoutOverlaps":
				return {
					kind: "WithoutOverlaps",
					relation: n.relation,
					key: this.#rangeKey(n.relation, n.key),
					lawIds
				}
			case "ClosedCheck":
				return {
					kind: "ClosedCheck",
					relation: n.relation,
					target: n.target,
					side: n.side,
					keyPairs: mapNonEmpty(n.keyPairs, (p) => ({
						source: this.#column(p.source),
						target: p.target
					})),
					payloadPairs: n.payloadPairs.map((p) => ({
						source: this.#column(p.source),
						target: p.target
					})),
					guard: n.guard.map((g) => ({ predicate: renamed(g.predicate), reads: g.reads })),
					lawIds
				}
			case "ReverseIndex":
				switch (n.method) {
					case "btree":
						return {
							kind: "ReverseIndex",
							relation: n.relation,
							method: n.method,
							columns: mapNonEmpty(n.columns, (c) => this.#column(c)),
							lawIds
						}
					case "gist":
						return {
							kind: "ReverseIndex",
							relation: n.relation,
							method: n.method,
							scalars: n.scalars.map((c) => this.#column(c)),
							range: this.#column(n.range),
							lawIds
						}
					case "hash":
						return {
							kind: "ReverseIndex",
							relation: n.relation,
							method: n.method,
							columns: [this.#column(n.columns[0])],
							lawIds
						}
				}
			case "Unique":
				return {
					kind: "Unique",
					relation: n.relation,
					columns: mapNonEmpty(n.columns, (c) => this.#column(c)),
					lawIds
				}
			case "TableCheck":
				return {
					kind: "TableCheck",
					relation: n.relation,
					check: { kind: "declared", name: n.name, named: n.named },
					predicate: renamed(n.predicate),
					lawIds
				}
			case "LoweredCheck":
				return {
					kind: "TableCheck",
					relation: n.relation,
					check: { kind: "generated" },
					predicate: renamed(n.predicate),
					lawIds
				}
			case "LoweredColumn": {
				const c = n.column
				return {
					kind: "LawColumn",
					relation: c.relation,
					column: this.#lawColumn(c),
					field: heldField(c),
					value: mapLawColumnValue(n.value, renamed),
					lawIds
				}
			}
			case "ForeignKey":
				return {
					kind: "ForeignKey",
					relation: n.relation,
					target: n.target,
					pairs: mapNonEmpty(n.pairs, (p) => ({
						source: this.#column(p.source),
						target: this.#column(p.target)
					})),
					deferrable: deferrable(n, deferred),
					lawIds
				}
			case "PeriodForeignKey":
				return {
					kind: "PeriodForeignKey",
					relation: n.relation,
					target: n.target,
					pairs: n.pairs.map((p) => ({
						source: this.#column(p.source),
						target: this.#column(p.target)
					})),
					range: { source: this.#column(n.range.source), target: this.#column(n.range.target) },
					lawIds
				}
		}
	}

	/**
	 * A planned range key of `relation` as the native holds it: a primary key's as planned, a candidate key's with its
	 * columns as the native reads them, a key over a projected side named by its columns at the naming door.
	 */
	#rangeKey(relation: RelationInfo, key: PlannedRangeKey): RangeKeySpec {
		switch (key.kind) {
			case "primary":
				return key
			case "candidate":
				return key
			case "projected": {
				const range = this.#column(key.range)
				const scalars = key.scalars.map((c) => this.#column(c))
				return {
					kind: "projected",
					scalars,
					range,
					named: this.#named(
						identity.key(relation.name, this.#keyNames(relation, [...scalars, range]))
					)
				}
			}
		}
	}

	/** The installed identifier of one native object, minted at the naming door (see `compileLaws`). `reported` is the
	 * identity of the law it reports, its first: the law of the plan that first built it, `described`. */
	#name(object: TableNative, reported: Identity<"law">, described: RecordedLaw): NamedNative {
		const constraint = (
			on: NativeOf<ConstraintNativeKind>,
			named: Identity<
				"primaryKey" | "key" | "derivedKey" | "check" | "generatedCheck" | "foreignKey"
			>,
			role: ConstraintRole
		): NamedNative => ({
			object: on,
			named,
			namespace: "constraint",
			owner: on.relation.ident,
			described,
			role
		})
		const side = (relation: LawRelation, fields: ReadonlyArray<KeyColumnName>): KeySide => ({
			relation: relation.name,
			fields
		})
		const foreignKey = (
			on: NativeOf<"ForeignKey" | "PeriodForeignKey">,
			from: KeySide,
			to: KeySide,
			form: "period" | "scalar"
		): NamedNative => constraint(on, this.#named(identity.foreignKey(from, to, form)), otherRole)
		switch (object.kind) {
			case "PrimaryKey":
				return constraint(object, object.named, otherRole)
			case "Unique": {
				/** A UNIQUE over a declared candidate key's set is that key's. A stored derived relation's UNIQUE is over a key
				 * its definition proves none of (analysis/theory/laws.ts `#key`: a key it proves is no law), so it is never one
				 * of the relation's keys, each of which its table holds already (physical/derived/objects.ts). */
				const relation = object.relation
				const k = declaredKeyOf(relation, scalarKeySet(relation.name, object.columns))
				return k === undefined || k === relation.primary
					? constraint(
							object,
							this.#named(identity.key(relation.name, this.#keyNames(relation, object.columns))),
							otherRole
						)
					: constraint(object, k.named, { kind: "candidate", key: k })
			}
			case "WithoutOverlaps":
				switch (object.key.kind) {
					case "primary":
					case "projected":
						return constraint(object, object.key.named, otherRole)
					case "candidate":
						return constraint(object, object.key.declared.named, {
							kind: "candidate",
							key: object.key.declared
						})
				}
			case "TableCheck":
				return constraint(
					object,
					object.check.kind === "declared"
						? object.check.named
						: this.#named(identity.generatedCheck(object.relation.name, reported)),
					otherRole
				)
			case "ClosedCheck":
				return constraint(
					object,
					this.#named(identity.generatedCheck(object.relation.name, reported)),
					otherRole
				)
			case "ForeignKey":
				return foreignKey(
					object,
					side(
						object.relation,
						this.#keyNames(
							object.relation,
							object.pairs.map((p) => p.source)
						)
					),
					side(
						object.target,
						this.#keyNames(
							object.target,
							object.pairs.map((p) => p.target)
						)
					),
					"scalar"
				)
			case "PeriodForeignKey":
				return foreignKey(
					object,
					side(
						object.relation,
						this.#keyNames(object.relation, [
							...object.pairs.map((p) => p.source),
							object.range.source
						])
					),
					side(
						object.target,
						this.#keyNames(object.target, [
							...object.pairs.map((p) => p.target),
							object.range.target
						])
					),
					"period"
				)
			case "LawColumn": {
				const { named, plan } = this.#planned(object.relation, object.column)
				return { object, named, plan, namespace: "column", owner: object.relation.ident }
			}
			case "ReverseIndex":
				return { object, namespace: "unnamed" }
		}
	}
}

/**
 * The laws a constraint's refusal names, of every law it serves (README: a refusal "names the rules it broke"): a key's
 * (a primary key, a UNIQUE, a WITHOUT OVERLAPS), every law it serves but a containment or a rule over a query whose
 * foreign key references it, which only that foreign key's refusal breaks and no duplicate does; every other
 * constraint's, all of them. A reference lands on a UNIQUE only where a key of its target holds it apart (plan.ts
 * keyHolds), which that UNIQUE serves first (`#implyingKey`), so a key's refusal names that key, never the reference
 * it holds the target apart for: a duplicate under a superkey a containment references names the key alone, as the
 * key's own UNIQUE does.
 */
const refusedLaws = (
	entry: Merged,
	lawOf: (law: LawId) => TheoryLaw
): readonly [LawId, ...Array<LawId>] => {
	const keyed =
		entry.kind === "primary" ||
		entry.object.kind === "Unique" ||
		entry.object.kind === "WithoutOverlaps"
	const [first, ...rest] = keyed
		? entry.laws.filter((law) => {
				const kind = lawOf(law).detail.kind
				return kind !== "containment" && kind !== "rule"
			})
		: entry.laws
	return first === undefined ? entry.laws : [first, ...rest]
}

/**
 * Whether a law is a key, a declared one, one over a projected side or one over a stored derived relation's fields,
 * whose violation an object it plans reports.
 */
const isKeyLaw = (law: TheoryLaw): boolean =>
	law.detail.kind === "key" || law.detail.kind === "projectedKey" || law.detail.kind === "storedKey"

/**
 * Each UNIQUE as the law model installs it, read over the placed plans in the order they are merged (key laws first):
 * a column set a key law plans keeps the order its first plan gives it, a declared key the order its plan gives it
 * (plan.ts keyedApart: its fields the primary key does not hold first); any other,
 * which only references land on, takes of the orders its plans name the one that leads the most of its relation's
 * reverse probes (plan.ts uniqueOrder), the first plan's at a tie, so a probe a UNIQUE can lead takes no B-tree of its
 * own, as the reference choice counts it (plan.ts takingShared). A UNIQUE over a primary key's set merges into the
 * primary key, seeded first, whatever its order. A column set is its KeyColumnSet over the columns as `resolve` names
 * them (ir/law.ts keyTuple), the one identity of a key the law model merges objects by (`nativeIdentity`), and two
 * columns are one where their native columns are (ir/law.ts sameNativeColumn).
 */
const uniqueOrders = (
	placed: ReadonlyArray<{ readonly plan: LawPlan; readonly natives: ReadonlyArray<PlacedNative> }>,
	resolve: (c: PlannedColumn) => NativeColumn
): ((
	unique: Extract<PlacedNative, { readonly kind: "Unique" }>
) => Extract<PlacedNative, { readonly kind: "Unique" }>) => {
	const setOf = (
		relation: RelationInfo | StoredDerivedRelation,
		columns: NonEmptyReadonlyArray<PlannedColumn>
	): KeyTuple => keyTuple(scalarKeySet(relation.name, mapNonEmpty(columns, resolve)))
	/** Each column set's orders in plan order, and whether a key law planned it first. */
	const sets = new TupleMap<
		KeyTuple,
		{
			readonly relation: string
			readonly keyed: boolean
			readonly orders: Array<NonEmptyReadonlyArray<PlannedColumn>>
		}
	>()
	/** Each relation's B-tree reverse probes, each column set once. */
	const probes = new Map<string, TupleMap<KeyTuple, NonEmptyReadonlyArray<PlannedColumn>>>()
	for (const { plan, natives } of placed) {
		for (const n of natives) {
			if (n.kind === "Unique") {
				const at = setOf(n.relation, n.columns)
				const known = sets.get(at)
				if (known === undefined) {
					sets.set(at, {
						relation: n.relation.name,
						keyed: isKeyLaw(plan.law),
						orders: [n.columns]
					})
				} else {
					known.orders.push(n.columns)
				}
			}
			if (n.kind === "ReverseIndex" && n.method === "btree") {
				probes
					.getOrInsertComputed(
						n.relation.name,
						() => new TupleMap<KeyTuple, NonEmptyReadonlyArray<PlannedColumn>>()
					)
					.set(setOf(n.relation, n.columns), n.columns)
			}
		}
	}
	const choose = uniqueOrder((a: PlannedColumn, b: PlannedColumn) =>
		sameNativeColumn(resolve(a), resolve(b))
	)
	const chosen = new TupleMap<KeyTuple, NonEmptyReadonlyArray<PlannedColumn>>()
	for (const [at, set] of sets) {
		const [first, ...rest] = set.orders
		if (first !== undefined && !set.keyed) {
			chosen.set(at, choose([first, ...rest], [...(probes.get(set.relation)?.values() ?? [])]))
		}
	}
	return (unique) => {
		const columns = chosen.get(setOf(unique.relation, unique.columns))
		return columns === undefined ? unique : { ...unique, columns }
	}
}

/**
 * A law column's statement (core/identity.ts LawColumnStatement) as `spell` spells it, its laws by `law`: a constant by
 * its target, field and value; a term by its kind, its field and its selection's conjuncts; a drawn column by its
 * family's slots, its family's law and its fold's. Under the schema's own spelling and its own laws, the statement its
 * identity is minted from (lawColumnIdentity); under the previous snapshot's names, the one it had there (restate.ts restatedLawColumn).
 */
export const lawColumnStatement = (
	plan: LawColumnPlan,
	spell: Spelling,
	law: (id: Identity<"law">) => Identity<"law">
): LawColumnStatement => {
	switch (plan.kind) {
		case "constant":
			return {
				kind: "constant",
				target: spell.relation(plan.target.name),
				field: spell.field(plan.target.name, plan.field.name),
				value: identityValueOf(spell.literal(plan.value, plan.field))
			}
		case "term": {
			const conjuncts = spell.conjuncts(plan.relation, plan.selection)
			return {
				kind: "term",
				term: { kind: plan.term.kind, field: spell.field(plan.relation.name, plan.term.field) },
				selection: conjuncts.map((c) => c.text),
				displays: conjuncts.map((c) => c.display)
			}
		}
		case "drawn":
		case "indexPred": {
			const named = plan.named
			const owner = spell.relation(named.owner)
			const count = spell.field(named.owner, named.count)
			const family = law(named.family)
			switch (named.kind) {
				case "next":
				case "index":
				case "predecessor":
					return { kind: named.kind, owner, count, family }
				case "before":
				case "after":
					return {
						kind: named.kind,
						owner,
						count,
						family,
						fold: law(named.fold),
						plane: named.plane
					}
			}
		}
	}
}

/** A law column's identity at the naming door, by what it is: its statement as the schema spells it, its laws its own
 * (`lawColumnStatement`). */
const lawColumnIdentity = (plan: LawColumnPlan): Identity<"lawColumn"> =>
	identity.lawColumn(lawColumnStatement(plan, ownSpelling, (id) => id))

/** The predicate with every field leaf of a domain type read as its base (Type.base), at any depth. A leaf already
 * under a base stays as it is. */
const baseLeaves = (
	predicate: ExprDesc,
	typeOf: (name: string) => ScalarType | undefined
): ExprDesc => {
	const walk = (d: ExprDesc): ExprDesc => {
		if (d.kind === "field") {
			const type = typeOf(d.field)
			return type?.domain !== undefined ? { kind: "base", arg: d } : d
		}
		return d.kind === "base" ? d : mapExprChildren(d, walk)
	}
	return walk(predicate)
}

const specialize = (
	theory: Theory,
	checked: CheckedSchema<RealityWorld>,
	cycles: CycleSource,
	discharge: RuleDischarge,
	keys: KeyLedger
): Result.Result<LawModel, CompileError> =>
	catchRefusal(() => new Specializer(theory, checked, cycles, discharge, keys).run())

/** Law specialization: an owned schema's CheckedTheory with every law lowered to its natives. It runs theory
 * normalization with the law identities the naming door gives (theory.ts lawIdentityOf), recognizes every normalized
 * law (`Recognizer`), and settles what depends on the whole schema at once:
 *
 * - Law columns: the guarded term of each selected side (plan.ts sideColumns) and each pred term is a STORED generated column of its relation, a
 *   constant selection of a target a STORED constant column of its source, and a family's ‹s›, counted index and
 *   hidden fold accumulators plain columns the host draws, each named once by what it is
 *   (identity.lawColumn) and lowered once over its table's row. The generated UNIQUE a reference needs is over exactly
 *   the target's columns, a constant selection's the target's fields then its selector fields. A generated unique
 *   whose column set is a declared key of the target is that key.
 * - Foreign key deferral: a family axis's is its own (the owner axis's where it carries copies immediate, a tree's from
 *   its plain group immediate, deferred where a refill writes around it, an ordered predecessor immediate, a counted
 *   predecessor and every last axis deferred), but an owner axis otherwise immediate that lies on a cycle of the
 *   foreign keys that order a write's statements is deferred, since a law's key closes that cycle with it. Any other
 *   foreign key, a PERIOD one included, is deferred exactly when a lawful final-state ChangeSet could break it in
 *   passing: when its target can be replaced at the referenced key, because the target has a field it does not
 *   reference as a plain column, so a put or a deletion and an addition at that key deletes the referenced row before
 *   inserting its replacement; or when it lies on a cycle of the foreign keys that order a write's statements, those
 *   and every family axis its family does not fix deferred, where neither side can be inserted first. A PERIOD foreign
 *   key references its target's range as a period, never as a plain column, so it is always deferred: the facts
 *   covering a referenced range can be replaced by others that still cover it, a range cut or split, and the target's
 *   WITHOUT OVERLAPS key admits the replacements only once the facts they overlap are deleted. Checked at the COMMIT
 *   alone, it orders no statement, so it is no edge of the cycles of the foreign keys that do (`fkEdges`), and a
 *   foreign key whose only cycle runs through a PERIOD one lies on none. Any role over the schema may write any
 *   ordinary relation, and roles are defined beside the schema, never in it, so the schema's own laws are the same
 *   whoever writes. Otherwise it is immediate, and so is the evidence it gives (theoryEvidence).
 * - Naming and the constraint-to-LawId map: every native object's installed identifier, minted at the naming door
 *   from its identity, and for each table constraint every law it discharges; a law column reports no violation, and
 *   an unnamed native has no identifier to report. A primary key native is the relation's declared primary key, which
 *   ownership named. A generated CHECK is named for its table and the law it specializes (identity.generatedCheck), so
 *   a law states one CHECK per table, the conjunction of every row condition it states there. A native object that
 *   discharges several laws is one object listing them all; its violation reports the first, a key law's when one
 *   plans it, since key laws are merged first, and a family axis's former's.
 * - Rules over queries: a containment into a key-shaped conjunction of stored relations (analysis/theory/laws.ts
 *   RuleLowering) is discharged by one deferred foreign key per match of its target's definition, each planned as the
 *   containment into a select() side it is (plan.ts #scalarContainment), and listed in the constraint map under the
 *   rule's law. Any other rule one of whose sides reads a derived relation is discharged by triggers, never by a native
 *   object: one deferred constraint trigger per ordinary relation it reads, all under one name, a check's own and any
 *   other rule's minted from its law (identity.lawTrigger), each running a function of its own
 *   (identity.lawFunction), and each listed in the constraint map under its table, so a violation it raises names the
 *   rule. A rule that reads closed relations alone is discharged by the migration, as every such law is.
 * - The DAG: the theory's lowered fold selections plus each declared and generated CHECK's predicate and each
 *   generated law column's value, each lowered here over its relation's row.
 *
 * - The whole schema: the model plans every law and holds every native an installation installs, every ordinary
 *   relation's and every stored derived relation's, whatever reads or writes it (Specializer.#held). A law's plan reads
 *   the law and the recognizer's indexes of every law, and its deferral its own plan and the cycles (CycleSource):
 *   planned from every law, or as generate recorded them.
 *
 * The law model of an owned schema under `cycles`, or the first refusal: a theory refusal or a law shape the
 * compiler does not admit (UnsupportedLawFamily), each refused in place of every unrepresentable key met before it
 * (core/canonical.ts metFirst). An unrepresentable key refuses nothing here: the model carries every one it met, its
 * owned schema's and its own (`unrepresentable`), for its reader to refuse all at once. The theory is normalized once and each law
 * it plans planned once: the cycles settle foreign key deferral, the objects' enforcement the laws held at every
 * statement (immediateOf), and specialization states the evidence each law gives with that validity context
 * (theoryEvidence). */
export const compileLaws = (
	owned: Owned,
	cycles: CycleSource
): Result.Result<LawModel, CompileError> =>
	levelLaws(owned, cycles, { kind: "analyzed", reach: noServedReach })

/**
 * compileLaws's law model of `owned`, its checked schema read as `reading` says (analysis/schema.ts checkedReality,
 * RealityReading): analyzed under what the programs it serves reach, or a level's within its installation, the
 * installation's reading of each relation held by reference.
 */
export const levelLaws = (
	owned: Owned,
	cycles: CycleSource,
	reading: RealityReading
): Result.Result<LawModel, CompileError> => dischargedLaws(owned, cycles, "native", reading)

/**
 * The law model of an owned schema as the law oracle's conservative installation holds it (program/install.ts
 * conservativeInstallation): compileLaws's, its cycles planned from every law, with every rule over a query discharged
 * by its triggers, a rule that lowers to foreign keys among them, so its laws are the same laws under the same
 * identities.
 */
export const conservativeLaws = (owned: Owned): Result.Result<LawModel, CompileError> =>
	dischargedLaws(owned, { kind: "planned" }, "triggers", {
		kind: "analyzed",
		reach: noServedReach
	})

/** The law model of `owned` under `cycles`, its checked schema read as `reading` says, its rules over queries that lower to foreign keys discharged as `discharge` says. */
const dischargedLaws = (
	owned: Owned,
	cycles: CycleSource,
	discharge: RuleDischarge,
	reading: RealityReading
): Result.Result<LawModel, CompileError> => {
	const keys = new KeyLedger(owned.unrepresentable)
	return keys.first(
		Result.flatMap(checkedReality(owned, reading), (checked) =>
			Result.flatMap(buildTheory(checked), (theory) =>
				specialize(theory, checked, cycles, discharge, keys)
			)
		)
	)
}

/**
 * Every law the model still discharges by deferred constraint triggers, once rules that lower to foreign keys are
 * lowered, whose trigger fires on `relation` or whose query reads it: on either side, by a match or a negation, at any
 * depth of the derived relations it reads (analysis/theory/query.ts ruleReads), so a superset only of the laws a write
 * of `relation` or a read of it by a trigger can involve. Empty exactly when every law over `relation` is native, a
 * key, a CHECK, a domain or a foreign key, a lowered rule's among them, and no remaining trigger reads it. Each law
 * comes with its rule's witnesses (analysis/theory/query.ts witnesses), what the borrow rules judge a writer of it by
 * (analysis/isolation/borrows.ts).
 */
export const triggerLawsOver = (model: LawModel, relation: string): ReadonlyArray<TriggerLaw> =>
	model.rules.flatMap((r) => (r.law.reads.has(relation) ? [r.trigger] : []))

/**
 * What holds a rule's occurrences at a write's key (analysis/isolation/facts.ts LawHolding): the declared unit every
 * relation a whole rule reads sits in at its unit, as its discharge decided it (analysis/theory/query.ts WholeRule
 * `declared`, by the schema's region facts' membership, the owned schema's and each stored relation's declared unit);
 * a probed rule, or a whole rule no declared unit holds, is probed.
 */
const lawHolding = (rule: QueryRule): LawHolding => {
	if (rule.kind !== "whole") {
		return probedLaw
	}
	switch (rule.declared.kind) {
		case "unit":
			return rule.declared
		case "none":
			return probedLaw
	}
}

const probedLaw: LawHolding = Object.freeze({ kind: "probed" })
