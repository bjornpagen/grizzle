import { builder, builderOfStatedArity } from "#compiler/core/builder.ts"
import type {
	DeclaredLanguage,
	FunctionNullInput,
	FunctionVolatility
} from "#compiler/core/function.ts"
import type { LawNamed } from "#compiler/core/phantom.ts"
import type { RangeSql } from "#compiler/scalar/compute/tables.ts"
import { bodyBuilder, fnBuilder, rowBuilder, rowsBuilder } from "#compiler/schema/function.ts"
import { lawBuilder } from "#compiler/schema/law-entries.ts"
import {
	admitDerivedNaming,
	closedBuilder,
	closedRelation as closedRelationBuilder,
	type DerivedNamingInput,
	namedClosedBuilder,
	namedGeneratedRelation,
	namedRelationBuilder
} from "#compiler/schema/relation.ts"
import { emptySchema, fragmentBuilder, schemaBuilder } from "#compiler/schema/schema.ts"
import {
	checkBuilder,
	containedBuilder,
	countedBuilder,
	emptyBuilder,
	transitionBuilder,
	finBuilder,
	foldBuilder,
	keyBuilder,
	mirrorsBuilder,
	monoids,
	mutableBuilder,
	onBuilder,
	orderedBuilder,
	predBuilder,
	raceBuilder,
	selectBuilder,
	seriesBuilder,
	slotsBuilder,
	treeBuilder,
	unitBuilder
} from "#compiler/schema/statements.ts"
import {
	attestedBuilder,
	contextClaimBuilder,
	contextClaimsBuilder,
	roleBuilder
} from "#compiler/schema/world.ts"
import type {
	DeclaredName,
	MembersTyped,
	Hosted,
	Parameterless,
	PredicateLike,
	Refusal,
	Simplify
} from "#compiler/types/core/phantom.ts"
import type { AnyDerived, RuleReadDerived } from "#compiler/types/derived/derived.ts"
import type {
	AnyVariant,
	DatabaseWrittenField,
	DrawnType,
	FieldBase,
	GeneratedField,
	LawfulField,
	NamedIds,
	StoredOnlySql,
	WritingTag
} from "#compiler/types/fields/field.ts"
import type {
	AnyFunction,
	AnyRows,
	ArgsCheck,
	DeclaredFunction,
	FunctionBody,
	FunctionType,
	HeadingCheck,
	MintsOf,
	Row as RowOf,
	Rows as RowsOf,
	SignatureCheck,
	BodySpelling
} from "#compiler/types/schema/function.ts"
import type {
	AnyClosed,
	AnyClosedRelation,
	AnyRelation,
	ClosedIdFieldOf,
	ClosedRelation,
	DistinctFields,
	DistinctHandles,
	FactOfFields,
	KeyFieldOf,
	Relation,
	ConflictsAtKey,
	KeyLawRefusal,
	RelationName,
	Roster
} from "#compiler/types/schema/relation.ts"

import type {
	AnyFragment,
	AnySchema,
	BasesApart,
	BasesRelations,
	Declared,
	DeclaredOnce,
	DerivedAt,
	EmptyLevel,
	Extended,
	Fragment,
	FragmentsIn,
	LawNameAt,
	LeastOf,
	LeastRecord,
	LeastStated,
	LevelsOf,
	MutablesUnder,
	TransitionsOpen,
	Schema,
	StatementsBelow,
	StatementsByName,
	StatementsOf,
	StatementsReadBack,
	StatementsWithin
} from "#compiler/types/schema/schema.ts"

import type { MonoidName } from "#compiler/core/writings.ts"
import {
	declaredNaming,
	derivedRosterNaming,
	type UnitBorrows,
	type RelationNaming,
	type RosterNaming
} from "#compiler/ir/desc.ts"
import type {
	AnyFamily,
	AnyMonoid,
	AnySide,
	Check,
	Containment,
	Counted,
	CountedMember,
	ClosedSlots,
	CountFieldIn,
	FamilySlots,
	OverFin,
	DistinctTerms,
	Fin,
	FinShows,
	Fold,
	FoldEnd,
	FoldStep,
	Key,
	MemberRelationOf,
	Mirrors,
	NaturalFieldOf,
	Monoid as MonoidOf,
	Mutable,
	Empty,
	AnyTransition,
	Steppable,
	Transition,
	TransitionTarget,
	MirrorsNoTransition,
	SideOfKind,
	NoSetKey,
	OrderedFamily,
	IndexOfCount,
	CountedCount,
	OrderedMember,
	OwnerRelationOf,
	Pred,
	Race,
	RowScalars,
	Selection,
	SelfFamily,
	Series,
	Showing,
	ShowingKeyed,
	ShowingKind,
	Shows,
	Side,
	SideHosts,
	SideShows,
	SideShowsKeyed,
	SidesCompatible,
	SourceShowing,
	Statement,
	SideTermOf,
	Tree,
	Unit
} from "#compiler/types/schema/statements.ts"

import type {
	AnyContext,
	Context,
	ContextField,
	ContextFieldsOf,
	DeclaredContexts,
	EntriesCheck,
	EntryValue,
	Role,
	RoleDefinition,
	RoleRelations,
	RoleWrites,
	WritesChecked,
	WrittenUnder
} from "#compiler/types/schema/world.ts"

/**
 * The typed schema facade: relation, relation.generated, closed, closed.relation, schema, schema.extend, the statement
 * constructors, context (context.claims, context.claim, context.attested) and role under their precise public signatures (types/schema; login, which admits its
 * workloads, is program/workload/login.ts), each a view over the one builder of its value in this package
 * (relation.ts, schema.ts, statements.ts, world.ts), and the one module that exports the public names. A builder checks
 * a JavaScript caller's arguments through its admission core, records the Description, and owns the literal of its
 * arguments, frozen copies (protocol.ts ownValue), so the value has its public type by construction; its type
 * parameters are as wide as that value allows, and a view here narrows them to what the public signature states and
 * calls the builder with them. A list a builder copies is typed `readonly [...T]` where its value holds it, which is T
 * itself for every list a call writes. A JavaScript caller's extra argument is refused; the types admit none. The public barrel
 * public/schema.ts exports these; test/unit/schema pins the runtime behavior and test/types/schema the signatures.
 *
 * The third argument is the primary key: a required, nonempty list of the relation's own field names, each once, in
 * the order written. The value's type is over the key as the call types it, Relation<Name, Fields, PrimaryKey>, and holds
 * a frozen copy of it, `readonly [...PrimaryKey]` (types/schema/relation.ts Relation), which is PrimaryKey itself for
 * every key a call writes; closed.relation's key alike. A view's result never spreads a parameter bounded by a nonempty
 * tuple: `readonly [...Key]` is a list of no length at an argument typed any, which the bound does not hold, and
 * ReturnType, which reads a builder's result at its bounds and relates it at arguments typed any, would read `any`.
 *
 * Each of relation, relation.generated and closed.unordered is one view of its builder under a naming (ir/desc.ts
 * RelationNaming, RosterNaming), the root's declared and derivedName's or derivedRoster's derived, so a derived name's
 * builder types exactly as the root's does.
 */
