/**
 * What the binding reads of an installation (sql/bind.ts ReadCatalog): each stored table, its relation, the installed
 * columns an index serves, its fields and the law columns its laws add, each by its arm and with its kind (sql/bind.ts
 * BindColumn), and its keys, each its installed columns; each head's table (`headTable`); and each role's view. One
 * derivation of these facts, from the law model and the installed names (`lawCatalogOf`), walked once for each
 * installation and law model, serves every statement bound against the installation: its routines', which the
 * installation binds (`installCatalog`), and its served programs', which compile before it plans its indexes, each over
 * the catalog its artifacts hold (program/schema.ts SchemaArtifacts `catalog`, `servedCatalog`), a role's its base's
 * with the role's world views beside it.
 *
 * What a column is (`columnOf`): a search document is no B-tree's key, so an equality on one is a filter beside a read's
 * binding, but GIN serves its match, and GiST a range's Allen relations; nor is a column whose value no index holds
 * (sql/requests.ts holdsEquality), which no B-tree entry holds alone and no hash class serves, a set's bit string and a
 * vector past one entry, whose equality binds nothing. Of a B-tree's, a roster's handle and a boolean hold few values,
 * the share of the rows they pick bounded whatever the store holds, every other many, a vector among them, which
 * pgvector's B-tree class (vector_ops) keys, as a key of one does, by its own `=`, and whose distance HNSW serves. A byte
 * string and a text of no byte bound are columns like any other: a read that binds one asks for it, and the index
 * engine decides what serves it, a hash index for a byte string, an undigested text refused UnrepresentableKey
 * (physical/indexes/engine.ts refusedUndigested), so the rule of what serves a value no entry holds and a hash class
 * serves has one place.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { guarantees } from "#compiler/check/refinement/index.ts"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeName, TypeRef } from "#compiler/core/literal.ts"
import { relationKeys } from "#compiler/ir/law.ts"
import {
	baseTypeRef,
	fieldColumnType,
	lawColumnType,
	type PhysicalNames,
	sessionTypeRef
} from "#compiler/ir/physical.ts"
import {
	baseOf,
	capsOf,
	equalityIsIdentity,
	fewValued,
	isRangeCarrier,
	nativeNames,
	type ScalarType,
	subsumes
} from "#compiler/ir/scalar.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { KeyedTable, InstallBuilder, TargetField } from "#compiler/physical/ddl/context.ts"
import {
	type LedgerHeadColumn,
	ledgerHeadTableName,
	ledgerHeadType
} from "#compiler/physical/ddl/ledger.ts"
import type { InstallNames } from "#compiler/physical/ddl/names.ts"
import { sessionsKeyed } from "#compiler/physical/ddl/session.ts"
import { headStamper, headStamperType, headTables } from "#compiler/physical/ddl/stamps.ts"
import type { PatternDfas } from "#compiler/scalar/regex/inclusion.ts"
import { btreeEntry, datumBound, isFixedWidth } from "#compiler/schema/representability.ts"
import {
	type CreateConstraintTrigger,
	type CreateImmutableGuardTrigger,
	type CreateTransitionTrigger,
	judgeLogColumns,
	type NameKey,
	nameKey,
	type ObjectName,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import type {
	BindColumn,
	BindTable,
	BindView,
	ColumnPgTypes,
	HashRow,
	ReadCatalog,
	WorldBinding
} from "#compiler/sql/bind.ts"
import { namedType, types as pgTypes } from "#compiler/sql/build.ts"
import { wholeViewAlias } from "#compiler/sql/naming.ts"
import {
	holdsEquality,
	type IndexColumn,
	keyTermText,
	unhashedType
} from "#compiler/sql/requests.ts"
import { installationTypes, installedTypes } from "#compiler/sql/type-schemas.ts"

/** What a column's kind reads of the installation (`columnOf`): the vector extension's schema, and each named type's
 * base (ReadCatalog `namedBase`). */
interface ColumnInstallation {
	readonly vectorSchema: string
	readonly namedBase: ReadCatalog["namedBase"]
}

