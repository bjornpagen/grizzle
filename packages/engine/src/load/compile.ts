/**
 * A loaded member compiled to its load file (lane BULK-H, load/served.ts ServedLoad): the one assembly of the load's
 * parts, each its own lane's, into what `grizzle generate` writes and `grizzle check` holds.
 *
 * - At the write's compile (write/program/compile.ts), a loaded member's write keeps its flight before its borrows,
 *   staged and unbound (`WriteLoad`): a load borrows by its own statement (write/borrow/apply.ts) and its statements are
 *   bound over the installation's catalog with the session's tables of the apply, which only the installation holds.
 * - In the installation's compile (physical/install/compile.ts installationOfPlan), after its judge and its data-step
 *   re-check (`compiledLoads`): the flight in the load's form (load/stage.ts loadFlight), each relation it inserts into
 *   admitting only the rows no native constraint refuses (load/checks.ts loadAdmits); its refills (load/derive.ts
 *   setRefills); its pre-insert checks and its checks (load/checks.ts loadChecks, load/stage.ts loadRefusalsCheck); and
 *   the dropping of a refused document's rows (`truncateOf`); each unbound, its form's apply parts (CompiledApply), which
 *   the installation binds as its variant's apply function over its catalog and the apply's temporary tables
 *   (load/checks.ts temporaryTables, CompiledLoadForm `temporary`), as it binds every routine (physical/ddl/
 *   load-apply.ts, load/body.ts applyBlock).
 *
 * @module
 */
import type { OwnedUnit, UnitMember } from "#compiler/schema/own.ts"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { artifactFormat } from "#compiler/core/format-version.ts"
import type { LoginName, ProgramName } from "#compiler/core/ids.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import type { ProgramDesc } from "#compiler/ir/desc.ts"
import type { ApplyParts } from "#compiler/load/body.ts"
import { generatedNames } from "#compiler/load/names.ts"
import { loadAdmits, loadChecks, refillAdmits, temporaryTables } from "#compiler/load/checks.ts"
import { deltaAdded, type DeriveSource, setRefills, stagedAdded } from "#compiler/load/derive.ts"
import type { KeyRead } from "#compiler/load/ingest.ts"
import {
	addedTableOf,
	type LoadRelation,
	loadFlight,
	loadRefusals,
	loadRefusalsCheck,
	lineageAlias,
	keyReadsOf,
	loadRelationOf,
	stratumStatement
} from "#compiler/load/stage.ts"
import {
	type Answers,
	type LoadInsert,
	type LoadStage,
	refusalColumns,
	type SetRefill,
	type StageColumn,
	stageOrdinals,
	type Twin
} from "#compiler/load/types.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import type { InstalledLogin } from "#compiler/physical/ddl/roles.ts"
import { snapshotAdmission } from "#compiler/physical/ddl/ledger.ts"
import { foundingTableOf } from "#compiler/physical/ddl/seal.ts"
import { tableKeyRef } from "#compiler/physical/indexes/engine.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import {
	type AddedTable,
	type CarrierTable,
	type ColumnDefinition,
	type Delete,
	type Dml,
	type Expr,
	type Insert,
	isSetQuery,
	type NameKey,
	type ObjectName,
	type OperandSelect,
	type Select,
	type StageCopy,
	type StageKind,
	stageTypeRef
} from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	and,
	asc,
	col,
	core,
	cte,
	cteRefAs,
	derived,
	distinctCore,
	eq,
	ge,
	join,
	lit,
	lt,
	operandSelect,
	operandUnionAll,
	param,
	provedCore,
	rowCount,
	sameTypeRef,
	select,
	subquery,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { carrierReadOf, carrierTable, carrierTableReading } from "#compiler/sql/carriers.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import type { IndexRef } from "#compiler/sql/index-ref.ts"
import { type CarrierName, freshNames, internal, NameSupply } from "#compiler/sql/naming.ts"
import { printObjectName, printType } from "#compiler/sql/print.ts"
import { ReachOf } from "#compiler/sql/reach.ts"
import { identityHooks, Transform, transformStatement } from "#compiler/sql/transform.ts"
import { type HeldContext, type Variants, variantPaths, variantsMap } from "#compiler/served/variants.ts"
import { applyBorrow, type ApplyUnits, rowUnitLockId } from "#compiler/write/borrow/apply.ts"
import type { PlacedStatement, StagedInput } from "#compiler/write/program/artifact.ts"
import { stageTypeOf } from "#compiler/write/program/stages.ts"
import type { LockProof } from "#compiler/write/program/compile.ts"