const ordinaryRelationNamed = (naming: RelationNaming) =>
	builder(
		"relation",
		[3, 3],
		<
			const Name extends string,
			const Fields extends Record<string, FieldBase>,
			const PrimaryKey extends readonly [KeyFieldOf<Fields>, ...KeyFieldOf<Fields>[]]
		>(
			name: RelationName<Name>,
			fields: Fields & NamedIds<Fields>,
			primaryKey: PrimaryKey & DistinctFields<PrimaryKey>,
			...extra: readonly []
		): Relation<Name, Fields, PrimaryKey> =>
			namedRelationBuilder<Name, Fields, PrimaryKey>(name, naming, fields, primaryKey, extra)
	)

const ordinaryRelation = ordinaryRelationNamed(declaredNaming)

/** A relation's generated fields are named apart from its written ones: a field is written one way. */
type GeneratedApart<Written, G> = [keyof Written & keyof G] extends [never]
	? unknown
	: Refusal<"a generated field is named apart from the relation's written fields">

/**
 * The fields of R no generation expression reads: a generated one, as PostgreSQL's never reads another.
 */
type UnreadByGenerationOf<R> = R extends { readonly fields: infer Fields }
	? {
			[K in keyof Fields]-?: Fields[K] extends { readonly writing: "generated" } ? K : never
		}[keyof Fields]
	: never

/**
 * The row a generation expression reads: its relation's fields as a row check reads them, its caller's and the ones
 * grizzle draws or accumulates alike, whose columns hold their final values whenever PostgreSQL generates the column,
 * at the row's INSERT or at an UPDATE that writes them; less the fields no generation reads (UnreadByGenerationOf).
 */
export type GenerationRow<R extends Shows<string, unknown>> = Omit<
	RowScalars<R>,
	UnreadByGenerationOf<R>
>

/** The generated fields of G a key may hold: each whose declared type a written field of it could be a key field of. */
type GeneratedKeyFieldOf<G> = KeyFieldOf<{
	readonly [K in keyof G]: G[K] extends GeneratedField<infer F> ? F : never
}>

/**
 * relation.generated(name, written, primaryKey, (row) => ({ f: generated(type, term), ... })): a relation whose
 * written fields its caller writes and whose generated fields PostgreSQL writes, each a STORED generated column whose
 * term reads `row`, the row of its stored fields (GenerationRow): a generation expression reads no generated column,
 * and reads a drawn or an accumulated field as any other. The primary key is over written fields and generated ones,
 * a generated field in it a key generation (ir/law.ts FieldWriting keyGenerated), whose term reads caller fields alone
 * (check/generated.ts keyGeneratedRule) and which grizzle writes as its term's value, PostgreSQL proving it by a CHECK.
 * Its fields are both, and its facts hold both; its additions hold only the written.
 */
const generatedNamed = (naming: RelationNaming) =>
	builder(
		"relation.generated",
		[4, 4],
		<
			const Name extends string,
			const Written extends Record<string, FieldBase>,
			const PrimaryKey extends readonly [
				KeyFieldOf<Written> | GeneratedKeyFieldOf<G>,
				...(KeyFieldOf<Written> | GeneratedKeyFieldOf<G>)[]
			],
			const G extends Record<string, GeneratedField<FieldBase>>
		>(
			name: RelationName<Name>,
			written: Written & NamedIds<Written>,
			primaryKey: PrimaryKey & DistinctFields<PrimaryKey>,
			generate: (
				row: GenerationRow<Relation<Name, Written, ReadonlyArray<keyof Written & string>>>
			) => G & GeneratedApart<Written, G>,
			...extra: readonly []
		): Relation<Name, Simplify<Written & G>, PrimaryKey> =>
			namedGeneratedRelation<Name, Written, PrimaryKey, G>(
				name,
				naming,
				written,
				primaryKey,
				generate,
				extra
			)
	)

const generated = generatedNamed(declaredNaming)

export const relation: typeof ordinaryRelation & { readonly generated: typeof generated } =
	Object.freeze(Object.assign(ordinaryRelation, { generated }))

/**
 * A closed relation's fields are closed ids, and open-typed values that are no range, set, vector, bytes or exact value,
 * and no field grizzle or PostgreSQL writes.
 */
type ClosedFieldsCheck<Fields> = [
	{
		[K in keyof Fields]-?: Fields[K] extends
			| { readonly writing: WritingTag }
			| {
					readonly sql:
						| "range"
						| "vector"
						| "bits"
						| "exact integer"
						| "exact money"
						| StoredOnlySql
			  }
			? K
			: never
	}[keyof Fields]
] extends [never]
	? unknown
	: Refusal<"a closed relation's field is a closed id, or a value of a type that is no range, set, vector, bytea, exact value or variant, and no field grizzle or PostgreSQL writes">

/**
 * closed.ordered(name, handles): a roster whose order means something, the handles it introduces, each once, in
 * declared order, which is their codes' order and comparison order: a closed id of it compares, ranges, orders and
 * folds by it, and a declaration that puts two handles out of their codes' order is refused (RosterReordered). Its
 * `handle(member)` is the typed constant of a member. A roster of no handle is the empty domain: a closed id of it is
 * the empty type, which no value is, so a relation with a field of it holds no fact.
 */
const orderedRoster = builder(
	"closed.ordered",
	[2, 2],
	<const Name extends string, const Handles extends ReadonlyArray<string>>(
		name: RelationName<Name>,
		handles: Handles & DistinctHandles<Handles>,
		...extra: readonly []
	): Roster<Name, readonly [...Handles], "ordered"> =>
		closedBuilder<Name, Handles, "ordered">(name, handles, "ordered", extra)
)

/**
 * closed.unordered(name, handles): a roster whose order means nothing, the handles it introduces, each once, in any
 * order: no comparison, range, orderBy, least, greatest, min, max or fold max reads a closed id of it, which its type
 * refuses (types/compute/scalar.ts OrderedOperand), and its codes are history alone, so a declaration may list its handles in
 * any order. Its `handle(member)` is the typed constant of a member.
 */
const unorderedRosterNamed = (path: string, naming: RosterNaming) =>
	builder(
		path,
		[2, 2],
		<const Name extends string, const Handles extends ReadonlyArray<string>>(
			name: RelationName<Name>,
			handles: Handles & DistinctHandles<Handles>,
			...extra: readonly []
		): Roster<Name, readonly [...Handles], "unordered"> =>
			namedClosedBuilder<Name, Handles, "unordered">(name, naming, handles, "unordered", extra)
	)

const unorderedRoster = unorderedRosterNamed("closed.unordered", declaredNaming)

/**
 * closed.zones(name, zones): a roster of time zones, each handle a zone's IANA name in its Area/Location form, such as
 * "America/Chicago" or "Etc/UTC", each once, in any order, which Time.wall reads a closed id of as its zone. Its order
 * means nothing, as an unordered roster's, and the migration that installs it, or changes its handles, finds each
 * handle among the server's time zones, pg_timezone_names, or refuses before anything is changed. A name with no "/"
 * (UTC, EST, CET, GB, EST5EDT) is refused here: PostgreSQL reads such a name as a time zone abbreviation first, whose
 * meaning a session's settings choose, never the tzdata alone. Its `handle(member)` is the typed constant of a member.
 */
const zoneRoster = builder(
	"closed.zones",
	[2, 2],
	<const Name extends string, const Handles extends ReadonlyArray<string>>(
		name: RelationName<Name>,
		zones: Handles & DistinctHandles<Handles>,
		...extra: readonly []
	): Roster<Name, readonly [...Handles], "zones"> =>
		closedBuilder<Name, Handles, "zones">(name, zones, "zones", extra)
)