/**
 * A column as an index serves it (see the header), a field or a law column, `field` the field whose values it holds, of
 * the PostgreSQL types `pg`, which it states (sql/bind.ts BindColumn `types`), by its carrier: a range's, whose Allen
 * relations GiST serves and whose equality and order a B-tree does, many-valued; a search document's, which GIN serves;
 * and every other by whether an index holds the value its equality binds (sql/requests.ts holdsEquality): where a
 * B-tree entry holds it alone, its widest datum (schema/representability.ts datumBound) within BTMaxItemSize
 * (btreeEntry), or a hash class serves its base type (sql/requests.ts unhashedType, by `namedBase`, the installation's
 * named types' bases), a B-tree's, of a network, a vector, whose distance HNSW serves under the installation's cosine
 * class, a text or a scalar, holding few values or many, a byte string and a text of no byte bound among them; where
 * neither, a column no B-tree keys, whose equality binds nothing: a set's bit string, which a key counts at the most
 * codes a roster numbers, past any entry, and a vector past one entry, whose distance HNSW serves all the same. A
 * B-tree's states whether its `=` fixes an order past it, its type's mergeableEquality (sql/bind.ts BindColumn
 * `fixesOrder`); every bookkeeping table's column's does, a boolean's, a text's, a digest's and an integer's.
 */
const columnOf = (
	field: TargetField,
	column: IndexColumn,
	pg: ColumnPgTypes,
	installation: ColumnInstallation
): BindColumn => {
	const carrier = baseOf(field.type).carrier
	const fixesOrder = capsOf(field.type).includes("mergeableEquality")
	if (isRangeCarrier(carrier)) {
		return { kind: "allen", column, types: pg, holds: "many", fixesOrder }
	}
	if (carrier === "tsvector") {
		return { kind: "search", column, types: pg }
	}
	const datum = datumBound(field.desc)
	const held = holdsEquality({
		entry:
			datum !== undefined &&
			btreeEntry([{ name: keyTermText(column), datum, nullable: column.kind === "law" }]).ok,
		hashed: !unhashedType(pg.base, installation.namedBase)
	})
	const cosine = { kind: "vectorCosine", schema: installation.vectorSchema } as const
	if (!held) {
		return carrier === "vector"
			? { kind: "vector", column, types: pg, cosine }
			: { kind: "scalar", column, types: pg }
	}
	const holds = fewValued[carrier] ? "few" : "many"
	if (carrier === "vector") {
		return { kind: "vector", column, types: pg, holds, fixesOrder, cosine }
	}
	if (carrier === "inet" || carrier === "cidr") {
		return { kind: "network", column, types: pg, holds, fixesOrder }
	}
	if (field.desc.kind === "bytea") {
		return { kind: "bytes", column, types: pg, holds, fixesOrder }
	}
	return carrier === "text"
		? {
				kind: "text",
				column,
				types: pg,
				holds,
				fixesOrder,
				bytes: datum === undefined ? "unbounded" : "bounded"
			}
		: { kind: "scalar", column, types: pg, holds, fixesOrder }
}

/**
 * The PostgreSQL types of grizzle's carriers (ir/scalar.ts nativeNames) whose equality function is not leakproof, so no
 * qual of it passes a security barrier (allpaths.c qual_is_pushdown_safe): numeric_eq, record_eq, range_eq and
 * tsvector_eq, and pgvector's vector_eq, which its extension script (vector--0.8.7.sql) creates without LEAKPROOF;
 * every other carrier's equality, int2eq to biteq, uuid_eq, texteq and byteaeq among them, is. PostgreSQL 19.0's
 * pg_proc.proleakproof of each `=` operator's function over two operands of one type says so.
 */
const leakyTypes: ReadonlySet<string> = new Set([
	"numeric",
	"record",
	"int4range",
	"int8range",
	"daterange",
	"tsvector",
	"vector"
])