/**
 * What a compiled write holds of a load (write/program/compile.ts CompiledWrite `load`): `call`, a write served once a
 * call, which holds none; or `load`, a loaded member's (workload loaded): its flight before its borrows, staged
 * (write/program/stages.ts stagedFlight), each statement unbound under its own names, and its stages, which the
 * installation puts in the load's form (`compiledLoads`).
 */
export type WriteLoad =
	| { readonly kind: "call" }
	| {
			readonly kind: "load"
			readonly flight: ReadonlyArray<PlacedStatement>
			readonly stages: ReadonlyArray<StagedInput>
	  }

/** Which form a write compiles for: once a call (`call`), or applied as a load besides (`load`, workload loaded). */
export type WriteServedAs = WriteLoad["kind"]

/** A write served once a call: no load. */
export const callLoad: WriteLoad = Object.freeze({ kind: "call" })

/**
 * A loaded member's write for one set of its fill contexts, as the installation compiles its load: its flight's load
 * (WriteLoad `load`), the relations it writes, by name, and what its flight was proved by, whose units its apply
 * borrows whole.
 */
export interface LoadedWrite {
	readonly load: Extract<WriteLoad, { readonly kind: "load" }>
	readonly written: ReadonlyArray<string>
	readonly locks: LockProof
}

/**
 * A loaded member of a login's workload as the installation compiles it (InstallContribution `loads`): its login, its
 * name and Description, which a request of its statements is asked by (ir/desc.ts programAt), and its write for each set
 * of its fill contexts, as its per-call variants are (served/variants.ts Variants).
 */
export interface LoadProgram {
	readonly login: LoginName
	readonly member: ProgramName
	readonly desc: ProgramDesc
	readonly variants: Variants<LoadedWrite>
}

/** A statement of a load bound over the installation: its text, its placeholders' types and its plan. */
/**
 * How one unit's key reads a stage's rows (LoadStage `cutKeys`): the unit, and the index among the stage's columns of
 * each field of its key, in the key's order, which a runner reads a document's keys of the unit by.
 */
export interface CutKeyRead {
	readonly unit: string
	readonly columns: NonEmptyReadonlyArray<number>
}

/**
 * A loaded member compiled for one set of its fill contexts by the installation: its stages, each by its name and
 * input with its copy, whose COPY admits every row (load/types.ts LoadStage); the session's tables beside them, each an
 * added table (sql/ast.ts AddedTable: the twins, the load's refusals and each refill's delta and staged rows), which its
 * open makes; its apply's parts, unbound (CompiledApply); and what its flight was proved by, whose units its borrow
 * takes whole.
 */
export interface CompiledLoadForm {
	readonly stages: ReadonlyArray<{
		readonly stage: string
		readonly input: string
		readonly copy: StageCopy
		/** How each insert's key reads the stage's rows (load/stage.ts keyReadsOf), which a document's credit map bytes
		 * are counted by at ingest (load/ingest.ts mapBytes). */
		readonly keys: ReadonlyArray<KeyRead>
		/** How the cut's keys read the stage's rows (`cutKeysOf`). */
		readonly cutKeys: ReadonlyArray<CutKeyRead>
	}>
	readonly tables: ReadonlyArray<AddedTable>
	/** The session's table of each carrier its statements fill or read (sql/ast.ts CarrierTable, `carrierTablesOf`),
	 * which its open makes beside its added tables. */
	readonly carriers: ReadonlyArray<CarrierTable>
	/** Every table its apply reads that the installation's catalog does not hold as its statements bind it, by name:
	 * its session's tables and each sealed unit's founding table (load/checks.ts temporaryTables, `withTemporary`). */
	readonly temporary: ReadonlyMap<NameKey, BindTable>
	readonly locks: LockProof
	/**
	 * The relations its statements read that no index planning serves, by the name a request names each by: the apply's
	 * tables of the session, each read whole, and each sealed unit's founding table (load/checks.ts temporaryTables), read
	 * by its unit's key.
	 */
	readonly unplanned: ReadonlySet<string>
	/**
	 * The key each keyed table of `unplanned` is created with, by the relation a request names it by (physical/indexes
	 * engine.ts tableKeyRef): each sealed unit's founding table's, what the apply's advice pins a keyed read of one
	 * to; no session table is keyed.
	 */
	readonly keys: ReadonlyMap<string, IndexRef>
	/**
	 * Each installed relation its statements reach, by its printed name, and whether one writes it (sql/reach.ts): what
	 * its transaction holds of the server's lock table beside its borrow (`loadReserve`).
	 */
	readonly reached: ReadonlyArray<{ readonly relation: string; readonly written: boolean }>
	/** Its apply's parts as its variant's block runs them (load/body.ts applyBlock), unbound (CompiledApply). */
	readonly apply: CompiledApply
}