/**
 * closed.relation(name, fields, key, rows): a closed relation, its rows fixed when the schema compiles. The key is
 * required, a nonempty list of its closed-id fields, each once; a set lists every field. Its rows are facts of its
 * fields, no two of one key. `at` and `row` are its closed reads. Its migration states each of its constants as one hex
 * literal; no argument chooses another form.
 */
const closedRelation = builder(
	"closed.relation",
	[4, 4],
	<
		const Name extends string,
		const Fields extends Record<string, FieldBase>,
		const KeyFields extends readonly [ClosedIdFieldOf<Fields>, ...ClosedIdFieldOf<Fields>[]],
		const Rows extends ReadonlyArray<FactOfFields<Fields>>
	>(
		name: RelationName<Name>,
		fields: Fields & ClosedFieldsCheck<Fields> & NamedIds<Fields>,
		key: KeyFields & DistinctFields<KeyFields>,
		rows: Rows & DistinctRows<Name, Rows, KeyFields>,
		...extra: readonly []
	): ClosedRelation<Name, Fields, KeyFields> =>
		closedRelationBuilder<Name, Fields, KeyFields>(name, fields, key, rows, extra)
)

/**
 * A closed relation's rows are a set by identity: a row written twice is one row, and two written out with one key and
 * different values break its key law (ConflictsAtKey).
 */
type DistinctRows<Name, Rows, KeyFields extends ReadonlyArray<string>> =
	ConflictsAtKey<Rows, KeyFields> extends true ? KeyLawRefusal<Name, KeyFields> : unknown

/**
 * The closed relations: closed.ordered and closed.unordered, a roster that states whether its order means something;
 * closed.zones, a roster of time zones; and closed.relation, a closed relation over rosters.
 */
export const closed: {
	readonly ordered: typeof orderedRoster
	readonly unordered: typeof unorderedRoster
	readonly zones: typeof zoneRoster
	readonly relation: typeof closedRelation
} = Object.freeze({
	ordered: orderedRoster,
	unordered: unorderedRoster,
	zones: zoneRoster,
	relation: closedRelation
})

/**
 * What derivedName(naming) builds with: relation and relation.generated of the package root, each typed exactly as the
 * root's, the name kept as its literal type, the schema type's key, under the derived naming its stem and path state.
 */
export interface DerivedNamer {
	readonly relation: typeof ordinaryRelation
	readonly generated: typeof generated
}

/**
 * derivedName({ stem, path }): the relation builders of a library that derives its relations' names, such as den's
 * from a flow's names. Each name stays readable and of any length, the schema type's key, and is refused for nothing but
 * its characters and a collision in its schema's namespace, where it meets every name that converts alike, a declared
 * one's or a derived one's. What it installs is never named by its conversion: a relation's table and whole view are
 * hashed over the name, which the namespace keeps unique, each within PostgreSQL's identifier at any length, spelled
 * after `stem` and `path` (core/identity.ts identity.derivedTable, identity.derivedWholeView). A user's ordinary
 * relation stays declared (relation(...)).
 */
export const derivedName = builder(
	"derivedName",
	[1, 1],
	(naming: DerivedNamingInput, ...extra: readonly []): DerivedNamer => {
		const admitted = admitDerivedNaming(naming, extra)
		return Object.freeze({
			relation: ordinaryRelationNamed(admitted),
			generated: generatedNamed(admitted)
		})
	}
)

/**
 * derivedRoster(name, handles): closed.unordered of a library that derives its rosters' names, typed exactly as the
 * root's: its name readable and of any length, refused as derivedName's are, its domain and whole view hashed over the
 * name alone (core/identity.ts identity.derivedRosterDomain), so it takes no stem or path.
 */
export const derivedRoster: typeof unorderedRoster = unorderedRosterNamed(
	"derivedRoster",
	derivedRosterNaming
)

/**
 * A level's name, a declared name (DeclaredName) where its type is literal names; one its type knows only in part,
 * `string` or a template with a string hole (`${string}_1`), whose record type is an index signature, is the run
 * time's to check, as schema(...) checks every name.
 */
type LevelName<Name extends string> =
	Readonly<Record<string, never>> extends Record<Name, true> ? unknown : DeclaredName<Name>

/**
 * schema(name, relations, statements). The relations are a list, each relation carrying its own name, which the value
 * holds by name (Declared), so the record is the schema's index by name. A library's relations join an application's
 * by concatenating lists, `[...own, ...library]`, which drops nothing: a name is declared once (DeclaredOnce), a
 * relation listed twice or copies of one are one declaration, and two relations of one name differing are refused,
 * each marked. The statements are a frozen copy, held by name (StatementsByName) and read back whole, so `statements`
 * is the tuple the call writes: every tuple of statements reads back as itself (StatementsReadBack). Every relation a
 * statement names is the schema's relation of its name (StatementsWithin). A relation or statement typed `any` is
 * refused (DeclaredOnce, StatementsWithin).
 *
 * The statements are bounded by `Statement | (Statement & LawNamed<string>)`: a statement, or one beside the name a
 * law(...) of it declares, which admits every list `Statement` does. The schema's laws are the names its statements
 * declare (LawNameAt), so at that bound they are every name, which the laws of each schema are among; at `Statement`
 * alone they would be none, and ReturnType, which reads a builder's result at its bounds and relates it at arguments
 * typed any (laws any), would read `any`. schema.extend's and fragment's statements are bounded alike.
 */
const rootSchema = builder(
	"schema",
	[3, 3],
	<
		const Name extends string,
		const Relations extends ReadonlyArray<
			AnyRelation | AnyClosed | AnyVariant | AnyFragment | AnyFunction
		>,
		const Statements extends ReadonlyArray<Statement | (Statement & LawNamed<string>)>
	>(
		name: Name & LevelName<Name>,
		relations: Relations & DeclaredOnce<Relations>,
		statements: Statements &
			StatementsWithin<Statements, Declared<Relations>> &
			StatementsReadBack<Statements, Declared<Relations>> &
			MutablesUnder<
				Statements,
				Statements[number],
				StatementsWithin<Statements, Declared<Relations>>
			> &
			TransitionsOpen<
				Statements,
				Statements[number],
				StatementsWithin<Statements, Declared<Relations>> &
					MutablesUnder<
						Statements,
						Statements[number],
						StatementsWithin<Statements, Declared<Relations>>
					>
			>,
		...extra: readonly []
	): Schema<
		Name,
		Declared<Relations>,
		StatementsByName<Statements, Declared<Relations>>,
		never,
		FragmentsIn<Relations>,
		StatementsBelow<never>,
		Declared<Relations>,
		LawNameAt<Statements[number]>
	> => schemaBuilder<Name, Relations, Statements>(name, relations, statements, extra)
)