/**
 * Whether PostgreSQL's equality on a value of `type` is leaky (`leakyTypes`): the one rule of what a security barrier
 * passes, which a world view's access reads (physical/access/extract.ts WorldView).
 */
export const leakyEquality = (type: ScalarType): boolean =>
	leakyTypes.has(nativeNames[baseOf(type).carrier])

/** A view PostgreSQL plans apart under the reference's alias, whose body no plan names (sql/bind.ts BindView). */
const apartView: BindView = { kind: "apart" }

/**
 * The installed names the binding's catalog reads (`lawCatalogOf`): a table's and its columns', a whole view's, the
 * level each relation is installed in, which holds the row type of a hash index over its byte strings, and each head's
 * table's (physical/ddl/stamps.ts headTables); and the types its columns are declared by (`fieldTypes`, `lawTypes`).
 */
type CatalogNames = PhysicalNames & Pick<InstallNames, "wholeView" | "levelOf" | "head">

/**
 * The stored tables, head tables and whole views of a law model under its installed names, each by its name's key
 * (`lawCatalogOf`): what every catalog over the model reads (`catalogOver`), beside the world views of the role it
 * binds for, which no relation of the model holds, so one walk of the model's relations serves every role's catalog,
 * where each served compile walked them again (metis's suite installation at grizzle eb2ad38d: 1,878 tables, walked
 * for each compiled member and read).
 */
export interface LawCatalog {
	readonly tables: ReadonlyMap<NameKey, BindTable>
	readonly views: ReadonlyMap<NameKey, BindView>
	/**
	 * The type of each domain a stored field is declared by, by the domain's key (`domainKey`): each installed, where an
	 * ancestor along a field type's chain may be a refinement no column declares and the installation installs no domain
	 * of.
	 */
	readonly domains: ReadonlyMap<string, ScalarType>
	/**
	 * The admitted patterns of the law model's own compile (laws/model/model.ts LawModel `checked`, check/schema.ts
	 * CheckedSchema `patterns`), whose automata prove one text refinement's language within its bound inside another's
	 * (`domainContains`): every domain of `domains` is a stored field's type, so each pattern it reads is the schema's
	 * own, and no pattern of a served compile enters the table.
	 */
	readonly patterns: PatternDfas
	/** The installation's schemas (ir/physical.ts PhysicalNames installed), as every catalog over the model reads them
	 * (sql/bind.ts ReadCatalog `installed`). */
	readonly installed: ReadonlySet<string>
	/**
	 * The type each named type of the installation holds its values as, by the type's key (`typeNameKey`), what every
	 * catalog over the model reads (sql/bind.ts ReadCatalog `namedBase`): each roster's domain's smallint and its bits
	 * domain's bit(n) at the roster's width in the installation's codes, a set of a code's roster whatever field holds
	 * it; the digest domain's bytea; the domain a stored field is declared by, a declared domain's, a text refinement's,
	 * the type a session holds its values as (ir/physical.ts sessionTypeRef), a variant's none, held as its composite,
	 * which a hash class serves as it serves its arms; the vector extension's vector itself.
	 */
	readonly bases: ReadonlyMap<string, TypeRef>
}

/** A named type's key (core/literal.ts TypeName), its schema's and its name's. */
const typeNameKey = (type: TypeName): string => `${type.schema}\u0000${type.name}`

/** A domain's key, of a named type of no array (`domainContains`); none for any other type. */
const domainKey = (type: TypeRef): string | undefined =>
	type.kind === "named" && !type.array && type.typmod.length === 0 ? typeNameKey(type) : undefined

/**
 * A field's column's PostgreSQL types (sql/bind.ts ColumnPgTypes): the type the installer declares it by, a domain's, a
 * text refinement's or a roster's among them (ir/physical.ts fieldColumnType), over the field's base type, its equality
 * identity as its type's is (ir/scalar.ts equalityIsIdentity).
 */
const fieldTypes = (names: PhysicalNames, type: ScalarType): ColumnPgTypes => ({
	own: fieldColumnType(names, type).type,
	base: baseTypeRef(names, type),
	identity: equalityIsIdentity(type)
})

