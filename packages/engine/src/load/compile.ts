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
 *   the dropping of a refused document's rows (`truncateOf`); each bound as a served statement over the installation's
 *   catalog and the apply's temporary tables (load/checks.ts temporaryTables), whose reads ask the installation's index
 *   planning for an index as every served program's do (`loadRequests`), a missed one an internal compiler error. Once
 *   the indexes are planned, each form's transaction advice is printed of its statements' plans (`advisedLoads`).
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
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { Advice } from "#compiler/core/advice.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { artifactFormat } from "#compiler/core/format-version.ts"
import type { LoginName, ProgramName } from "#compiler/core/ids.ts"
import type { PlaceholderTypes } from "#compiler/core/prepared.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import type { ProgramDesc } from "#compiler/ir/desc.ts"
import { loadAdmits, loadChecks, refillAdmits, temporaryTables } from "#compiler/load/checks.ts"
import {
	deltaAdded,
	type DeriveSource,
	perDocumentRelations,
	setRefills,
	stagedAdded
} from "#compiler/load/derive.ts"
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
	type SetRefill,
	type StageColumn,
	stageOrdinals,
	type Twin
} from "#compiler/load/types.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import type { InstalledLogin } from "#compiler/physical/ddl/roles.ts"
import { foundingTableOf } from "#compiler/physical/ddl/seal.ts"
import { tableKeyRef } from "#compiler/physical/indexes/engine.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { transactionAdvice } from "#compiler/sql/advice.ts"
import {
	type AddedTable,
	type CarrierTable,
	type ColumnDefinition,
	type Delete,
	type Dml,
	type EmittedText,
	type Expr,
	isSetQuery,
	type NameKey,
	type ObjectName,
	type OperandSelect,
	type Select,
	type SqlStatement,
	type StageCopy,
	type StageKind,
	stageTypeRef
} from "#compiler/sql/ast.ts"
import type { BindTable, ReadCatalog } from "#compiler/sql/bind.ts"
import {
	and,
	call,
	col,
	core,
	cte,
	cteRefAs,
	eq,
	ge,
	join,
	lit,
	lt,
	operandSelect,
	operandUnionAll,
	param,
	provedCore,
	sameTypeRef,
	select,
	subquery,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { carrierReadOf, carrierTable, carrierTableReading } from "#compiler/sql/carriers.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { emitStaged, emitText, type Emitting } from "#compiler/sql/emit.ts"
import type { IndexRef, PlanResolver } from "#compiler/sql/index-ref.ts"
import { AdviceScope, type CarrierName, emptyNameMap, type NameMap } from "#compiler/sql/naming.ts"
import { planRequests, type ReadPlan } from "#compiler/sql/plan.ts"
import { printObjectName, printType } from "#compiler/sql/print.ts"
import { ReachOf } from "#compiler/sql/reach.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import { type Variants, variantsMap, variantsTraverse } from "#compiler/served/variants.ts"
import { rowUnitLockId } from "#compiler/write/borrow/apply.ts"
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
 * each field of its key, in the key's order, which a runner reads a document's keys of the unit by. A stored relation a
 * load credits per document (CutArm `relation`) is the cut statement's alone: a runner skips the documents after a
 * refused one by the unit keys it wrote, as a served write's borrow would wait on them, never by a relation it touched.
 */
export interface CutKeyRead {
	readonly unit: string
	readonly columns: NonEmptyReadonlyArray<number>
}

/**
 * A refill of a load bound over the installation (load/types.ts SetRefill): its two statements, its removal then its
 * addition, and its measure, each document's bytes of each side of its change once both have ended.
 */
export interface LoadRefillText {
	readonly statements: readonly [removal: LoadStatementText, addition: LoadStatementText]
	readonly measure: LoadStatementText
}

export interface LoadStatementText {
	readonly text: EmittedText
	readonly types: PlaceholderTypes
	readonly plan: ReadPlan<AccessIndexRequest>
	/** Each session table it names (a stage's, CompiledLoadForm `stages`, or one of `tables`), by its name in pg_temp. */
	readonly tables: ReadonlyArray<string>
}

/** A check of a load bound over the installation (LoadStatementText), with the layout of the refusals it answers. */
export interface LoadCheckText extends LoadStatementText {
	readonly answers: Answers
}

/**
 * A loaded member compiled for one set of its fill contexts by the installation: its stages, each by its name and
 * input with its copy, whose COPY admits every row (load/types.ts LoadStage); the session's tables beside them, each an
 * added table (sql/ast.ts AddedTable: the twins, the load's refusals and each refill's delta and staged rows), whose
 * commands a load file prints; its statements, bound (LoadStatementText): its pre-insert checks, its strata, one
 * statement each, in its flight's order, its refills, in upkeep order, each its removal, its addition and its measure (load/types.ts
 * SetRefill `statements`), its checks, and the dropping of every stage's rows of documents from
 * `$1` on; and what its flight was proved by, whose units its borrow takes whole.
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
	 * whose commands a load file prints beside its added tables'. */
	readonly carriers: ReadonlyArray<CarrierTable>
	readonly guards: ReadonlyArray<LoadCheckText>
	readonly strata: ReadonlyArray<NonEmptyReadonlyArray<LoadStatementText>>
	readonly refills: ReadonlyArray<LoadRefillText>
	readonly checks: ReadonlyArray<LoadCheckText>
	readonly truncate: LoadStatementText
	/**
	 * Its cut (load/served.ts ServedLoadForm `cut`): the query answering the least document a key of which, of a unit
	 * the load writes, an earlier document writes too; none where the load writes no unit but sealed ones.
	 */
	readonly cut: { readonly kind: "none" } | { readonly kind: "query"; readonly query: LoadStatementText }
	readonly locks: LockProof
	/**
	 * The relations its statements read that no index planning serves, by the name a request names each by: the apply's
	 * tables of the session, each read whole, and each sealed unit's founding table (load/checks.ts temporaryTables), read
	 * by its unit's key.
	 */
	readonly unplanned: ReadonlySet<string>
	/**
	 * The key each keyed table of `unplanned` is created with, by the relation a request names it by (physical/indexes
	 * engine.ts tableKeyRef): each sealed unit's founding table's, what a load's advice pins a keyed read of one to
	 * (`advisedLoads`); no session table is keyed.
	 */
	readonly keys: ReadonlyMap<string, IndexRef>
	/**
	 * Each installed relation its statements reach, by its printed name, and whether one writes it (sql/reach.ts): what
	 * its transaction holds of the server's lock table beside its borrow (`loadReserve`).
	 */
	readonly reached: ReadonlyArray<{ readonly relation: string; readonly written: boolean }>
}