/**
 * schema.extend([base], name, relations, statements): a level of its own name over `base`, with relations, derived
 * relations over the base among them, a list as the root's are, and statements. A name is declared once across the
 * level and every level below it (DeclaredOnce over the base's relations): a relation the base declares, listed again
 * as the base declares it, is the base's. Its relations install in a PostgreSQL schema of its own, beside the base's,
 * in one installation with every level below it. A derived definition must be a query over the base or a lower level.
 * Query is invariant in its schema, so a query over this level, which would read its own relations, is no query over
 * any level below it. Its statements are the base's, then its own, held by name over the base's relations and its own.
 * A relation or statement typed `any` is refused (DeclaredOnce, StatementsWithin).
 *
 * Its bases are a list, at least one: a level over several bases is over each of them and every level below them, one
 * installation with all of them, its record their relations and its own (BasesRelations), its statements theirs, each
 * once, then its own. The bases are an antichain, each level once and none a level of another, and declare each name
 * once across them (BasesApart): a relation two bases hold under one name is the one relation a level below both
 * declares.
 *
 * The base may be a parameter, for a level built over whatever schema it is given, bounded by the least level it reads,
 * `<Base extends SchemaOver<typeof Policy>>(base: Base) => schema.extend([base], ...)`, or by AnySchema: the call
 * checks its list, its derived relations and its statements over that least level (Least, read off the bound's `least`
 * member, LeastStated), and the same checks over the base itself wait for the parameter's instantiation, which refuses
 * the level there (Extended).
 */
const extend = builder(
	"schema.extend",
	[4, 4],
	<
		Base extends AnySchema,
		const More extends ReadonlyArray<AnySchema>,
		const Name extends string,
		const Relations extends ReadonlyArray<
			| AnyRelation
			| AnyClosed
			| AnyVariant
			| DerivedAt<LevelsOf<LeastOf<Base, Least> | More[number]> | EmptyLevel>
			| AnyFragment
			| AnyFunction
		>,
		const Statements extends ReadonlyArray<Statement | (Statement & LawNamed<string>)>,
		Least extends AnySchema = never
	>(
		bases: readonly [Base & LeastStated<Least>, ...More] &
			BasesApart<Base, More> &
			NoEmptyBase<LeastOf<Base, Least> | More[number]>,
		name: Name & LevelName<Name>,
		relations: Relations & DeclaredOnce<Relations, BasesRelations<LeastOf<Base, Least>, More>>,
		statements: Statements &
			StatementsWithin<Statements, LeastRecord<Base, More, Least, Relations>> &
			StatementsReadBack<Statements, LeastRecord<Base, More, Least, Relations>> &
			MutablesUnder<
				Statements,
				Statements[number] | StatementsOf<LeastOf<Base, Least> | More[number]>[number],
				StatementsWithin<Statements, LeastRecord<Base, More, Least, Relations>>
			> &
			TransitionsOpen<
				Statements,
				Statements[number] | StatementsOf<LeastOf<Base, Least> | More[number]>[number],
				StatementsWithin<Statements, LeastRecord<Base, More, Least, Relations>> &
					MutablesUnder<
						Statements,
						Statements[number] | StatementsOf<LeastOf<Base, Least> | More[number]>[number],
						StatementsWithin<Statements, LeastRecord<Base, More, Least, Relations>>
					>
			>,
		...extra: readonly []
	): Extended<Base, More, Least, Name, Relations, Statements> =>
		schemaBuilder.extend<
			Base,
			More,
			Name,
			Relations,
			Statements,
			LeastRecord<Base, More, Least, Relations>
		>(bases, name, relations, statements, extra)
)

/** The empty level is no base: it is below every root (schema/schema.ts basesOf refuses it at run time too). */
type NoEmptyBase<Bases> = [Extract<Bases, EmptyLevel>] extends [never]
	? unknown
	: Refusal<"schema.extend extends a schema: the empty level is below every root, the base of none">

/**
 * schema.empty: the empty level, no relation and no statement, the level below every root (schema/levels.ts emptyLevel,
 * types/schema/schema.ts EmptyLevel), under a name no schema a caller builds takes (schema/schema.ts emptyLevelName). A
 * query over it reads no relation, a row of its parameters and constants alone, and is a query over every level, so it
 * runs on every role, which holds the empty level whole whatever it holds: a read of no relation is written over it,
 * and the role serving it holds nothing for it. It installs nothing, and is no base of schema.extend.
 */
const emptyLevel: EmptyLevel = emptySchema

export const schema: typeof rootSchema & {
	readonly extend: typeof extend
	readonly empty: EmptyLevel
} = Object.freeze(Object.assign(rootSchema, { extend, empty: emptyLevel }))

/**
 * rows(fields): the heading of the rows a declared function takes as an argument or returns: its fields, at least one,
 * in code point order of their names, whatever order the record writes them in, which is its row type's attribute
 * order, the order oxlint's sort-keys writes the record in: a body builds one of its rows, `ROW(...)::${heading}`, and
 * reads one positionally, in that order. Each is a value of a base type, a domain or a refined text over one
 * (HeadingCheck), rows of another heading, an array of its row type, or one row of one, row(heading), a value of its row
 * type.
 */
export const rows = builder(
	"rows",
	[1, 1],
	<const Fields extends Readonly<Record<string, FunctionType>>>(
		fields: Fields & HeadingCheck<Fields> & MembersTyped<Fields>,
		...extra: readonly []
	): RowsOf<Fields> => rowsBuilder<Fields>(fields, extra)
)

/**
 * row(heading): one row of a heading, a value of its row type, a composite: as an argument, a result or a heading's
 * field, where the heading itself is rows, an array of it or a set of it.
 */
export const row = builder(
	"row",
	[1, 1],
	<const Heading extends AnyRows>(heading: Heading, ...extra: readonly []): RowOf<Heading> =>
		rowBuilder<Heading>(heading, extra)
)

/**
 * fn(name, { calls, args, returns, volatility, nullInput, language, body }): a declared function, the application's own
 * PostgreSQL function, which a level lists among its relations. `calls` lists the declared functions of its level its body calls,
 * which the installation creates first; each argument and its result are a value of a field's type or rows(heading);
 * its arguments are its parameters in code point order of their names, whatever order `args` writes them in, so a
 * body calls it positionally in that order, `$1` the first of them, or by name, `f(x => ..., y => ...)`;
 * its volatility is immutable, stable or volatile; its null input is `called`, CALLED ON NULL INPUT, whose body runs at
 * every argument, or `strict`, STRICT, whose call at any NULL argument is NULL, or no rows, without running its body,
 * stated by every declaration, neither being a default; its body is PL/pgSQL or SQL text the application owns, written
 * fn.body`...`, installed byte for byte but for each heading it names, which installs as its row type's name. It
 * installs in its level's schema as SECURITY DEFINER under the installation's function owner, a role of no privilege on
 * any table, with its search_path pinned, so its body reads no table. A result that holds a value of a consumer's
 * domain, at any depth, is one its body makes, so the declaration takes, after the definition, each such domain's
 * key by the domain's name, `fn("grade", { …, returns: row(Single) }, { QtiInteger: qtiIntegerKey })` (MintsOf).
 */
const declaredFunction = builderOfStatedArity(
	"fn",
	[2, 3],
	"its mints follow its result's type (MintsOf), which Parameters erases",
	<
		const Name extends string,
		const Args extends Readonly<Record<string, FunctionType>>,
		const Returns extends FunctionType,
		const V extends FunctionVolatility,
		const N extends FunctionNullInput
	>(
		name: Name & DeclaredName<Name>,
		definition: {
			readonly calls: ReadonlyArray<AnyFunction>
			readonly args: Args & ArgsCheck<Args> & MembersTyped<Args>
			readonly returns: Returns & SignatureCheck<Returns>
			readonly volatility: V
			readonly nullInput: N
			readonly language: DeclaredLanguage
			readonly body: FunctionBody
		},
		...mints: MintsOf<Returns>
	): DeclaredFunction<Name, Args, Returns, V, N> =>
		fnBuilder<Name, Args, Returns, V, N>(name, definition, mints)
)