/**
 * A law column's PostgreSQL types (sql/bind.ts ColumnPgTypes): its held field's base type, which the installer declares
 * it by, a domain's never (ir/physical.ts lawColumnType), its equality identity as the field's type's is
 * (ir/scalar.ts equalityIsIdentity).
 */
const lawTypes = (names: PhysicalNames, type: ScalarType): ColumnPgTypes => {
	const own = lawColumnType(names, type).type
	return { own, base: own, identity: equalityIsIdentity(type) }
}

/**
 * The stored tables of the law model `model` under the installed names `names` (see the header), each by its name's
 * key, beside `bookkeeping`'s and every head's table (`headTable`, physical/ddl/stamps.ts headTables): an ordinary
 * relation's and a stored derived relation's, each column by its installed name, each key of no range by its installed
 * columns; and each one's whole view (InstallNames `wholeView`), its table read under the alias its body names it by
 * (sql/naming.ts wholeViewAlias), each of its columns the table's column it reads, a closed id's decoded column its
 * code's (physical/access/world-views.ts viewColumns).
 */
const lawCatalogOf = (
	model: LawModel,
	names: CatalogNames,
	bookkeeping: ReadonlyMap<NameKey, BindTable>,
	keyed: ReadonlyArray<KeyedTable>
): LawCatalog => {
	const tables = new Map<NameKey, BindTable>(bookkeeping)
	const views = new Map<NameKey, BindView>()
	const domains = new Map<string, ScalarType>()
	const bases = new Map<string, TypeRef>([
		...Array.from(names.codes.rosters).flatMap(
			([roster, codec]) =>
				[
					[typeNameKey(names.rosterDomain(roster)), pgTypes.smallint],
					[typeNameKey(names.bitsDomain(roster)), pgTypes.bit(codec.width)]
				] as const
		),
		[typeNameKey(names.digestDomain), pgTypes.bytea],
		[
			typeNameKey({ schema: names.vectorSchema, name: "vector" }),
			namedType(names.vectorSchema, "vector", [])
		]
	])
	/** The installation's named types' bases (`bases`), by which a column's base type is judged hashed (`columnOf`): a
	 * column's base is a builtin, a set's bits domain or the vector, each held from the first, never a field's domain. */
	const installation: ColumnInstallation = {
		vectorSchema: names.vectorSchema,
		namedBase: (type: TypeName) => bases.get(typeNameKey(type))
	}
	const lawColumns = Map.groupBy(
		model.natives.flatMap(({ object }) => (object.kind === "LawColumn" ? [object] : [])),
		(c) => c.relation.name
	)
	for (const [relation, r] of Object.entries(model.theory.relations)) {
		if (r.kind === "closed") {
			continue
		}
		/** Its fields, by their installed names, and the law columns its laws add, each by its identifier, its
		 * installed name, typed by the field whose values it holds (ir/law.ts TableNative `LawColumn`): a family's
		 * index, successor and predecessor, a selected side's term, which every binding reads as it reads a field. */
		const columns = new Map<string, BindColumn>([
			...r.fields.map(
				(f) =>
					[
						names.column(relation, f.name),
						columnOf(f, { kind: "field", field: f.name }, fieldTypes(names, f.type), installation)
					] as const
			),
			...(lawColumns.get(r.name) ?? []).map(
				(c) =>
					[
						c.column,
						columnOf(
							c.field,
							{ kind: "law", column: c.column },
							lawTypes(names, c.field.type),
							installation
						)
					] as const
			)
		])
		const viewed = new Map<string, string>()
		for (const f of r.fields) {
			const installed = names.column(relation, f.name)
			viewed.set(installed, installed)
			if (baseOf(f.type).carrier !== "code") {
				continue
			}
			viewed.set(identifierOf(identity.decodedColumn(f.name)), installed)
		}
		const keys = relationKeys(r).flatMap((k) =>
			k.kind === "scalar" ? [k.fields.map((f) => names.column(relation, f.name))] : []
		)
		/** A stored derived relation's byte strings, bound together by equality, are read through the hash index the
		 * installation makes of their row, cast to its type (physical/indexes/engine.ts hashedRow), named here as there. */
		const byName: ReadonlyMap<string, BindColumn> = columns
		const hashRow: HashRow =
			r.kind === "stored"
				? {
						kind: "typed",
						type: (bound) =>
							namedType(
								installationTypes(names.levelOf(relation)),
								identifierOf(
									identity.hashRow(
										relation,
										bound.map((c) => {
											const column = byName.get(c)?.column
											return column?.kind === "field"
												? column.field
												: defect(`the field of ${c}, a byte string the row binds`)
										})
									)
								),
								[]
							)
					}
				: { kind: "none" }
		/** Each text field whose digest field holds its SHA-256 (ir/law.ts StoredRelationOf `digests`), generated or carried by lineage,
		 * both by installed name, its digest computed by the library's textDigest, which the digest's generation calls, so
		 * the installation installs it. */
		const digests = new Map(
			[...r.digests].map(
				([text, digest]) =>
					[
						names.column(relation, text),
						{ column: names.column(relation, digest), digest: names.library("textDigest") }
					] as const
			)
		)
		for (const f of r.fields) {
			const own = fieldTypes(names, f.type).own
			const key = domainKey(own)
			if (key !== undefined) {
				domains.set(key, f.type)
			}
			if (own.kind === "named" && baseOf(f.type).carrier !== "variant") {
				bases.set(typeNameKey(own), sessionTypeRef(names, f.type))
			}
		}
		/** Each named type of fixed-width base a field of it or a law column's field is declared by, by its name, with the
		 * family of its values' datum, its base's, as coverage reads the relation's types (physical/indexes/engine.ts
		 * coveredRelationOf), so the binding sizes a computed key's cast to one as coverage does (sql/bind.ts keyTyping). */
		const namedFamilies = new Map(
			[...r.fields, ...(lawColumns.get(r.name) ?? []).map((c) => c.field)].flatMap((f) => {
				const datum = datumBound(f.desc)
				if (datum === undefined || !isFixedWidth(datum)) {
					return []
				}
				const { type } = fieldColumnType(names, f.type)
				return type.kind === "named" && !type.array ? [[type.name, datum.family] as const] : []
			})
		)
		const source = names.relation(relation)
		const table: BindTable = {
			relation,
			columns,
			computed: new Map(),
			keys,
			hashRow,
			digests,
			namedFamilies
		}
		tables.set(nameKey(source), table)
		/** A relation whose whole view's name does not fit has none: a role that holds it whole is refused where it is
		 * named (physical/ddl/names.ts namedRole), so no statement reads one. */
		const whole = catchCompileError(() => names.wholeView(relation))
		if (whole.ok) {
			views.set(nameKey(whole.value), {
				kind: "whole",
				table,
				alias: wholeViewAlias(source),
				columns: viewed
			})
		}
	}
	for (const head of headTables(model.theory.instants, names)) {
		tables.set(nameKey(head.table), headTable(names, head, installation))
	}
	for (const table of keyed) {
		tables.set(nameKey(table.table), keyedTable(names, table, installation))
	}
	return {
		tables,
		views,
		domains,
		patterns: model.checked.patterns,
		installed: names.installed,
		bases
	}
}