/**
 * A form's apply parts as the compile states them (load/body.ts ApplyParts), unbound: each but what its serving states
 * (the admission, the borrow, the input's count) and each refill's measure as its rows, which the apply's decision of
 * them reads (C's derivedCounted).
 */
export interface CompiledApply
	extends Pick<ApplyParts, "cut" | "guards" | "strata" | "checks" | "truncate"> {
	readonly refills: ReadonlyArray<{
		readonly statements: readonly [removal: Insert, addition: Insert]
		readonly measure: Select
	}>
}

/**
 * Every statement of an apply's parts, in the order its block runs them (load/body.ts applyBlock): its cut, its guards,
 * its strata, each refill's two statements and its measure, its checks, and its truncate from a document `$1`.
 */
export const applyStatements = (apply: CompiledApply): ReadonlyArray<Dml> => [
	...(apply.cut.kind === "query" ? [apply.cut.query] : []),
	...apply.guards.map((g) => g.query),
	...apply.strata,
	...apply.refills.flatMap((r) => [...r.statements, r.measure]),
	...apply.checks.map((c) => c.query),
	apply.truncate(param(1, types.integer))
]

/** A loaded member compiled by the installation (CompiledLoadForm), by its login and name. */
export interface CompiledLoad {
	readonly login: LoginName
	/**
	 * The login's installed role (`loginRoleOf`), which its apply is callable by and its replay of a refused document
	 * (ServedLoad `call`) runs as, in the login's own session.
	 */
	readonly role: string
	readonly member: ProgramName
	readonly desc: ProgramDesc
	readonly variants: Variants<CompiledLoadForm>
}

/** The temporary table a refill of the stored relation of table `table` records its net change in (RefillDelta). */
const deltaTable = (table: ObjectName): ObjectName => ({
	schema: "pg_temp",
	name: `grizzle_d_${sha256Base32(wellFormed(`${artifactFormat}\n${printObjectName(table)}`))}`
})

/** The temporary table a refill of the stored relation of table `table` stages its derived rows in (SetRefill
 * `staged`), which its removal fills and its addition MERGEs. */
const stagedTable = (table: ObjectName): ObjectName => ({
	schema: "pg_temp",
	name: `grizzle_r_${sha256Base32(wellFormed(`${artifactFormat}\n${printObjectName(table)}`))}`
})

/**
 * The statement dropping every row of `stages` of a document from `document` on (load/body.ts handler): one DELETE of the
 * first stage, each other's a data-modifying CTE of it, so a runner sends one statement however many stages it drops.
 */
const truncateOf = (stages: NonEmptyReadonlyArray<ObjectName>, document: Expr): Delete => {
	const alias = "s"
	const from = (table: ObjectName): Delete => ({
		kind: "delete",
		with: { kind: "none" },
		table,
		alias,
		using: [],
		where: [ge(col(alias, stageOrdinals.document), document)],
		returning: []
	})
	const [first, ...rest] = stages
	const ctes = rest.map((table, at) => cte(`d${String(at + 1)}`, from(table)))
	return {
		...from(first),
		with: isNonEmpty(ctes) ? { kind: "ctes", recursive: false, ctes } : { kind: "none" }
	}
}

/** A variant's path as its open's and apply's names digest it (identity.loadOpen, identity.loadApply). */
export const variantKey = (contexts: ReadonlyArray<HeldContext>): string =>
	JSON.stringify(contexts.map((c) => [c.context, c.holding]))

/** Each form of `load`, holding side first, with its path's key (`variantKey`): what the installation installs an
 * open and an apply of (physical/ddl/load-apply.ts addLoadApplies). */
export const loadVariants = (
	load: CompiledLoad
): ReadonlyArray<{ readonly form: CompiledLoadForm; readonly key: string }> =>
	variantPaths(load.variants).map((p) => ({ form: p.change, key: variantKey(p.contexts) }))

/** `catalog` with the apply's temporary tables `temporary` beside the installation's own: what its apply binds over. */
export const withTemporary = (
	catalog: ReadCatalog,
	temporary: ReadonlyMap<NameKey, BindTable>
): ReadCatalog => ({
	...catalog,
	table: (key) => temporary.get(key) ?? catalog.table(key)
})