/**
 * fn.body`...`: a declared function's body, its PL/pgSQL or SQL text, each placeholder a heading rows() built, which
 * the body names by its row type's name, `__rows_<digest>`, the one its function's search_path resolves: a heading of
 * the function's own arguments or result, or of a function it calls; a variant's spelling, `V.code(handle)`,
 * `V.attribute(handle, field)` or `V.of(handle, { field: "<sql>" })` (public/fields.ts variant); or a roster's code of
 * a member, `R.code(member)`, each printed under the installation's own codes.
 */
const body = builder(
	"fn.body",
	[1],
	(
		strings: TemplateStringsArray,
		...placeholders: ReadonlyArray<AnyRows | BodySpelling>
	): FunctionBody => bodyBuilder(strings, placeholders)
)

export const fn: typeof declaredFunction & { readonly body: typeof body } = Object.freeze(
	Object.assign(declaredFunction, { body })
)

/**
 * fragment(relations, statements): a library's relations and the statements over them, which an application's schema
 * lists among its relations, `schema("App", [...own, library], laws)`. The relations are a list, each name declared
 * once (DeclaredOnce), and every relation a statement names is one of them (StatementsWithin); the statements are read
 * back whole, as a schema's are. It has no name and installs nothing of its own: a schema that lists it declares its
 * relations and writes its statements at the level whose list holds it, and holds it as one of its levels (LevelsOf), so
 * a query or a ChangeSet over the fragment, `query(library)` or `ChangeSet.empty(library)`, is a program of every
 * schema that lists it and of every role holding its relations whole, which generate compiles there as it compiles any
 * program over a level. Only the fragment states how its relations are written (a key, mutable, race, a unit, a series, a
 * family, a tree or a fold over them): a schema that lists it adds over them only what refuses a write, and is refused
 * otherwise (FragmentRefused) when it is built. A relation or statement typed `any` is refused.
 */
export const fragment = builder(
	"fragment",
	[2, 2],
	<
		const Relations extends ReadonlyArray<AnyRelation | AnyClosed | AnyVariant>,
		const Statements extends ReadonlyArray<Statement | (Statement & LawNamed<string>)>
	>(
		relations: Relations & DeclaredOnce<Relations>,
		statements: Statements &
			StatementsWithin<Statements, Declared<Relations>> &
			StatementsReadBack<Statements, Declared<Relations>> &
			MutablesUnder<
				Statements,
				Statements[number],
				StatementsWithin<Statements, Declared<Relations>>
			> &
			TransitionsOpen<
				Statements,
				Statements[number],
				StatementsWithin<Statements, Declared<Relations>> &
					MutablesUnder<
						Statements,
						Statements[number],
						StatementsWithin<Statements, Declared<Relations>>
					>
			>,
		...extra: readonly []
	): Fragment<
		Declared<Relations>,
		StatementsByName<Statements, Declared<Relations>>,
		LawNameAt<Statements[number]>
	> => fragmentBuilder<Relations, Statements>(relations, statements, extra)
)

/**
 * key(side): no two of the side's facts share its terms, UNIQUE NULLS DISTINCT. Over a whole relation and its fields
 * it is a candidate key; over a selection or a pred term it constrains only the facts the side reads. A roster is keyed
 * by its handle and a closed relation by its declared key, so no side of either is keyed.
 */
export const key = builder(
	"key",
	[1, 1],
	<
		S extends Side<
			AnyRelation | AnyDerived | AnyTransition | Selection<AnyRelation | AnyDerived | AnyTransition>
		>,
		N extends string,
		C
	>(
		side: S & SideShows<N, C> & NoSetKey<C, S["terms"]>,
		...extra: readonly []
	): Key<S> => keyBuilder<S>(side, extra)
)

/**
 * mutable(R): opens R, whose rows are then inserted, updated and deleted, each change under the exclusive borrow of
 * the unit its primary key leads with. Without it R is closed, the default: its facts are inserted, never updated or
 * deleted, a role that writes it holds INSERT and no UPDATE or DELETE, and a ChangeSet's put or delete of it is refused
 * as a type error and when it compiles ("a put of a closed relation: …", "a delete of a closed relation: …"); record a
 * change as an inserted fact instead. mutable over a relation in no unit is refused the same way: declare the unit
 * (unit(name, { …its leading key fields })) first.
 */
export const mutable = builder(
	"mutable",
	[1, 1],
	<R extends AnyRelation>(target: R, ...extra: readonly []): Mutable<R> =>
		mutableBuilder<R>(target, extra)
)

/** The refusal of a transition of a relation whose primary key holds a range (RangeKeyed). */
type RangeTransition =
	Refusal<"a transition of a relation keyed by scalars: a range key's put displaces the rows its range overlaps at other keys, so no row keeps its key across a change">

/**
 * A transition's relation is keyed by scalars: no field of its primary key is a range, which a put displaces rather
 * than changes in place; unknown where the key or the fields are not known, which the run time judges.
 */
type ScalarKeyed<R> = R extends {
	readonly primaryKey: infer K extends ReadonlyArray<string>
	readonly fields: infer F
}
	? true extends {
			readonly [I in keyof K]: K[I] extends keyof F
				? F[K[I]] extends { readonly sql: RangeSql }
					? true
					: false
				: false
		}[number]
		? RangeTransition
		: unknown
	: unknown

/**
 * entered(R): the rows a call leaves R holding at keys it found holding none, a source only a law reads. R is mutable in
 * its schema (the schema refuses a closed relation's transition, TransitionsOpen) and keyed by scalars. Its heading is
 * R's. A law over it is judged over the call's net change, at COMMIT, where no write is proved unable to make one.
 */
export const entered = builder(
	"entered",
	[1, 1],
	<R extends AnyRelation>(
		target: R & ScalarKeyed<R>,
		...extra: readonly []
	): Transition<R, "entered"> => transitionBuilder<R, "entered">("entered", target, extra)
)

/**
 * step(R): the pairs of rows a call found and leaves at one key of R that differ at some field, a source only a law
 * reads, its heading R's key fields once and every other field f as old_<f> and new_<f> (Steppable refuses a relation
 * with no other field, and one whose key field is spelled so). R is mutable in its schema and keyed by scalars, and the
 * schema keeps its rows (StepsKept: empty(name, exited(R))), so a key's every change is a step.
 */
export const step = builder(
	"step",
	[1, 1],
	<R extends AnyRelation>(
		target: R & ScalarKeyed<R> & Steppable<R>,
		...extra: readonly []
	): Transition<R, "step"> => transitionBuilder<R, "step">("step", target, extra)
)

/**
 * exited(R): the rows of the open relation R a call removes at keys it leaves holding none, a source only a law reads:
 * empty(name, exited(R)) states R's rows are never removed. R is mutable in its schema (the schema refuses a closed
 * relation's transition, TransitionsOpen) and keyed by scalars.
 */
export const exited = builder(
	"exited",
	[1, 1],
	<R extends AnyRelation>(
		target: R & ScalarKeyed<R>,
		...extra: readonly []
	): Transition<R, "exited"> => transitionBuilder<R, "exited">("exited", target, extra)
)