/**
 * The catalog of `law` (LawCatalog) with `worlds`, a role's world views (BindView `world`), beside its whole views, and
 * which other names are views PostgreSQL plans apart, `apart`: a name is a whole view's before a world view's. A domain
 * holds every value of another (ReadCatalog `domainContains`) where it is the other or an ancestor along its chain
 * (ir/scalar.ts subsumes), or where both are text refinements and the other's language within its bound lies inside its
 * own and within its bound (check/refinement/index.ts guarantees), which its CHECK, the bound's test and the pattern's
 * (text/membership.ts membershipTerms), tests: a union's arm's column of 64 bytes of `^.+$`, cast to the union's column
 * type, the other arm's 69 bytes of `^.*$`, which holds both (check/refinement/index.ts combine).
 */
const catalogOver = (
	law: LawCatalog,
	worlds: ReadonlyArray<WorldBinding>,
	apart: (key: NameKey, tables: ReadonlyMap<NameKey, BindTable>) => boolean,
	fired: ReadCatalog["fired"]
): ReadCatalog => {
	const world = new Map<NameKey, BindView>(
		worlds.map((view) => [nameKey(view.name), { kind: "world", view }] as const)
	)
	return {
		table: (key) => law.tables.get(key),
		view: (key) =>
			law.views.get(key) ?? world.get(key) ?? (apart(key, law.tables) ? apartView : undefined),
		fired,
		domainContains: (sup, sub) => {
			const [up, down] = [domainKey(sup), domainKey(sub)]
			const supType = up === undefined ? undefined : law.domains.get(up)
			const subType = down === undefined ? undefined : law.domains.get(down)
			return (
				supType !== undefined &&
				subType !== undefined &&
				(subsumes(supType, subType) || guarantees(subType, supType, law.patterns))
			)
		},
		installed: law.installed,
		namedBase: (type) => law.bases.get(typeNameKey(type))
	}
}

