import { builder } from "#compiler/core/builder.ts"
import { recordsBuilder, recordsFactsOver, recordsQueryOver } from "#compiler/program/records.ts"
import { derivedBuilder } from "#compiler/schema/relation.ts"
import type {
	CheckedDefinition,
	DefinitionQuery,
	DefinitionKeys,
	DefinitionLevel,
	DefinitionRelations,
	DefinitionView,
	Derived,
	RuleReadOf,
	DerivedConstructor
} from "#compiler/types/derived/derived.ts"
import type { HeadOf, ImmediateHeadOf } from "#compiler/types/query/query.ts"
import type {
	AnyRecords,
	OwnerFacts,
	RecordApart,
	RecordChildren,
	RecordedQuery,
	RecordFields,
	RecordLaws,
	RecordOwner,
	Records,
	RecordsInsert,
	RecordsQuery
} from "#compiler/types/schema/records.ts"
import type { DistinctFields, KeyFieldOf, RelationName } from "#compiler/types/schema/relation.ts"

export {
	check,
	closed,
	contained,
	context,
	counted,
	type DerivedNamer,
	derivedName,
	derivedRoster,
	empty,
	entered,
	exited,
	fin,
	fold,
	fn,
	fragment,
	key,
	law,
	Monoid,
	mirrors,
	mutable,
	on,
	ordered,
	pred,
	race,
	relation,
	role,
	row,
	rows,
	schema,
	select,
	step,
	series,
	slots,
	tree,
	unit
} from "#compiler/schema/api.ts"
export {
	conversionOf,
	type InstallationKey,
	type InstallationKeyFault,
	installationKeyFaultText,
	internalsSchemaNameOf,
	type NameFault,
	nameFaultText,
	parseDeclaredName,
	parseInstallationKey
} from "#compiler/core/identity.ts"
export {
	roleSchemaNameOf,
	type RoleViewSchema,
	schemaNameOf,
	wholeSchemaNameOf
} from "#compiler/program/names.ts"
export type { DerivedNamingInput } from "#compiler/schema/relation.ts"
export type { LawNamed } from "#compiler/core/phantom.ts"
export { login, loginConnections } from "#compiler/program/workload/login.ts"
export {
	insertableNamesOf,
	wholeEntriesOf,
	wholeWritesOf,
	writableNamesOf,
	writesUnder
} from "#compiler/schema/world.ts"
export type { AnyDerived, Derived } from "#compiler/types/derived/derived.ts"
export type {
	AnyRecords,
	GeneratedRecords,
	OwnerParams,
	RecordedQuery,
	RecordFields,
	RecordOwner,
	Records,
	RecordsQuery,
	StoredField,
	StoredFieldsOf
} from "#compiler/types/schema/records.ts"
export type {
	AnyFunction,
	AnyRow,
	AnyRows,
	DeclaredFunction,
	FunctionBody,
	FunctionType,
	Row,
	Rows
} from "#compiler/types/schema/function.ts"
export type { DeclaredLanguage, FunctionVolatility } from "#compiler/core/function.ts"
export type {
	AnyFamily,
	AnyFin,
	AnyMonoid,
	AnyTransition,
	TransitionKind,
	Check,
	Containment,
	Counted,
	Empty,
	Fin,
	Fold,
	Key,
	KeyFieldsOf,
	KeyValues,
	Mirrors,
	Mutable,
	Pred,
	Race,
	RelationOfKey,
	RowScalars,
	Selection,
	Series,
	Side,
	SlotField,
	Statement,
	Transition,
	Tree,
	Unit
} from "#compiler/types/schema/statements.ts"

export type {
	AnyClosed,
	AnyClosedRelation,
	AnyRelation,
	AnyRoster,
	ClosedRelation,
	Fact,
	HeadingOf,
	NameOf,
	Relation,
	RelationName,
	Roster
} from "#compiler/types/schema/relation.ts"

export type {
	AnyContext,
	AnyLogin,
	AnyLoginRole,
	AnyRole,
	AnyWorld,
	Context,
	ContextField,
	ContextsReadBy,
	AttestedFactsOf,
	Login,
	LoginReadsToken,
	LoginRole,
	ReadsAttested,
	ReadsToken,
	Role,
	RoleDefinition,
	RoleOver,
	RolesOf,
	RoleWrites,
	WholeEntries,
	WholeEntriesOf,
	WholeWritesOf,
	WrittenAs,
	World,
	WritableNameOf,
	WriteListOf
} from "#compiler/types/schema/world.ts"

export type {
	AllFragmentsOf,
	AnyFragment,
	AnySchema,
	ContainmentsOf,
	Declared,
	DeclaredOnce,
	DeclaredOver,
	Fragment,
	FragmentsIn,
	FragmentsOf,
	KeysOf,
	LawNameOf,
	LawsOf,
	LevelsOf,
	RelationOf,
	RelationsOf,
	Schema,
	SchemaOver,
	StatementsBelow,
	StatementsByName,
	StatementsOf,
	StatementsReadBack,
	StatementsWithin
} from "#compiler/types/schema/schema.ts"

