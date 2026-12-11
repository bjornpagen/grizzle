/**
 * What the binding reads of an installation (sql/bind.ts ReadCatalog): each stored table, its relation, the installed
 * columns an index serves, its fields and the law columns its laws add, each by its arm and with its kind (sql/bind.ts
 * BindColumn), and its keys, each its installed columns; and each role's view. A head's table is none of its: a stamp
 * and a guard touch a head only as an INSERT's target, through its arbiter (physical/ddl/stamps.ts, clocked.ts). One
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
import { installedCarrierUnder, type KeyCarrier } from "#compiler/core/advice.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { int2Max, int2Min, int4Max, int4Min, int8Max, int8Min } from "#compiler/core/integers.ts"
import type { TypeName, TypeRef } from "#compiler/core/literal.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import { generationOf, type LawField, relationKeys } from "#compiler/ir/law.ts"
import {
	baseTypeRef,
	fieldColumnType,
	lawColumnType,
	type PhysicalNames,
	sessionTypeRef,
	variantAttributesOf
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
	ledgerHeadType,
	runKeyed
} from "#compiler/physical/ddl/ledger.ts"
import type { InstallNames } from "#compiler/physical/ddl/names.ts"
import { sessionsKeyed } from "#compiler/physical/ddl/session.ts"
import { nativeOp } from "#compiler/scalar/compute/registry.ts"
import type { PatternDfas } from "#compiler/scalar/regex/inclusion.ts"
import { btreeEntry, datumBound, isFixedWidth } from "#compiler/schema/representability.ts"
import {
	type CreateConstraintTrigger,
	type CreateImmutableGuardTrigger,
	type CreateTransitionTrigger,
	judgeMarkerColumn,
	type NameKey,
	nameKey,
	type ObjectName,
	secretColumn,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import type {
	BindColumn,
	BindTable,
	BindView,
	OwedColumn,
	ColumnPgTypes,
	HashRow,
	ReadCatalog,
	WorldBinding
} from "#compiler/sql/bind.ts"
import { namedType, types as pgTypes } from "#compiler/sql/build.ts"
import {
	holdsEquality,
	type IndexColumn,
	keyTermText,
	unhashedType,
	type VariantAttributeKey
} from "#compiler/sql/requests.ts"
import { installationTypes } from "#compiler/sql/type-schemas.ts"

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
	if (carrier === "bytes") {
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
 * level each relation is installed in, which holds the row type of a hash index over its byte strings; and the types its
 * columns are declared by (`fieldTypes`, `lawTypes`).
 */
type CatalogNames = PhysicalNames & Pick<InstallNames, "levelOf" | "head" | "levels">

/**
 * The stored tables of a law model under its installed names, each by its name's key
 * (`lawCatalogOf`): what every catalog over the model reads (`catalogOver`), beside the world views of the role it
 * binds for, which no relation of the model holds, so one walk of the model's relations serves every role's catalog,
 * where each served compile walked them again (metis's suite installation at grizzle eb2ad38d: 1,878 tables, walked
 * for each compiled member and read).
 */