/** A loaded member compiled by the installation (CompiledLoadForm), by its login and name, before its advice. */
export interface CompiledLoad {
	readonly login: LoginName
	/**
	 * The login's installed role, which a replay of a refused document as one call (ServedLoad `call`) enters as the
	 * login's session does: the installation adopts it to its owner (sql/ast.ts AdoptRole), so the owner's apply may.
	 */
	readonly role: string
	readonly member: ProgramName
	readonly desc: ProgramDesc
	readonly variants: Variants<CompiledLoadForm>
}

/** A loaded member as the installation holds it: each form with its transaction's advice, printed of its plans. */
export interface InstalledLoad {
	readonly login: LoginName
	readonly role: string
	readonly member: ProgramName
	readonly variants: Variants<CompiledLoadForm & { readonly advice: Advice }>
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
 * The statement dropping every row of `stages` of a document from `$1` on (load/apply.ts `truncate`): one DELETE of the
 * first stage, each other's a data-modifying CTE of it, so a runner sends one statement however many stages it drops.
 */
const truncateOf = (stages: NonEmptyReadonlyArray<ObjectName>): Delete => {
	const alias = "s"
	const from = (table: ObjectName): Delete => ({
		kind: "delete",
		with: { kind: "none" },
		table,
		alias,
		using: [],
		where: [ge(col(alias, stageOrdinals.document), param(1, types.integer))],
		returning: []
	})
	const [first, ...rest] = stages
	const ctes = rest.map((table, at) => cte(`d${String(at + 1)}`, from(table)))
	return {
		...from(first),
		with: isNonEmpty(ctes) ? { kind: "ctes", recursive: false, ctes } : { kind: "none" }
	}
}

/** `catalog` with the apply's temporary tables `temporary` beside the installation's own. */
const withTemporary = (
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
const carriersReadIn = (tables: ReadonlyMap<CarrierName, CarrierTable>, statement: Dml): Dml =>
	new Transform({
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
	}).dml(statement)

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

/** A check's query as the statement it is sent as: a query whose body is a set operation's or a core's. */
const checkQuery = (query: OperandSelect): Select =>
	isSetQuery(query) ? query : defect("a load's check is a query of a set body")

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
 * One arm of a load's cut (`cutOf`, `cutKeysOf`), an insert reading its stage `stage`: at a unit (`unit`) its relation
 * is a member of but a sealed one (`cutUnits`), each field of the unit's key with its type and its value over the
 * stage's row, by the insert's row lineage (load/types.ts RowLineage); or at a stored relation a load credits per
 * document whose writes its relation touches (`relation`, load/derive.ts perDocumentRelations, at its place `space`
 * among them, from 1), every row of the stage one key of it.
 */
type CutArm =
	| {
			readonly kind: "unit"
			readonly stage: ObjectName
			readonly unit: string
			readonly fields: NonEmptyReadonlyArray<{
				readonly field: string
				readonly type: ScalarType
				readonly value: Expr
			}>
	  }
	| { readonly kind: "relation"; readonly stage: ObjectName; readonly relation: string; readonly space: number }

/**
 * Every arm of the cut of `inserts` over the installation of builder `b` (CutArm), the one source of its keys: each
 * insert's units, then each stored relation of `perDocument` its relation touches.
 */
const cutArmsOf = (
	b: InstallBuilder,
	inserts: ReadonlyArray<LoadInsert>,
	perDocument: ReturnType<typeof perDocumentRelations>
): ReadonlyArray<CutArm> =>
	inserts.flatMap((insert): ReadonlyArray<CutArm> => {
		const laws = defined(
			b.model.relations.get(insert.relation),
			`the laws of ${insert.relation}, a relation a load inserts into`
		)
		const relations = perDocument.flatMap((p, at): ReadonlyArray<CutArm> =>
			p.touching.has(insert.relation)
				? [{ kind: "relation", stage: insert.lineage.stage, relation: p.relation, space: at + 1 }]
				: []
		)
		const units = cutUnits(b, insert.relation).map(({ unit, member }): CutArm => ({
			kind: "unit",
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
		return [...units, ...relations]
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
	stages: ReadonlyArray<LoadStage>,
	perDocument: ReturnType<typeof perDocumentRelations>
): ReadonlyMap<string, ReadonlyArray<CutKeyRead>> => {
	const peeled = (e: Expr): Expr => (e.kind === "cast" || e.kind === "collate" ? peeled(e.expr) : e)
	const typed = new Map<string, string>()
	const keys = new Map<string, Array<CutKeyRead>>()
	for (const arm of cutArmsOf(b, inserts, perDocument)) {
		if (arm.kind === "relation") {
			continue
		}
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
 * no guard or check after it reads a document the apply will not write; it answers that document, `document`, or no
 * row where none is (HAVING), since no statement grizzle sends answers a null. None where no insert's relation is under
 * a unit a write borrows by its keys.
 */
const cutOf = (
	b: InstallBuilder,
	inserts: ReadonlyArray<LoadInsert>,
	stages: ReadonlyArray<ObjectName>,
	perDocument: ReturnType<typeof perDocumentRelations>
): { readonly kind: "none" } | { readonly kind: "query"; readonly query: Select } => {
	const arms = cutArmsOf(b, inserts, perDocument).map((arm) =>
		core(
			[
				targetAs(col(lineageAlias, stageOrdinals.document), "d"),
				targetAs(lit.int(arm.kind === "unit" ? 0 : arm.space, types.integer), "s"),
				targetAs(
					arm.kind === "unit"
						? rowUnitLockId(
								b.order,
								b.names.codes,
								b.schema,
								arm.unit,
								arm.fields,
								(name) =>
									defined(arm.fields.find((f) => f.field === name), `the key field ${name}`).value
							)
						: lit.int(0, types.bigint),
					"id"
				)
			],
			[{ kind: "table", table: arm.stage, alias: lineageAlias }],
			[]
		)
	)
	if (!isNonEmpty(arms)) {
		return { kind: "none" }
	}
	const ids = "load_ids"
	const cut = "load_cut"
	const least = call("min", [col("later", "d")])
	const dropped = stages.map((stage, at) =>
		cte(`load_cut_${String(at + 1)}`, {
			kind: "delete",
			with: { kind: "none" },
			table: stage,
			alias: "s",
			using: [],
			where: [
				ge(
					col("s", stageOrdinals.document),
					subquery(writtenSublink, () =>
						operandSelect(
							provedCore("oneRow", [targetAs(col("c", "document"), "document")], [cteRefAs(cut, "c")], [])
						)
					)
				)
			],
			returning: []
		})
	)
	return {
		kind: "query",
		query: {
			...select(
				provedCore("oneRow", [targetAs(col("c", "document"), "document")], [cteRefAs(cut, "c")], [])
			),
			with: withOf([
				cte(ids, operandSelect(operandUnionAll(arms))),
				cte(
					cut,
					select({
						...provedCore(
							"oneRow",
							[targetAs(least, "document")],
							[
								join(
									cteRefAs(ids, "earlier"),
									cteRefAs(ids, "later"),
									and([
										eq(col("earlier", "s"), col("later", "s")),
										eq(col("earlier", "id"), col("later", "id")),
										lt(col("earlier", "d"), col("later", "d"))
									])
								)
							],
							[]
						),
						having: [{ kind: "isNotNull", expr: least }]
					})
				),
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
	/** The stored relations the load credits per document (load/derive.ts Credit), which its cut keeps one to an apply. */
	const perDocument = perDocumentRelations(derive)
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
	const binding: Emitting = {
		kind: "advised",
		scope: new AdviceScope(),
		catalog: withTemporary(catalog, temporary)
	}
	const tables: ReadonlyArray<AddedTable> = [
		...[...relations.values()].filter((r) => twins.has(r.relation)).map(addedTableOf),
		loadRefusals,
		...refills.flatMap((r) => [deltaAdded(derive, r), stagedAdded(derive, r)])
	]
	/** Each session table, a stage or one of `tables`, by its printed name, to its own name. */
	const session = new Map(
		[
			...stages.map((s) => s.table.name),
			...tables.map((t) => t.name),
			...[...carriers.values()].map((t) => t.name)
		].map(
			(name) => [printObjectName({ schema: "pg_temp", name }), name] as const
		)
	)
	const reach = new ReachOf()
	/** The session tables a bound statement names (LoadStatementText `tables`), each once, in the order it names them. */
	const named = (statement: SqlStatement): ReadonlyArray<string> => {
		reach.statement(statement)
		return [...new ReachOf().statement(statement).reach().relations].flatMap((relation) => {
			const name = session.get(relation)
			return name === undefined ? [] : [name]
		})
	}
	const bound = (statement: Dml, names: NameMap): LoadStatementText => {
		const emitted = emitText(carriersReadIn(carriers, statement), names, binding)
		return { text: emitted.text, types: emitted.types, plan: emitted.plan, tables: named(emitted.bound) }
	}
	/** A per-call statement of the flight, every input of it read from its stage (sql/emit.ts emitStaged). */
	const staged = (statement: Dml, names: NameMap): LoadStatementText => {
		const sent = emitStaged(carriersReadIn(carriers, statement), names, binding)
		return { text: sent.text, types: sent.types, plan: sent.emitted.plan, tables: named(sent.emitted.bound) }
	}
	const form = {
		stages: ((cutKeys) =>
			stages.map((s) => ({
				stage: s.table.name,
				input: s.input,
				copy: s.copy,
				keys: keyReadsOf(s, inserts, relations),
				cutKeys: cutKeys.get(s.table.name) ?? []
			})))(cutKeysOf(b, inserts, stages, perDocument)),
		tables,
		carriers: [...carriers.values()],
		guards: checked.guards.map((g) => ({
			...bound(checkQuery(g.query), emptyNameMap),
			answers: g.answers
		})),
		strata: flight.statements.map(
			(s) => [staged(stratumStatement(s.stratum), s.stratum.names)] as const
		),
		refills: refills.map(
			(r): LoadRefillText => ({
				statements: [bound(r.statements[0], emptyNameMap), bound(r.statements[1], emptyNameMap)],
				measure: bound(r.measure, emptyNameMap)
			})
		),
		checks: [
			...checked.checks,
			...flight.statements.flatMap((s, k) =>
				s.refusals === "recorded" ? [loadRefusalsCheck(k)] : []
			)
		].map((c) => ({
			...bound(checkQuery(c.query), emptyNameMap),
			answers: c.answers
		})),
		truncate: bound(
			truncateOf(mapNonEmpty(stages, (s) => s.table)),
			emptyNameMap
		),
		cut: ((cut) =>
			cut.kind === "none"
				? cut
				: { kind: "query" as const, query: bound(cut.query, emptyNameMap) })(
			cutOf(
				b,
				inserts,
				stages.map((s) => s.table),
				perDocument
			)
		),
		locks: write.locks,
		unplanned: new Set([...temporary.values()].map((table) => table.relation)),
		keys: tableKeys(b)
	}
	const reached = reach.reach()
	const written = new Set(reached.writes.map((w) => w.relation))
	return {
		...form,
		reached: [...reached.relations]
			.filter(
				(relation) =>
					![
						...form.stages.map((t) => t.stage),
						...form.tables.map((t) => t.name),
						...form.carriers.map((t) => t.name)
					].some(
						(name) => printObjectName({ schema: "pg_temp", name }) === relation
					)
			)
			.map((relation) => ({ relation, written: written.has(relation) }))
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
		role: adoptedRole(b.graph.statements(), logins, p.login),
		member: p.member,
		desc: p.desc,
		variants: variantsMap(p.variants, (write) => compiledForm(b, derive, catalog, write))
	}))

/**
 * The installed role of the login `login` among `logins`, proved adopted to the installation's owner by the
 * installation's `statements` (sql/ast.ts AdoptRole), so the owner's apply may enter it to replay a refused document as
 * the login's call; an internal error where none adopts it.
 */
export const adoptedRole = (
	statements: ReadonlyArray<SqlStatement>,
	logins: ReadonlyArray<{ readonly name: string; readonly role: string }>,
	login: LoginName
): string => {
	const role = defined(
		logins.find((l) => l.name === login),
		`the installed login ${login}, which a loaded member's workload is of`
	).role
	return statements.some((s) => s.kind === "adoptRole" && s.role === role)
		? role
		: defect(`the load's owner is no member of login ${role}: no adoptRole`)
}

/** Every statement of a form, in the order a runner may send them. */
const formStatements = (form: CompiledLoadForm): ReadonlyArray<LoadStatementText> => [
	...(form.cut.kind === "query" ? [form.cut.query] : []),
	...form.guards,
	...form.strata.flat(),
	...form.refills.flatMap((r) => [...r.statements, r.measure]),
	...form.checks,
	form.truncate
]

/** Every form of a split tree, holding side first. */
const variantsList = <C>(variants: Variants<C>): ReadonlyArray<C> =>
	variants.kind === "change"
		? [variants.change]
		: [...variantsList(variants.holding), ...variantsList(variants.lacking)]

/**
 * The index requests of every read of `load`'s statements over the installation's relations, which the installation
 * asks an index for as it asks a served program's (ir/desc.ts programAt); a read of the apply's own temporary tables
 * and each sealed unit's founding table asks none (CompiledLoadForm `unplanned`), each read by the key it is created
 * with.
 */
export const loadRequests = (load: CompiledLoad): ReadonlyArray<AccessIndexRequest> =>
	variantsList(load.variants).flatMap((form) => {
		return formStatements(form)
			.flatMap((s) => planRequests(s.plan))
			.filter((request) => !form.unplanned.has(request.relation))
	})

/**
 * `resolve` with each keyed read of a table of `form` no index planning plans landing on the key it is created with
 * (CompiledLoadForm `keys`), its search pinned there; a read of such a table no key of it serves, a stage's among
 * them, an internal error: a load reads a stage whole, the outer side of its joins.
 */
const keyedUnder = (form: CompiledLoadForm, resolve: PlanResolver): PlanResolver => ({
	index: (request, needs) => {
		if (!form.unplanned.has(request.relation)) {
			return resolve.index(request, needs)
		}
		const key = form.keys.get(request.relation)
		return key === undefined
			? defect(`a keyed read of ${request.relation}, a table of a load no key of which serves it`)
			: { kind: "served", index: key }
	},
	pinned: (request, needs) => form.unplanned.has(request.relation) || resolve.pinned(request, needs)
})

/**
 * Each of `loads` with each form's transaction advice printed of its statements' plans, every read resolved by the
 * installation's indexes (`resolve`), refused as UninstalledIndex where none serves a read (sql/advice.ts
 * transactionAdvice).
 */
export const advisedLoads = (
	loads: ReadonlyArray<CompiledLoad>,
	resolve: PlanResolver
): Result.Result<ReadonlyArray<InstalledLoad>, CompileError> =>
	Result.each(loads, (load) =>
		Result.map(
			variantsTraverse(load.variants, (form) =>
				Result.map(
					transactionAdvice(
						formStatements(form).map((s) => s.plan),
						keyedUnder(form, resolve)
					),
					(advice) => ({ ...form, advice })
				)
			),
			(variants): InstalledLoad => ({
				login: load.login,
				role: load.role,
				member: load.member,
				variants
			})
		)
	)
