import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { type SchemaContainments, viewDependencies } from "#compiler/analysis/derived/drawn.ts"
import { inferredFields } from "#compiler/analysis/derived/fields.ts"
import {
	type DerivedKeyLayout,
	derivedKeyLayout,
	oneColumnKeyRepresentable
} from "#compiler/analysis/derived/keys.ts"
import { inheritedKeys } from "#compiler/analysis/logical/derived.ts"
import { type AdmittedQuery, checkDefinition, type StatedImport } from "#compiler/check/index.ts"
import type { SchemaReading } from "#compiler/check/schema.ts"
import type { CheckSession } from "#compiler/check/session.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import { type CompileError, derivedRefused, ruleRefused } from "#compiler/core/errors.ts"
import { declaredFieldName, type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import {
	type DeclaredName,
	DeclaredNamespace,
	type Identity,
	identifierOf,
	identity,
	type StoredOrigin
} from "#compiler/core/identity.ts"
import type { ConstraintName } from "#compiler/core/ids.ts"
import { labeledChildLoc, type SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { candidateKeyFields, type FieldDesc, type QueryDesc } from "#compiler/ir/desc.ts"
import {
	classMembers,
	type KeyProof,
	type ViewAlternative,
	type ViewKey,
	type ViewRead,
	viewAlternatives
} from "#compiler/ir/keys.ts"
import {
	type Card,
	type DeclaredKey,
	type HeadingColumn,
	keptRowsOf,
	type RelNode,
	type RootedDag
} from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { unitColumns } from "#compiler/ir/unit-bound.ts"
import {
	analyzeLogical,
	keptNodes,
	type LogicalAnalysis,
	type SharedAnalyses
} from "#compiler/logical/annotate.ts"
import { derivedKeyPremise, storedKeyPremise } from "#compiler/logical/props.ts"
import { ownedDeclarations } from "#compiler/schema/field-desc.ts"
import type { Owned, OwnedRelation } from "#compiler/schema/own.ts"
import { attachesHeading } from "#compiler/schema/walk.ts"

export interface DerivedRelationAnalysis {
	readonly name: string
	/** Its stored table's identity, its canonical form's (DerivedSubject, core/identity.ts identity.view). */
	readonly table: Identity<"view">
	/** The derived level: 1 over base relations, n + 1 over a level-n derived relation. */
	readonly level: number
	/** The stored, closed and derived relations the definition reads, sorted. */
	readonly reads: ReadonlyArray<string>
	readonly loc: SourceLoc
	/** The definition as checked (DerivedDefinition `checked`), its table's: with its unit's heads where its holding
	 * extends it (storage.ts). What its fill, record and refill lower, the lowering annotating it after: its nodes are
	 * its imports' forms (ir/derived.ts storedForms), so each reads each stored import by its table. */
	readonly query: AdmittedQuery
	/** That definition as its check stated it (DerivedDefinition `stated`): what its table means
	 * (physical/derived/meaning.ts), which no change to how a merge settles a term moves. */
	readonly stated: RootedDag
	/** The definition's heading: the relation's columns, in canonical order, at least one (an empty heading is
	 * refused), each a declared name of the view (`declaredHeading`) with its inferred field descriptor. */
	readonly heading: NonEmptyReadonlyArray<DerivedColumn>
	/** The inherited keys, narrowest first, each with its unique index's B-tree layout and name. */
	readonly keys: ReadonlyArray<DerivedKey>
	/** Its table's primary key, led by its unit's fields, laid out within the B-tree limit (`StoredPrimaryKey`). */
	readonly primary: StoredPrimaryKey
	/** Whether the one key is the whole heading because nothing narrower is proven. */
	readonly wholeHeading: boolean
	/** The definition's cardinality: at most one fact for an aggregate over no group key. */
	readonly card: Card
	/** The view as a Base over it reads it: the definition's heading and the inherited keys, each resting on its unique
	 * index, which the checker stamps on every Base over it. */
	readonly read: ViewRead
}

/**
 * An inherited key with its unique index's B-tree layout, its name, which the naming door gives the view's key over
 * its fields (core/identity.ts derivedKey), and the proof the definition gives it: the one name every reader gives the
 * view's key index, and what the index rests on, which the snapshot records.
 */
interface DerivedKey extends DerivedKeyLayout {
	readonly index: ConstraintName
	readonly proof: KeyProof
	/**
	 * The alternatives a Base over the view states beside the key (ir/keys.ts ViewKey alternatives): its proof's, and,
	 * where it is one alternative from its root's own key, an unrepresentable one no index holds, its root's too, so
	 * that key is a key of the view through this key's index.
	 */
	readonly alternatives: ReadonlyArray<ViewAlternative>
}

/**
 * A stored relation's primary key, led by the fields its head delivers its unit at (ir/unit.ts StoredUnit `fields`), so
 * the upkeep's delete of its rows at a unit, and every read of them at one, a stored relation's above it among them, is
 * a range of the key's index: `proven`, the first of its proven keys, narrowest first, that holds every unit field, its
 * fields reordered unit first, whose layout is that key's, an entry's bytes being a function of its column set
 * (schema/representability.ts btreeEntryBytes); or `superkey`, where none holds them, the unit's fields and then the
 * narrowest key's others, a superkey of it, laid out on its own, since a set of two parts that each fit may not.
 * `named` are the fields the key is named by (core/identity.ts derivedKey): a proven key's own, which name its unique
 * index for every reader (laws/model/catalog.ts derivedEvidence), or the superkey's in the heading's order, the code
 * point order of their names, as a proven key's stand, so a superkey and the proven key of the same fields it stands for
 * where a proven key narrower than both appears are one name, one installed key. Every proven key but a `proven` one
 * keeps a unique index of its own.
 */
export type StoredPrimaryKey =
	| {
			readonly kind: "proven"
			readonly fields: NonEmptyReadonlyArray<FieldName>
			readonly named: NonEmptyReadonlyArray<FieldName>
			readonly key: DerivedKey
	  }
	| {
			readonly kind: "superkey"
			readonly fields: NonEmptyReadonlyArray<FieldName>
			readonly named: NonEmptyReadonlyArray<FieldName>
			readonly of: DerivedKey
			/** The largest B-tree entry its unique index can hold. */
			readonly btreeBytes: number
	  }

/** `fields` led by the unit's fields `unit`: the unit's, then the others in their order. */
const unitLed = (
	unit: ReadonlyArray<FieldName>,
	fields: NonEmptyReadonlyArray<FieldName>
): NonEmptyReadonlyArray<FieldName> =>
	isNonEmpty(unit)
		? extendNonEmpty(
				unit,
				fields.filter((f) => !unit.includes(f))
			)
		: fields

/**
 * The primary key of a stored relation of the heading `columns` and the proven keys `keys`, narrowest first, at its
 * unit's fields `unit` (StoredPrimaryKey), none for one frozen at the installation, whose primary key is its narrowest;
 * or the refusal of a superkey whose unique index entry is unrepresentable (DerivedRefusal `unitKey`).
 */
const storedPrimaryKey = (
	relation: string,
	at: SourceLoc,
	columns: NonEmptyReadonlyArray<DerivedColumn>,
	keys: NonEmptyReadonlyArray<DerivedKey>,
	unit: ReadonlyArray<FieldName>
): Result.Result<StoredPrimaryKey, CompileError> => {
	const holding = keys.find((k) => unit.every((f) => k.fields.includes(f)))
	if (holding !== undefined) {
		return Result.ok({
			kind: "proven",
			fields: unitLed(unit, holding.fields),
			named: holding.fields,
			key: holding
		})
	}
	const [narrowest] = keys
	const fields = unitLed(unit, narrowest.fields)
	const column = (f: FieldName): DerivedColumn =>
		defined(
			columns.find((c) => c.name === f),
			`the unit field ${f} of ${relation}'s heading`
		)
	const layout = derivedKeyLayout(mapNonEmpty(fields, column))
	if (!layout.ok) {
		return Result.err(
			derivedRefused(at, {
				kind: "unitKey",
				relation,
				key: fields,
				unit,
				fault: layout.error
			})
		)
	}
	return Result.ok({
		kind: "superkey",
		fields,
		named: sortNonEmpty(fields, compareStrings),
		of: narrowest,
		btreeBytes: layout.value.btreeBytes
	})
}

/**
 * A derived relation's inherited keys as a Base over its view reads them: each resting on its view's unique index, with
 * the columns its definition makes equal to its fields.
 */
const viewKeysOf = (
	relation: string,
	table: Identity<"view">,
	keys: ReadonlyArray<DerivedKey>
): ReadonlyArray<ViewKey> =>
	keys.map((k) => ({
		fields: k.fields,
		premises: [derivedKeyPremise(relation, table, k.fields)],
		context: "immediate",
		members: classMembers(k.proof),
		alternatives: k.alternatives
	}))

/** A derived relation as ownership resolved it. */
export type OwnedDerived = Extract<OwnedRelation, { readonly kind: "derived" }>

/**
 * What a derived analysis is of: a canonical relation (analysis/derived/canonical.ts), named or anonymous. Its name,
 * a named relation's declared name, the API's alias of its canonical relation, or an anonymous one's canonical name;
 * where its definition was written; its table's identity, its canonical form's, whether or not it is stored; its
 * derived level, one past every derived relation it reads; the relations its definition reads, sorted; and its
 * definition.
 */
export interface DerivedSubject {
	readonly name: string
	readonly loc: SourceLoc
	readonly table: Identity<"view">
	/** The origin its table is named after (core/identity.ts StoredOrigin), which the snapshot records with it. */
	readonly origin: StoredOrigin
	readonly level: number
	readonly reads: ReadonlyArray<string>
	readonly query: QueryDesc
}

/** What a stored table's definition cannot have on its delivered rows. */
type Obstacle = "attachment" | "headingGroups"

/**
 * Each obstacle's refusal of a definition at `at`, a rule the types name too (types/derived/derived.ts DefinitionShape):
 * an attachment, a nested set per fact, where a stored table holds flat facts; a union of several heading groups.
 */
const obstacleRefusals: { readonly [O in Obstacle]: (at: SourceLoc) => CompileError } = {
	attachment: (at) =>
		ruleRefused(
			at,
			"a derived definition attaches no nested query: a stored table holds flat facts"
		),
	headingGroups: (at) =>
		ruleRefused(at, "a derived definition has one heading: a stored table holds one heading group")
}

/**
 * The first obstacle on the delivered rows of the definition `query` checked to `root`: an attachment its own stages
 * deliver (schema/walk.ts attachesHeading), which a closed import of it carries beside its node and never in it
 * (check/checker.ts StageOut carries); else a union of several heading groups on the spine of nodes whose rows are their
 * input's rows under the same heading (rel.ts keptRowsOf, the spine lower/conservative/deliver.ts delivers), and every
 * arm of a union of one heading group. An attachment of a query it imports is read as its parent, whose heading is the
 * consumer's, so it changes nothing the view stores.
 */
const spineObstacle = (query: QueryDesc, root: RelNode): Obstacle | undefined => {
	if (attachesHeading(query)) {
		return "attachment"
	}
	const seen = new Set<RelNode>()
	const queue: Array<RelNode> = [root]
	for (let node = queue.pop(); node !== undefined; node = queue.pop()) {
		if (seen.has(node)) {
			continue
		}
		seen.add(node)
		if (node.kind === "Union" && node.groups.length > 1) {
			return "headingGroups"
		}
		if (node.kind === "Union") {
			appendAll(
				queue,
				node.groups.flatMap((g) => g.arms)
			)
		}
		const kept = keptRowsOf(node)
		if (kept !== undefined) {
			queue.push(kept.input)
		}
	}
	return undefined
}

/** A column of a view's heading whose name is a declared name of the view, its column's. */
export type DeclaredColumn = HeadingColumn & { readonly name: DeclaredName }

/** A column of a derived relation's heading, with its inferred field descriptor. */
export type DerivedColumn = DeclaredColumn & { readonly desc: FieldDesc }

/**
 * A view's heading declared into its namespace of columns (core/identity.ts DeclaredNamespace): a derived relation's or
 * a role query entry's fields are declared names, each its view column's identifier, so a name the rule refuses
 * (MalformedDescription) and two that convert alike (IdentifierCollision) are refused, each at its field of `relation`;
 * a closed-id column takes its decoded column beside it (DeclaredNamespace declareClosedId), refused past
 * PostgreSQL's identifier (DecodedColumnTooLong) or where another column is named as it.
 */
const declaredHeading = (
	relation: string,
	heading: NonEmptyReadonlyArray<HeadingColumn>,
	loc: SourceLoc
): Result.Result<NonEmptyReadonlyArray<DeclaredColumn>, CompileError> =>
	catchRefusal(() => {
		const columns = DeclaredNamespace.columns(`relation ${relation}'s field`)
		return mapNonEmpty(heading, (c): DeclaredColumn => {
			const at = labeledChildLoc(loc, c.name, `field ${relation}.${c.name}`)
			const name = unwrap(
				baseOf(c.type).carrier === "code"
					? columns.declareClosedId(c.name, relation, at)
					: columns.declare(c.name, "field", at)
			)
			return { ...c, name: declaredFieldName(name) }
		})
	})

/** A definition checked and analyzed, its rows one heading of declared names. */
export interface AnalyzedDefinition {
	readonly checked: AdmittedQuery
	readonly root: RelNode
	readonly analyzed: LogicalAnalysis
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
	readonly declared: NonEmptyReadonlyArray<DeclaredColumn>
}

/** A definition checked (check/index.ts AdmittedQuery), with its root and its heading, one column at least. */
export interface ShapedDefinition {
	readonly checked: AdmittedQuery
	readonly root: RelNode
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
}

/**
 * The checked definition `checked` of the query `query`, refused at `at` where its delivered rows carry an
 * attachment or several heading groups (spineObstacle) or its heading is empty: the shape every derived definition
 * has, as its type says (types/derived/derived.ts DefinitionShape), whether or not anything stores its rows.
 */
const definitionShape = (
	checked: AdmittedQuery,
	query: QueryDesc,
	at: SourceLoc
): Result.Result<ShapedDefinition, CompileError> => {
	const root = checked.dag.root
	const obstacle = spineObstacle(query, root)
	if (obstacle !== undefined) {
		return Result.err(obstacleRefusals[obstacle](at))
	}
	const heading = root.heading
	if (!isNonEmpty(heading)) {
		return Result.err(ruleRefused(at, "a derived definition has at least one field"))
	}
	return Result.ok({ checked, root, heading })
}

/**
 * The definition `query` (a role's reading of a derived relation, or a world entry's,
 * `label` naming it to the checker), checked in `session` and shaped (`definitionShape`).
 */
export const shapedDefinition = (
	schema: SchemaReading,
	label: string,
	query: QueryDesc,
	at: SourceLoc,
	session: CheckSession
): Result.Result<ShapedDefinition, CompileError> =>
	Result.flatMap(checkDefinition(schema, label, query, session), (checked) =>
		definitionShape(checked, query, at)
	)

/**
 * The definition `query` of the relation `relation` shaped (`shapedDefinition`) in `session`, analyzed through
 * `analyses`, a store under the evidence a view's keys give (queryEvidence), and its heading declared
 * (declaredHeading): a role's query entries are checked in one session and analyzed through one store
 * (analysis/schema.ts CheckedSchema), so an import two of them read is one node of both, annotated once.
 */
export const analyzedDefinition = (
	schema: SchemaReading,
	label: string,
	query: QueryDesc,
	relation: string,
	at: SourceLoc,
	session: CheckSession,
	analyses: SharedAnalyses
): Result.Result<AnalyzedDefinition, CompileError> => {
	const shaped = shapedDefinition(schema, label, query, at, session)
	if (!shaped.ok) {
		return shaped
	}
	const { checked, root, heading } = shaped.value
	const analyzed = analyzeLogical(checked.dag, analyses, keptNodes([root]))
	if (!analyzed.ok) {
		return analyzed
	}
	return Result.map(declaredHeading(relation, heading, at), (declared) => ({
		checked,
		root,
		analyzed: analyzed.value,
		heading,
		declared
	}))
}

/**
 * A derived relation's definition as every reader reads it, whatever the installation infers of its storage: checked and
 * shaped (`shapedDefinition`), analyzed under the evidence a view's keys give (queryEvidence), and read as a Base over
 * the relation reads it (`read`): its heading and every key its rows are proven to have, narrowest first, each on its
 * proof's own grounds (`provenKey`). The checker reads a derived relation by this read, stored or live, so no verdict
 * reads its storage; the lowering alone reads its rows from its table or from this definition (ir/derived.ts).
 */
export interface DerivedDefinition {
	readonly checked: AdmittedQuery
	/** Its DAG as its check stated it (check/complete.ts statedRoot): what its table means (physical/derived/meaning.ts). */
	readonly stated: RootedDag
	readonly root: RelNode
	readonly analyzed: LogicalAnalysis
	readonly heading: NonEmptyReadonlyArray<HeadingColumn>
	readonly read: ViewRead
}

/**
 * A key a derived relation's rows are proven to have, as a Base over it states it: on its proof's grounds, the premises
 * and the evidence context its definition derives it in, with the columns standing for its fields and the alternatives
 * of its factors.
 */
const provenKey = (key: { readonly columns: DeclaredKey; readonly proof: KeyProof }): ViewKey => ({
	fields: key.columns,
	premises: key.proof.premises,
	context: key.proof.context,
	members: classMembers(key.proof),
	alternatives: viewAlternatives(key.proof)
})

/**
 * A definition rooted at `root` as a Base over it reads it (ViewRead): its heading, each of `keys` on its proof's grounds
 * (`provenKey`), the dependencies its columns hold read over the schema's declared containments `schema` (drawn.ts
 * viewDependencies), and the unit key its definition proves of its heading (ir/unit-bound.ts unitColumns): a derived
 * relation's read and a world relation's.
 */
export const definitionRead = (
	schema: SchemaContainments,
	root: RelNode,
	heading: NonEmptyReadonlyArray<HeadingColumn>,
	keys: ReadonlyArray<{
		readonly columns: NonEmptyReadonlyArray<HeadingColumn>
		readonly proof: KeyProof
	}>
): ViewRead => ({
	heading,
	keys: keys.map((k) =>
		provenKey({ columns: mapNonEmpty(k.columns, (c) => c.name), proof: k.proof })
	),
	determined: viewDependencies(schema, root),
	unit: unitColumns(
		root,
		heading.map((c) => c.name)
	)
})

/**
 * Whether a key over `fields` of a derived relation its definition reads as `read` is one the definition proves: the
 * fields hold one of its proven keys, which a key over more fields than it holds of the same rows. Its proven keys are
 * never none, a definition of one heading group proving its whole heading where nothing narrower is (logical/derived.ts
 * inheritedKeys), so the fields of its whole heading hold one, and an aggregate's groups hold its group key. Such a key
 * holds of every database, over any selection of the facts as over all of them, so it is no law (analysis/theory/laws.ts
 * `#key`), live or stored alike, and nothing judges it: metis's RecordingStart, keyed by its whole heading, held a law
 * whose triggers read both its arms and refused a borrow at every write of either for a law no database breaks. A stored
 * relation's table keeps a unique index on the key the definition proves (analysis/derived/storage.ts
 * storedSecondaryKeys), so its view needs no key of its own for it (`storedRead`).
 */
export const provesKey = (read: ViewRead, fields: ReadonlyArray<string>): boolean =>
	read.keys.some((k) => k.fields.every((f) => fields.includes(f)))

/**
 * A stored derived relation's view as a Base over its table reads it: its definition's proven keys and each key a law
 * states of its fields, every fact read (ir/desc.ts candidateKeyFields), which the law model installs as a UNIQUE of its
 * table (laws/model/plan.ts storedKey) and the theory states as its evidence (analysis/theory/theory.ts
 * storedKeyEvidence): a key of the view on that constraint, immediate, as a stored relation's declared key is. One status a
 * sitting, which metis's laws state of its stored statuses, keys a sitting's status by the sitting, where its definition
 * proves the sitting and the status together alone. A key its definition proves (`provesKey`) is no law, so it adds
 * none. Narrowest first.
 */
export const storedRead = (owned: Owned, relation: string, read: ViewRead): ViewRead => {
	const declared = owned.statements.flatMap(({ statement: s }) => {
		const fields =
			s.kind === "key" && s.key.kind === "projected" && s.side.relation === relation
				? candidateKeyFields(s.side)
				: undefined
		return fields === undefined || provesKey(read, fields)
			? []
			: [mapNonEmpty(fields, statedFieldName)]
	})
	if (!isNonEmpty(declared)) {
		return read
	}
	const keys = [
		...read.keys,
		...declared.map((fields): ViewKey => ({
			fields,
			premises: [storedKeyPremise(relation, fields, false)],
			context: "immediate",
			members: [],
			alternatives: []
		}))
	].toSorted((a, b) => a.fields.length - b.fields.length)
	return { ...read, keys }
}

/**
 * The definition of the canonical relation `subject` as every reader reads it (DerivedDefinition), from `checked`, the
 * closed import of its query its readers read (check/index.ts checkClosedImport), analyzed in `analyses`, the analyses
 * of the schema's definitions, which annotate each closed import once however many definitions read it, the
 * dependencies its columns hold read over the schema's declared containments `schema` (drawn.ts viewDependencies);
 * or the first refusal of a definition no derived relation may have (`definitionShape`) or of its analysis.
 */
export const derivedDefinition = (
	schema: SchemaContainments,
	subject: DerivedSubject,
	{ checked, stated }: StatedImport,
	analyses: SharedAnalyses
): Result.Result<DerivedDefinition, CompileError> =>
	Result.flatMap(definitionShape(checked, subject.query, subject.loc), ({ root, heading }) =>
		Result.map(analyzeLogical(checked.dag, analyses, keptNodes([root])), (analyzed) => {
			const props = defined(analyzed.props.get(root), "a definition's root, kept")
			return {
				checked,
				stated,
				root,
				analyzed,
				heading,
				read: definitionRead(
					schema,
					root,
					heading,
					inheritedKeys(root, heading, props.keys, props.prove, () => true)
				)
			}
		})
	)

/**
 * One derived relation of a checked schema, analyzed against the relations it holds so far, or the first refusal.
 *
 * Derived relation analysis: each definition checked, its fields inferred and its keys inherited.
 *
 * A derived relation is a stored query. The checked schema analyzes its derived relations in level order when it is
 * built (analysis/schema.ts), so a definition that reads a lower level sees that level's inherited keys, stamped on each
 * Base over it, and the analysis records:
 *
 * - its checked definition (check/), a parameterless Query over the levels below it whose root is one heading group:
 *   ownership refuses a parameter and a definition over its own level or above, and the analysis a heterogeneous
 *   union (below).
 *   The definition is annotated under the evidence that keys a Base over a view by its stamped keys
 *   (logical/annotate.ts queryEvidence), so a Base over a lower derived relation is keyed as its unique indexes are;
 * - its heading and the inferred field descriptor of each column (fields.ts);
 * - its inherited keys: the root's minimal candidate keys, each in heading order, narrowest first and then by heading
 *   position, none implied by a narrower one, or the whole heading when nothing narrower is proven
 *   (analysis/logical/derived.ts inheritedKeys), each passing
 *   the B-tree representability check of its unique index (keys.ts). A definition of at most one fact proves the
 *   empty key, so its one key is its first representable column in heading order, never the whole heading;
 * - the view as a Base over it reads it (`read`): the definition's heading and the inherited keys.
 *
 * It refuses, each at the derived relation's location:
 *
 * - an attachment on the definition's delivered rows (Refused, as the types refuse it): an attached relation is a
 *   nested set per fact, and a stored table holds flat facts, so the heading the view would hold is not the
 *   query's;
 * - a union of several heading groups as the definition (Refused, as the types refuse it): a view has one heading,
 *   and a union of different headings is delivered one statement per group;
 * - a definition with an empty heading (Refused, as the types refuse it): its relation is the unit relation, true or
 *   false, and its table's primary key has at least one column;
 * - a heading whose names are no declared names of one view (`declaredHeading`): a name the declared-name rule refuses
 *   (MalformedDescription), or two that convert to one column (IdentifierCollision), each at its field;
 * - an inherited key, or the full-heading fallback, whose unique index entry can exceed PostgreSQL's B-tree limit
 *   (UnrepresentableKey: inheritedKey, wholeHeading, oneFact), but one an indexed key listed from the same root proof
 *   stands one alternative from (analysis/logical/derived.ts InheritedKey root), which needs no index of its own: a
 *   Base over the view states it beside that key (ir/keys.ts ViewKey alternatives, DerivedKey alternatives), on that
 *   key's index, as the texts a key's generated digests read (ir/keys.ts GeneratedRead) are a key of the view through
 *   the digests' index.
 *
 * Definitions outside the levels below (MalformedDescription) are refused by ownership (schema/own.ts), before any
 * definition is read. The checked schema reads every derived relation's definition (`derivedDefinition`), refusing one
 * no derived relation may have, and analyzes this, its table, only where its definition is unit-local
 * (analysis/derived/storage.ts), reading a refusal of it as a reason to keep it live: its table could not hold its rows,
 * while its definition is still read.
 *
 * Derived relations: field inference and key inheritance. The keys a query over a derived relation relies on are the
 * same ones (ir/rel.ts ViewBase view).
 */
export const analyzeDerivedRelation = (
	schema: SchemaReading,
	subject: DerivedSubject,
	definition: DerivedDefinition,
	unit: ReadonlyArray<FieldName>
): Result.Result<DerivedRelationAnalysis, CompileError> => {
	const { name, loc } = subject
	const at = loc
	const { checked, root, analyzed, heading } = definition
	const declaredResult = declaredHeading(name, heading, at)
	if (!declaredResult.ok) {
		return declaredResult
	}
	const declared = declaredResult.value
	const props = defined(analyzed.props.get(root), "a definition's root, kept")
	const all = mapNonEmpty(heading, (c) => c.name)
	const described = inferredFields(name, declared, ownedDeclarations(schema.owned))
	if (!described.ok) {
		return described
	}
	const columns = described.value
	const keySets = inheritedKeys(
		definition.root,
		columns,
		props.keys,
		props.prove,
		oneColumnKeyRepresentable
	)
	/** At most one fact: any one field is a key, and the first representable one was chosen (keys.ts). */
	const oneFact = props.keys.some((k) => k.key.length === 0)
	if (oneFact) {
		const first = derivedKeyLayout([columns[0]])
		if (!first.ok && !columns.some(oneColumnKeyRepresentable)) {
			return Result.err(
				derivedRefused(at, {
					kind: "oneFact",
					relation: name,
					fields: all,
					fault: first.error
				})
			)
		}
	}
	const wholeHeading =
		!oneFact && keySets.length === 1 && keySets[0]?.columns.length === columns.length
	const laid = keySets.map((key) => ({ key, layout: derivedKeyLayout(key.columns) }))
	/** The roots whose own key is unrepresentable: each indexed key listed from it states the root's alternatives. */
	const skipped = new Set<KeyProof>()
	for (const { key, layout } of laid) {
		/** A key one alternative from an indexed key of its root is a key of the view through that key's index. */
		const stated = laid.some((other) => other.layout.ok && other.key.root === key.root)
		if (!layout.ok && !stated) {
			return Result.err(
				derivedRefused(at, {
					kind: wholeHeading ? "wholeHeading" : "inheritedKey",
					relation: name,
					key: mapNonEmpty(key.columns, (c) => c.name),
					fault: layout.error
				})
			)
		}
		if (!layout.ok && key.proof === key.root) {
			skipped.add(key.root)
		}
	}
	const keys: Array<DerivedKey> = laid.flatMap(({ key, layout }): ReadonlyArray<DerivedKey> => {
		if (!layout.ok) {
			return []
		}
		return [
			{
				...layout.value,
				index: identifierOf(
					identity.derivedKey(
						name,
						subject.table,
						mapNonEmpty(key.columns, (c) => c.name)
					)
				),
				proof: key.proof,
				alternatives: skipped.has(key.root)
					? [...viewAlternatives(key.proof), ...viewAlternatives(key.root)]
					: viewAlternatives(key.proof)
			}
		]
	})
	if (!isNonEmpty(keys)) {
		return defect("the proven keys of a derived relation, its heading's at least")
	}
	const primary = storedPrimaryKey(name, at, columns, keys, unit)
	if (!primary.ok) {
		return primary
	}
	return Result.ok({
		name,
		table: subject.table,
		level: subject.level,
		reads: subject.reads,
		loc,
		query: checked,
		stated: definition.stated,
		heading: described.value,
		keys,
		primary: primary.value,
		wholeHeading,
		card: props.card,
		read: {
			heading,
			keys: viewKeysOf(name, subject.table, keys),
			determined: definition.read.determined,
			unit: definition.read.unit
		}
	})
}