/**
 * empty(name, source): the source holds no row, a law named `name`. empty(name, exited(R)) is discharged where the
 * schema's writes compile: a ChangeSet that can remove a row of R at a key it leaves holding none (a delete of R, a
 * delete of an owner whose family R is, a put whose key holds a range) is refused, in the types and when it compiles,
 * naming the law, so it emits no SQL and no write pays for it. Over entered(R) or step(R) it is judged over the call's
 * net change, at COMMIT. A selection's emptiness is a check's: check(name, T, (t) => Logic.not(φ)).
 */
export const empty = builder(
	"empty",
	[2, 2],
	<const Name extends string, S extends Transition<AnyRelation>>(
		name: Name,
		source: S,
		...extra: readonly []
	): Empty<Name, S> => emptyBuilder<Name, S>(name, source, extra)
)

/**
 * Race a relation's primary key: the first insertion at a key holds it, and every later insertion there meets the row
 * that holds it, delivered in delta.met, never refused for differing from it. Its other keys stay laws.
 */
export const race = builder(
	"race",
	[1, 1],
	<R extends AnyRelation>(target: R, ...extra: readonly []): Race<R> =>
		raceBuilder<R>(target, extra)
)

/** A unit's fields lead its members' primary keys, so each is of a type a primary key may list (KeyFieldOf). */
type UnitFields<Heading> = [Exclude<keyof Heading, KeyFieldOf<Heading>>] extends [never]
	? unknown
	: Refusal<"a unit's field is of a type a key holds, one with equality">

/**
 * unit(name, heading, borrows): a unit, the key a family of rows sits under, each value of it one lock. Every stored
 * relation of the schema whose primary key leads with the heading's fields, by name and type in order, sits under it:
 * `unit("Learner", { child: LearnerId }, "keyed")` holds every relation keyed (child, …), at any level at or above the
 * unit's own, a level above stating nothing. A write of a unit's rows borrows the unit at their key exclusively, and a
 * read of a unit it does not write borrows it shared, as the isolation checker derives from what each ChangeSet writes
 * and reads: no borrow is written. A unit's key is a named domain, a domain or a bounded text of its own, so no field
 * of another meaning leads a key with it.
 *
 * `borrows` states how its calls borrow it (ir/desc.ts UnitBorrows): `"keyed"`, each key alone, one lock each, as a
 * student's calls of one key do; or `"bulk"`, a unit some call writes at many keys at once, atomically, as a content
 * load does, whose calls take the unit's own lock shared before their keys, or exclusive in their place where they pass
 * the call's budget, max_locks_per_transaction less what its transaction holds beside its borrows, so a call of 850,000
 * keys holds one lock and every other writer of the unit waits for it (write/borrow/function.ts).
 */
const openUnit = builder(
	"unit",
	[3, 3],
	<const Name extends string, const Heading extends Record<string, FieldBase>>(
		name: Name,
		heading: Heading & NamedIds<Heading> & UnitFields<Heading>,
		borrows: UnitBorrows,
		...extra: readonly []
	): Unit<Name, Heading, false> =>
		unitBuilder<Name, Heading, false>(name, heading, false, borrows, extra)
)

/**
 * unit.sealed(name, heading, borrows): a unit sealed at founding, listed among the statements in its place as an
 * unsealed one is: every row of every relation under it at a key is inserted by one transaction, the one that inserts
 * the first of them there and so founds the unit at the key, a law PostgreSQL holds against every insert, a role's
 * direct SQL's included (physical/ddl/seal.ts). Every relation under it is closed, so its rows at a key are its
 * founding transaction's and stay as it wrote them: a package put whole, say. A founding write still borrows its unit,
 * as `borrows` states (unit). Its seal is its law, whose catalog entry law(entry, unit.sealed(name, heading, borrows))
 * declares.
 */
const sealedUnit = builder(
	"unit.sealed",
	[3, 3],
	<const Name extends string, const Heading extends Record<string, FieldBase>>(
		name: Name,
		heading: Heading & NamedIds<Heading> & UnitFields<Heading>,
		borrows: UnitBorrows,
		...extra: readonly []
	): Unit<Name, Heading, true> =>
		unitBuilder<Name, Heading, true>(name, heading, true, borrows, extra)
)

export const unit: typeof openUnit & { readonly sealed: typeof sealedUnit } = Object.freeze(
	Object.assign(openUnit, { sealed: sealedUnit })
)

/**
 * series(R): R's one primary key field, natural or a domain over an integer, whose own CHECK refuses a number past its
 * bound, runs 0, 1, 2, … with no gap, a law the statement states, and every write of R holds the series' one lock from
 * before its first read, so a write that appends one past the greatest number reads the greatest exactly. It is the
 * only lock no key splits: a call takes it only by writing R.
 */
export const series = builder(
	"series",
	[1, 1],
	<R extends AnyRelation>(target: R & SeriesKey<R>, ...extra: readonly []): Series<R> =>
		seriesBuilder<R>(target, extra)
)

/** The refusal of a series over a relation keyed otherwise than by one field of a type grizzle draws. */
type SeriesRefusal =
	Refusal<"a series' relation is keyed by one field alone, the series' numbers, of a type grizzle draws: natural or a domain over an integer">

/**
 * A series' relation is keyed by one field alone, of a type grizzle draws (DrawnType): natural or a domain over an
 * integer, as series(R) refuses at run time too.
 */
type SeriesKey<R> = R extends {
	readonly primaryKey: readonly [infer K]
	readonly fields: infer F
}
	? K extends keyof F
		? unknown extends DrawnType<F[K]>
			? unknown
			: SeriesRefusal
		: SeriesRefusal
	: SeriesRefusal

export const check = builder(
	"check",
	[3, 3],
	<
		const Name extends string,
		R extends AnyRelation | RuleReadDerived | AnyTransition,
		N extends string,
		C,
		Pr extends PredicateLike
	>(
		name: Name,
		target: R & Showing<N, C>,
		predicate: (
			row: RowScalars<Shows<N, C>>
		) => Pr &
			Parameterless<Pr> &
			(R extends RuleReadDerived | AnyTransition ? unknown : Hosted<Pr>),
		...extra: readonly []
	): Check<Name, R> => checkBuilder<Name, R>(name, target, predicate, extra)
)

/**
 * A side reads at least one term of its source, each once (ir/desc.ts SideDesc): a field, or pred of a natural field,
 * whose fact has no tuple on the side where the field is zero.
 */
export const on = builder(
	"on",
	[2],
	<
		R extends
			| AnyRelation
			| AnyClosed
			| RuleReadDerived
			| AnyTransition
			| Selection<AnyRelation | AnyClosed | RuleReadDerived | AnyTransition>,
		C,
		const T extends readonly [SideTermOf<C>, ...SideTermOf<C>[]]
	>(
		source: R & SourceShowing<string, C>,
		...terms: T & DistinctTerms<T>
	): Side<R, readonly [...T]> => {
		const list: T = terms
		return onBuilder<R, T>(source, list)
	}
)

/** pred(field): a natural field's value less one, defined only above zero; on(...) takes it as a term. */
export const pred = builder(
	"pred",
	[1, 1],
	<const F extends string>(field: F, ...extra: readonly []): Pred<F> => predBuilder<F>(field, extra)
)

/**
 * select(R, (row) => predicate): the facts of R a row predicate over their own fields holds of, in the row-check
 * language, the one spelling of a selection.
 */
