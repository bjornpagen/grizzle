import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleMap, TupleSet } from "@bjornpagen/grizzle-text/base/tuple-map"
import { type Identity, identifierOf } from "#compiler/core/identity.ts"
import type { ConstraintName, IdentityKind, LawId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { codecOf } from "#compiler/ir/codes.ts"
import type { ScalarExpr } from "#compiler/ir/expr.ts"
import {
	fieldColumn,
	type GeneratedColumnValue,
	type KeyColumnSet,
	type KeyOrder,
	type KeyTuple,
	keyTuple,
	type NativeColumn,
	type NativeOf,
	type NativeRangeColumn,
	rangeKeySet,
	scalarKeySet,
	type TheoryTable
} from "#compiler/ir/law.ts"
import { fieldColumnType, lawColumnType, scalarCompression } from "#compiler/ir/physical.ts"
import { baseOf, rangeOf } from "#compiler/ir/scalar.ts"
import type { NamedPrimaryKey } from "#compiler/laws/model/model.ts"
import { addColumnChecks, columnChecks } from "#compiler/physical/ddl/column-checks.ts"
import { closedMembership, planSides } from "#compiler/physical/ddl/constants.ts"
import type { InstallBuilder, TargetField } from "#compiler/physical/ddl/context.ts"
import { fieldGeneration, lowerRow } from "#compiler/physical/ddl/expr.ts"
import { enforcement, lawReasons, type Node } from "#compiler/physical/obligations/graph.ts"
import { isVectorType, vectorProvider } from "#compiler/physical/vector/storage.ts"
import {
	btreeEntry,
	datumBound,
	type EntryColumn,
	setDatumBound
} from "#compiler/schema/representability.ts"
import type {
	ColumnDef,
	CreateIndex,
	Expr,
	ObjectName,
	ForeignKey,
	ForeignKeyColumn,
	InlineConstraint,
	KeyColumn,
	PrimaryKey,
	TableConstraint,
	StoredGeneration,
	ManifestStatement,
	ManifestAlterTable
} from "#compiler/sql/ast.ts"
import { and, columnKey, tableCol } from "#compiler/sql/build.ts"
import { identityHooks, ownColumns, transformExpr } from "#compiler/sql/transform.ts"

/** A stored relation's table before it is added: its columns, one per field of its theory relation in declared order,
 * its primary key, and the objects it is created after: the schema, each
 * domain a column is typed by, each constant a generated column calls, and the vector extension when a field is a
 * vector. */
interface PlannedTable {
	readonly relation: string
	readonly named: Identity<"table" | "rosterDomain" | "view">
	readonly columns: NonEmptyReadonlyArray<ColumnDef>
	readonly primaryKey: PrimaryKey
	readonly after: ReadonlyArray<Node<"setup">>
}

/** A relation's primary key as its CREATE TABLE declares it: PRIMARY KEY over its fields, or over its scalar fields
 * and its range WITHOUT OVERLAPS, under the name ownership minted. */
const primaryKeyOf = (b: InstallBuilder, pk: NamedPrimaryKey): PrimaryKey => {
	const o = pk.object
	const relation = o.relation.name
	return {
		kind: "primaryKey",
		name: identifierOf(pk.named),
		columns:
			o.kind === "PrimaryKey"
				? keyColumns(b, relation, keyNames(o.columns))
				: periodKeyColumns(b, relation, o.key.scalars, o.key.range)
	}
}

/** Every ordinary relation's table, in name order, with the primary key the law model holds for it. */
const plannedTables = (b: InstallBuilder): ReadonlyArray<PlannedTable> =>
	[...b.model.relations.values()]
		.toSorted((x, y) => compareStrings(x.relation.name, y.relation.name))
		.map(({ relation: r, primaryKey }): PlannedTable => {
			const name = r.name
			const after: Array<Node<"setup">> = [b.levelNode(name)]
			const columns = mapNonEmpty(r.fields, (c): ColumnDef => {
				const { type, collation } = fieldColumnType(b.names, c.type)
				return {
					name: b.names.column(name, c.name),
					type,
					collation,
					compression: scalarCompression(c.type),
					generated: fieldGeneration(b, r, c)
				}
			})
			if (r.fields.some((c) => isVectorType(c.type))) {
				after.push(b.provider("vector"))
			}
			return {
				relation: name,
				named: b.names.relationNamed(name),
				columns,
				primaryKey: primaryKeyOf(b, primaryKey),
				after
			}
		})

/** The names of a key's fields, at least one, as a key has. */
const keyNames = (
	fields: NonEmptyReadonlyArray<{ readonly name: string }>
): NonEmptyReadonlyArray<string> => mapNonEmpty(fields, (f) => f.name)

/** A scalar key's columns. */
const keyColumns = (
	b: InstallBuilder,
	relation: string,
	columns: NonEmptyReadonlyArray<string>
): NonEmptyReadonlyArray<KeyColumn> =>
	mapNonEmpty(columns, (f) => ({ column: b.names.column(relation, f), withoutOverlaps: false }))

/** A range key's columns: its scalar columns, then its range column WITHOUT OVERLAPS, each a field's or a law column's
 * (`nativeColumn`). */
const periodKeyColumns = (
	b: InstallBuilder,
	relation: string,
	scalars: ReadonlyArray<NativeColumn>,
	range: NativeRangeColumn
): NonEmptyReadonlyArray<KeyColumn> =>
	appendNonEmpty(
		scalars.map((c): KeyColumn => ({
			column: nativeColumn(b, relation, c),
			withoutOverlaps: false
		})),
		{ column: nativeColumn(b, relation, range), withoutOverlaps: true }
	)

/** The installed column a native object reads on `relation`'s table: a field's column, or a law column's own
 * identifier. */
const nativeColumn = (b: InstallBuilder, relation: string, c: NativeColumn): string =>
	c.kind === "field" ? b.names.column(relation, c.field.name) : c.column

/**
 * Judges a UNIQUE's B-tree entry over a set, sized by the installation's codes: one past BTMaxItemSize is refused in the
 * installation's ledger (b `keys`) as UnrepresentableKey, and built all the same. The law model judged every UNIQUE's
 * entry (laws/model/plan.ts judgeEntry), a set's counted at its roster's live handles alone: a set is its roster's
 * bit(n), n every code the roster has minted, holes included, which only the installation's codebook holds, and a roster
 * grown and pruned may hold codes enough that the entry outgrows the limit, where PostgreSQL would refuse an insert with
 * 54000. So only a UNIQUE over a set is counted again, every column as the law model counted it but a set at its codes;
 * one over a column of no bound the law model refused already, so it is not counted again.
 */
const setUniqueBound = (
	b: InstallBuilder,
	relation: string,
	columns: NonEmptyReadonlyArray<NativeColumn>
): void => {
	/** A law column's field, the one whose values it holds, and whether it may hold NULL, a generated one outside its
	 * selection, where a drawn one never does, from the law model's natives: no table exists yet. */
	const lawField = (
		column: string
	): { readonly field: TargetField; readonly nullable: boolean } | undefined => {
		for (const n of b.model.natives) {
			if (
				n.namespace === "column" &&
				n.object.relation.name === relation &&
				n.object.column === column
			) {
				return { field: n.object.field, nullable: n.object.value.kind !== "drawn" }
			}
		}
		return undefined
	}
	const fields = columns.map((c) => {
		const held = c.kind === "field" ? { field: c.field, nullable: false } : lawField(c.column)
		if (held === undefined) {
			defect(
				`the law column ${nativeColumn(b, relation, c)} a UNIQUE of ${relation} reads, which the law model plans`
			)
		}
		return { column: c, ...held }
	})
	if (!fields.some((f) => baseOf(f.field.type).carrier === "bits")) {
		return
	}
	const entryColumns = fields.flatMap(({ column, field, nullable }): ReadonlyArray<EntryColumn> => {
		const base = baseOf(field.type)
		const datum =
			base.carrier === "bits"
				? setDatumBound(codecOf(b.names.codes, base.roster).size)
				: datumBound(field.desc)
		const name = column.kind === "field" ? column.field.name : column.column
		return datum === undefined ? [] : [{ name, datum, nullable }]
	})
	if (entryColumns.length < fields.length) {
		return
	}
	const entry = btreeEntry(entryColumns)
	if (!entry.ok) {
		const key = mapNonEmpty(columns, (c) => (c.kind === "field" ? c.field.name : c.column))
		b.keys.refuse({
			kind: "setUnique",
			at: SourceLoc(relation, []),
			relation,
			key,
			fault: entry.error
		})
	}
}

/** The law columns among native columns, by identifier: the columns a key or reference over them is created after. */
const lawColumnsAmong = (columns: ReadonlyArray<NativeColumn>): ReadonlyArray<string> =>
	columns.flatMap((c) => (c.kind === "law" ? [c.column] : []))

/** A foreign key's columns on `relation`, each a field's or a law column's (`nativeColumn`). */
const nativeFkColumns = (
	b: InstallBuilder,
	relation: string,
	columns: NonEmptyReadonlyArray<NativeColumn>
): NonEmptyReadonlyArray<ForeignKeyColumn> =>
	mapNonEmpty(columns, (c) => ({ column: nativeColumn(b, relation, c), period: false }))

/** A period foreign key's columns: its scalar columns, each a field's or a law column's (`nativeColumn`), its range
 * last. */
const periodFkColumns = (
	b: InstallBuilder,
	relation: string,
	columns: ReadonlyArray<NativeColumn>,
	range: NativeRangeColumn
): NonEmptyReadonlyArray<ForeignKeyColumn> =>
	appendNonEmpty(
		columns.map((c): ForeignKeyColumn => ({ column: nativeColumn(b, relation, c), period: false })),
		{ column: nativeColumn(b, relation, range), period: true }
	)

/** Each table's secondary constraints, which its CREATE TABLE declares inline beside its primary key, as a
 * hand-written table does: its candidate keys, generated uniques and CHECKs in the law model's order, by relation. */
type Inline = Map<string, Array<InlineConstraint>>

/** Declares `constraint` inline in `relation`'s table. */
const declareInline = (inline: Inline, relation: string, constraint: InlineConstraint): void => {
	inline.getOrInsertComputed(relation, () => []).push(constraint)
}

/** A key or CHECK native before its table stands: the constraint its table's CREATE TABLE declares inline, whose own
 * object carries no statement, only its reasons and its place in the order; or a key over a column a law adds (a law
 * column), its own ALTER TABLE ... ADD CONSTRAINT after the columns, which an inline
 * key could not name (42703). A key's index joins the key indexes once its object is added. A range key's exclusion
 * constraint is a unique key's object, and one with a scalar component needs btree_gist. */
type NativePlan =
	| {
			/** A key its table declares inline: its object's kind, an exclusion constraint's a unique key's, its shape, and
			 * whether a scalar component of a range key needs btree_gist. */
			readonly kind: "inlineKey"
			readonly relation: string
			readonly named: Identity<IdentityKind>
			readonly object: "primaryKey" | "unique"
			readonly laws: ReadonlyArray<LawId>
			readonly key: KeyShape
			readonly gist: boolean
	  }
	| {
			/** A CHECK its table declares inline. */
			readonly kind: "inlineCheck"
			readonly relation: string
			readonly named: Identity<IdentityKind>
			readonly laws: ReadonlyArray<LawId>
	  }
	| {
			/** A CHECK that reads a column a law adds, its own ALTER TABLE ... ADD CONSTRAINT after those columns, which an
			 * inline CHECK could not name (42703). */
			readonly kind: "ownCheck"
			readonly relation: string
			readonly named: Identity<IdentityKind>
			readonly constraint: Extract<TableConstraint, { readonly kind: "check" }>
			readonly laws: ReadonlyArray<LawId>
			readonly lawColumns: NonEmptyReadonlyArray<string>
	  }
	| {
			/** A key over law columns NULL outside a selection that no foreign key references: its unique index of the rows
			 * where they hold a value, its own CREATE UNIQUE INDEX ... WHERE <each> IS NOT NULL after those columns
			 * (KeyIndex `skipsNull`). */
			readonly kind: "nullSkippingUnique"
			readonly relation: string
			readonly named: Identity<IdentityKind>
			readonly ddl: CreateIndex
			readonly laws: ReadonlyArray<LawId>
			readonly key: KeyShape
			readonly lawColumns: NonEmptyReadonlyArray<string>
	  }
	| {
			readonly kind: "ownUnique"
			readonly relation: string
			readonly named: Identity<IdentityKind>
			/** A UNIQUE, a range key's with its range last WITHOUT OVERLAPS, or a range-only key's exclusion constraint. */
			readonly constraint: Extract<TableConstraint, { readonly kind: "unique" | "exclude" }>
			readonly laws: ReadonlyArray<LawId>
			readonly key: KeyShape
			/** The columns a law adds that it holds, which its table adds after its CREATE TABLE. */
			readonly lawColumns: NonEmptyReadonlyArray<string>
			/** Whether it compares a scalar column through btree_gist, which must stand first. */
			readonly gist: boolean
	  }

/** A key index before its object is added, with what it holds apart, by which a reference finds it (`keyObjectOf`):
 * a scalar key's B-tree or a range key's GiST index, one per KeyColumnSet of its relation. */
type KeyShape = Omit<KeyIndex, "object" | "role"> & { readonly key: KeyColumnSet }

/** A key index's place among its relation's keys: its primary key's, or another unique key's. */
export type KeyRole = "primary" | "unique"

/** A native reference object: its own ALTER TABLE ... ADD CONSTRAINT, after its table and the objects in `after`. */
const addReference = (
	b: InstallBuilder,
	relation: string,
	named: Identity<IdentityKind>,
	constraint: ForeignKey,
	laws: ReadonlyArray<LawId>,
	after: ReadonlyArray<Node<"structure">>
): void => {
	b.add(
		{
			kind: "foreignKey",
			ident: b.constraintOf(relation, named),
			ddl: [
				{
					kind: "alterTable",
					table: b.names.relation(relation),
					actions: [{ kind: "addConstraint", constraint, notValid: false }]
				}
			],
			reasons: lawReasons(laws),
			phase: "structure"
		},
		[b.table(relation), ...after]
	)
}

/** Where a native object lives: the identity of its table constraint or index, by the native's key. */
interface PlacedNatives {
	/** The constraint objects of keys that can serve index requests: name, relation, method, columns, uniqueness. */
	readonly keyIndexes: ReadonlyArray<KeyIndex>
	/** The tables, in relation name order. */
	readonly tables: ReadonlyArray<ObjectName>
}

/**
 * A key's index: of every row, or, for a key no foreign key references over a law column NULL outside a selection, of
 * the rows where each such column holds a value (`skipsNull`), since under NULLS DISTINCT a row NULL there is never
 * compared, so its entry would hold nothing apart. Every reader of such a key binds those columns by equality, which
 * PostgreSQL proves the index's predicate by (a strict operator implies its operand IS NOT NULL, predtest.c), and
 * the index serves only a request that does (physical/indexes/coverage.ts serves).
 */
export interface KeyIndex {
	readonly object: Node<"structure">
	/** Whether it is its relation's primary key's index or another key's. */
	readonly role: KeyRole
	readonly name: ConstraintName
	readonly relation: string
	readonly method: "btree" | "gist"
	/** Its columns, each a field's or a law column's, in index column order. */
	readonly columns: KeyOrder
	readonly unique: true
	/** Its columns NULL outside a selection, which it holds no entry for a row NULL at (none for a key of every row). */
	readonly skipsNull: ReadonlyArray<NativeColumn>
}

/** Every stored relation's table, then every native object of the law model on it: law columns, keys, checks and
 * references.
 *
 * - A stored relation is `CREATE TABLE <schema>.<table> (...)` with its fields in declared order, every column NOT
 *   NULL. A wildcard text column names pg_catalog.pg_c_utf8; a refined
 *   column is typed by its domain, which carries that collation; a closed id by its roster's domain. A generated field is `GENERATED ALWAYS AS (<e>) STORED`, its expression over the row's written fields, a closed read
 *   among them reading the closed relation's constants, which the table is created after.
 * - A drawn law column, a family's successor, index, parent start or fold accumulator, is a plain NOT NULL column of
 *   its type's base that the host writes, its own `ALTER TABLE ... ADD COLUMN` after its table, as a generated
 *   law column is (`lawColumnDdl`), so a migration adds a family to a relation that stands by the same statements.
 * - A generated law column, added before every key and reference because they name it, is a private STORED generated column of
 *   its type's base (`lawColumnType`), the keyword STORED always emitted, since PostgreSQL defaults to VIRTUAL, which
 *   no key or reference can name. A constant, which a constant selection of a target places on its source, is
 *   `GENERATED ALWAYS AS (<literal>) STORED NOT NULL`. A partial term, a selected side's term or a pred term, is
 *   `GENERATED ALWAYS AS (CASE WHEN <φ> THEN <t> END) STORED`, null outside φ, so a key over it holds only the
 *   selected rows and a reference out of it binds only them. Each is its own object, `ALTER TABLE ... ADD COLUMN`, with
 *   the reasons of the laws that need it.
 * - Every native constraint is its own object with its own law reasons. The row-local ones over fields alone are
 *   declared inline by the table's CREATE TABLE, as a hand-written table declares them, so their objects carry
 *   no statement of their own: the primary key `<table>__pk`, each candidate key and generated unique
 *   `<table>__key__<cols>`, always `UNIQUE NULLS DISTINCT`, a range key with its range last WITHOUT OVERLAPS or, when the
 *   range is its only field, `EXCLUDE USING gist (<range> WITH &&)` under the key's name (PostgreSQL requires a column
 *   before the range of WITHOUT OVERLAPS, 42601; the exclusion constraint raises the same 23P01, needs no btree_gist, and
 *   its GiST index serves the range key's lookups), each row CHECK and each specialized CHECK (a containment into a
 *   closed relation's side, reading the side's constant, physical/ddl/constants.ts closedMembership; a family's row
 *   conditions over its drawn columns), wrapped in IS TRUE by the printer. A key over a column a law
 *   adds, and a CHECK that reads one, is its own `ALTER TABLE ... ADD CONSTRAINT` after those columns, which an inline
 *   constraint could not name (42703).
 *   The references follow every table as `ALTER TABLE ... ADD CONSTRAINT`: a foreign key `MATCH SIMPLE` into a
 *   non-deferrable key over exactly its referenced columns, immediate or DEFERRABLE INITIALLY DEFERRED as the law model
 *   decides, and a PERIOD foreign key, deferred as the law model decides, none with an action, so cyclic foreign keys need no order between tables.
 *
 * The deferral rule is the law model's; the names are the law model's and ownership's; this module only spells them.
 * Each column whose type PostgreSQL holds more values of than its host type spells also carries its column CHECK
 * (physical/ddl/column-checks.ts): a vector's cosine domain, a date's days, an integer numeric's integers, an exact
 * value's scale, a computed numeric's bound, a closed id of a subset its subset's codes and a range's shape, width and
 * domain endpoints; a bytes column carries none, since its type's own bound is its value's (byteaMaxLength).
 * Every table is added before the objects on it, so the inline constraints are planned first. */
export const addTables = (b: InstallBuilder): PlacedNatives => {
	const inline: Inline = new Map()
	const plans = planNatives(b, inline)
	vectorProvider(b)
	const checks = columnChecks(b)
	for (const c of checks) {
		declareInline(inline, c.relation, c.constraint)
	}
	const planned = plannedTables(b)
	for (const t of planned) {
		const ddl: ReadonlyArray<ManifestStatement> = [
			{
				kind: "createTable",
				persistence: "logged",
				table: b.names.relation(t.relation),
				columns: t.columns,
				primaryKey: t.primaryKey,
				secondary: inline.get(t.relation) ?? []
			}
		]
		b.addTable(
			t.relation,
			{
				kind: "table",
				ident: b.qualifiedOf("table", t.relation, t.named),
				ddl,
				reasons: [enforcement(`relation ${t.relation}`)],
				phase: "structure"
			},
			t.after
		)
	}
	addColumnChecks(b, checks)
	return {
		...addNatives(b, plans),
		tables: planned.map((t) => b.names.relation(t.relation))
	}
}

/** Each key and CHECK native's plan, in the law model's order, its inline constraint declared into `inline`. */
const planNatives = (b: InstallBuilder, inline: Inline): ReadonlyArray<NativePlan> => {
	const sides = planSides(b)
	const plans: Array<NativePlan> = []
	/** A candidate key, declared inline in its table, and its object, an exclusion constraint's a unique key's. */
	const declare = (
		relation: string,
		named: Identity<IdentityKind>,
		constraint: Extract<InlineConstraint, { readonly kind: "unique" | "exclude" }>,
		laws: ReadonlyArray<LawId>,
		key: KeyShape,
		gist: boolean
	): void => {
		declareInline(inline, relation, constraint)
		plans.push({ kind: "inlineKey", relation, named, object: "unique", laws, key, gist })
	}
	/** A CHECK: inline in its table, or its own object after the law columns it reads. */
	const declareCheck = (
		relation: TheoryTable,
		named: Identity<IdentityKind>,
		constraint: Extract<TableConstraint, { readonly kind: "check" }>,
		laws: ReadonlyArray<LawId>
	): void => {
		const read = lawColumnsRead(b, relation, constraint.predicate)
		if (isNonEmpty(read)) {
			plans.push({
				kind: "ownCheck",
				relation: relation.name,
				named,
				constraint,
				laws,
				lawColumns: read
			})
			return
		}
		declareInline(inline, relation.name, constraint)
		plans.push({ kind: "inlineCheck", relation: relation.name, named, laws })
	}
	/** A primary key's object: its table declares the key itself (`primaryKeyOf`). */
	const declarePrimary = (
		relation: string,
		named: Identity<IdentityKind>,
		laws: ReadonlyArray<LawId>,
		key: KeyShape,
		gist: boolean
	): void => {
		plans.push({ kind: "inlineKey", relation, named, object: "primaryKey", laws, key, gist })
	}
	/** The key column sets some foreign key references, which PostgreSQL holds by a UNIQUE constraint of every row
	 * alone (transformFkeyCheckAttrs refuses a partial index), each by its KeyColumnSet. */
	const referenced = new TupleSet<KeyTuple>()
	for (const { object: f } of b.natives) {
		if (f.kind === "ForeignKey") {
			referenced.add(
				keyTuple(
					scalarKeySet(
						f.target.name,
						mapNonEmpty(f.pairs, (p) => p.target)
					)
				)
			)
		}
	}
	/**
	 * Each law column NULL outside its guard, a selected side's term or a pred term, by its relation and identifier, of a
	 * scalar type: a variant's column holds a composite, which `IS NOT NULL` holds false of wherever an attribute is NULL
	 * (an arm's fields outside its arm) and which PostgreSQL proves no `IS NOT NULL` of from an equality (predtest.c,
	 * a row's NullTest), so a key over one keeps its UNIQUE.
	 */
	const nullableColumns = new Set(
		b.natives.flatMap(({ object: c }) =>
			c.kind === "LawColumn" &&
			c.value.kind === "guarded" &&
			baseOf(c.field.type).carrier !== "variant"
				? [`${c.relation.name}\u0000${c.column}`]
				: []
		)
	)
	for (const n of b.natives) {
		if (n.namespace !== "constraint") {
			continue
		}
		const o = n.object
		const named = n.named
		const name = identifierOf(n.named)
		const keyShape = (key: KeyColumnSet, columns: KeyOrder): KeyShape => ({
			name,
			relation: key.relation,
			method: key.kind === "scalar" ? "btree" : "gist",
			key,
			columns,
			unique: true,
			skipsNull: []
		})
		/** A key over the columns `columns`, some of which a law adds (`lawColumns`), created after those. */
		const ownUnique = (
			columns: NonEmptyReadonlyArray<string>,
			natives: NonEmptyReadonlyArray<NativeColumn>,
			lawColumns: NonEmptyReadonlyArray<string>
		): void => {
			plans.push({
				kind: "ownUnique",
				relation: o.relation.name,
				named,
				constraint: {
					kind: "unique",
					name,
					columns: mapNonEmpty(columns, (column) => ({ column, withoutOverlaps: false }))
				},
				laws: o.lawIds,
				key: keyShape(scalarKeySet(o.relation.name, natives), natives),
				lawColumns,
				gist: false
			})
		}
		switch (o.kind) {
			case "PrimaryKey": {
				const columns = mapNonEmpty(o.columns, fieldColumn)
				declarePrimary(
					o.relation.name,
					named,
					o.lawIds,
					keyShape(scalarKeySet(o.relation.name, columns), columns),
					false
				)
				continue
			}
			case "Unique": {
				if (o.relation.kind === "stored") {
					continue
				}
				setUniqueBound(b, o.relation.name, o.columns)
				const columns = mapNonEmpty(o.columns, (c) => nativeColumn(b, o.relation.name, c))
				const lawColumns = lawColumnsAmong(o.columns)
				const nullable = o.columns.filter(
					(c) => c.kind === "law" && nullableColumns.has(`${o.relation.name}\u0000${c.column}`)
				)
				if (
					isNonEmpty(lawColumns) &&
					isNonEmpty(nullable) &&
					!referenced.has(keyTuple(scalarKeySet(o.relation.name, o.columns)))
				) {
					plans.push({
						kind: "nullSkippingUnique",
						relation: o.relation.name,
						named,
						laws: o.lawIds,
						key: {
							...keyShape(scalarKeySet(o.relation.name, o.columns), o.columns),
							skipsNull: nullable
						},
						lawColumns,
						ddl: {
							kind: "createIndex",
							name,
							table: b.names.relation(o.relation.name),
							unique: true,
							concurrently: false,
							method: "btree",
							keys: mapNonEmpty(columns, columnKey),
							include: [],
							where: [
								and(
									mapNonEmpty(nullable, (c) => ({
										kind: "isNotNull" as const,
										expr: tableCol(nativeColumn(b, o.relation.name, c))
									}))
								)
							]
						}
					})
					continue
				}
				if (isNonEmpty(lawColumns)) {
					ownUnique(columns, o.columns, lawColumns)
					continue
				}
				declare(
					o.relation.name,
					named,
					{
						kind: "unique",
						name,
						columns: mapNonEmpty(columns, (column) => ({ column, withoutOverlaps: false }))
					},
					o.lawIds,
					keyShape(scalarKeySet(o.relation.name, o.columns), o.columns),
					false
				)
				continue
			}
			case "WithoutOverlaps": {
				/** A range key's scalar columns and its range. */
				const { scalars, range } = o.key
				/** A range key over a projected side reads law columns its table adds after its CREATE TABLE, so its
				 * constraint is its own ALTER TABLE ... ADD CONSTRAINT after them, as an inline one could not name them. */
				const lawColumns = lawColumnsAmong([...scalars, range])
				if (isNonEmpty(lawColumns)) {
					plans.push({
						kind: "ownUnique",
						relation: o.relation.name,
						named,
						constraint: isNonEmpty(scalars)
							? {
									kind: "unique",
									name,
									columns: periodKeyColumns(b, o.relation.name, scalars, range)
								}
							: {
									kind: "exclude",
									name,
									method: "gist",
									elements: [{ column: nativeColumn(b, o.relation.name, range), operator: "&&" }]
								},
						laws: o.lawIds,
						key: keyShape(
							rangeKeySet(o.relation.name, scalars, range),
							appendNonEmpty(scalars, range)
						),
						lawColumns,
						gist: scalars.some((c) => c.kind === "law" || rangeOf(c.field.type) === undefined)
					})
					continue
				}
				if (!isNonEmpty(scalars)) {
					declare(
						o.relation.name,
						named,
						{
							kind: "exclude",
							name,
							method: "gist",
							elements: [{ column: nativeColumn(b, o.relation.name, range), operator: "&&" }]
						},
						o.lawIds,
						keyShape(rangeKeySet(o.relation.name, [], range), [range]),
						false
					)
					continue
				}
				const key = keyShape(
					rangeKeySet(o.relation.name, scalars, range),
					appendNonEmpty(scalars, range)
				)
				/** A scalar component, a field of no range type or a law column, which a GiST key holds through btree_gist. */
				const gist = scalars.some((c) => c.kind === "law" || rangeOf(c.field.type) === undefined)
				if (o.key.kind === "primary") {
					declarePrimary(o.relation.name, named, o.lawIds, key, gist)
					continue
				}
				declare(
					o.relation.name,
					named,
					{
						kind: "unique",
						name,
						columns: periodKeyColumns(b, o.relation.name, scalars, range)
					},
					o.lawIds,
					key,
					gist
				)
				continue
			}
			case "TableCheck":
				if (o.relation.kind === "stored") {
					continue
				}
				declareCheck(
					o.relation,
					named,
					{
						kind: "check",
						name,
						predicate: lowerRow(b, o.relation, o.predicate, `check ${name}`)
					},
					o.lawIds
				)
				continue
			case "ClosedCheck": {
				const predicate = closedMembership(
					b,
					o,
					sides,
					(c) => tableCol(nativeColumn(b, o.relation.name, c)),
					(g) => lowerRow(b, o.relation, g, `check ${name}`)
				)
				declareCheck(o.relation, named, { kind: "check", name, predicate }, o.lawIds)
				continue
			}
			case "ForeignKey":
			case "PeriodForeignKey":
				continue
		}
	}
	return plans
}

/** The law columns of `relation` a lowered row expression reads, by identifier, each once, in the order it reads them. */
const lawColumnsRead = (
	b: InstallBuilder,
	relation: TheoryTable,
	predicate: Expr
): ReadonlyArray<string> => {
	const lawColumns = b.lawColumnsOf(relation.name)
	return ownColumns(predicate).filter((column) => lawColumns.has(column))
}

/**
 * A row expression of `relation` lowered as `lowerRow` lowers it, with each generated field it reads replaced by that
 * field's own generation, which reads the row's written fields alone: what a generated column reads, since PostgreSQL
 * refuses a generation expression that reads another generated column (42P17, "cannot use generated column in column
 * generation expression"). The stored field holds the same value on every row, so the column computes what the law
 * reads.
 */
const lowerWrittenRow = (
	b: InstallBuilder,
	relation: TheoryTable,
	expr: ScalarExpr,
	label: string
): Expr =>
	transformExpr(lowerRow(b, relation, expr, label), {
		...identityHooks,
		expr: (e) => {
			const field =
				e.kind === "column" && e.table === undefined
					? relation.fields.find((f) => f.column === e.column)
					: undefined
			return field?.writing.kind === "generated"
				? lowerRow(
						b,
						relation,
						field.writing.expr,
						`generated field ${relation.name}.${field.name}`
					)
				: e
		}
	})

/** A generated column a law adds, before its table holds it: its STORED generation, a total one's term alone, NOT
 * NULL, and a guarded one's `CASE WHEN <every guard conjunct> THEN <term> END`, null where the guard fails, every
 * expression lowered over the row's written fields (`lowerWrittenRow`). */
const lawColumnGeneration = (
	b: InstallBuilder,
	o: NativeOf<"LawColumn">,
	value: GeneratedColumnValue,
	label: string
): StoredGeneration => {
	const expr = lowerWrittenRow(b, o.relation, value.term, label)
	switch (value.kind) {
		case "total":
			return { kind: "stored", expr }
		case "guarded":
			return {
				kind: "partial",
				when: and(mapNonEmpty(value.guard, (g) => lowerWrittenRow(b, o.relation, g, label))),
				expr
			}
	}
}

/**
 * A law column's one statement, `ALTER TABLE ... ADD COLUMN` of its field's type's base (`lawColumnType`), after its
 * table: a generated one STORED from its row (`lawColumnGeneration`), and a drawn one, a family's successor, index,
 * parent start or fold accumulator, a plain NOT NULL column the host writes. Every law column is its own object
 * by one path, so a migration that adds a family to a relation that stands adds its columns as a fresh installation
 * does.
 */
const lawColumnDdl = (b: InstallBuilder, o: NativeOf<"LawColumn">): ManifestAlterTable => {
	const { type, collation } = lawColumnType(b.names, o.field.type)
	return {
		kind: "alterTable",
		table: b.names.relation(o.relation.name),
		actions: [
			{
				kind: "addColumn",
				column: {
					name: o.column,
					type,
					collation,
					compression: scalarCompression(o.field.type),
					generated:
						o.value.kind === "drawn"
							? { kind: "plain" }
							: lawColumnGeneration(b, o, o.value, `column ${o.column} of ${o.relation.name}`)
				}
			}
		]
	}
}

/**
 * The objects of the natives once every table stands: each law column after its table; each key and CHECK after its table (a range key with a scalar component after btree_gist too); each key over a
 * column a law adds after those columns; then each reference, after its table, its target's table and key, and the law
 * columns it names.
 */
const addNatives = (
	b: InstallBuilder,
	plans: ReadonlyArray<NativePlan>
): Pick<PlacedNatives, "keyIndexes"> => {
	for (const n of b.natives) {
		if (n.namespace !== "column") {
			continue
		}
		const o = n.object
		b.addLawColumn(
			o.relation.name,
			o.column,
			{
				kind: "lawColumn",
				ident: {
					kind: "column",
					schema: b.names.levelOf(o.relation.name),
					relation: b.names.relationNamed(o.relation.name),
					name: n.named
				},
				ddl: [lawColumnDdl(b, o)],
				reasons: lawReasons(o.lawIds),
				phase: "structure"
			},
			[b.table(o.relation.name)]
		)
	}
	/** The objects of the law columns of `relation` among `columns`. */
	const lawColumnsOf = (
		relation: string,
		columns: ReadonlyArray<string>
	): ReadonlyArray<Node<"structure">> => columns.map((c) => b.lawColumn(relation, c))
	const keyIndexes: Array<KeyIndex> = []
	/** The key constraints a reference can name, each object by what its key holds apart: one per KeyColumnSet, as the
	 * law model holds one key per KeyColumnSet (laws/model/model.ts nativeIdentity). */
	const keys = new TupleMap<KeyTuple, Node<"structure">>()
	for (const p of plans) {
		switch (p.kind) {
			case "inlineKey": {
				const object = b.add(
					{
						kind: p.object,
						ident: b.constraintOf(p.relation, p.named),
						ddl: [],
						reasons: lawReasons(p.laws),
						phase: "structure"
					},
					[b.table(p.relation), ...(p.gist ? [b.provider("btree_gist")] : [])]
				)
				keyIndexes.push({
					...p.key,
					object,
					role: p.object === "primaryKey" ? "primary" : "unique"
				})
				keys.set(keyTuple(p.key.key), object)
				continue
			}
			case "inlineCheck":
				b.add(
					{
						kind: "check",
						ident: b.constraintOf(p.relation, p.named),
						ddl: [],
						reasons: lawReasons(p.laws),
						phase: "structure"
					},
					[b.table(p.relation)]
				)
				continue
			case "ownCheck": {
				const ddl: ReadonlyArray<ManifestStatement> = [
					{
						kind: "alterTable",
						table: b.names.relation(p.relation),
						actions: [{ kind: "addConstraint", constraint: p.constraint, notValid: false }]
					}
				]
				b.add(
					{
						kind: "check",
						ident: b.constraintOf(p.relation, p.named),
						ddl,
						reasons: lawReasons(p.laws),
						phase: "structure"
					},
					[b.table(p.relation), ...lawColumnsOf(p.relation, p.lawColumns)]
				)
				continue
			}
			case "nullSkippingUnique": {
				const object = b.add(
					{
						kind: "uniqueIndex",
						ident: b.qualifiedOf("index", p.relation, p.named),
						ddl: [p.ddl],
						reasons: lawReasons(p.laws),
						phase: "structure"
					},
					[b.table(p.relation), ...lawColumnsOf(p.relation, p.lawColumns)]
				)
				keyIndexes.push({ ...p.key, object, role: "unique" })
				continue
			}
			case "ownUnique": {
				const object = b.add(
					{
						kind: "unique",
						ident: b.constraintOf(p.relation, p.named),
						ddl: [
							{
								kind: "alterTable",
								table: b.names.relation(p.relation),
								actions: [{ kind: "addConstraint", constraint: p.constraint, notValid: false }]
							}
						],
						reasons: lawReasons(p.laws),
						phase: "structure"
					},
					[
						b.table(p.relation),
						...lawColumnsOf(p.relation, p.lawColumns),
						...(p.gist ? [b.provider("btree_gist")] : [])
					]
				)
				keyIndexes.push({ ...p.key, object, role: "unique" })
				keys.set(keyTuple(p.key.key), object)
				continue
			}
		}
	}
	/** The key a reference into the KeyColumnSet `key` names: the one over exactly its columns, in any order. */
	const keyObjectOf = (key: KeyColumnSet): ReadonlyArray<Node<"structure">> => {
		const object = keys.get(keyTuple(key))
		return object === undefined ? [] : [object]
	}
	for (const n of b.natives) {
		if (n.namespace !== "constraint") {
			continue
		}
		const o = n.object
		const name = identifierOf(n.named)
		switch (o.kind) {
			case "ForeignKey":
				addReference(
					b,
					o.relation.name,
					n.named,
					{
						kind: "foreignKey",
						name,
						columns: nativeFkColumns(
							b,
							o.relation.name,
							mapNonEmpty(o.pairs, (p) => p.source)
						),
						references: b.names.relation(o.target.name),
						referencedColumns: nativeFkColumns(
							b,
							o.target.name,
							mapNonEmpty(o.pairs, (p) => p.target)
						),
						deferrable: o.deferrable ? "INITIALLY DEFERRED" : "NOT DEFERRABLE"
					},
					o.lawIds,
					[
						b.table(o.target.name),
						...keyObjectOf(
							scalarKeySet(
								o.target.name,
								mapNonEmpty(o.pairs, (p) => p.target)
							)
						),
						...lawColumnsOf(o.relation.name, lawColumnsAmong(o.pairs.map((p) => p.source))),
						...lawColumnsOf(o.target.name, lawColumnsAmong(o.pairs.map((p) => p.target)))
					]
				)
				continue
			case "PeriodForeignKey":
				addReference(
					b,
					o.relation.name,
					n.named,
					{
						kind: "foreignKey",
						name,
						columns: periodFkColumns(
							b,
							o.relation.name,
							o.pairs.map((p) => p.source),
							o.range.source
						),
						references: b.names.relation(o.target.name),
						referencedColumns: periodFkColumns(
							b,
							o.target.name,
							o.pairs.map((p) => p.target),
							o.range.target
						),
						deferrable: "INITIALLY DEFERRED"
					},
					o.lawIds,
					[
						b.table(o.target.name),
						...keyObjectOf(
							rangeKeySet(
								o.target.name,
								o.pairs.map((p) => p.target),
								o.range.target
							)
						),
						...lawColumnsOf(o.relation.name, lawColumnsAmong(o.pairs.map((p) => p.source))),
						...lawColumnsOf(o.target.name, lawColumnsAmong(o.pairs.map((p) => p.target)))
					]
				)
				continue
			case "PrimaryKey":
			case "Unique":
			case "WithoutOverlaps":
			case "TableCheck":
			case "ClosedCheck":
				continue
		}
	}
	return { keyIndexes }
}