/** A table of the session no key reads (temporaryTables `keyless`), its columns as an added table states them. */
const keylessOf = (
	added: AddedTable
): { readonly table: ObjectName; readonly columns: ReadonlyArray<StageColumn> } => ({
	table: { schema: "pg_temp", name: added.name },
	columns: [
		{ name: added.document, type: types.integer },
		...added.columns.map(
			(c): StageColumn => ({
				name: c.name,
				type:
					c.kind.type.kind === "catalog"
						? c.kind.type.type
						: defect(`the column ${c.name} of ${added.name}, of a pg_catalog type`)
			})
		)
	]
})

/**
 * The kind a carrier table's column of `definition` holds its values at (sql/ast.ts StageKind), under `names`: a
 * stage's (write/program/stages.ts stageTypeOf), its collation the definition's; but a variant's row, an installation's
 * composite no session table may hold, held as its text, which a reader casts back to the row, as a call's carrier
 * reads each element of its setting's text (sql/print.ts printSettingRows).
 */
const carrierKind = (names: PhysicalNames, definition: ColumnDefinition): StageKind => {
	const type = definition.type
	return type.kind === "named" && !(type.schema === names.vectorSchema && type.name === "vector")
		? {
				type: { kind: "catalog", type: { kind: "builtin", name: "text", array: false } },
				collation: "default"
			}
		: { type: stageTypeOf(names, type), collation: definition.collation }
}

/**
 * The table of each carrier the per-call flight `flight` reads (sql/carriers.ts carrierTable), under `names`: each
 * column any statement of it reads the carrier as, a read-back's among them (sql/carriers.ts carrierReadOf), in the
 * order the flight first reads them, of its kind (`carrierKind`). Two reads of one column as two definitions is an
 * internal compiler error.
 */
const carrierTablesOf = (
	names: PhysicalNames,
	flight: ReadonlyArray<PlacedStatement>
): ReadonlyMap<CarrierName, CarrierTable> => {
	const read = new Map<CarrierName, Map<string, ColumnDefinition>>()
	const visit = new Transform({
		...identityHooks,
		fromSource: (source) => {
			const carrier = carrierReadOf(source)
			if (carrier !== undefined) {
				const columns = read.getOrInsertComputed(carrier.carrier, () => new Map())
				for (const column of carrier.columns) {
					const known = columns.getOrInsert(column.name, column)
					if (!sameTypeRef(known.type, column.type) || known.collation !== column.collation) {
						defect(
							`every read of carrier ${carrier.carrier} reads its column ${column.name} as one type`
						)
					}
				}
			}
			return source
		}
	})
	for (const p of flight) {
		visit.dml(p.ast)
	}
	return new Map(
		[...read].map(([carrier, columns]) => [
			carrier,
			carrierTable(
				carrier,
				[...columns.values()].map((c) => ({ name: c.name, kind: carrierKind(names, c) }))
			)
		])
	)
}

/** `statement` with every read of a carrier a read of its table of `tables` (sql/carriers.ts carrierTableReading). */
const carriersReadIn = <S extends Dml>(tables: ReadonlyMap<CarrierName, CarrierTable>, statement: S): S =>
	transformStatement(statement, {
		...identityHooks,
		fromSource: (source) => {
			const carrier = carrierReadOf(source)
			return carrier === undefined
				? source
				: carrierTableReading(
						defined(
							tables.get(carrier.carrier),
							`the table of carrier ${carrier.carrier}, which a load reads`
						),
						carrier.columns,
						carrier.alias
					)
		}
	})

/**
 * Each stored relation the apply's inserts into `twins` reach refilled (load/derive.ts setRefills), over the
 * installation `derive` reads, under `b`'s names, each refilled row its stored table's CHECKs refuse recorded as
 * refused rather than written (load/checks.ts refillAdmits).
 */
const setRefillsOver = (
	b: InstallBuilder,
	derive: DeriveSource,
	twins: ReadonlyMap<string, Twin>
): ReadonlyArray<SetRefill> =>
	setRefills(derive, {
		twins,
		delta: (relation) => deltaTable(b.names.relation(relation)),
		staged: (relation) => stagedTable(b.names.relation(relation)),
		admits: (relation) => refillAdmits(b, relation)
	})