/**
 * The ledger's head of the installation in `schema` as the binding reads it (physical/ddl/ledger.ts
 * ledgerHeadTableName, deploy/ledger/ledger.ts headTable), the one bookkeeping table an installed routine reads: the
 * snapshot guard's one read of its one row, whole. Its columns as every table's are (`columnOf`): its key and whether
 * its folder is complete, booleans, each of few values; the folder's name, a text of at most a file name's bytes
 * (deploy/ledger/ledger.ts fileNameDomainDdl); its target, a digest's bytes; each
 * of the types its CREATE TABLE declares it by (physical/ddl/ledger.ts ledgerHeadType), whose equality, a boolean's, a
 * text's and a byte string's, is identity.
 */
const ledgerHead = (schema: string): ReadonlyMap<NameKey, BindTable> => {
	const column = (
		c: LedgerHeadColumn,
		kind: "scalar" | "text",
		holds: "few" | "many"
	): readonly [string, BindColumn] => {
		const shared = {
			column: { kind: "field", field: c },
			types: { ...ledgerHeadType(schema, c), identity: true },
			holds,
			fixesOrder: true
		} as const
		return [c, kind === "text" ? { kind, ...shared, bytes: "bounded" } : { kind, ...shared }]
	}
	return new Map([
		[
			nameKey({ schema, name: ledgerHeadTableName }),
			{
				relation: ledgerHeadTableName,
				columns: new Map([
					column("head", "scalar", "few"),
					column("folder", "text", "many"),
					column("target", "scalar", "many"),
					column("complete", "scalar", "few")
				]),
				keys: [["head"]],
				hashRow: { kind: "none" },
				digests: new Map(),
				computed: new Map(),
				namedFamilies: new Map()
			}
		]
	])
}

/**
 * A keyed table as the binding reads it (physical/ddl/context.ts KeyedTable): each of its columns as a field's column
 * is (`columnOf`), by its installed name, which stands for its field in every request on it, and its primary key. So
 * the sealed sessions' entry and reader probe the backend's row at its key, which the table's primary key serves
 * (physical/ddl/session.ts sessionsKeyed), where a catalog that did not hold the table bound the read as one of a
 * relation it did not know, advised no access path for it.
 */
const keyedTable = (
	names: PhysicalNames,
	keyed: KeyedTable,
	installation: ColumnInstallation
): BindTable => ({
	relation: keyed.relation,
	columns: new Map<string, BindColumn>(
		keyed.fields.map(
			([column, field]) =>
				[
					column,
					columnOf(
						field,
						{ kind: "field", field: column },
						fieldTypes(names, field.type),
						installation
					)
				] as const
		)
	),
	keys: [keyed.key],
	hashRow: { kind: "none" },
	digests: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
})