/**
 * Public barrel: relation (and relation.generated), closed (and closed.relation), derived, derivedName (a library's
 * builders of relations and rosters whose names it derives, readable at any length, hashed where installed), schema, fragment, the
 * statement constructors, the worlds: context (claims, claim, attested), role (with wholeEntriesOf, wholeWritesOf, writableNamesOf and writesUnder, a full
 * role's entries, its insert and write lists and the names they share out) and login, insertableNamesOf, the relations a ChangeSet over a schema inserts at its top level, and
 * schemaNameOf, the installed name of a schema's PostgreSQL schema, roleSchemaNameOf, a role's schema of its query
 * entries' views where it holds one (RoleViewSchema), wholeSchemaNameOf, the installed name of the schema of a
 * schema's relations' whole views, and parseDeclaredName, the declared-name
 * rule every builder and ownership judge a name by (with its fault, NameFault, and nameFaultText, the fault as the rule
 * states it), for a generator that writes declared names to judge each where it derives it. A login's and a role's
 * PostgreSQL role is roleNameOf's, the runtime's one function, which the package root re-exports.
 *
 * relation, closed, schema, fragment and the statement constructors are the typed schema facade's (schema/api.ts), and login,
 * which admits the workloads it owns, the workload program's (program/workload/login.ts). derived's
 * precise signature is declared with the derived relation types (types/derived); the view here gives it to the one
 * builder of a derived relation's value (schema/relation.ts).
 *
 * derived(name, definition): a view over the builder of a derived relation's value (schema/relation.ts derivedBuilder),
 * which narrows its definition to one DefinitionCheck admits. Whether its rows are stored is the installation's
 * inference from what its definition reads, never the caller's (analysis/derived/storage.ts).
 */
export const derived: DerivedConstructor = builder(
	"derived",
	[2, 2],
	<const Name extends string, Q extends DefinitionQuery>(
		name: RelationName<Name>,
		definition: CheckedDefinition<Q>,
		...extra: readonly []
	): Derived<
		Name,
		DefinitionView<
			Q["heading"],
			DefinitionKeys<Q>,
			RuleReadOf<Q>,
			DefinitionLevel<Q>,
			DefinitionRelations<Q>
		>
	> => derivedBuilder<Name, Q>(name, definition, extra)
)

/**
 * records(stem, query, owner, ownerKey): the relations that hold the rows `query` found, for a level over the query's to
 * list (program/records.ts): `${stem}Row`, the owner's fields then each column of the query's heading as the query's own
 * field, keyed by `ownerKey`, a nonempty list of the owner's field names, each once, as relation's primary key; and each
 * attachment's, at any depth, keyed by its parent's key and, for an array, its place, held to its parent by the law of
 * its delivery, named by its path: the stem, then each attachment name capitalized; records two of whose names
 * convert alike are refused, naming both paths. Each name is derived, the schema type's key at any length, its table
 * and whole view hashed over the stem and its path. Its `relations` and `rules` are what the level lists, every one of
 * each (schema/schema.ts recordsListed); `row` is the root, `apart` the relations an insert states beside it.
 */
export const records = builder(
	"records",
	[4, 4],
	<
		const Stem extends string,
		Q extends RecordedQuery,
		const Owner extends RecordOwner,
		const Key extends readonly [KeyFieldOf<Owner>, ...Array<KeyFieldOf<Owner>>]
	>(
		stem: RelationName<Stem>,
		query: Q,
		owner: Owner,
		ownerKey: Key & DistinctFields<Key>,
		...extra: readonly []
	): Records<
		Stem,
		HeadOf<Q>,
		ImmediateHeadOf<Q>,
		RecordFields<Owner, Q>,
		Owner,
		readonly [...Key],
		RecordChildren<Stem, Owner, readonly [...Key], Q>,
		RecordLaws<Stem, Owner, readonly [...Key], Q>,
		RecordApart<Stem, Owner, readonly [...Key], Q>
	> => recordsBuilder<Stem, Q, Owner, readonly [...Key]>(stem, query, owner, ownerKey, extra)
)

/**
 * recordsQuery(level, records): the rows the records `stored` hold at one value of their owner's key, each key field a parameter
 * of its name, as `level`, which lists the records, reads them: an ordinary query, whose rows are the records' query's
 * own, HeadOf of it, read through that query's own decoder (program/records.ts).
 */
export const recordsQuery = builder(
	"recordsQuery",
	[2, 2],
	<L, R extends AnyRecords>(level: L, stored: R, ...extra: readonly []): RecordsQuery<L, R> =>
		recordsQueryOver<L, R>(level, stored, extra)
)

/**
 * recordsFacts(level, records)(entries), the insert of found rows into the records `stored`, which `level` lists, each
 * row beside its owner's values (`[owner, row]`; one owner's several rows share it), as `ChangeSet.insertAll` takes it:
 * under the root's name each row's fact, its owner's values then its columns, each array's members nested at its count,
 * and under each other attachment's relation its facts (program/records.ts).
 */
export const recordsFacts = builder(
	"recordsFacts",
	[2, 2],
	<L, R extends AnyRecords>(
		level: L,
		stored: R,
		...extra: readonly []
	): ((entries: Iterable<readonly [OwnerFacts<R>, HeadOf<R>]>) => RecordsInsert<L, R>) =>
		recordsFactsOver<L, R>(level, stored, extra)
)