export interface LawCatalog {
	readonly tables: ReadonlyMap<NameKey, BindTable>
	/** The schemas of whole views of its levels (core/identity.ts wholeSchema), each Direct SQL's read of the relations
	 * a role holds whole, which no statement grizzle compiles names: a name in one is no view a statement reads
	 * (`servedCatalog`), so naming one is an internal compiler error of the binding. */
	readonly wholeSchemas: ReadonlySet<string>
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
 * Each attribute of the composite each variant column of `columns` holds, as an index key reading it is typed
 * (ir/physical.ts variantAttributesOf), by the column's installed name and the attribute's name, as coverage reads them
 * by the column's text (physical/indexes/engine.ts coveredRelationOf), every column a table's read binds by, its
 * fields' and its law columns' alike, so the binding sizes and hashes a computed key reading an arm's field,
 * `(said).<attribute>`, as coverage does (sql/bind.ts keyTyping, withComputedKeys); no entry for a column of no variant.
 */
const attributesOf = (
	names: PhysicalNames,
	columns: ReadonlyArray<readonly [string, { readonly type: ScalarType; readonly desc: FieldDesc }]>
): ReadonlyMap<string, ReadonlyMap<string, VariantAttributeKey>> =>
	new Map(
		columns.flatMap(([column, field]) => {
			const keys = variantAttributesOf(names, field.type, field.desc)
			return keys.length === 0
				? []
				: [[column, new Map(keys.map((k) => [k.attribute, k]))] as const]
		})
	)

/**
 * The stored tables of the law model `model` under the installed names `names` (see the header), each by its name's
 * key, beside `bookkeeping`'s: an ordinary
 * relation's and a stored derived relation's, each column by its installed name, each key of no range by its installed
 * columns. A relation a role holds whole is read as its table (physical/ddl/names.ts worldNames), so no whole view is
 * the catalog's.
 */
const lawCatalogOf = (
	model: LawModel,
	names: CatalogNames,
	bookkeeping: ReadonlyMap<NameKey, BindTable>,
	keyed: ReadonlyArray<KeyedTable>
): LawCatalog => {
	const tables = new Map<NameKey, BindTable>(bookkeeping)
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
	/**
	 * The UNIQUE natives of each relation (ir/law.ts NativeBody `Unique`): a key law's index, NULLS DISTINCT, so the rows
	 * equal at its columns by a strict equality are at most one, as at a declared key's.
	 */
	const uniques = Map.groupBy(
		model.natives.flatMap(({ object }) => (object.kind === "Unique" ? [object] : [])),
		(u) => u.relation.name
	)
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
		/** Its keys: its declared keys' and each UNIQUE a law adds (`uniques`, a key law's index: "Entry live once"). */
		const keys = [
			...relationKeys(r).flatMap((k) =>
				k.kind === "scalar" ? [k.fields.map((f) => names.column(relation, f.name))] : []
			),
			...(uniques.get(r.name) ?? []).map((u) =>
				u.columns.map((c) => (c.kind === "field" ? names.column(relation, c.field.name) : c.column))
			)
		]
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
		/** Each column whose value fixes another's (sql/bind.ts OwedColumn), by installed name: each text field whose
		 * digest field holds its SHA-256 (ir/law.ts StoredRelationOf `digests`), generated or carried by lineage, its
		 * digest computed by the library's textDigest, which the digest's generation calls, so the installation installs
		 * it; and each generated integer field that shifts another integer field of its row (`shiftedSourceOf`), owing
		 * that field. */
		const owed = new Map<string, OwedColumn>([
			...[...r.digests].map(
				([text, digest]) =>
					[
						names.column(relation, text),
						{
							kind: "digest",
							column: names.column(relation, digest),
							digest: names.library("textDigest")
						}
					] as const
			),
			...r.fields.flatMap((f) => {
				const source = shiftedSourceOf(f, r.fields)
				return source === undefined
					? []
					: [
							[
								names.column(relation, f.name),
								{ ...source, column: names.column(relation, source.column) }
							] as const
						]
			})
		])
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
		const attributes = attributesOf(names, [
			...r.fields.map((f) => [names.column(relation, f.name), f] as const),
			...(lawColumns.get(r.name) ?? []).map((c) => [c.column, c.field] as const)
		])
		const source = names.relation(relation)
		const table: BindTable = {
			relation,
			columns,
			computed: new Map(),
			keys,
			hashRow,
			owed,
			namedFamilies,
			attributes
		}
		tables.set(nameKey(source), table)
	}
	for (const table of keyed) {
		tables.set(nameKey(table.table), keyedTable(names, table, installation))
	}
	return {
		tables,
		wholeSchemas: new Set(
			names.levels.map((level) => identifierOf(identity.wholeSchema(identifierOf(level))))
		),
		domains,
		patterns: model.checked.patterns,
		installed: names.installed,
		bases
	}
}