/**
 * A head's table as the binding reads it, a keyed table (`keyedTable`) beside its stamper, a transaction's id a read
 * compares beside the key alone (physical/ddl/clocked.ts), of the type its CREATE TABLE declares it by
 * (physical/ddl/stamps.ts headStamperType), whose equality is identity, a column no B-tree keys, its equality a filter.
 * So a clock's guard's probe of its head binds the head's key, and a served delete of a place's groups deletes each
 * group's head at it (write/insert/stamp.ts placeReleases), which the head's primary key serves.
 */
const headTable = (
	names: PhysicalNames,
	head: KeyedTable,
	installation: ColumnInstallation
): BindTable => {
	const keyed = keyedTable(names, head, installation)
	return {
		...keyed,
		columns: new Map<string, BindColumn>([
			...keyed.columns,
			[
				headStamper,
				{
					kind: "scalar",
					column: { kind: "field", field: headStamper },
					types: { own: headStamperType, base: headStamperType, identity: true }
				}
			]
		])
	}
}

/**
 * The rule judge's log and each judged table's rows as the binding reads them (sql/ast.ts CreateJudgeLog,
 * CreateJudgeRows, physical/ddl/rules.ts addRules), bookkeeping tables the judge and the captures read at the tuple ids
 * the log links and names and at each transaction's slot: of the log, a slot's transaction and whether its row moved out
 * of it, a head's newest row, each capture's row's link to the one before it, its table's tag, the lock ids its rows
 * borrow and the tuple id of its rows; of a table's rows, each delta's rows, an array. Each column is one value of a row
 * no read binds but by tuple id or through ON CONFLICT at the slot, which no key of the binding's states.
 */
const judgeLog = (statements: ReadonlyArray<SqlStatement>): ReadonlyMap<NameKey, BindTable> =>
	new Map(
		statements.flatMap((s): ReadonlyArray<readonly [NameKey, BindTable]> =>
			s.kind === "createJudgeLog" || s.kind === "createJudgeRows"
				? [[nameKey(s.table), judgeLogTable(s)]]
				: []
		)
	)

/**
 * The judge's log or a judged table's rows as the binding reads it (judgeLog): its columns, each of the type its CREATE
 * UNLOGGED TABLE declares it by: of the log (sql/ast.ts CreateJudgeLog), a slot's transaction, an xid8; whether its row
 * moved, a boolean; a head's newest row, a capture's link and its rows, tuple ids; its table's tag, of the log's `tag`;
 * the lock ids, an int8 array; of a table's rows (CreateJudgeRows), each delta's rows, an array of the delta's row
 * type, whose equality is no identity where a column of the row is a float's, so none of them is read as one. Its key
 * none.
 */
const judgeLogTable = (
	s: Extract<SqlStatement, { readonly kind: "createJudgeLog" | "createJudgeRows" }>
): BindTable => {
	const scalar = (
		field: string,
		own: TypeRef,
		identical: boolean
	): readonly [string, BindColumn] => [
		field,
		{
			kind: "scalar",
			column: { kind: "field", field },
			types: { own, base: own, identity: identical },
			holds: "many",
			fixesOrder: true
		}
	]
	return {
		relation: s.table.name,
		columns: new Map(
			s.kind === "createJudgeLog"
				? [
						scalar(judgeLogColumns.xact, pgTypes.xid8, true),
						scalar(judgeLogColumns.moved, pgTypes.boolean, true),
						scalar(judgeLogColumns.last, pgTypes.tid, true),
						scalar(judgeLogColumns.prev, pgTypes.tid, true),
						scalar(judgeLogColumns.of, s.tag, true),
						scalar(
							judgeLogColumns.locks,
							{
								kind: "builtin",
								name: "bigint",
								array: true
							},
							true
						),
						scalar(judgeLogColumns.at, pgTypes.tid, true)
					]
				: s.sides.map((side) =>
						scalar(
							side.column,
							{
								kind: "named",
								schema: installedTypes(side.type.schema),
								name: side.type.name,
								typmod: [],
								array: true
							},
							false
						)
					)
		),
		keys: [],
		hashRow: { kind: "none" },
		digests: new Map(),
		computed: new Map(),
		namedFamilies: new Map()
	}
}