/**
 * A check's refusals as the statement its apply loops over (load/body.ts gathered): the query itself where its rows
 * are a set, else each refusal once (SELECT DISTINCT of its layout's columns over it), so a refusal two of its rows
 * answer is answered once.
 */
const checkQuery = (answers: Answers, query: OperandSelect): Select => {
	if (isSetQuery(query)) {
		return query
	}
	const read = new NameSupply(freshNames).relation(internal("a check's refusals"))
	return select(
		distinctCore(
			mapNonEmpty(refusalColumns[answers], (c) => targetAs(col(read, c), c)),
			[derived(query, read, false)],
			[]
		)
	)
}

/**
 * The key of each keyed table a load reads that no index planning plans, by the relation its reads name it by
 * (CompiledLoadForm `keys`): each sealed unit's founding table of the installation of builder `b`, by its key's
 * (physical/ddl/seal.ts foundingTable). No session table is keyed (sql/print.ts printAddedColumns): each is read whole.
 */
const tableKeys = (b: InstallBuilder): ReadonlyMap<string, IndexRef> =>
	new Map(
		[...b.checked.owned.units.values()].flatMap((unit) => {
			const [first] = unit.members
			if (!unit.sealed || first === undefined) {
				return []
			}
			const laws = defined(b.model.relations.get(first.relation), `the laws of ${first.relation}`)
			const founding = foundingTableOf(b.names, unit.name)
			return [
				[
					founding.name,
					tableKeyRef(
						{ schema: founding.schema, name: identifierOf(identity.foundingKey(unit.name)) },
						mapNonEmpty(first.fields, (field) =>
							defined(
								laws.relation.fields.find((f) => f.name === field),
								`the field ${first.relation}.${field} of unit ${unit.name}'s key`
							).column
						)
					)
				] as const
			]
		})
	)

/**
 * Each unit the cut keys a row of `relation` by (`cutOf`), with `relation`'s membership of it: every unit `relation` is a
 * member of but a sealed one, whose keys a load's documents may share; none where its rows are under no such unit, its
 * documents' rows shared freely (load/stage.ts LoadRelation `cut`).
 */
const cutUnits = (
	b: InstallBuilder,
	relation: string
): ReadonlyArray<{ readonly unit: OwnedUnit; readonly member: UnitMember }> =>
	[...b.checked.owned.units.values()].flatMap((unit) => {
		const member = unit.members.find((m) => m.relation === relation)
		return unit.sealed || member === undefined ? [] : [{ unit, member }]
	})

/**
 * One arm of a load's cut (`cutOf`, `cutKeysOf`): an insert reading its stage `stage` and a unit (`unit`) its relation is a
 * member of but a sealed one (`cutUnits`), each field of the unit's key with its type and its value over the stage's
 * row, by the insert's row lineage (load/types.ts RowLineage).
 */
interface CutArm {
	readonly stage: ObjectName
	readonly unit: string
	readonly fields: NonEmptyReadonlyArray<{ readonly field: string; readonly type: ScalarType; readonly value: Expr }>
}

/** Every arm of the cut of `inserts` over the installation of builder `b` (CutArm): the one source of its keys. */
const cutArmsOf = (b: InstallBuilder, inserts: ReadonlyArray<LoadInsert>): ReadonlyArray<CutArm> =>
	inserts.flatMap((insert) => {
		const laws = defined(
			b.model.relations.get(insert.relation),
			`the laws of ${insert.relation}, a relation a load inserts into`
		)
		return cutUnits(b, insert.relation).map(({ unit, member }): CutArm => ({
			stage: insert.lineage.stage,
			unit: unit.name,
			fields: mapNonEmpty(member.fields, (name) => {
				const field = defined(
					laws.relation.fields.find((f) => f.name === name),
					`the field ${insert.relation}.${name} of unit ${unit.name}'s key`
				)
				return {
					field: name,
					type: field.type,
					value: defined(
						insert.lineage.key.find((k) => k.column === field.column),
						`the lineage of ${insert.relation}.${name}, a key field of unit ${unit.name}`
					).value
				}
			})
		}))
	})

/**
 * How the cut's keys read each stage's rows (LoadStage `cutKeys`), by the stage's name: each arm of the cut reading it
 * (`cutArmsOf`, the one source the cut's statement prints its keys from), the unit and the stage column each field of
 * the unit's key is, so a runner compares a document's keys of a unit, from whichever stage, as their encoded bytes. A
 * field whose value is no stage column (a value computed of the row) is an internal compiler error, as is one field of
 * a unit read from stage columns of two types, whose bytes differ for one key.
 */