/**
 * The catalog of `law` (LawCatalog) with `worlds`, a role's world views (BindView `world`), and which other names are
 * views PostgreSQL plans apart, `apart`. A domain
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
	fired: ReadCatalog["fired"],
	keyCarrier: KeyCarrier
): ReadCatalog => {
	const world = new Map<NameKey, BindView>(
		worlds.map((view) => [nameKey(view.name), { kind: "world", view }] as const)
	)
	return {
		table: (key) => law.tables.get(key),
		view: (key) => world.get(key) ?? (apart(key, law.tables) ? apartView : undefined),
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
		namedBase: (type) => law.bases.get(typeNameKey(type)),
		keyCarrier
	}
}

/**
 * The ledger's head of the installation in `schema` as the binding reads it (physical/ddl/ledger.ts
 * ledgerHeadTableName, deploy/ledger/ledger.ts headTable), the one bookkeeping table an installed routine reads, the
 * ledger's run beside it being the installation's own keyed table (physical/ddl/ledger.ts runKeyed): the snapshot
 * guard's one read of its one row, whole. Its columns as every table's are (`columnOf`): its key and whether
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
				owed: new Map(),
				computed: new Map(),
				namedFamilies: new Map(),
				attributes: new Map()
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
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map(),
	attributes: attributesOf(names, keyed.fields)
})

/**
 * The tables of the installation's own bookkeeping as the binding reads them (physical/ddl/rules.ts addRules,
 * physical/ddl/live.ts): the rule judge's marker (sql/ast.ts CreateJudgeMarker), its one nonce, which a capture inserts
 * and deletes by tuple id and the judge reads off its NEW row; and each secret (CreateSecret), its one row's bytes,
 * which the judge's prefix reads whole. No key: neither is read at a value of any column.
 */
const bookkeeping = (statements: ReadonlyArray<SqlStatement>): ReadonlyMap<NameKey, BindTable> =>
	new Map(
		statements.flatMap((s): ReadonlyArray<readonly [NameKey, BindTable]> =>
			s.kind === "createJudgeMarker"
				? [[nameKey(s.table), bookkeepingTable(s.table, judgeMarkerColumn, pgTypes.uuid)]]
				: s.kind === "createSecret"
					? [[nameKey(s.table), bookkeepingTable(s.table, secretColumn, pgTypes.bytea)]]
					: []
		)
	)

/** A bookkeeping table (`bookkeeping`) of its one column `field`, of the type `own`, whose equality is its identity. */
const bookkeepingTable = (table: ObjectName, field: string, own: TypeRef): BindTable => ({
	relation: table.name,
	columns: new Map([
		[
			field,
			{
				kind: "scalar",
				column: { kind: "field", field },
				types: { own, base: own, identity: true },
				holds: "many",
				fixesOrder: true
			}
		]
	]),
	keys: [],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map(),
	attributes: new Map()
})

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
 * The catalog of the installation `b` builds (see the header), every barrier view its statements create one PostgreSQL
 * plans apart, a world view and each instance of one (a whole view no statement of it reads), and each trigger function's table's columns, each its type, by the function every trigger the statements create on a table
 * calls, the rule judge's marker's nonce among them, and the ledger's head its snapshot guard reads (`ledgerHead`), beside the law model's tables and heads
 * (`lawCatalogOf`).
 */