export const select = builder(
	"select",
	[2, 2],
	<
		R extends AnyRelation | AnyClosed | RuleReadDerived | AnyTransition,
		N extends string,
		C,
		Pr extends PredicateLike
	>(
		target: R & Showing<N, C>,
		predicate: (row: RowScalars<Shows<N, C>>) => Pr & Parameterless<Pr>,
		...extra: readonly []
	): Selection<R> => selectBuilder<R>(target, predicate, extra)
)

/**
 * contained(source, target): every tuple of the source side is one of the target side's. A target selected by
 * equalities that fix fields beyond its terms,
 * `on(select(T, (t) => Logic.and([Logic.eq(t.kind, "x"), Logic.eq(t.root, t.id)])), "id")`, meets the source's tuples
 * there.
 */
export const contained = builder(
	"contained",
	[2, 2],
	<L extends AnySide, R extends AnySide, NL extends string, CL, KL, NR extends string, CR, KR>(
		left: L & SideShows<NL, CL> & SideOfKind<KL>,
		right: R &
			SideShows<NR, CR> &
			SideOfKind<KR> &
			SidesCompatible<SideHosts<CL, L["terms"]>, SideHosts<CR, R["terms"]>> &
			TransitionTarget<KL, KR>,
		...extra: readonly []
	): Containment<L, R> => containedBuilder<L, R>(left, right, extra)
)

/** mirrors(a, b): sugar for contained(a, b) and contained(b, a), which the schema states in its place. */
export const mirrors = builder(
	"mirrors",
	[2, 2],
	<L extends AnySide, R extends AnySide, NL extends string, CL, KL, NR extends string, CR, KR>(
		left: L & SideShows<NL, CL> & SideOfKind<KL> & MirrorsNoTransition<KL>,
		right: R &
			SideShows<NR, CR> &
			SideOfKind<KR> &
			SidesCompatible<SideHosts<CL, L["terms"]>, SideHosts<CR, R["terms"]>> &
			MirrorsNoTransition<KR>,
		...extra: readonly []
	): Mirrors<L, R> => mirrorsBuilder<L, R>(left, right, extra)
)

/**
 * The fields a count over Owner may name: Fields, those its owner's heading states, where Owner states more than Bound,
 * the builder's own bound for it; every name where it states no more (an argument typed any, or the bound itself), whose
 * heading states no field, so the count's bound is never the empty type. ReturnType reads a builder's result at its
 * bounds and relates it at arguments typed any, and reads `any` for a builder whose count is bounded by the empty type
 * there. The count stays bounded, never checked apart from its bound, so a refused count's argument takes the bound's
 * fields and nothing it feeds is refused for it.
 */
type CountOf<Owner, Bound, Fields extends string> = Bound extends Owner ? string : Fields

/**
 * fin(O, n): a family's slots, those of O's drawn count n, O an ordinary relation: a family's second argument. A closed
 * relation's count numbers the slots of its key, slots(C, n), and no family's.
 */
export const fin = builder(
	"fin",
	[2, 2],
	<
		O extends AnyRelation | AnyClosedRelation,
		ON extends string,
		OC,
		K,
		const N extends ([K] extends ["closedRelation"]
			? string
			: CountOf<OC, unknown, CountFieldIn<OC>>)
	>(
		owner: O &
			ShowingKind<ON, OC, K> &
			([K] extends ["closedRelation"]
				? Refusal<"a family counts by an ordinary relation's drawn count: a closed relation's count numbers the slots of its key">
				: unknown),
		count: N,
		...extra: readonly []
	): Fin<O, N> => finBuilder<O, N>(owner, count, extra)
)

/**
 * slots(C, n): a closed relation's slots, those of C's natural field n, which a closed relation's slot field reads
 * (slot). Never a family's.
 */
export const slots = builder(
	"slots",
	[2, 2],
	<C extends AnyClosedRelation, const N extends CountOf<C, AnyClosedRelation, NaturalFieldOf<C>>>(
		owner: C,
		count: N,
		...extra: readonly []
	): ClosedSlots<C, N> => slotsBuilder<C, N>(owner, count, extra)
)

/**
 * ordered(on(F, g…, i), fin(O, n)): each owner's members, its group g… paired with O's primary key, indexed by their
 * drawn index i exactly 0 … n − 1, in order.
 */
export const ordered = builder(
	"ordered",
	[2, 2],
	<
		F extends Side<AnyRelation | Selection<AnyRelation>>,
		Fi,
		N extends string,
		C,
		ON extends string,
		OC,
		OK extends ReadonlyArray<string>
	>(
		family: F &
			SideShows<N, C> &
			(
				| Side<AnyRelation>
				| Refusal<"a family's member side is a relation, never a selection: its members are every fact of the relation">
			) &
			OverFin<Fi, OrderedMember<C, F["terms"], OC, OK> & IndexOfCount<C, F["terms"], OC, Fi>>,
		ownerCount: Fi & FinShows<ON, OC, OK> & FamilySlots<Fi>,
		...extra: readonly []
	): OrderedFamily<F, Fi> => orderedBuilder<F, Fi>(family, ownerCount, extra)
)

/** counted(on(F, g…), fin(O, n)): each owner's n members, their index hidden. */
export const counted = builder(
	"counted",
	[2, 2],
	<
		F extends Side<AnyRelation | Selection<AnyRelation>>,
		Fi,
		N extends string,
		C,
		ON extends string,
		OC,
		OK extends ReadonlyArray<string>
	>(
		family: F &
			SideShows<N, C> &
			(
				| Side<AnyRelation>
				| Refusal<"a family's member side is a relation, never a selection: its members are every fact of the relation">
			) &
			OverFin<Fi, CountedMember<C, F["terms"], OC, OK> & CountedCount<OC, Fi>>,
		ownerCount: Fi & FinShows<ON, OC, OK> & FamilySlots<Fi>,
		...extra: readonly []
	): Counted<F, Fi> => countedBuilder<F, Fi>(family, ownerCount, extra)
)

/**
 * tree(T, parent, at, children): the ordered family of T over itself, T keyed by its root fields r… then its drawn
 * `start`, r… read off T's primary key, every row but each root a member, its drawn `parent` its parent's start in its
 * own tree, `at` its place among its siblings and `children` its count of them, with T's drawn `start` and `end` its
 * pre-order interval and r… the caller's fields each tree's rows share.
 */
export const tree = builder(
	"tree",
	[4, 4],
	<
		T extends AnyRelation,
		N extends string,
		C,
		K,
		const P extends string,
		const A extends string,
		const Ch extends string
	>(
		self: T & ShowingKeyed<N, C, K> & SelfFamily<C, K, readonly [P, A], Ch>,
		parent: P,
		at: A,
		children: Ch,
		...extra: readonly []
	): Tree<Side<T, readonly [P, A]>, Fin<T, Ch>> =>
		treeBuilder<T, P, A, Ch>(self, parent, at, children, extra)
)

/**
 * fold(family, Monoid.m, step, end): the family's members' step values combined by the monoid in slot order, each
 * owner's result in its end fields. `step` is on(member | select(member, φ), g…, x, …accumulators): the group, the
 * value (none for count), then none or one accumulated (before, after) pair per plane; `end` is on(owner, k…, …ends),
 * one accumulated field per plane. The step is read per member row, each member once by its key in the family, never as
 * the set of its projected tuples: two members of one step value both step, so a sum counts the value twice.
 */