const cutKeysOf = (
	b: InstallBuilder,
	inserts: ReadonlyArray<LoadInsert>,
	stages: ReadonlyArray<LoadStage>
): ReadonlyMap<string, ReadonlyArray<CutKeyRead>> => {
	const peeled = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? peeled(e.expr) : e)
	const typed = new Map<string, string>()
	const keys = new Map<string, Array<CutKeyRead>>()
	for (const arm of cutArmsOf(b, inserts)) {
		const stage = defined(
			stages.find((s) => s.table.name === arm.stage.name),
			`the stage ${arm.stage.name} of a cut's arm`
		)
		const columns = mapNonEmpty(arm.fields, (f, at) => {
			const value = peeled(f.value)
			const column =
				value.kind === "column" && value.table === lineageAlias
					? stage.columns.findIndex((c) => c.name === value.column)
					: -1
			const read = stage.columns[column]
			if (read === undefined) {
				return defect(
					`the key field ${f.field} of unit ${arm.unit}, which a load's cut reads from stage ${stage.table.name}, is no stage column, so no runner compares its documents' keys by it`
				)
			}
			const type = printType(read.type)
			const held = typed.getOrInsertComputed(`${arm.unit}\n${String(at)}`, () => type)
			return held === type
				? column
				: defect(
						`the key field ${f.field} of unit ${arm.unit} is read from stage columns of two types, ${held} and ${type}, whose bytes differ for one key`
					)
		})
		const own = keys.getOrInsertComputed(stage.table.name, () => [])
		if (!own.some((k) => k.unit === arm.unit && k.columns.every((c, i) => c === columns[i]))) {
			own.push({ unit: arm.unit, columns })
		}
	}
	return keys
}

/**
 * The cut of a load's inserts `inserts` over the installation of builder `b` (CompiledLoadForm `cut`): for each insert
 * and each unit its relation is a member of but a sealed one, the lock id (write/borrow/apply.ts rowUnitLockId) of each
 * row its stage states, by the insert's row lineage (load/types.ts RowLineage), as every borrow of that key names it;
 * then the least document whose id an earlier document's row names, one hash join of the ids with themselves, and in
 * the same statement every row of each of `stages` of that document and after it dropped (BULK-SET's ruling (b)), each
 * stage's DELETE comparing its rows to that one document as a value (an InitPlan), no join (L2's plan law), so
 * no guard or check after it reads a document the apply will not write; it answers that document, the least later sharer's (ORDER BY it, LIMIT 1), or no
 * row where none is, since no statement grizzle sends answers a null, and no aggregate answers one over no row. None where no insert's relation is under
 * a unit a write borrows by its keys.
 */
const cutOf = (
	b: InstallBuilder,
	inserts: ReadonlyArray<LoadInsert>,
	stages: ReadonlyArray<ObjectName>
): { readonly kind: "none" } | { readonly kind: "query"; readonly query: Select } => {
	/** Every name the cut states, generated (sql/naming.ts NameSupply), none written by hand. */
	const names = new NameSupply(freshNames)
	const d = names.column(internal("the cut's document"))
	const id = names.column(internal("the cut's unit lock id"))
	const document = names.column(internal("the cut's least shared document"))
	const arms = cutArmsOf(b, inserts).map((arm) =>
		core(
			[
				targetAs(col(lineageAlias, stageOrdinals.document), d),
				targetAs(
					rowUnitLockId(
						b.order,
						b.names.codes,
						b.schema,
						arm.unit,
						arm.fields,
						(name) => defined(arm.fields.find((f) => f.field === name), `the key field ${name}`).value
					),
					id
				)
			],
			[{ kind: "table", table: arm.stage, alias: lineageAlias }],
			[]
		)
	)
	if (!isNonEmpty(arms)) {
		return { kind: "none" }
	}
	const ids = names.relation(internal("the cut's documents and unit lock ids"))
	const cut = names.relation(internal("the cut's least shared document"))
	const earlier = names.relation(internal("the earlier sharer"))
	const later = names.relation(internal("the later sharer"))
	/** The cut's document, read in a statement of its own under alias `alias`. */
	const cutRead = (alias: string) =>
		provedCore("oneRow", [targetAs(col(alias, document), document)], [cteRefAs(cut, alias)], [])
	const dropped = stages.map((stage) => {
		const dropping = names.relation(internal("a stage's rows from the cut on"))
		return cte(names.relation(internal("a stage's drop")), {
			kind: "delete",
			with: { kind: "none" },
			table: stage,
			alias: dropping,
			using: [],
			where: [
				ge(
					col(dropping, stageOrdinals.document),
					subquery(writtenSublink, () =>
						operandSelect(cutRead(names.relation(internal("the cut read by a drop"))))
					)
				)
			],
			returning: []
		})
	})
	return {
		kind: "query",
		query: {
			...select(cutRead(names.relation(internal("the cut read")))),
			with: withOf([
				cte(ids, operandSelect(operandUnionAll(arms))),
				cte(cut, {
					...operandSelect(
						core(
							[targetAs(col(later, d), document)],
							[
								join(
									cteRefAs(ids, earlier),
									cteRefAs(ids, later),
									and([eq(col(earlier, id), col(later, id)), lt(col(earlier, d), col(later, d))])
								)
							],
							[]
						)
					),
					orderBy: [asc(col(later, d))],
					limit: rowCount(lit.int(1, types.bigint))
				}),
				...dropped
			])
		}
	}
}