export const installCatalog = (b: InstallBuilder): ReadCatalog => {
	const statements = b.graph.statements()
	const views = new Set(
		statements.flatMap((s) => (s.kind === "createView" && s.barrier ? [nameKey(s.name)] : []))
	)
	const columns = new Map(
		statements.flatMap((s) =>
			s.kind === "createTable"
				? [[nameKey(s.table), new Map(s.columns.map((c) => [c.name, c.type] as const))] as const]
				: s.kind === "createJudgeMarker"
					? [[nameKey(s.table), new Map([[judgeMarkerColumn, pgTypes.uuid]])] as const]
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
		lawCatalogOf(b.model, b.names, new Map([...ledgerHead(b.schema), ...bookkeeping(statements)]), [
			sessionsKeyed(b.schema),
			runKeyed(b.schema)
		]),
		[],
		(key) => views.has(key),
		(fn) => fired.get(fn),
		installedCarrierUnder[b.settings.planAdvice]
	)
}

/** The schemas a name grizzle reads may live in that hold no view: the session's own and the catalog's. */
const noViews: ReadonlySet<string> = new Set(["pg_temp", "pg_catalog"])

/** The stored tables and head tables of the law model `model` under its installed names `names`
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
 * model's tables `law` (`lawCatalog`), the world views of the role it compiles for `worlds`, none for reality's
 * (physical/access/world-views.ts roleWorldViews): every other name the program reads that is no stored table, outside
 * the session's and the catalog's schemas and the schemas of whole views (LawCatalog `wholeSchemas`), a view PostgreSQL
 * plans apart; a whole view's name is none, an internal compiler error where a statement reads it.
 */
export const servedCatalog = (
	law: LawCatalog,
	worlds: ReadonlyArray<WorldBinding>,
	keyCarrier: KeyCarrier
): ServedCatalog => ({
	...catalogOver(
		law,
		worlds,
		(key, tables) => {
			const schema = key.slice(0, key.indexOf("\u0000"))
			return !tables.has(key) && !noViews.has(schema) && !law.wholeSchemas.has(schema)
		},
		() => undefined,
		keyCarrier
	),
	law
})

/** The SQL type and the values of each integer carrier a field's shift reads and writes (`shiftedSourceOf`). */
const integerCarriers = {
	int2: { type: pgTypes.smallint, low: BigInt(int2Min), high: BigInt(int2Max) },
	int4: { type: pgTypes.integer, low: BigInt(int4Min), high: BigInt(int4Max) },
	int8: { type: pgTypes.bigint, low: int8Min, high: int8Max }
} as const

const integerCarrierOf = (
	e: Pick<ScalarExpr, "type">
): (typeof integerCarriers)[keyof typeof integerCarriers] | undefined => {
	const carrier = baseOf(e.type).carrier
	return carrier === "int2" || carrier === "int4" || carrier === "int8"
		? integerCarriers[carrier]
		: undefined
}

/**
 * The field of its row a generated integer field `g` shifts, `g = s - shift` exactly for a constant shift other than
 * 0, as an equality on g binds s (sql/bind.ts OwedColumn `source`); undefined for any other field. Its generation is a
 * cast to an integer carrier G of `s + k`, `k + s` or `s - k`, s a field of the row of an integer carrier S and k an
 * integer literal, the sum exact (scalar/compute/registry.ts `add`, `sub` over exactInteger), so at every row
 * s = g + shift, one value of s for each value of g. G holds every value of S (S is G or narrower, never wider), so
 * g + shift is a value of G at every row and the owed value, computed in G, is clamped only where g + shift would pass
 * G's own bound (`clamp`): toward G's greatest value for a positive shift, its least for a negative one, past which no
 * row's g lies. The shift is a value of G, so its literal is one: `s + k` at G's least k, whose shift is past G's
 * greatest value, owes nothing. The value is compared with s across their integer types, an equality an integer B-tree operator family
 * holds, which an index of s serves.
 */
const shiftedSourceOf = (
	g: LawField,
	fields: ReadonlyArray<LawField>
):
	| (Omit<Extract<OwedColumn, { readonly kind: "source" }>, "column"> & {
			readonly column: FieldName
	  })
	| undefined => {
	const generation = generationOf(g)
	if (generation?.kind !== "cast") {
		return undefined
	}
	const target = integerCarrierOf(generation)
	const [moved] = generation.args
	const fn = moved.kind === "op" ? nativeOp(moved.op)?.fn : undefined
	const [a, b, ...more] = moved.args
	if (
		target === undefined ||
		(fn !== "add" && fn !== "sub") ||
		a === undefined ||
		b === undefined ||
		more.length > 0
	) {
		return undefined
	}
	const shifted =
		a.kind === "column" && b.kind === "literal" && b.value.kind === "int"
			? { field: a, shift: fn === "sub" ? b.value.value : -b.value.value }
			: fn === "add" && a.kind === "literal" && a.value.kind === "int" && b.kind === "column"
				? { field: b, shift: -a.value.value }
				: undefined
	if (shifted === undefined) {
		return undefined
	}
	/** The shift is a value of G, so the owed value's literal is one, and moves s. */
	const fits = shifted.shift >= target.low && shifted.shift <= target.high
	if (shifted.shift === 0n || !fits) {
		return undefined
	}
	const name = shifted.field.column.name
	const source = integerCarrierOf(shifted.field)
	if (
		source === undefined ||
		source.low < target.low ||
		source.high > target.high ||
		name === g.name ||
		!fields.some((f) => f.name === name)
	) {
		return undefined
	}
	return {
		kind: "source",
		column: name,
		shift: shifted.shift,
		clamp:
			shifted.shift > 0n
				? { kind: "least", bound: target.high - shifted.shift }
				: { kind: "greatest", bound: target.low - shifted.shift },
		type: target.type
	}
}