export const fold = builder(
	"fold",
	[4, 4],
	<
		Fa extends AnyFamily,
		M extends AnyMonoid,
		S extends Side<AnyRelation | Selection<AnyRelation>>,
		E extends Side<AnyRelation>,
		SN extends string,
		SC,
		EN extends string,
		EC,
		EK
	>(
		family: Fa,
		monoid: M,
		stepSide: S &
			SideShows<SN, SC> &
			(
				| Side<MemberRelationOf<Fa> | Selection<MemberRelationOf<Fa>>>
				| Refusal<"a fold's step is its family's member: its group, its value, then an accumulated pair per plane">
			) &
			FoldStep<Fa, M, SC, S["terms"]>,
		end: E &
			SideShowsKeyed<EN, EC, EK> &
			(
				| Side<OwnerRelationOf<Fa>>
				| Refusal<"a fold's end names one accumulated field of the owner per plane">
			) &
			FoldEnd<Fa, M, EC, EK, E["terms"], SC, S["terms"]>,
		...extra: readonly []
	): Fold<Fa, M, S, E> => foldBuilder<Fa, M, S, E>(family, monoid, stepSide, end, extra)
)

/**
 * law({ name, source }, declaration): the declaration, with the catalog entry its author declares for the laws it
 * states, which lawsOf and every outcome that names one of those laws carry as the law's `entry` (types/changeset
 * LawEntry `declared`), where a law nothing declares one for carries the entry grizzle derives: a statement's laws; a
 * relation's primary key's law; a str.regex, str.and or str.bytes type's pattern law
 * at every stored field it types, one entry for the type; and a domain's law. `name` and `source` are any nonempty
 * texts: a catalog's name for the law, say, and the specification section it reads. The entry is no part of the law's
 * identity, so a changed entry is no migration. One law takes one entry. Its type states the name (LawNamed), which
 * the schema's laws are named by (LawNameOf), so a refusal's law is compared with a name its schema declares alone.
 * A declaration that states no law takes none: a mutable, a race, an unsealed unit, and a field type of no law of its
 * own (LawDeclaration).
 */
export const law = builder(
	"law",
	[2, 2],
	<const N extends string, const S extends LawDeclaration>(
		entry: { readonly name: N; readonly source: string },
		declaration: S & StatesLaw<S>,
		...extra: readonly []
	): S & LawNamed<N> => lawBuilder<S>(entry, declaration, extra)
)

/**
 * What law(entry, declaration) takes: a declaration that states a law of its own: a statement but a mutable and a
 * race, a relation, or a field of a lawful type (types/fields LawfulField, the types scalar/registry.ts statesLaw admits).
 */
type LawDeclaration =
	| Exclude<Statement, Mutable<unknown> | Race<unknown>>
	| AnyRelation
	| LawfulField

/**
 * An unsealed unit states no law: the seal is a sealed unit's law, law(entry, unit.sealed(name, heading, borrows)); nor does a
 * field the database writes (types/fields DatabaseWrittenField): its type's law is the one its entry is declared at.
 */
type StatesLaw<S> =
	S extends Unit<string, unknown, false>
		? Refusal<"an unsealed unit states no law: the seal is a sealed unit's, law(entry, unit.sealed(name, heading, borrows))">
		: S extends DatabaseWrittenField
			? Refusal<"a field the database writes states no law of its own: its type's is the law, law(entry, natural) or law(entry, instant.stored)">
			: unknown

/** The closed set of monoids a fold combines by: count, sum, or, twos (two planes) and max. */
export const Monoid: { readonly [M in MonoidName]: MonoidOf<M> } = monoids

/**
 * context.claims(name, fields): the session's relation parameters, a source of at most one fact, matched by a rule of
 * any query over any schema, read from the claims the layer's verify returns for a Db's token, its fields the payload's
 * own top-level claims.
 */
const contextClaims = builder(
	"context.claims",
	[2, 2],
	<const Name extends string, const Fields extends Readonly<Record<string, ContextField>>>(
		name: Name,
		fields: Fields & ContextFieldsOf<Fields>,
		...extra: readonly []
	): Context<Name, Fields> => contextClaimsBuilder<Name, Fields>(name, fields, ...extra)
)

/**
 * context.claim(name, claim, fields): a context of a token's claims, matched as context.claims's is, its fields read
 * from the nested claim object `claim` names, no fact where the token holds none.
 */
const contextClaim = builder(
	"context.claim",
	[3, 3],
	<const Name extends string, const Fields extends Readonly<Record<string, ContextField>>>(
		name: Name,
		claim: string,
		fields: Fields & ContextFieldsOf<Fields>,
		...extra: readonly []
	): Context<Name, Fields> => contextClaimBuilder<Name, Fields>(name, claim, fields, ...extra)
)

/**
 * context.attested(name, fields): a context its server attests, a source of at most one fact, matched as a token's
 * context is, whose fact the server states where it opens a Db (Db.open's `attested`, an HTTP handler's `attest` of its
 * request), never a token's claim and never a client's input: `context.attested("Origin", { address: inet })` for the
 * address a request reached the server from, as the server's edge reports it.
 */
const contextAttested = builder(
	"context.attested",
	[2, 2],
	<const Name extends string, const Fields extends Readonly<Record<string, ContextField>>>(
		name: Name,
		fields: Fields & ContextFieldsOf<Fields>,
		...extra: readonly []
	): Context<Name, Fields, "attested"> => attestedBuilder<Name, Fields>(name, fields, ...extra)
)

/**
 * The contexts, one builder per source of a context's one fact: a token's top-level claims (context.claims), the
 * nested claim object a name chooses (context.claim), or the facts its server attests (context.attested).
 */
export const context: {
	readonly claims: typeof contextClaims
	readonly claim: typeof contextClaim
	readonly attested: typeof contextAttested
} = Object.freeze({ claims: contextClaims, claim: contextClaim, attested: contextAttested })

/**
 * role(base, name, relations, { writes, contexts, scope }): relations defined over the base, a schema: whole relations
 * of the base, each under its own name, and queries over it; and its definition, every member stated
 * (RoleDefinition): `writes`, each role relation it writes by name to `insert`, where it only adds facts, or `write`,
 * an open relation it changes, so a relation is written one way; `contexts`, the contexts the role declares, the facts
 * its Db's claims hold, the only contexts its query entries and its programs match, a program over the base among
 * them; and `scope`, the owners of the units its claims bind, by unit name. An entry, or a member of a list, typed
 * `any` is refused (MembersTyped).
 */
export const role = builder(
	"role",
	[4, 4],
	<
		Base extends AnySchema,
		const Name extends string,
		const Rs extends Readonly<Record<string, EntryValue>>,
		const W extends RoleWrites,
		const C extends ReadonlyArray<AnyContext>
	>(
		base: Base,
		name: Name,
		relations: Rs & EntriesCheck<Base, Rs, DeclaredContexts<C>> & MembersTyped<Rs>,
		definition: RoleDefinition<W & WritesChecked<Base, Rs, W>, C & MembersTyped<C>>,
		...extra: readonly []
	): Role<
		Base,
		Name,
		RoleRelations<Rs>,
		WrittenUnder<W, "insert">,
		WrittenUnder<W, "write">,
		DeclaredContexts<C>,
		C[number]
	> => roleBuilder<Base, Name, Rs, W>(base, name, relations, definition, ...extra)
)