/**
 * One form of a loaded member compiled by the installation of builder `b` over its catalog `catalog` (the module's
 * doc). A flight whose load inserts into no relation, or stages no input, is no loaded member's: an internal error.
 */
const compiledForm = (
	b: InstallBuilder,
	derive: DeriveSource,
	catalog: ReadCatalog,
	write: LoadedWrite
): CompiledLoadForm => {
	/** Each relation the write inserts into, as the load inserts into it, admitting the rows B's checks admit given the
	 * twins of the load's inserts (load/checks.ts loadAdmits). */
	const relations = new Map<string, LoadRelation>(
		write.written.map((name) => {
			const relation = loadRelationOf(
				defined(b.model.relations.get(name), `the laws of ${name}, a relation a load writes`),
				b,
				(column, twins, statement) =>
					loadAdmits(
						b,
						[...twins].map(([inserted, added]) => ({ relation: inserted, added })),
						name
					)(column, statement),
				isNonEmpty(cutUnits(b, name)) ? "separated" : "shared"
			)
			return [printObjectName(relation.table), relation] as const
		})
	)
	const carriers = carrierTablesOf(b.names, write.load.flight)
	const flight = loadFlight(write.load.flight, write.load.stages, relations, carriers)
	const stages: NonEmptyReadonlyArray<LoadStage> = isNonEmpty(flight.stages)
		? flight.stages
		: defect("a loaded member's flight stages an input")
	const inserts = flight.statements.flatMap((s) => s.inserts)
	const twins = new Map(inserts.map((i) => [i.relation, i.added] as const))
	const insertsOnce: NonEmptyReadonlyArray<LoadInsert> = isNonEmpty(inserts)
		? inserts
		: defect("a loaded member's flight inserts into a relation")
	const refills = setRefillsOver(b, derive, twins)
	const refilled = refills.map((r) => ({
		relation: r.relation,
		delta: r.delta,
		staged: r.staged
	}))
	const checked = loadChecks(b, stages, insertsOnce, refilled)
	const temporary = temporaryTables(catalog, b, stages, insertsOnce, refilled, [
		keylessOf(loadRefusals),
		...[...carriers.values()].map((t) => ({
			table: { schema: "pg_temp", name: t.name },
			columns: t.columns.map(
				(c): StageColumn => ({ name: c.name, type: stageTypeRef(c.kind.type) })
			)
		}))
	])
	const tables: ReadonlyArray<AddedTable> = [
		...[...relations.values()].filter((r) => twins.has(r.relation)).map(addedTableOf),
		loadRefusals,
		...refills.flatMap((r) => [deltaAdded(derive, r), stagedAdded(derive, r)])
	]
	/** A statement of the apply, each carrier it reads read from the session's table of it, every nested name of it
	 * generated (load/names.ts). */
	const read = <S extends Dml>(statement: S): S => generatedNames(carriersReadIn(carriers, statement))
	const cut = cutOf(
		b,
		inserts,
		stages.map((s) => s.table)
	)
	const checks = [
		...checked.checks,
		...flight.statements.flatMap((s, k) => (s.refusals === "recorded" ? [loadRefusalsCheck(k)] : []))
	]
	const stageTables = mapNonEmpty(stages, (s) => s.table)
	const apply: CompiledApply = {
		cut: cut.kind === "none" ? cut : { kind: "query", query: read(cut.query) },
		guards: checked.guards.map((g) => ({ answers: g.answers, query: read(checkQuery(g.answers, g.query)) })),
		strata: flight.statements.map((s) => read(stratumStatement(s.stratum))),
		refills: refills.map((r) => ({
			statements: [read(r.statements[0]), read(r.statements[1])] as const,
			measure: read(r.measure)
		})),
		checks: checks.map((c) => ({ answers: c.answers, query: read(checkQuery(c.answers, c.query)) })),
		truncate: (document) => truncateOf(stageTables, document)
	}
	const reach = new ReachOf()
	for (const statement of applyStatements(apply)) {
		reach.statement(statement)
	}
	const session = new Set(
		[
			...stages.map((s) => s.table.name),
			...tables.map((t) => t.name),
			...[...carriers.values()].map((t) => t.name)
		].map((name) => printObjectName({ schema: "pg_temp", name }))
	)
	const reached = reach.reach()
	const written = new Set(reached.writes.map((w) => w.relation))
	return {
		stages: ((cutKeys) =>
			stages.map((s) => ({
				stage: s.table.name,
				input: s.input,
				copy: s.copy,
				keys: keyReadsOf(s, inserts, relations),
				cutKeys: cutKeys.get(s.table.name) ?? []
			})))(cutKeysOf(b, inserts, stages)),
		tables,
		carriers: [...carriers.values()],
		temporary,
		locks: write.locks,
		unplanned: new Set([...temporary.values()].map((table) => table.relation)),
		keys: tableKeys(b),
		reached: [...reached.relations]
			.filter((relation) => !session.has(relation))
			.map((relation) => ({ relation, written: written.has(relation) })),
		apply
	}
}