/** The functions a trigger runs its table's rows by: its own, and a rule capture's twin, which a data step's capture
 * swap runs in its place (sql/ast.ts TriggerTwin). */
const triggerFunctions = (
	trigger: CreateImmutableGuardTrigger | CreateConstraintTrigger | CreateTransitionTrigger
): ReadonlyArray<ObjectName> => {
	switch (trigger.kind) {
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
			return [trigger.function]
		case "createTransitionTrigger":
			return trigger.twin.kind === "twin"
				? [trigger.function, trigger.twin.function]
				: [trigger.function]
	}
}

/**
 * The catalog of the installation `b` builds (see the header), every other view its statements create one PostgreSQL
 * plans apart, as a world view is, and each trigger function's table's columns, each its type, by the function every trigger the statements create on a table
 * calls, and the ledger's head its snapshot guard reads (`ledgerHead`), beside the law model's tables and heads
 * (`lawCatalogOf`).
 */
export const installCatalog = (b: InstallBuilder): ReadCatalog => {
	const statements = b.graph.statements()
	const views = new Set(
		statements.flatMap((s) => (s.kind === "createView" ? [nameKey(s.name)] : []))
	)
	const columns = new Map(
		statements.flatMap((s) =>
			s.kind === "createTable"
				? [[nameKey(s.table), new Map(s.columns.map((c) => [c.name, c.type] as const))] as const]
				: []
		)
	)
	const fired = new Map(
		statements.flatMap((s) => {
			const trigger =
				s.kind === "createImmutableGuardTrigger" ||
				s.kind === "createConstraintTrigger" ||
				s.kind === "createTransitionTrigger"
					? s
					: undefined
			const table = trigger === undefined ? undefined : columns.get(nameKey(trigger.table))
			return trigger === undefined || table === undefined
				? []
				: triggerFunctions(trigger).map((fn) => [nameKey(fn), table] as const)
		})
	)
	return catalogOver(
		lawCatalogOf(b.model, b.names, new Map([...ledgerHead(b.schema), ...judgeLog(statements)]), [
			sessionsKeyed(b.schema)
		]),
		[],
		(key) => views.has(key),
		(fn) => fired.get(fn)
	)
}

/** The schemas a name grizzle reads may live in that hold no view: the session's own and the catalog's. */
const noViews: ReadonlySet<string> = new Set(["pg_temp", "pg_catalog"])

/** The stored tables, head tables and whole views of the law model `model` under its installed names `names`
 * (LawCatalog), what a served compile's catalog reads (`servedCatalog`): walked once for each artifacts' law model
 * (program/schema.ts baseArtifacts). */
export const lawCatalog = (model: LawModel, names: CatalogNames): LawCatalog =>
	lawCatalogOf(model, names, new Map(), [])

/** A served program's catalog (`servedCatalog`), with the law catalog it reads, which a role's over the same law model
 * reads too. */
export interface ServedCatalog extends ReadCatalog {
	readonly law: LawCatalog
}

/**
 * The catalog of the installation a served program compiles against (see the header), before it exists, its law
 * model's tables and whole views `law` (`lawCatalog`), the world views of the role it compiles for `worlds`, none for
 * reality's (physical/access/world-views.ts roleWorldViews): every other name the program reads that is no stored table
 * and no whole view, outside the session's and the catalog's schemas, a view PostgreSQL plans apart.
 */
export const servedCatalog = (
	law: LawCatalog,
	worlds: ReadonlyArray<WorldBinding>
): ServedCatalog => ({
	...catalogOver(
		law,
		worlds,
		(key, tables) => {
			const schema = key.slice(0, key.indexOf("\u0000"))
			return !tables.has(key) && !noViews.has(schema)
		},
		() => undefined
	),
	law
})