/**
 * Each loaded member of `programs` compiled by the installation of builder `b`, after its judge and its data-step
 * re-check, over its catalog `catalog` and what its refills read of it (`derive`, load/derive.ts deriveSourceOf) (the
 * module's doc).
 */
export const compiledLoads = (
	b: InstallBuilder,
	derive: DeriveSource,
	catalog: ReadCatalog,
	logins: ReadonlyArray<InstalledLogin>,
	programs: ReadonlyArray<LoadProgram>
): ReadonlyArray<CompiledLoad> =>
	programs.map((p) => ({
		login: p.login,
		role: loginRoleOf(logins, p.login),
		member: p.member,
		desc: p.desc,
		variants: variantsMap(p.variants, (write) => compiledForm(b, derive, catalog, write))
	}))

/**
 * What a variant's apply of `form` opens with in the installation of builder `b` (physical/ddl/load-apply.ts
 * ApplyEntry, load/body.ts ApplyParts): the snapshot's admission of the apply's `fingerprint` argument (physical/ddl/
 * ledger.ts snapshotAdmission), which refuses a load file of another snapshot, and its borrow of the units its flight
 * was proved by, each written one exclusive and each only read shared, in the installation's lock order, handing the
 * borrow function the apply's `reserve` argument (write/borrow/apply.ts applyBorrow). Both are arguments: the snapshot's
 * fingerprint digests the apply's own CREATE, and the reserve counts the installation's planned relations, neither of
 * which stands while the installation is compiled (BULK-SET LANDING 2, L2's ruling).
 */
/** The units a form's flight borrows (CompiledLoadForm `locks`): those it borrows exclusive, its written, and the rest. */
export const unitsOf = (form: CompiledLoadForm): ApplyUnits => ({
	written: form.locks.borrows.flatMap((l) => (l.mode === "exclusive" ? [l.lock] : [])),
	read: form.locks.borrows.flatMap((l) => (l.mode === "exclusive" ? [] : [l.lock]))
})

export const applyEntryOf = (
	b: InstallBuilder,
	form: CompiledLoadForm,
	args: { readonly fingerprint: Expr; readonly reserve: Expr }
): { readonly admit: Expr; readonly borrow: Expr } => ({
	admit: snapshotAdmission(b.schema, args.fingerprint),
	borrow: applyBorrow(
		b.schema,
		b.order,
		unitsOf(form),
		args.reserve
	).call
})

/**
 * The installed role of the login `login` among `logins`: the role its apply is callable by (physical/ddl/load-apply.ts)
 * and its replay of a refused document runs as, in the login's own session; an internal error where the installation
 * installs no such login.
 */
export const loginRoleOf = (
	logins: ReadonlyArray<{ readonly name: string; readonly role: string }>,
	login: LoginName
): string =>
	defined(
		logins.find((l) => l.name === login),
		`the installed login ${login}, which a loaded member's workload is of`
	).role

