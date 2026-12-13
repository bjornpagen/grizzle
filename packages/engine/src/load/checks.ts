/**
 * A load's checks (load/types.ts StageGuard and SetCheck): everything the per-call path refuses a document's write by,
 * judged over every document of an apply at once, in the witness order, each answering the refusals of the least
 * document that has one, so an apply refuses exactly the documents the per-call path would, by the same objects.
 *
 * Before the inserts, over the stages (guards): the domains and row types a call's COPY admits a row by
 * (`stageTypeChecks`, the installation's own domain predicates), its relation's CHECKs (`stageTableChecks`), and, for a
 * relation parameter, the key of each relation its rows feed (`parameterKeyChecks`). After them (checks): that every staged row stands in its relation as
 * stated (`standsChecks`), which, the inserts being ON CONFLICT DO NOTHING in witness order and reading past what an
 * immediate foreign key or a seal refuses (`loadAdmits`), refuses each key conflict, repeat and input-key drop as the
 * per-call path does; each foreign key over the prefix (`foreignKeyChecks`); each seal founded earlier in the apply
 * (`sealedChecks`); and every rule the judge or a row trigger holds (`ruleChecks`).
 *
 * The rules' statements are the judge's own (physical/ddl/rules.ts): for each rule (laws/model/model.ts RuleTrigger,
 * both holders), each relation it reads that the apply writes and each side the rule's touches name there (RuleTable
 * `touches`), a probed rule's probe of that side (analysis/theory/query.ts probe), and a whole or a transition rule's
 * violation over its region (`judged`), each lowered by the judge's lowering (rules.ts loweredJudged), so its reads are
 * the judge's reads, by the indexes the judge's routines already ask. The one difference is what a delta is: the judge
 * reads a transaction's net write from its captures; a check reads one document's (`perDocument`). So no law is dropped
 * and none weakened: the rules are enumerated exactly as the judge's install enumerates them, and the stored relations
 * an apply changes are exactly those its refills write (load/types.ts SetRefill), each read at a document through its
 * refill's delta, every other as the store holds it.
 *
 * The witness order (load/types.ts DocOrdinal): the per-call path in document order judges document d over the store and
 * the documents before it that it accepted. A load holds every document's rows at once, so each check judges d over
 * the rows as they stood at d (`visibleAt`): an inserted relation's, the store's and those its twin credits to a
 * document of ordinal d or less, each key credited to the least document that states it; a refilled stored relation's,
 * its overlay at d (`overlay`), the refill's change of each key standing from its document on. A document's delta is
 * the rows its twin credits to it, read from its relation's own table at their keys, so a generated field, a digest
 * among them, comes with them, and an exact repeat of a stored row is no news, as the judge's netting makes it; or its
 * refill's change of a stored relation, each side. The packer's cut writes each key of a mutable or an upkeep unit by
 * one document of an apply, so a stored row changes once in it, which its delta states exactly. The apply refuses the
 * least document any check answers, every document before it having passed over a prefix all kept, and runs again
 * from it (load/apply.ts).
 *
 * Every read is the judge's read, a probe of a key, or a read of a stage or a twin whole: a check costs O(the rows the
 * apply writes), each a B-tree probe, never a read of the store whole.
 *
 * @module
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	headNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { definedAt, type QueryColumns } from "#compiler/analysis/theory/columns.ts"
import { lawProofs, probe, type ProbeSide, touchedOn } from "#compiler/analysis/theory/query.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { compareNumbers } from "#compiler/core/order.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import type { InferredQuery } from "#compiler/ir/desc.ts"
import type { TheoryTable } from "#compiler/ir/law.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"
import { baseOf, closedHandles } from "#compiler/ir/scalar.ts"
import { evidenceCatalog, noViewEvidence } from "#compiler/laws/model/catalog.ts"
import type { RuleTrigger } from "#compiler/laws/model/model.ts"
import { throughDocuments } from "#compiler/load/decorrelate.ts"
import { canonicalKey, inKeySet, keySet } from "#compiler/load/visible.ts"
import { type LoadAdmission, unitKeyColumn, withStep } from "#compiler/load/stage.ts"
import {
	type Answers,
	type LoadInsert,
	type LoadStage,
	refusalColumns,
	type RefillDelta,
	type SetCheck,
	type SetRefill,
	type Stage,
	type StageColumn,
	type StageField,
	type Twin,
	type StageGuard,
	type StatementInserts,
	stageOrdinals
} from "#compiler/load/types.ts"
import type { DeltaRelation } from "#compiler/lower/conservative/types.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import {
	conditionOf,
	type JudgedSource,
	lastNumbered,
	loweredJudged,
	type Rows
} from "#compiler/physical/ddl/rules.ts"
import type { SealedUnit, UnitMember } from "#compiler/schema/own.ts"
import {
	type ColumnDef,
	type CreateDomain,
	type CreateRowType,
	type CreateTable,
	ctesBefore,
	type Cte,
	type Expr,
	type FromItem,
	type FromSource,
	nameKey,
	type NameKey,
	type ObjectName,
	type OperandSelect,
	type SelectCore,
	type StagedRead,
	type JoinStep,
	type TableConstraint,
	type Target
} from "#compiler/sql/ast.ts"
import type { BindColumn, BindTable, ReadCatalog, SessionTable } from "#compiler/sql/bind.ts"
import {
	and,
	asc,
	binary,
	cast,
	col,
	composite,
	cte,
	cteRefAs,
	derived,
	distinctCore,
	domainPredicate,
	eq,
	exists,
	gt,
	imageDiffers,
	lit,
	lt,
	le,
	not,
	notExists,
	operandSelect,
	or,
	provedSelect,
	rowCount,
	rowJson,
	setOp,
	select,
	simpleSelect,
	subquery,
	target,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { raised } from "#compiler/write/refusal.ts"

/** A stored relation a load refills, as its checks read it (load/types.ts SetRefill): its name, its net change, and the
 * table its removal stages its derived rows in for its addition. */
type Refilled = Pick<SetRefill, "relation" | "delta" | "staged">

/**
 * A relation the apply inserts into as a check reads it (`LoadInsert`): its table, its twin and its key's columns.
 */
export interface InsertedRelation {
	readonly kind: "inserted"
	readonly relation: TheoryTable
	readonly table: ObjectName
	readonly twin: ObjectName
	readonly key: NonEmptyReadonlyArray<string>
}

/**
 * A stored relation the apply refills (load/types.ts SetRefill), as a check reads it: its table, its key's columns, and
 * its refill's net change (`delta`, load/types.ts RefillDelta): per side of each key it changed, `load_side` 'added' for
 * the row as the refill holds it, false for the row as it stood, the least document deriving it, then every column of
 * the table. The packer's cut writes each key of an upkeep unit by one document of an apply, so a stored row changes
 * once in an apply, at that document.
 */
export interface RefilledRelation {
	readonly kind: "refilled"
	readonly relation: TheoryTable
	readonly table: ObjectName
	readonly delta: ObjectName
	readonly key: NonEmptyReadonlyArray<string>
}

/** A relation the apply writes, as a check reads it at a document. */
export type Written = InsertedRelation | RefilledRelation

/**
 * The refill delta's column of the side of a row (RefilledRelation `delta`, lane BULK-C): `added`, the row as the refill
 * holds it; `removed`, the row as it stood; `refused`, a row the definition derives that a CHECK of the table refuses,
 * which the refill never writes (`refillAdmits`, `refusedRefills`).
 */
const sideColumn = "load_side"

/** A side of a refill delta's row as its column holds it. */
const sideIs = (alias: string, side: "added" | "removed" | "refused"): Expr =>
	eq(col(alias, sideColumn), text(side))

/**
 * What a load's checks are compiled from: what the judge's lowering reads (rules.ts JudgedSource), the installation's
 * heading of each query (`columns`), and its statements (`graph`), whose tables, constraints, domains and row types
 * the checks over stages state as the installation states them.
 */
export type LoadSource = JudgedSource & Pick<InstallBuilder, "columns" | "graph">

/** The column of every twin and of the documents a check walks that holds a document's ordinal. */
const documentColumn = stageOrdinals.document

/**
 * The SQLSTATE a rule's refusal raises, as the judge's RAISE names its condition (rules.ts conditionOf): 23503 a
 * containment's, 23505 a key's, 23514 a check's.
 */
const ruleState = (rule: RuleTrigger): Sqlstate => {
	const condition = conditionOf(rule)
	switch (condition) {
		case "foreign_key_violation":
			return sqlstates.foreignKeyViolation
		case "unique_violation":
			return sqlstates.uniqueViolation
		case "check_violation":
			return sqlstates.checkViolation
		default:
			return defect(
				`the condition ${condition} of a rule's refusal, a containment's, a key's or a check's`
			)
	}
}

/** A delta a statement reads: a written relation's side. */
interface DeltaRead {
	readonly w: Written
	readonly side: ProbeSide
}

/**
 * One law's statement over one document's rows (`perDocument`): what the judge would run over a transaction's net
 * write, lowered as the judge lowers it, and the relations whose deltas it reads.
 */
interface Judged {
	readonly rule: RuleTrigger
	readonly rows: Rows
	readonly reads: NonEmptyReadonlyArray<DeltaRead>
	/** The table its refusal names, as the judge's RAISE names it (rules.ts raiseOf). */
	readonly raised: ObjectName
}

/**
 * A load's checks (the module's doc): `guards`, over its stages before its inserts (load/types.ts StageGuard), and
 * `checks`, after its inserts and refills (SetCheck), each answering every refusal of the least document it refuses
 * (load/types.ts refusalColumns), over the relations it inserts into (`inserted`, each with its twin) and the stored
 * relations it refills (`refilled`, each with its delta).
 */
export const loadChecks = (
	b: LoadSource,
	stages: NonEmptyReadonlyArray<LoadStage>,
	inserted: NonEmptyReadonlyArray<LoadInsert>,
	refilled: ReadonlyArray<Refilled>
): { readonly guards: ReadonlyArray<StageGuard>; readonly checks: ReadonlyArray<SetCheck> } => {
	const installed = installedOf(b)
	/** Each stage beside each relation its rows are rows of (`stagedRelations`). */
	const staged = stages.flatMap((stage) =>
		stagedRelations(stage, inserted).map((relation) => ({ stage, relation }))
	)
	const tableChecks = staged.map((at) => ({
		...at,
		checks: stageTableChecks(b, installed, inserted, at.stage, at.relation)
	}))
	checksCovered(
		b,
		installed,
		new Set(inserted.map((i) => i.relation)),
		new Set(
			tableChecks.flatMap((at) =>
				at.checks.covered.map((c) => `${b.names.relation(at.relation).name}\u0000${c}`)
			)
		)
	)
	const insertedOf = new Map<string, InsertedRelation>(
		inserted.map((i): readonly [string, InsertedRelation] => {
			const relation = b.model.theory.relations[i.relation]
			if (relation === undefined || relation.kind === "closed") {
				return defect(`the relation ${i.relation} a load inserts into, a relation of a table`)
			}
			return [
				i.relation,
				{
					kind: "inserted",
					relation,
					table: b.names.relation(i.relation),
					twin: i.added.table,
					key: mapNonEmpty(relation.primary.fields, (f) => f.column)
				}
			]
		})
	)
	const written = new Map<string, Written>([
		...insertedOf,
		...refilled.map((r): readonly [string, Written] => {
			const relation = b.model.theory.relations[r.relation]
			if (relation?.kind !== "stored") {
				return defect(`the stored relation ${r.relation} a load refills`)
			}
			return [
				r.relation,
				{
					kind: "refilled",
					relation,
					table: b.names.relation(r.relation),
					delta: r.delta.table,
					key: mapNonEmpty(relation.primary.fields, (f) => f.column)
				}
			]
		})
	])
	return {
		guards: decidedAlone(
			stages,
			stages.flatMap((stage) => [
				...stageTypeChecks(installed, stage),
				...tableChecks.flatMap((at) => (at.stage === stage ? at.checks.guards : [])),
				...(stage.of.kind === "parameter" ? parameterKeyChecks(b, installed, stage, inserted) : [])
			])
		),
		checks: [
			...staged.flatMap((at) =>
				at.stage.of.kind === "parameter"
					? []
					: standsChecks(b, installed, inserted, twinsOf(inserted), at.stage, at.relation)
			),
			...[...insertedOf.values()].flatMap((w) => foreignKeyChecks(installed, insertedOf, w)),
			...sealedChecks(b, insertedOf),
			...refusedRefills(
				installed,
				[...written.values()].flatMap((w) => (w.kind === "refilled" ? [w] : []))
			),
			...ruleChecks(b, written)
		]
	}
}

/**
 * `guards`, each read before the inserts over the stages alone: a guard judges what each document decides alone, so
 * it reads no table but a stage of the load (no relation the apply writes, which other documents of the apply change,
 * nor any relation of the store, whose judgments the checks after the writes make, in the witness order). A guard
 * reading another table is an internal compiler error, naming it.
 */
const decidedAlone = (
	stages: ReadonlyArray<LoadStage>,
	guards: ReadonlyArray<StageGuard>
): ReadonlyArray<StageGuard> => {
	const staged = new Set(stages.map((stage) => nameKey(stage.table)))
	for (const guard of guards) {
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				if (source.kind === "table" && !staged.has(nameKey(source.table))) {
					defect(`a load's guard reading ${source.table.name}, a table no stage of the load is`)
				}
				return source
			}
		}).select(guard.query)
	}
	return guards
}

/**
 * Every rule check of a load that writes `written` (the module's doc), in law order: one per statement the judge would
 * run over a write of those relations, each statement once. A stored relation `written` does not hold is one the
 * apply's refills leave as it stands (load/types.ts SetRefill, the one decision of which stored relations an apply
 * changes): its every delta is empty and every document reads it as the store holds it.
 */
const ruleChecks = (
	b: LoadSource,
	written: ReadonlyMap<string, Written>
): ReadonlyArray<SetCheck> => {
	const catalog = evidenceCatalog({ laws: b.model, views: noViewEvidence })
	const proofs = lawProofs(b.model.theory)
	/** Each delta a statement reads (`withDeltas`): a relation's side, under a name no lowering mints. */
	const cteOf = (read: DeltaRead): string =>
		`load_delta_${[...written.values()].indexOf(read.w) + 1}_${read.side}`
	/**
	 * The delta of `relation`'s side `side` as a Delta node reads it, for a statement over the relations `over`
	 * (lower/conservative/types.ts DeltaRelation): a relation the apply writes, its document's rows of the side
	 * (`deltaCte`), an inserted relation's removed side none, a load deleting no row; any other relation `over` names
	 * none, the apply writing none of it; and none the judge would read, as the judge's own `deltas` answers.
	 */
	const deltaOf =
		(over: ReadonlySet<string>, read: Map<string, DeltaRead>) =>
		(relation: string, side: DeltaSide): DeltaRelation | undefined => {
			if (side === "met" || !over.has(relation)) {
				return undefined
			}
			const w = written.get(relation)
			if (w === undefined || (w.kind === "inserted" && side === "removed")) {
				return { kind: "empty" }
			}
			const at: DeltaRead = { w, side }
			const named = cteOf(at)
			read.set(named, at)
			return {
				kind: "cte",
				cte: named,
				columns: w.relation.heading.map((f) => ({ field: f.name, column: f.column }))
			}
		}
	/**
	 * `query` of `rule` lowered as the judge lowers it, over the relations `over`: none where it is provably none, or
	 * where it reads no delta of a relation the load inserts into, every delta it reads holding no row, over which, as
	 * the judge reads it, its region is empty and it finds none.
	 */
	const lowered = (
		rule: RuleTrigger,
		query: InferredQuery,
		columns: QueryColumns,
		over: ReadonlySet<string>,
		subject: TheoryTable,
		label: string
	): ReadonlyArray<Judged> => {
		const read = new Map<string, DeltaRead>()
		const compiled = loweredJudged(
			b,
			catalog,
			query,
			columns,
			label,
			rule.law.loc,
			deltaOf(over, read),
			"units"
		)
		if (compiled.kind === "none") {
			return []
		}
		const [first, ...rest] = read.values()
		return first === undefined
			? []
			: [
					{
						rule,
						rows: compiled,
						reads: [first, ...rest],
						raised: b.names.relation(subject.name)
					}
				]
	}
	/** The statements the judge runs of `rule` over a write of the inserted relations, each over one document. */
	const judgedOf = (rule: RuleTrigger): ReadonlyArray<Judged> => {
		const touched = rule.tables.flatMap((rt) => {
			const w = written.get(rt.relation.name)
			return w === undefined ? [] : [{ rt, w }]
		})
		if (!isNonEmpty(touched)) {
			return []
		}
		const r = rule.rule
		const names = new Set(rule.tables.map((rt) => rt.relation.name))
		switch (r.kind) {
			case "whole": {
				/** The first, in its unit's order, of the holders its region reads a side of (rules.ts unitBlock). */
				const holders = r.unit.holders.map((h) => h.relation)
				const [holder] = sortNonEmpty(rule.tables, (x, y) =>
					compareNumbers(holders.indexOf(x.relation.name), holders.indexOf(y.relation.name))
				)
				return lowered(
					rule,
					r.judged,
					definedAt(b.columns, r.definitionOf),
					names,
					holder.relation,
					`rule ${rule.law.named.display} over a load's documents`
				)
			}
			case "transition":
				return lowered(
					rule,
					r.judged,
					b.columns,
					names,
					defined(
						rule.tables.find((rt) => rt.relation.name === headNonEmpty(r.relations)),
						`the subject of ${rule.law.named.display} among its tables`
					).relation,
					`rule ${rule.law.named.display} over a load's transitions`
				)
			case "contained":
			case "key":
			case "check":
				return touched.flatMap(({ rt, w }) =>
					(w.kind === "inserted" ? (["added"] as const) : (["added", "removed"] as const)).flatMap(
						(side) => {
							if (touchedOn(rt.touches, side) === undefined) {
								return []
							}
							const query = probe(r, rt.relation.name, side, proofs, rule.law.loc)
							return query === undefined
								? []
								: lowered(
										rule,
										query,
										b.columns,
										new Set([rt.relation.name]),
										rt.relation,
										`rule ${rule.law.named.display} on ${rt.relation.name} over a load's documents`
									)
						}
					)
				)
		}
	}
	/** Each statement once: a law two rules hold, its own part and an axis riding it, may probe one relation alike. */
	const checks = new Map<string, SetCheck>()
	for (const j of b.model.rules.flatMap(judgedOf)) {
		const query = wholeDocuments(b, j, written, cteOf)
		checks.set(canonicalTextOf(query), { answers: "native", query })
	}
	return [...checks.values()]
}

/**
 * The CTE of the delta `read` over every document (DeltaRelation `cte`), every column of its relation's heading, then
 * the document each row is of (`documentColumn`), read whole:
 *
 * - an inserted relation's added rows, the rows of its table its twin credits to a document, each a probe of the
 *   table's primary key at a twin row's key: `SELECT r.<c>, …, a.load_document FROM <twin> AS a JOIN <T> AS r ON
 *   r.<k> = a.<k> AND …`;
 * - a refilled stored relation's side, its refill's delta rows of that side: `SELECT p.<c>, …, p.load_document FROM
 *   <delta> AS p WHERE p.load_side = <side>`.
 */
const deltaCte = (read: DeltaRead, name: string): Cte => {
	const w = read.w
	const heading = mapNonEmpty(w.relation.heading, (f) => f.column)
	const columns = [...heading, documentColumn]
	if (w.kind === "refilled") {
		const delta = "load_p"
		return {
			name,
			materialized: "planner",
			query: namedQuery(
				simpleSelect(
					columns.map((c) => target(col(delta, c))),
					[{ kind: "table", table: w.delta, alias: delta }],
					[sideIs(delta, read.side)]
				),
				columns
			)
		}
	}
	const row = "load_r"
	const twin = "load_a"
	return {
		name,
		materialized: "planner",
		query: namedQuery(
			simpleSelect(
				[...heading.map((c) => target(col(row, c))), target(col(twin, documentColumn))],
				[
					{
						kind: "joins",
						first: { kind: "table", table: w.twin, alias: twin },
						steps: [
							{
								kind: "on",
								source: { kind: "table", table: w.table, alias: row },
								on: and(mapNonEmpty(w.key, (c) => eq(col(row, c), col(twin, c))))
							}
						]
					}
				],
				[]
			),
			columns
		)
	}
}

/**
 * One law's statement over every document of an apply at once (load/decorrelate.ts throughDocuments): the judge's
 * statement carried through the documents, each row beside the document it holds of, read over every document's
 * delta (`deltaCte`), the refusals of the least document it holds a row of answered (`leastDocument`), each row's
 * text its witness:
 *
 *   WITH load_delta_<i>_<side> AS (<every document's rows of the side, each beside its document>), …
 *   SELECT v.load_document, <state>, <owner>, <constraint>, to_jsonb((v.c1, …))::text FROM (<carried>) AS v
 */
const wholeDocuments = (
	b: LoadSource,
	j: Judged,
	written: ReadonlyMap<string, Written>,
	cteOf: (read: DeltaRead) => string
): OperandSelect => {
	const statement = j.rows.statement
	const violation = `r${lastNumbered(statement) + 1}`
	const outputs = j.rows.heading.map((_, i) => `c${i + 1}`)
	const carried = namedQuery(
		throughDocuments(statement, {
			law: j.rule.law.named.display,
			written: new Map([...written.values()].map((w) => [nameKey(w.table), w])),
			names: b.names,
			deltas: new Map(j.reads.map((read) => [cteOf(read), read] as const))
		}),
		[...outputs, documentColumn]
	)
	const items = outputs.map((c) => col(violation, c))
	const witness = isNonEmpty(items) ? cast(rowJson(items), types.text) : lit.text("", types.text)
	return leastDocument("native", {
		...simpleSelect(
			[
				targetAs(col(violation, documentColumn), "document"),
				targetAs(text(ruleState(j.rule)), "state"),
				targetAs(text(j.raised.name), "owner"),
				targetAs(text(identifierOf(j.rule.named)), "constraint"),
				targetAs(witness, "witness")
			],
			[derived(carried, violation, false)],
			[]
		),
		with: ctesBefore(
			j.reads.map((read) => deltaCte(read, cteOf(read))),
			{ kind: "none" }
		)
	})
}

/**
 * Every refusal `violations` answers (load/types.ts refusalColumns) of the least document it answers one of: its rows
 * once, then those of that document, each refusal once. Only the least document is certainly refused, every one
 * before it judged over a prefix the apply keeps whole (load/types.ts, the prefix pass); a check reads every row it
 * reads where no document violates, so the rows of the others cost nothing a clean apply does not pay:
 *
 *   WITH load_v AS (<violations>) SELECT DISTINCT v.* FROM load_v AS v
 *     WHERE v.document = (SELECT l.document FROM load_v AS l ORDER BY l.document LIMIT 1)
 */
const leastDocument = (answers: Answers, violations: OperandSelect): OperandSelect => {
	const all = "load_v"
	const each = "load_e"
	const least = "load_l"
	const columns = refusalColumns[answers]
	const [document] = columns
	return {
		...select(
			distinctCore(
				mapNonEmpty(columns, (c) => target(col(each, c))),
				[cteRefAs(all, each)],
				[
					eq(
						col(each, document),
						subquery(writtenSublink, () => ({
							...provedSelect("oneRow", [target(col(least, document))], [cteRefAs(all, least)], []),
							orderBy: [asc(col(least, document))],
							limit: rowCount(lit.int(1, types.bigint))
						}))
					)
				]
			)
		),
		with: withOf([cte(all, namedQuery(violations, columns))])
	}
}

/** The alias every check over one stage reads it by. */
const stageAlias = "s"

/** A staged field's value as its Bind form delivers it (sql/ast.ts StagedRead), over the stage under `stageAlias`. */
const stagedValue = (read: StagedRead): Expr => {
	switch (read.kind) {
		case "column":
			return col(stageAlias, read.column)
		case "cast":
			return cast(col(stageAlias, read.column), read.type)
		case "row":
			return composite(
				mapNonEmpty(read.columns, (c) => col(stageAlias, c)),
				read.type
			)
	}
}

/**
 * The installed object that refuses a row, as a per-call refusal names it (types/changeset Refusal, classified by the
 * snapshot's constraintToLaw): its owner, a table's or a domain's name, and its constraint's, a native's or a rule
 * trigger's; and where a row meets it (`when`).
 */
interface Refuser {
	/** Built once, at the one place it stands (`refusedRows`). */
	readonly when: () => Expr
	readonly state: Sqlstate
	readonly owner: string
	readonly constraint: string
}

/** A text literal. */
const text = (value: string): Expr => lit.text(value, types.text)

/**
 * The refusals of the rows `from` reads where `where` holds, each row's refusal the first of `refusers` it meets, tried
 * in order, so a refuser placed after another reads only rows the earlier passed (a row type's whole cast after its
 * attributes'); only rows that meet one where `met` is `first`, every row `where` keeps otherwise. Each refuser's
 * `when` is stated once, in one CASE of a fenced level that numbers the first it meets (0 where none), and its owner,
 * constraint and state are read off that number, constants a simple CASE picks, so no sub-link of a `when` (a set
 * map, a probe) is built more than once a statement:
 *
 *   SELECT f.document, CASE f.i WHEN 1 THEN '<state>' … ELSE '' END AS state, … owner, … constraint, f.witness
 *     FROM (SELECT <document>, <witness>, CASE WHEN <when 1> THEN 1 … ELSE 0 END AS i FROM <from> WHERE <where>
 *     OFFSET 0) AS f [WHERE f.i > 0]
 */
const refusedRows = (
	refusers: NonEmptyReadonlyArray<Refuser>,
	document: Expr,
	witness: Expr,
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>,
	met: "first" | "where"
): OperandSelect => {
	const first = "load_i"
	const index = col(first, "i")
	const number = (i: number): Expr => lit.int(i, types.integer)
	const named = (pick: (r: Refuser) => string): Expr => ({
		kind: "simpleCase",
		operand: index,
		whens: mapNonEmpty(refusers, (r, i) => ({ when: number(i + 1), result: text(pick(r)) })),
		else: text("")
	})
	const numbered = namedQuery(
		{
			...simpleSelect(
				[
					target(document),
					target(witness),
					target({
						kind: "case",
						whens: mapNonEmpty(refusers, (r, i) => ({ when: r.when(), result: number(i + 1) })),
						else: number(0)
					})
				],
				from,
				where
			),
			fence: "barrier"
		},
		["document", "witness", "i"]
	)
	return simpleSelect(
		[
			targetAs(col(first, "document"), "document"),
			targetAs(named((r) => r.state), "state"),
			targetAs(named((r) => r.owner), "owner"),
			targetAs(named((r) => r.constraint), "constraint"),
			targetAs(col(first, "witness"), "witness")
		],
		[derived(numbered, first, false)],
		met === "first" ? [gt(index, number(0))] : []
	)
}

/**
 * A check over one stage's rows: each refused row of the least document that has one (`leastDocument`), a row refused
 * where it meets one of `refusers` (`first`) or where `met` holds, named by the first refuser it meets, the row as its
 * witness, its stage columns as JSON:
 *
 *   SELECT s.load_document AS document, <owner> AS owner, <constraint> AS constraint, to_jsonb((<row>))::text AS witness
 *     FROM <stage> AS s WHERE <met>
 *
 * The stage read once whole, as its normal form reads it: O(rows staged), with no index.
 */
const stageCheck = (
	stage: LoadStage,
	refusers: NonEmptyReadonlyArray<Refuser>,
	met: Expr | "first",
	joins: ReadonlyArray<JoinStep>
): OperandSelect => {
	/** The row as the stage holds it, each column at its pg_catalog base: no cast a refused value would raise at. */
	const row = mapNonEmpty(stage.columns, (c) => col(stageAlias, c.name))
	return leastDocument(
		"native",
		refusedRows(
			refusers,
			col(stageAlias, documentColumn),
			cast(rowJson(row), types.text),
			[
				isNonEmpty(joins)
					? {
							kind: "joins",
							first: { kind: "table", table: stage.table, alias: stageAlias },
							steps: joins
						}
					: { kind: "table", table: stage.table, alias: stageAlias }
			],
			met === "first" ? [] : [met],
			met === "first" ? "first" : "where"
		)
	)
}

/** The installed table of each relation and the types of the installation, as the checks over stages read them. */
interface Installed {
	readonly tables: ReadonlyMap<NameKey, CreateTable>
	/** A table's columns, created with it or added after (a law's column, a generated predecessor among them). */
	readonly columns: (table: ObjectName) => ReadonlyArray<ColumnDef>
	/** The declared type of a table's column, created with it or added after (a law's column); none of no column. */
	readonly columnType: (table: ObjectName, column: string) => TypeRef | undefined
	readonly constraints: (table: ObjectName) => ReadonlyArray<TableConstraint>
	readonly domains: ReadonlyMap<NameKey, CreateDomain>
	readonly rows: ReadonlyMap<NameKey, CreateRowType>
}

/** The installation's tables, their constraints, created with them or added after, and its domains and row types. */
const installedOf = (b: LoadSource): Installed => {
	const statements = b.graph.statements()
	const tables = new Map(
		statements.flatMap((s) => (s.kind === "createTable" ? [[nameKey(s.table), s] as const] : []))
	)
	const added = Map.groupBy(
		statements.flatMap((s) =>
			s.kind === "alterTable"
				? s.actions.flatMap((a) =>
						a.kind === "addConstraint"
							? [{ table: nameKey(s.table), constraint: a.constraint }]
							: []
					)
				: []
		),
		(a) => a.table
	)
	const domains = new Map(
		statements.flatMap((s) => (s.kind === "createDomain" ? [[nameKey(s.name), s] as const] : []))
	)
	const rows = new Map(
		statements.flatMap((s) => (s.kind === "createRowType" ? [[nameKey(s.name), s] as const] : []))
	)
	const addedColumns = Map.groupBy(
		statements.flatMap((s) =>
			s.kind === "alterTable"
				? s.actions.flatMap((a) =>
						a.kind === "addColumn" ? [{ table: nameKey(s.table), column: a.column }] : []
					)
				: []
		),
		(a) => a.table
	)
	const columns = (table: ObjectName): ReadonlyArray<ColumnDef> => [
		...(tables.get(nameKey(table))?.columns ?? []),
		...(addedColumns.get(nameKey(table)) ?? []).map((a) => a.column)
	]
	return {
		tables,
		columns,
		columnType: (table, column) => columns(table).find((c) => c.name === column)?.type,
		constraints: (table) => [
			...(tables.get(nameKey(table))?.secondary ?? []),
			...(added.get(nameKey(table)) ?? []).map((a) => a.constraint)
		],
		domains,
		rows
	}
}

/**
 * Where `value`, of the type `type`, is no value of it, each refuser in the order the type's input checks them: a
 * domain's base first, then each of its own CHECKs (sql/build.ts domainPredicate, the predicate the installation
 * states), VALUE its value, which a present value meets where the predicate is not true; a row type's attributes, each
 * over its value in `attributes`, the values of its attributes in order; none of a builtin, every value of whose carrier
 * is one of it. The cast a call's COPY admits a row by (sql/print.ts stageWhere) raises exactly where one of them holds,
 * naming its domain and constraint.
 */
const typeRefusers = (
	installed: Installed,
	value: Expr,
	type: TypeRef,
	attributes: ReadonlyArray<Expr> | undefined
): ReadonlyArray<Refuser> => {
	if (type.kind === "builtin") {
		return []
	}
	if (type.array) {
		return defect(`a load's check of a staged value of the array type ${type.name}`)
	}
	const named = nameKey({ schema: type.schema, name: type.name })
	const domain = installed.domains.get(named)
	if (domain !== undefined) {
		return [
			...typeRefusers(installed, value, domain.base, attributes),
			...domain.constraints.map((c): Refuser => ({
				state: sqlstates.checkViolation,
				when: () =>
					and([
						{ kind: "isNotNull", expr: value },
						not({
							kind: "isTrue",
							expr: new Transform({
								...identityHooks,
								expr: (e) => (e.kind === "domainValue" ? value : e)
							}).expr(domainPredicate(c))
						})
					]),
				owner: type.name,
				constraint: c.name
			}))
		]
	}
	const row = installed.rows.get(named)
	if (row === undefined) {
		return defect(`the type ${type.name} a load stages, a domain or a row type of the installation`)
	}
	if (attributes === undefined || attributes.length !== row.attributes.length) {
		return defect(`the attributes of the row type ${type.name}, each a staged value`)
	}
	return row.attributes.flatMap((a, i) =>
		typeRefusers(installed, defined(attributes[i], "an attribute's value"), a.type, undefined)
	)
}

/**
 * The checks a stage's COPY admits a call's rows by (sql/ast.ts StageCheck), as a load's check before its inserts: the
 * least document one of whose rows holds a value its domain or row type refuses (`typeRefusers`), which the per-call
 * path refuses at its COPY, and which a load's stage, made without them, admits, so its document is refused alone. A
 * refinement's domain over a row type is tried after the row's attributes, its value the row of them. None where the
 * stage checks none.
 */
const stageTypeChecks = (installed: Installed, stage: LoadStage): ReadonlyArray<StageGuard> => {
	const column = (i: number): Expr =>
		col(stageAlias, defined(stage.columns[i], `the stage column ${i} a check reads`).name)
	const refusers = stage.checks.flatMap((check): ReadonlyArray<Refuser> => {
		switch (check.kind) {
			case "domain":
				return typeRefusers(installed, column(check.column), check.domain, undefined)
			case "row": {
				const attributes = check.columns.map(column)
				const domain =
					check.type.kind === "named"
						? installed.domains.get(nameKey({ schema: check.type.schema, name: check.type.name }))
						: undefined
				return domain === undefined
					? typeRefusers(installed, lit.bool(true), check.type, attributes)
					: typeRefusers(
							installed,
							composite(mapNonEmpty(check.columns, column), domain.base),
							check.type,
							attributes
						)
			}
		}
	})
	return isNonEmpty(refusers)
		? [{ answers: "native", query: stageCheck(stage, refusers, "first", []) }]
		: []
}

/**
 * `e` with every cast or row construction at a domain of the installation made at that domain's base instead: a value
 * a guard reads of a staged row, which must never raise where its document's value is refused, so a guard reads the
 * values a stage holds as their bases hold them (the same images: a domain is its base, refined), and a refused value
 * is the type guards' to answer (`stageTypeChecks`), never a cast's error.
 */
const atBase = (installed: Installed, e: Expr): Expr =>
	new Transform({
		...identityHooks,
		expr: (x) =>
			x.kind === "cast" || x.kind === "composite" ? { ...x, type: baseType(installed, x.type) } : x
	}).expr(e)

/** `type`'s base: a domain's, down its chain to a type of no domain, any other type itself. */
const baseType = (installed: Installed, type: TypeRef): TypeRef => {
	if (type.kind !== "named") {
		return type
	}
	const domain = installed.domains.get(nameKey({ schema: type.schema, name: type.name }))
	return domain === undefined ? type : baseType(installed, domain.base)
}

/**
 * The relations a stage's rows are rows of, each a relation the load inserts into: the relation its input names (a
 * member slot's, a stratum's filled rows', a family member's own fields on one stage and its drawn columns on
 * another), and each relation an insert's row lineage reads the stage for (a query entry's written relation, a relation
 * a parameter's rows feed).
 */
const stagedRelations = (
	stage: LoadStage,
	inserts: ReadonlyArray<LoadInsert>
): ReadonlyArray<string> => {
	const named = stage.of.kind === "parameter" ? undefined : stage.of.relation
	return [
		...new Set(
			inserts.flatMap((i) => (i.relation === named || readsStage(i, stage) ? [i.relation] : []))
		)
	]
}

/** Whether `insert`'s row lineage reads `stage` (load/types.ts RowLineage `stage`, the stage's table). */
const readsStage = (insert: LoadInsert, stage: LoadStage): boolean =>
	nameKey(insert.lineage.stage) === nameKey(stage.table)

/**
 * The installed column of `relation` a stage's column holds (load/types.ts StageField): a field's, by the relation's
 * name for it, none where it names no field of the relation (a query entry's stage holds the fields of every
 * relation it matches); a law column's, a counted family's drawn index among them, by its own installed name, which a
 * law adds to the table after its CREATE.
 */
const stagedColumnOf = (b: LoadSource, relation: string, of: StageField): string | undefined => {
	switch (of.kind) {
		case "field": {
			const info = b.model.theory.relations[relation]
			return info !== undefined &&
				info.kind !== "closed" &&
				info.heading.some((f) => f.name === of.field)
				? b.names.column(relation, of.field)
				: undefined
		}
		case "lawColumn":
			return of.column
	}
}

/**
 * Each value of `relation`'s columns a stage's row states (`stagedValue`), by its column's installed name: a staged
 * column's, and a stored generated column's generation over them, generated over generated in turn, as its insert
 * computes it, or an insert's row lineage traces it to the stage's row; none of a column the stage neither holds,
 * traces nor generates (a filled stratum's stage holds its family's
 * columns, its member's own fields another stage's). `over` is an expression over the table's own columns read over the
 * stage, none where it reads such a column.
 */
interface Staged {
	readonly value: (column: string) => Expr | undefined
	readonly over: (e: Expr) => Expr | undefined
	/** A column's value, a partial generation's guarded by its guard (`Guarded`); none where `value` is none and no
	 * guard makes it one. */
	readonly guarded: (column: string) => Guarded | undefined
}

const stagedColumns = (
	b: LoadSource,
	installed: Installed,
	relation: string,
	stage: LoadStage,
	inserts: ReadonlyArray<LoadInsert>
): Staged => {
	const table = defined(
		installed.tables.get(nameKey(b.names.relation(relation))),
		`the table of ${relation}, a relation a load inserts into`
	)
	/** Each column the stage holds of the relation: a field or law column it states (StageField), and each column an
	 * insert of the relation traces to the stage's row (load/types.ts RowLineage), a parameter's rows' among them. */
	const staged = new Map<string, Expr>([
		...stage.fields.flatMap((f) => {
			const column = stagedColumnOf(b, relation, f.of)
			return column === undefined ? [] : [[column, atBase(installed, stagedValue(f.read))] as const]
		}),
		...inserts.flatMap((i) =>
			i.relation === relation && readsStage(i, stage)
				? [...i.lineage.key, ...i.lineage.columns].map(
						(c) => [c.column, atBase(installed, c.value)] as const
					)
				: []
		)
	])
	return generatedOver(installed.columns(table.table), (column) => staged.get(column))
}

/**
 * A column's value over a row: `expr` where every one of `when` holds, NULL elsewhere (a partial generation's, `CASE
 * WHEN <when> THEN <expr> END`, generated over generated in turn); `when` empty of a value that is never NULL.
 */
interface Guarded {
	readonly when: ReadonlyArray<Expr>
	readonly expr: Expr
}

/**
 * The values of a table's columns `columns` over the values `held` gives: a held column's, and a generated column's
 * generation over them, generated over generated in turn, as PostgreSQL computes it at the row's insert, a partial
 * one's guarded by its generation's guard (`Guarded`); none of a column neither held nor generated over held ones. The
 * one reading of a generated column a load makes of a row it has not inserted: a stage's (`stagedColumns`, its values
 * never NULL, so a guarded one is none of them) or an insert's admitted row (`loadAdmits`), whose insert writes no
 * generated column, so a check reading one reads its generation.
 */
const generatedOver = (
	columns: ReadonlyArray<ColumnDef>,
	held: (column: string) => Expr | undefined
): Staged => {
	const guarded = (column: string): Guarded | undefined => {
		const own = held(column)
		if (own !== undefined) {
			return { when: [], expr: own }
		}
		const def = columns.find((c) => c.name === column)
		const generation = def?.generated
		/** A generation's value as its column stores it: cast to the column's type, as the insert's assignment does. */
		const stored = (e: Expr): Expr => cast(e, defined(def, "a generated column's definition").type)
		switch (generation?.kind) {
			case undefined:
			case "plain":
				return undefined
			case "stored": {
				const expr = read(generation.expr)
				return expr === undefined ? undefined : { when: expr.when, expr: stored(expr.expr) }
			}
			case "partial": {
				const when = read(generation.when)
				const expr = read(generation.expr)
				return when === undefined || expr === undefined
					? undefined
					: { when: [...when.when, when.expr, ...expr.when], expr: stored(expr.expr) }
			}
		}
	}
	/** `e`, an expression over the table's own columns, over their values, guarded by each guarded one's guard. */
	const read = (e: Expr): Guarded | undefined => {
		const unheld: Array<string> = []
		const when: Array<Expr> = []
		const expr = new Transform({
			...identityHooks,
			expr: (x) => {
				if (x.kind !== "column" || x.table !== undefined) {
					return x
				}
				const v = guarded(x.column)
				if (v === undefined) {
					unheld.push(x.column)
					return x
				}
				for (const w of v.when) {
					when.push(w)
				}
				return v.expr
			}
		}).expr(e)
		return unheld.length === 0 ? { when, expr } : undefined
	}
	/** A value never NULL: none of a guarded one. */
	const total = (v: Guarded | undefined): Expr | undefined =>
		v?.when.length === 0 ? v.expr : undefined
	return {
		guarded,
		value: (column) => total(guarded(column)),
		over: (e) => total(read(e))
	}
}

/**
 * The CHECKs of the table of a stage's relation (sql/ast.ts TableConstraint `check`), as a load's check before its
 * inserts: the least document one of whose rows makes one false, its predicate the one the installation states, over
 * the staged row's values (`stagedColumns`). A CHECK holds of a row where it is true or unknown, so a row breaks it
 * where its negation is true. None where the stage's rows are no relation's or its table states no CHECK.
 */
const stageTableChecks = (
	b: LoadSource,
	installed: Installed,
	inserts: ReadonlyArray<LoadInsert>,
	stage: LoadStage,
	relation: string
): { readonly guards: ReadonlyArray<StageGuard>; readonly covered: ReadonlyArray<string> } => {
	const table = b.names.relation(relation)
	const staged = stagedColumns(b, installed, relation, stage, inserts)
	const refusers = installed.constraints(table).flatMap((c): ReadonlyArray<Refuser> => {
		if (c.kind !== "check" || staged.over(c.predicate) === undefined) {
			return []
		}
		const predicate = c.predicate
		return [
			{
				when: () => ({
					kind: "isTrue",
					expr: not(defined(staged.over(predicate), `the CHECK ${c.name} over the stage`))
				}),
				state: sqlstates.checkViolation,
				owner: table.name,
				constraint: c.name
			}
		]
	})
	return {
		guards: isNonEmpty(refusers)
			? [{ answers: "native", query: stageCheck(stage, refusers, "first", []) }]
			: [],
		covered: refusers.map((r) => r.constraint)
	}
}

/**
 * That every CHECK of every relation the load inserts into is read over one of its stages (`stageTableChecks`): a CHECK
 * no stage of its relation holds every column of would meet a row only at its insert, aborting the apply, an internal
 * compiler error here instead, naming it, so no guard is missing silently.
 */
const checksCovered = (
	b: LoadSource,
	installed: Installed,
	relations: ReadonlySet<string>,
	covered: ReadonlySet<string>
): void => {
	for (const relation of relations) {
		const table = b.names.relation(relation)
		for (const c of installed.constraints(table)) {
			if (c.kind !== "check" || covered.has(`${table.name}\u0000${c.name}`)) {
				continue
			}
			const reads = new Set<string>()
			new Transform({
				...identityHooks,
				expr: (x) => {
					if (x.kind === "column" && x.table === undefined) {
						reads.add(x.column)
					}
					return x
				}
			}).expr(c.predicate)
			defect(
				`the CHECK ${c.name} of ${relation}, read over a stage of the load that holds every column it reads (${[...reads].join(", ")})`
			)
		}
	}
}

/** Where the row `row` of a table meets the values `value` gives at a key's columns: equal, a range's overlapping. */
const keyMeets = (
	row: string,
	columns: NonEmptyReadonlyArray<{ readonly column: string; readonly overlaps: boolean }>,
	value: (column: string) => Expr
): Expr =>
	and(
		mapNonEmpty(columns, (k) =>
			k.overlaps
				? binary("&&", col(row, k.column), value(k.column))
				: eq(col(row, k.column), value(k.column))
		)
	)

/**
 * That every row a stage states of its relation stands in it as stated, after the inserts: the least document one of
 * whose rows its relation holds no row equal to at its primary key, one probe of the key's index, the row compared by
 * the binary image of each column the stage states, as the immutability guard compares a row:
 *
 *   SELECT s.load_document, … FROM <stage> AS s WHERE NOT EXISTS (SELECT FROM <R> AS r WHERE r.<k> = <s's k> AND …
 *     AND NOT record_image_ne(ROW(r.<c>, …), ROW(<s's c>, …)))
 *
 * Each insert is INSERT … SELECT <the stage's normal form> ORDER BY load_document, o ON CONFLICT DO NOTHING (lane
 * BULK-A): rows insert in witness order and a row any key of the table already holds is not inserted. So a staged row
 * stands exactly where the per-call path in witness order keeps its document:
 *
 * - an exact repeat of a stored row, or of an earlier document's: not inserted, it stands, and is no news;
 * - key-equal to a stored row, its payload other: not inserted, it does not stand, the 23505 the per-call insert meets;
 * - key-equal to an earlier document's row, or another of its own document's (settledFacts sameKey): the earlier
 *   inserted, itself not, so it does not stand;
 * - meeting a stored or earlier row at a candidate key, or overlapping one at a range key (WITHOUT OVERLAPS): DO
 *   NOTHING covers every unique and exclusion constraint, so it is not inserted and does not stand;
 * - a later row of an input key its normal form drops (DISTINCT ON its key, ORDER BY load_document, o): equal, it
 *   stands; other, it does not stand.
 *
 * A row that does not stand is refused by the first key of its table it meets another row at, its primary key's
 * first, each one probe of that key's index, as the per-call insert's 23505 or 23P01 names it; else by the first
 * foreign key whose target its table lacks, which the insert reads past (lane BULK-A), the 23503; else by the seal
 * of a sealed unit another transaction founded at its key, which the insert reads past too, its seal guard's 23503;
 * else by its primary key. A refused document's rows are removed from every stage and the apply runs again (load/types.ts,
 * step 7), so a row that lost to it is inserted then. None where the stage's rows are no relation's.
 */
const standsChecks = (
	b: LoadSource,
	installed: Installed,
	inserts: ReadonlyArray<LoadInsert>,
	twins: ReadonlyMap<string, Twin>,
	stage: LoadStage,
	relation: string
): ReadonlyArray<SetCheck> => {
	const table = b.names.relation(relation)
	const create = defined(
		installed.tables.get(nameKey(table)),
		`the table of ${relation}, a relation a load inserts into`
	)
	const staged = stagedColumns(b, installed, relation, stage, inserts)
	/** A column the stage holds or generates; one it does not, of a key the row is found at, an internal error. */
	const value = (column: string): Expr =>
		defined(
			staged.value(column),
			`the column ${column} of ${relation}, which a stage of its rows holds`
		)
	/** Whether the stage holds or generates every column of `columns`. */
	const holds = (columns: ReadonlyArray<string>): boolean =>
		columns.every((c) => staged.value(c) !== undefined)
	const row = "load_r"
	const primary = mapNonEmpty(create.primaryKey.columns, (k) => k.column)
	/** That `at`, a row of the table, is the staged row: its primary key's values, its staged columns' images. */
	const [held0, ...heldRest] = stage.fields.flatMap((f) => {
		const column = stagedColumnOf(b, relation, f.of)
		return column === undefined ? [] : [column]
	})
	if (held0 === undefined) {
		return defect(`a column of ${relation} its stage ${stage.input} holds`)
	}
	const held: NonEmptyReadonlyArray<string> = [held0, ...heldRest]
	/** A column's value as its base type holds it: a domain's base, which its image is, so a stored value and a staged
	 * one, of the domain or of its pg_catalog base, compare as one type (record_image_ne refuses two). */
	const asBase = (column: string, e: Expr): Expr =>
		cast(
			e,
			baseType(
				installed,
				defined(installed.columnType(table, column), `the type of ${relation}'s column ${column}`)
			)
		)
	/**
	 * The primary key's columns the stage holds, and the instants it does not: an instant the database stamps (its field
	 * written `instant`) is the apply's own, one value an apply, which no stage states; a key column neither held nor an
	 * instant is an internal error. A key holding an instant is fresh in every apply, so a staged row of it stands only
	 * as a row this apply inserted, its twin's: no stored row of an earlier apply repeats it.
	 */
	const info = defined(b.model.theory.relations[relation], `the relation ${relation}`)
	const heldKey = primary.filter((c) => staged.value(c) !== undefined)
	const stamped = primary.filter((c) => staged.value(c) === undefined)
	for (const c of stamped) {
		if (!info.heading.some((f) => f.column === c && f.writing.kind === "instant")) {
			defect(
				`the key column ${c} of ${relation}, which a stage of its rows holds or the database stamps`
			)
		}
	}
	/** One apply stamps every row it writes with one instant, where calls each stamp their own, so two documents of an
	 * apply writing equal other key columns would meet at one key. They never do where those columns cover the key of a
	 * unit the cut separates (a unit no two documents of an apply write one key of): stated here, an internal error
	 * where they do not. */
	const separated = [...b.checked.owned.units.values()].some(
		(unit) =>
			!unit.sealed &&
			unit.members.some(
				(m) => m.relation === relation && unitKeyColumns(b, m).every((c) => heldKey.includes(c))
			)
	)
	if (isNonEmpty(stamped) && !separated) {
		defect(
			`the stamped key of ${relation}, whose other columns cover the key of no unit the cut separates, so two documents of one apply could meet at one instant`
		)
	}
	const twin = twins.get(relation)
	/**
	 * Where the key holds a stamped instant, the row the apply inserted as the staged one (`landed`): its twin's key
	 * joined to the table, held at the staged row's held key and images, one hash join of the apply's rows, never a
	 * correlated read of the twin. A stored row is the staged one where it is that row (`isStaged`).
	 */
	const landed = "load_landed"
	const landedColumns = [...new Set([...primary, ...held])]
	const landedJoin: ReadonlyArray<JoinStep> =
		stamped.length === 0
			? []
			: [
					{
						kind: "left",
						source: {
							kind: "derived",
							alias: landed,
							lateral: false,
							query: simpleSelect(
								landedColumns.map((c) => targetAs(col("load_r", c), c)),
								[
									{
										kind: "joins",
										first: {
											kind: "table",
											table: defined(
												twin,
												`the twin of ${relation}, a relation a load inserts into`
											).table,
											alias: "load_i"
										},
										steps: [
											{
												kind: "on",
												source: { kind: "table", table, alias: "load_r" },
												on: and(mapNonEmpty(primary, (c) => eq(col("load_r", c), col("load_i", c))))
											}
										]
									}
								],
								[]
							)
						},
						on: and([
							not(
								imageDiffers(
									mapNonEmpty(
										held,
										(column) =>
											[asBase(column, col(landed, column)), asBase(column, value(column))] as const
									)
								)
							),
							...heldKey.map((c) => eq(col(landed, c), value(c)))
						])
					}
				]
	const isStaged = (at: string): Expr =>
		and([
			not(
				imageDiffers(
					mapNonEmpty(
						held,
						(column) => [asBase(column, col(at, column)), asBase(column, value(column))] as const
					)
				)
			),
			...heldKey.map((c) => eq(col(at, c), value(c))),
			...stamped.map((c) => eq(col(at, c), col(landed, c)))
		])
	/** Where the table holds a row other than the staged one meeting it at the key `columns`. */
	const meetsOther = (
		columns: NonEmptyReadonlyArray<{ readonly column: string; readonly overlaps: boolean }>
	): Expr =>
		exists(writtenSublink, () =>
			simpleSelect(
				[],
				[{ kind: "table", table, alias: "load_o" }],
				[keyMeets("load_o", columns, value), not(isStaged("load_o"))]
			)
		)
	/** A key's columns as `keyMeets` reads them, and the state its violation raises: a key of a range WITHOUT OVERLAPS
	 * is an exclusion constraint's, 23P01, any other a unique's, 23505. */
	const keyed = (
		name: string,
		columns: NonEmptyReadonlyArray<{ readonly column: string; readonly overlaps: boolean }>
	) => ({
		name,
		columns,
		state: columns.some((k) => k.overlaps)
			? sqlstates.exclusionViolation
			: sqlstates.uniqueViolation
	})
	const keys = [
		keyed(
			create.primaryKey.name,
			mapNonEmpty(create.primaryKey.columns, (k) => ({
				column: k.column,
				overlaps: k.withoutOverlaps
			}))
		),
		...installed.constraints(table).flatMap((c) =>
			c.kind === "unique"
				? [
						keyed(
							c.name,
							mapNonEmpty(c.columns, (k) => ({ column: k.column, overlaps: k.withoutOverlaps }))
						)
					]
				: c.kind === "exclude"
					? [
							keyed(
								c.name,
								mapNonEmpty(c.elements, (e) => ({ column: e.column, overlaps: true }))
							)
						]
					: []
		)
	] as const
	const refuserOf = (k: (typeof keys)[number]): ReadonlyArray<Refuser> =>
		holds(k.columns.map((c) => c.column)) ? [refuserOne(k)] : []
	const refuserOne = (k: (typeof keys)[number]): Refuser => ({
		when: () => meetsOther(k.columns),
		state: k.state,
		owner: table.name,
		constraint: k.name
	})
	/**
	 * A row an admission of the insert reads past (`admissionsOf`): its object's refusal, read after the writes, where
	 * every row the apply inserted stands in its table (`writtenAlready`).
	 */
	const admissions = admissionsOf(b, installed, twins, relation, writtenAlready)
	/** Each sealed unit's keys another transaction founded among the stage's (`admissionsOf` `unfounded`), joined. */
	const founded = admissions.flatMap((a, i) =>
		a.kind === "unfounded" && holds(a.key) ? [{ ...a, alias: `load_f${String(i)}` }] : []
	)
	const foundedJoins = founded.map((a): JoinStep => ({
		kind: "left",
		source: {
			kind: "derived",
			alias: a.alias,
			lateral: false,
			query: a.founded(
				select(
					distinctCore(
						mapNonEmpty(a.key, (k, i) => targetAs(value(k), unitKeyColumn(i))),
						[{ kind: "table", table: stage.table, alias: stageAlias }],
						[]
					)
				)
			)
		},
		on: and(mapNonEmpty(a.key, (k, i) => eq(col(a.alias, unitKeyColumn(i)), value(k))))
	}))
	const admitted = [
		...admissions.flatMap((a): ReadonlyArray<Refuser> => {
			if (a.kind !== "holds") {
				return []
			}
			const unheld: Array<string> = []
			a.admits((c) => {
				const v = staged.guarded(c)
				if (v === undefined) {
					unheld.push(c)
					return { when: [], expr: lit.bool(true) }
				}
				return v
			})
			return unheld.length === 0
				? [
						{
							when: () =>
								not(
									a.admits((c) =>
										defined(
											staged.guarded(c),
											`the column ${c} of ${relation}, which a stage of its rows holds`
										)
									)
								),
							state: sqlstates.foreignKeyViolation,
							owner: table.name,
							constraint: a.constraint
						}
					]
				: []
		}),
		...founded.map((a): Refuser => ({
			when: () => ({ kind: "isNotNull", expr: col(a.alias, unitKeyColumn(0)) }),
			state: sqlstates.foreignKeyViolation,
			owner: table.name,
			constraint: a.constraint
		}))
	]
	const refusers: NonEmptyReadonlyArray<Refuser> = appendNonEmpty(
		[...keys.flatMap(refuserOf), ...admitted],
		{
			when: () => lit.bool(true),
			state: sqlstates.uniqueViolation,
			owner: table.name,
			constraint: create.primaryKey.name
		}
	)
	return [
		{
			answers: "native",
			query: stageCheck(
				stage,
				refusers,
				notExists(writtenSublink, () =>
					simpleSelect([], [{ kind: "table", table, alias: row }], [isStaged(row)])
				),
				[...landedJoin, ...foundedJoins]
			)
		}
	]
}

/**
 * The foreign keys of an inserted relation's table (sql/ast.ts TableConstraint `foreignKey`), each as a load's check
 * after its inserts, in the witness order: the least document a row credited to which (`LoadInsert` added) references
 * no row of its target visible at it (`visibleAt`'s rule: a target row an inserted relation's twin credits to a later
 * document is not), one probe of the target's referenced key's index per row:
 *
 *   SELECT c.load_document, … FROM <twin> AS c JOIN <R> AS r ON r.<k> = c.<k> AND …
 *     WHERE r.<f> IS NOT NULL AND … AND NOT EXISTS (SELECT FROM <U> AS u WHERE u.<g> = r.<f> AND …
 *       AND NOT EXISTS (SELECT FROM <U's twin> AS v WHERE v.<U's k> = u.<U's k> AND … AND v.load_document > c.load_document))
 *
 * A row null in a referencing column references nothing (MATCH SIMPLE). Each foreign key is checked here whatever its
 * deferral: a deferred one holds at COMMIT only of the documents the apply keeps, and an immediate one meets no row its
 * target lacks, the insert reading only rows whose target stands (lane BULK-A), so this check alone refuses the
 * document, as the per-call path's 23503 does, naming the key and its table.
 */
const foreignKeyChecks = (
	installed: Installed,
	inserted: ReadonlyMap<string, InsertedRelation>,
	w: InsertedRelation
): ReadonlyArray<SetCheck> => {
	const byTable = new Map([...inserted.values()].map((x) => [nameKey(x.table), x] as const))
	const credited = "load_c"
	const row = "load_r"
	const referenced = "load_u"
	const later = "load_l"
	const document = col(credited, documentColumn)
	return installed.constraints(w.table).flatMap((c): ReadonlyArray<SetCheck> => {
		if (c.kind !== "foreignKey") {
			return []
		}
		if (c.columns.some((k) => k.period)) {
			return defect(`the PERIOD foreign key ${c.name} of ${w.table.name}, checked by a load`)
		}
		const pairs = c.columns.map((k, i) => ({
			from: k.column,
			to: defined(c.referencedColumns[i], "a referenced column").column
		}))
		const targetTwin = byTable.get(nameKey(c.references))
		const visible = "load_v"
		const given = "load_g"
		const among = "load_a"
		const amongRow = "load_ar"
		const visibleFrom = "d"
		const [p0, ...ps] = pairs
		if (p0 === undefined) {
			return defect(`the columns of the foreign key ${c.name} of ${w.table.name}`)
		}
		const keyed = [p0, ...ps] as const
		/** The referencing row's twin joined to its table: the rows the apply inserted, credited each to a document. */
		const creditedRows = (twinAlias: string, rowAlias: string): FromItem => ({
			kind: "joins",
			first: { kind: "table", table: w.twin, alias: twinAlias },
			steps: [
				{
					kind: "on",
					source: { kind: "table", table: w.table, alias: rowAlias },
					on: and(mapNonEmpty(w.key, (k) => eq(col(rowAlias, k), col(twinAlias, k))))
				}
			]
		})
		/**
		 * The target rows the inserted rows name, each with the document it is visible from: one stored before the apply
		 * from every document (-1), one the apply inserted from the document its twin credits it to, never past it
		 * (`visibleAt`'s rule): the distinct referenced values, the target joined at them, its twin left-joined whole.
		 */
		/** A referencing column's place among the key's, and a referenced one's: names two pairs of one column never share. */
		const referencing = (i: number): string => `f${String(i + 1)}`
		const named = (i: number): string => `t${String(i + 1)}`
		const candidates: FromSource = {
			kind: "derived",
			alias: given,
			lateral: false,
			query: select(
				distinctCore(
					mapNonEmpty(keyed, (p, i) => targetAs(col(amongRow, p.from), referencing(i))),
					[creditedRows(among, amongRow)],
					keyed.map((p): Expr => ({ kind: "isNotNull", expr: col(amongRow, p.from) }))
				)
			)
		}
		/** The target's rows at the referenced values, read under `at`, each as `outputs`. */
		const atReferenced = (at: string, outputs: NonEmptyReadonlyArray<Target>): SelectCore =>
			distinctCore(
				outputs,
				[
					{
						kind: "joins",
						first: structuredClone(candidates),
						steps: [
							{
								kind: "on",
								source: { kind: "table", table: c.references, alias: at },
								on: and(mapNonEmpty(keyed, (p, i) => eq(col(at, p.to), col(given, referencing(i)))))
							}
						]
					}
				],
				[]
			)
		const toColumns = mapNonEmpty(keyed, (p) => p.to)
		/**
		 * The target rows the inserted rows name, each with the document it is visible from (`visibleAt`'s rule): one
		 * stored before the apply from every document (-1), one the apply inserted from the document its twin credits it
		 * to. Each set read whole: the target at the referenced values less the apply's rows (EXCEPT), and the apply's
		 * rows, its twin joined to the target first.
		 */
		const targets: OperandSelect = (() => {
			if (targetTwin === undefined) {
				return operandSelect(
					atReferenced(
						referenced,
						appendNonEmpty(
							mapNonEmpty(toColumns, (t, i) => targetAs(col(referenced, t), named(i))),
							targetAs(lit.int(-1, types.integer), visibleFrom)
						)
					)
				)
			}
			const both = [...new Set([...targetTwin.key, ...toColumns])]
			const [b0, ...bs] = both
			if (b0 === undefined) {
				return defect(`the key of ${c.references.name}`)
			}
			const bothColumns = [b0, ...bs] as const
			const ourRows = (at: string, outputs: NonEmptyReadonlyArray<Target>): SelectCore =>
				distinctCore(
					outputs,
					[
						{
							kind: "joins",
							first: { kind: "table", table: targetTwin.twin, alias: later },
							steps: [
								{
									kind: "on",
									source: { kind: "table", table: c.references, alias: at },
									on: and(mapNonEmpty(targetTwin.key, (k) => eq(col(at, k), col(later, k))))
								}
							]
						}
					],
					[]
				)
			const storedBefore = "load_b"
			return operandSelect(
				setOp("UNION", [
					distinctCore(
						appendNonEmpty(
							mapNonEmpty(toColumns, (t, i) => targetAs(col(storedBefore, t), named(i))),
							targetAs(lit.int(-1, types.integer), visibleFrom)
						),
						[
							{
								kind: "derived",
								alias: storedBefore,
								lateral: false,
								query: operandSelect(
									setOp("EXCEPT", [
										atReferenced(
											referenced,
											mapNonEmpty(bothColumns, (k) => targetAs(col(referenced, k), k))
										),
										ourRows(
											"load_q",
											mapNonEmpty(bothColumns, (k) => targetAs(col("load_q", k), k))
										)
									])
								)
							}
						],
						[]
					),
					ourRows(
						"load_p",
						appendNonEmpty(
							mapNonEmpty(toColumns, (t, i) => targetAs(col("load_p", t), named(i))),
							targetAs(col(later, documentColumn), visibleFrom)
						)
					)
				])
			)
		})()
		return [
			{
				answers: "native",
				query: leastDocument(
					"native",
					simpleSelect(
						[
							targetAs(document, "document"),
							targetAs(text(sqlstates.foreignKeyViolation), "state"),
							targetAs(text(w.table.name), "owner"),
							targetAs(text(c.name), "constraint"),
							targetAs(
								cast(rowJson(mapNonEmpty(c.columns, (k) => col(row, k.column))), types.text),
								"witness"
							)
						],
						[
							withStep(creditedRows(credited, row), {
								kind: "left",
								source: { kind: "derived", alias: visible, lateral: false, query: targets },
								on: and([
									...mapNonEmpty(keyed, (p, i) => eq(col(visible, named(i)), col(row, p.from))),
									le(col(visible, visibleFrom), document)
								])
							})
						],
						[
							...pairs.map((p): Expr => ({ kind: "isNotNull", expr: col(row, p.from) })),
							not({ kind: "isNotNull", expr: col(visible, named(0)) })
						]
					)
				)
			}
		]
	})
}

/**
 * The root of the sealed unit `unit`: its member whose primary key is the unit's key, every other member's rows
 * contained in it at the unit key (analysis/theory/theory.ts TheoryEvidence `containments`), directly or through other
 * members, a chain of containments each pairing the unit key's fields onward, so a key of the unit is founded
 * exactly where the root holds a row at it, whatever member another transaction founded it by, and a load reads the
 * root alone for it. A hop holds a member's rows by one containment of all of them, or by a partition of them: one
 * containment for each value its type gives one of its fields (a closed id's every handle, a boolean's two), each
 * selecting the rows at that value (timeback's StructureAttribute, by its scopeKind's part, section and member) into a
 * member already held. A unit with no such root, or a member no such chain holds in it, is an internal compiler error
 * naming them, and the values its arms leave out where it has some. Every containment holds of committed rows,
 * immediate or deferred, and a founding another transaction committed is what the admit asks of.
 */
const rootOf = (b: LoadSource, unit: SealedUnit): UnitMember => {
	const relationOf = (m: UnitMember) =>
		defined(b.model.relations.get(m.relation), `the laws of ${m.relation}, a member of unit ${unit.name}`).relation
	const keyed = (m: UnitMember): boolean => {
		const primary = relationOf(m).primary.fields.map((f) => f.name)
		return primary.length === m.fields.length && m.fields.every((f) => primary.includes(f))
	}
	const [first, ...others] = unit.members.filter(keyed)
	if (first === undefined) {
		return defect(
			`the sealed unit ${unit.name}, which a load inserts into, has no member keyed by its key alone`
		)
	}
	const containments = b.model.theory.evidence.containments
	/**
	 * The members whose rows cannot stand without the root's at their unit key: the root, and each member held in
	 * members already covered (`holds`), pairing each field of the member's unit key with the covered member's field of
	 * that place, so the unit key is carried at every hop of a chain to the root. A fixpoint over the unit's members.
	 */
	const coveredFrom = (root: UnitMember) => {
	const covered = new Set([root.relation])
	/** The containments of `m`'s rows, of the selection each states, into a covered member, carrying `m`'s unit key. */
	const into = (m: UnitMember) =>
		containments.filter(
			(c) =>
				c.from.relation === m.relation &&
				unit.members.some(
					(t) =>
						covered.has(t.relation) &&
						c.to.relation === t.relation &&
						m.fields.every((field, j) => {
							const at = c.to.fields.indexOf(defined(t.fields[j], "a field of a member's unit key"))
							return at >= 0 && c.from.fields[at] === field
						})
				)
		)
	/**
	 * Each field of `m` of finitely many values the containments `into` it select by alone, one arm a value: every value
	 * its type gives it (a closed id's handles, read through its domains and subset, ir/scalar.ts closedHandles; a
	 * boolean's two), and those no arm selects.
	 */
	const partitions = (m: UnitMember) =>
		relationOf(m).heading.flatMap((f) => {
			const every = f.type.carrier === "bool" ? ["true", "false"] : (closedHandles(f.type) ?? [])
			const armed = new Set(
				into(m).flatMap((c) => {
					const [only, ...more] = c.from.selection
					return only === undefined || more.length > 0 || only.column !== f.name
						? []
						: only.value.kind === "handle"
							? [only.value.handle]
							: only.value.kind === "bool"
								? [String(only.value.value)]
								: []
				})
			)
			return every.length === 0 || armed.size === 0
				? []
				: [{ field: f.name, missing: every.filter((v) => !armed.has(v)) }]
		})
	const holds = (m: UnitMember): boolean =>
		into(m).some((c) => c.from.selection.length === 0) ||
		partitions(m).some((p) => p.missing.length === 0)
	for (let grew = true; grew;) {
		grew = false
		for (const m of unit.members) {
			if (!covered.has(m.relation) && holds(m)) {
				covered.add(m.relation)
				grew = true
			}
		}
	}
	return { covered, partitions }
	}
	/**
	 * Of the members keyed by the unit key alone, the first every member chains into: a unit's arms keyed so too
	 * (ledger's RubricAllAny, a selection of its RubricVersion) hold its other members no more than the one they are
	 * arms of does.
	 */
	const root =
		[first, ...others].find((r) => coveredFrom(r).covered.size === unit.members.length) ?? first
	const { covered, partitions } = coveredFrom(root)
	const uncovered = unit.members.find((m) => !covered.has(m.relation))
	if (uncovered !== undefined) {
		const arms = partitions(uncovered).map(
			(p) => `; its containments selecting by ${p.field} hold no arm for ${p.missing.join(", ")}`
		)
		return defect(
			`the member ${uncovered.relation} of the sealed unit ${unit.name} is contained in its root ${root.relation} by no chain of containments carrying its unit key, so a load cannot read the root alone for the keys the unit's members found${arms.join("")}`
		)
	}
	return root
}

/**
 * What a load's insert of `relation` reads past (lane BULK-A, LoadRelation `admits`), each an object a per-call insert
 * meets at the row it writes and refuses the write by, which an apply must never meet: each immediate foreign key of
 * its table, a row whose target the table holds (a deferred one is held after the inserts, `foreignKeyChecks`); and
 * the seal of each sealed unit it is a member of, a row at a unit key no member of the unit holds a row at that the
 * apply did not insert (no other transaction founded it), each member read at the unit key its primary key leads with,
 * a row the apply inserted known by its twin (`twins`), a key founded earlier in the apply being the sealed check's
 * (`sealedChecks`). The founding table is never read: a key is founded exactly where a member holds a row at it, every
 * member's rows standing for good. Each is a predicate over the inserted row, `column` its value of an installed
 * column, built anew at each call. A row one of them refuses is not inserted, so it does not stand, and
 * `standsChecks` refuses its document by the object.
 */
const admissionsOf = (
	b: LoadSource,
	installed: Installed,
	twins: ReadonlyMap<string, Twin>,
	relation: string,
	statement: StatementInserts
): ReadonlyArray<Admitting> => [
	...installed.constraints(b.names.relation(relation)).flatMap((c): ReadonlyArray<Admitting> =>
		c.kind === "foreignKey" && c.deferrable !== "INITIALLY DEFERRED"
			? [
					{
						kind: "holds",
						constraint: c.name,
						admits: (column: (name: string) => Guarded) => {
							const values = mapNonEmpty(c.columns, (k) => column(k.column))
							const stands = visibleTarget(
								b,
								statement,
								c.references,
								`the reference ${c.name} of ${relation}`,
								mapNonEmpty(values, (v, i) => ({
									target: defined(c.referencedColumns[i], "a referenced column").column,
									value: v.expr
								}))
							)
							/** MATCH SIMPLE: a row one of whose referencing columns is NULL, its guard failing, holds. */
							const [g0, ...gs] = values.flatMap((v) => v.when)
							return g0 === undefined ? stands : or([not(and([g0, ...gs])), stands])
						}
					}
				]
			: []
	),
	...sealedUnitsOf(b, relation).map(({ unit, member }): Admitting => ({
		kind: "unfounded",
		constraint: sealTriggerName,
		key: unitKeyColumns(b, member),
		founded: (candidates: OperandSelect): OperandSelect => {
			const root = rootOf(b, unit)
			const given = "load_c"
			const stood = "load_s"
			const ours = "load_w"
			const twin = twins.get(root.relation)
			const key = unitKeyColumns(b, root)
			/** The root's rows at the candidate keys, each its unit key, its primary key whole. */
			const stoodAt = distinctCore(
				mapNonEmpty(key, (c, j) => targetAs(col(stood, c), unitKeyColumn(j))),
				[
					{
						kind: "joins",
						first: { kind: "derived", query: candidates, alias: given, lateral: false },
						steps: [
							{
								kind: "on",
								source: { kind: "table", table: b.names.relation(root.relation), alias: stood },
								on: and(mapNonEmpty(key, (c, j) => eq(col(stood, c), col(given, unitKeyColumn(j)))))
							}
						]
					}
				],
				[]
			)
			return twin === undefined
				? operandSelect(stoodAt)
				: operandSelect(
						setOp("EXCEPT", [
							stoodAt,
							distinctCore(
								mapNonEmpty(key, (c, j) => targetAs(col(ours, c), unitKeyColumn(j))),
								[{ kind: "table", table: twin.table, alias: ours }],
								[]
							)
						])
					)
		}
	}))
]

/**
 * What a load's insert of `relation` reads past (`admissionsOf`), and the constraint its refusal names: a predicate over
 * the row (`holds`), or a sealed unit's keys another transaction founded (`unfounded`, load/stage.ts LoadAdmission).
 */
type Admitting = { readonly constraint: string } & (
	| { readonly kind: "holds"; readonly admits: (column: (name: string) => Guarded) => Expr }
	| {
			readonly kind: "unfounded"
			readonly key: NonEmptyReadonlyArray<string>
			readonly founded: (candidates: OperandSelect) => OperandSelect
	  }
)

/**
 * The predicates a load's insert of `relation` admits its rows by (`admissionsOf`), for lane BULK-A's LoadRelation
 * `admits`: each over the inserted row, `column` its value of an installed column, `inserted` the load's inserts, whose
 * twins tell the apply's own rows. A sealed unit's key is founded by another transaction exactly where a member of the
 * unit holds a row at it that the apply did not insert: every member is closed, its rows never updated or deleted, so
 * the founding table holds a key exactly where some member ever held a row at it, and the members, read at the unit
 * key their primary keys lead with, say what the founding table would, read as relations index planning serves.
 */
export const loadAdmits =
	(
		b: LoadSource,
		inserted: ReadonlyArray<Pick<LoadInsert, "relation" | "added">>,
		relation: string
	) =>
	(column: (name: string) => Expr, statement: StatementInserts): ReadonlyArray<LoadAdmission> => {
		const installed = installedOf(b)
		const columns = installed.columns(b.names.relation(relation))
		/** The admitted row's columns: a written one's value, a generated one's generation over them. */
		const generated = generatedOver(columns, (name) =>
			isGenerated(columns, name) ? undefined : column(name)
		)
		const row = (name: string): Guarded =>
			defined(
				generated.guarded(name),
				`column ${name} of ${relation}, generated over the columns its insert writes`
			)
		return admissionsOf(b, installed, twinsOf(inserted), relation, statement).map(
			(a): LoadAdmission =>
				a.kind === "holds"
					? { kind: "holds", expr: a.admits(row) }
					: { kind: "unfounded", key: a.key, founded: a.founded }
		)
	}

/** Whether the column `name` of `columns` is a generated column, total or partial, which no insert writes. */
const isGenerated = (columns: ReadonlyArray<ColumnDef>, name: string): boolean =>
	columns.some((c) => c.name === name && c.generated.kind !== "plain")

/**
 * Whether the row a reference names (`on`, each referenced column of `table` beside the referring row's value) stands
 * where the per-call statement's immediate reference reads it, at the statement's end: in `table` as stored, a probe of
 * its key, or among the rows the same statement inserts into it (`statement`), the keys that insert's RETURNING gives as
 * a set built once (load/visible.ts keySet, inKeySet), never a read of the insert's CTE per row. The one read every
 * admit of a reference makes. The set's rows are rows the apply inserts into `table`, each counted by the packer as a
 * credit entry over the table's primary key, which its RETURNING keys cover, so the set is bounded by that measure. A
 * target inserted after the referrer in its statement, or whose RETURNING omits a referenced column, is an internal
 * compiler error naming the reference.
 */
const visibleTarget = (
	b: LoadSource,
	statement: StatementInserts,
	table: ObjectName,
	what: string,
	on: NonEmptyReadonlyArray<{ readonly target: string; readonly value: Expr }>
): Expr => {
	const stored = exists(writtenSublink, () =>
		simpleSelect(
			[],
			[{ kind: "table", table, alias: "load_t" }],
			on.map((o) => eq(col("load_t", o.target), o.value))
		)
	)
	const same = statement.get(nameKey(table))
	if (same === undefined) {
		return stored
	}
	if (same.kind === "unread") {
		return defect(
			`${what}: its target ${table.name} is inserted where its statement's admit cannot read it, after it or at another WITH`
		)
	}
	const [relation, info] = defined(
		Object.entries(b.model.theory.relations).find(
			([name, r]) => r.kind !== "closed" && nameKey(b.names.relation(name)) === nameKey(table)
		),
		`${what}: the relation of its target ${table.name}`
	)
	if (info.kind === "closed") {
		return defect(`${what}: its target ${relation}, a relation of a table`)
	}
	const inserted = "load_n"
	const set = keySet(
		relation,
		mapNonEmpty(on, (o) =>
			canonicalKey(
				relation,
				o.target,
				baseOf(
					defined(
						info.primary.fields.find((f) => f.column === o.target),
						`${what}: the referenced column ${o.target}, a column of ${relation}'s primary key`
					).type
				).carrier
			)
		),
		() =>
			simpleSelect(
				mapNonEmpty(on, (o) =>
					target(
						col(
							inserted,
							defined(
								same.returns.get(o.target),
								`${what}: the column ${o.target} its target's insert ${same.cte} returns`
							)
						)
					)
				),
				[cteRefAs(same.cte, inserted)],
				[]
			)
	)
	return or([
		stored,
		inKeySet(set, (column) =>
			defined(on.find((o) => o.target === column), `${what}: the value of ${column}`).value
		)
	])
}

/** A statement after the apply's writes, every row they inserted in its table: none its own (StatementInserts). */
const writtenAlready: StatementInserts = new Map()

/** The twin of each relation a load inserts into, by its name. */
const twinsOf = (
	inserted: ReadonlyArray<Pick<LoadInsert, "relation" | "added">>
): ReadonlyMap<string, Twin> => new Map(inserted.map((i) => [i.relation, i.added] as const))

/**
 * The predicates a refill of the stored relation `relation` admits its rows by (lane BULK-C, load/types.ts SetRefill):
 * each CHECK of its table (sql/ast.ts TableConstraint `check`) as it holds of a row, true or unknown, over the row's
 * values, `column` its value of an installed column, built anew at each call. A refill reads past a row one of them
 * refuses, which the per-call upkeep's insert would raise 23514 at, and records it as refused (`refusedRefills`).
 */
export const refillAdmits =
	(b: LoadSource, relation: string) =>
	(column: (name: string) => Expr): ReadonlyArray<Expr> =>
		storedChecks(installedOf(b), b.names.relation(relation)).map((c) =>
			not(violates(c.predicate, column))
		)

/**
 * The rows each refill derived that a CHECK of its stored relation's table refuses, which it never wrote (lane BULK-C,
 * `refillAdmits`: its delta's `refused` side, each with its unit's least document), as a load's check after its refills:
 * every refusal of the least document one of them is of, named by the first CHECK the row fails, 23514 on the stored
 * table, what the per-call upkeep's insert of that row raises. A read of the delta whole, O(rows refused).
 */
const refusedRefills = (
	installed: Installed,
	refilled: ReadonlyArray<RefilledRelation>
): ReadonlyArray<SetCheck> =>
	refilled.flatMap((w): ReadonlyArray<SetCheck> => {
		const [first, ...rest] = storedChecks(installed, w.table)
		if (first === undefined) {
			return []
		}
		const row = "load_f"
		const value = (column: string): Expr => col(row, column)
		const refusers = mapNonEmpty([first, ...rest], (c): Refuser => ({
			when: () => violates(c.predicate, value),
			state: sqlstates.checkViolation,
			owner: w.table.name,
			constraint: c.name
		}))
		return [
			{
				answers: "native",
				query: leastDocument(
					"native",
					refusedRows(
						refusers,
						col(row, documentColumn),
						cast(rowJson(mapNonEmpty(w.relation.heading, (f) => value(f.column))), types.text),
						[{ kind: "table", table: w.delta, alias: row }],
						[sideIs(row, "refused")],
						"where"
					)
				)
			}
		]
	})

/** A table's CHECKs (sql/ast.ts TableConstraint `check`), created with it or added after. */
const storedChecks = (
	installed: Installed,
	table: ObjectName
): ReadonlyArray<Extract<TableConstraint, { readonly kind: "check" }>> =>
	installed.constraints(table).flatMap((c) => (c.kind === "check" ? [c] : []))

/** Where a CHECK's `predicate` refuses a row, its columns read by `column`: its negation is true. */
const violates = (predicate: Expr, column: (name: string) => Expr): Expr => ({
	kind: "isTrue",
	expr: not(
		new Transform({
			...identityHooks,
			expr: (x) => (x.kind === "column" && x.table === undefined ? column(x.column) : x)
		}).expr(predicate)
	)
})

/** The sealed units `relation` is a member of, each with its membership (schema/own.ts UnitMember). */
const sealedUnitsOf = (
	b: LoadSource,
	relation: string
): ReadonlyArray<{ readonly unit: SealedUnit; readonly member: UnitMember }> =>
	[...b.checked.owned.units.values()].flatMap((unit) => {
		if (!unit.sealed) {
			return []
		}
		const member = unit.members.find((m) => m.relation === relation)
		return member === undefined ? [] : [{ unit, member }]
	})

/** The constraint every seal guard's refusal names (physical/ddl/seal.ts). */
const sealTriggerName: string = identifierOf(identity.sealTrigger())

/** The installed columns of `member`'s fields that hold its unit's key, in the unit key's order. */
const unitKeyColumns = (b: LoadSource, member: UnitMember): NonEmptyReadonlyArray<string> =>
	mapNonEmpty(member.fields, (f) => b.names.column(member.relation, f))

/**
 * The seal of each sealed unit the load inserts into a member of (physical/ddl/seal.ts), as a load's check after its
 * inserts: the least document that inserted a row at a unit key an earlier document of the apply founded, where the
 * per-call path, in witness order, founds the key in the earlier document's transaction and refuses the later's
 * insert there by the member's seal guard. A row of an exact repeat is not inserted and is credited to the earlier
 * document, so it founds and refuses nothing. One read of each member's added rows, its twin joined to the member at
 * the primary key (O(rows inserted)), and one sort of them by the unit key (O(n log n)), each row's unit's least
 * document beside it, a window over the unit key, never a correlated read of them, which no index serves:
 *
 *   SELECT x.d, x.m, '__sealed', to_jsonb((x.u1, …))::text FROM (SELECT f.*, min(f.d) OVER (PARTITION BY f.u1, …) AS
 *     first FROM (SELECT t.load_document AS d, '<M>' AS m, r.<u1> AS u1, … FROM <twin of M> AS t JOIN <M> AS r ON …
 *     UNION …) AS f) AS x WHERE x.first < x.d
 *
 * A key another transaction founded is the insert's to read past and the stands check's to refuse (`standsChecks`).
 */
const sealedChecks = (
	b: LoadSource,
	written: ReadonlyMap<string, InsertedRelation>
): ReadonlyArray<SetCheck> =>
	[...b.checked.owned.units.values()].flatMap((unit): ReadonlyArray<SetCheck> => {
		if (!unit.sealed) {
			return []
		}
		const members = unit.members.flatMap((m) => {
			const w = written.get(m.relation)
			return w === undefined ? [] : [{ member: m, w }]
		})
		if (!isNonEmpty(members)) {
			return []
		}
		const [first] = members
		const width = first.member.fields.length
		const unitColumn = (i: number): string => `u${i + 1}`
		const arms = mapNonEmpty(members, ({ member, w }): SelectCore => {
			const added = "load_t"
			const row = "load_r"
			return distinctCore(
				[
					targetAs(col(added, documentColumn), "d"),
					targetAs(text(w.table.name), "m"),
					...mapNonEmpty(unitKeyColumns(b, member), (c, i) => targetAs(col(row, c), unitColumn(i)))
				],
				[
					{
						kind: "joins",
						first: { kind: "table", table: w.twin, alias: added },
						steps: [
							{
								kind: "on",
								source: { kind: "table", table: w.table, alias: row },
								on: and(mapNonEmpty(w.key, (k) => eq(col(row, k), col(added, k))))
							}
						]
					}
				],
				[]
			)
		})
		const later = "load_x"
		const founded = "load_f"
		const units = Array.from({ length: width }, (_, i) => unitColumn(i))
		const [u0, ...us] = units
		if (u0 === undefined) {
			return defect(`the key of the sealed unit ${unit.name}`)
		}
		return [
			{
				answers: "native",
				query: leastDocument("native", {
					...simpleSelect(
						[
							targetAs(col(later, "d"), "document"),
							targetAs(text(sqlstates.foreignKeyViolation), "state"),
							targetAs(col(later, "m"), "owner"),
							targetAs(text(sealTriggerName), "constraint"),
							targetAs(
								cast(rowJson(mapNonEmpty([u0, ...us], (u) => col(later, u))), types.text),
								"witness"
							)
						],
						[
							derived(
								simpleSelect(
									[
										targetAs(col(founded, "d"), "d"),
										targetAs(col(founded, "m"), "m"),
										...units.map((u) => targetAs(col(founded, u), u)),
										targetAs(
											{
												kind: "call",
												fn: { kind: "builtin", name: "min" },
												args: [col(founded, "d")],
												star: false,
												distinct: false,
												orderBy: [],
												withinGroup: [],
												over: {
													partitionBy: units.map((u) => col(founded, u)),
													orderBy: [],
													frame: undefined
												}
											},
											"first"
										)
									],
									[derived(operandSelect(setOp("UNION", arms)), founded, false)],
									[]
								),
								later,
								false
							)
						],
						[lt(col(later, "first"), col(later, "d"))]
					)
				})
			}
		]
	})

/**
 * The tables a load's statements read beyond the installation's catalog, as the binding reads them (sql/bind.ts BindTable), each by its name's
 * key: beside the installation's catalog (physical/access/catalog.ts installCatalog), which holds none of them, its
 * session's stages, twins, and refills' deltas and staged rows (load/types.ts Stage, Twin, RefillDelta, SetRefill
 * `staged`). A twin's key columns and a delta's or a staged table's columns of its stored relation are that relation's
 * table's own (`catalog`), so a read of them binds as a read of the table's. None is keyed: a session's table holds no
 * index (an index of an ON COMMIT DELETE ROWS table is rebuilt at each COMMIT, and every plan over it made again), so
 * each is read whole, by hash joins and windows, never probed; the
 * ordinals and a delta's side are plain scalars of their types; and each table of `keyless`, read whole, a session's
 * table of no key whose columns are plain scalars of their types (the load's recorded refusals among them).
 */
export const temporaryTables = (
	catalog: ReadCatalog,
	b: LoadSource,
	stages: ReadonlyArray<Stage>,
	inserted: ReadonlyArray<Pick<LoadInsert, "relation" | "added">>,
	refilled: ReadonlyArray<Refilled>,
	keyless: ReadonlyArray<{
		readonly table: ObjectName
		readonly columns: ReadonlyArray<StageColumn>
	}>
): ReadonlyMap<NameKey, SessionTable> => {
	const own = (relation: string): BindTable =>
		defined(
			catalog.table(nameKey(b.names.relation(relation))),
			`the table of ${relation}, which a load writes, in the installation's catalog`
		)
	const columnOf = (
		relation: string,
		table: BindTable,
		column: string
	): readonly [string, BindColumn] => [
		column,
		defined(table.columns.get(column), `the column ${column} of ${relation}`)
	]
	const temporary = (
		name: ObjectName,
		columns: ReadonlyArray<readonly [string, BindColumn]>
	): readonly [NameKey, SessionTable] => [
		nameKey(name),
		{
			kind: "session",
			relation: name.name,
			columns: new Map(columns),
			computed: new Map(),
			hashRow: { kind: "none" },
			owed: new Map(),
			namedFamilies: new Map()
		}
	]
	return new Map([
		...stages.map((stage) =>
			temporary(stage.table, [
				plainColumn(stageOrdinals.row, types.integer),
				plainColumn(documentColumn, types.integer),
				...stage.columns.map((c) => plainColumn(c.name, c.type))
			])
		),
		...inserted.map((i) => {
			const table = own(i.relation)
			return temporary(i.added.table, [
				plainColumn(documentColumn, types.integer),
				...i.added.key.map((k) => columnOf(i.relation, table, k.name))
			])
		}),
		...refilled.flatMap((r) => {
			const table = own(r.relation)
			/** A table of the refill's of its stored relation's columns (RefillDelta): load_document, then `beside`, then
			 * each other column as the relation's table holds it. */
			const ofRelation = (delta: RefillDelta, beside: ReadonlyArray<string>) =>
				temporary(delta.table, [
					plainColumn(documentColumn, types.integer),
					...beside.map((c) => plainColumn(c, types.text)),
					...delta.columns
						.filter((c) => c.name !== documentColumn && !beside.includes(c.name))
						.map((c) => columnOf(r.relation, table, c.name))
				])
			return [ofRelation(r.delta, [sideColumn]), ofRelation(r.staged, [])]
		}),
		...keyless.map((t) =>
			temporary(
				t.table,
				t.columns.map((c) => plainColumn(c.name, c.type))
			)
		)
	])
}

/**
 * A column of a temporary table of a load's that is no column of a relation's table: an ordinal, a delta's side, or a
 * stage's column at its pg_catalog base. Read whole beside its filters or at the values a probe fixes, its equality
 * its type's, which is identity but for a float's (-0 = 0) and a text's that holds no B-tree entry's bound.
 */
const plainColumn = (name: string, type: TypeRef): readonly [string, BindColumn] => {
	const column = { kind: "field", field: name } as const
	const types_ = {
		own: type,
		base: type,
		identity: !(
			type.kind === "builtin" &&
			(type.name === "real" || type.name === "double precision")
		)
	}
	return [
		name,
		type.kind === "builtin" && type.name === "text"
			? { kind: "text", column, types: types_, holds: "many", fixesOrder: true, bytes: "unbounded" }
			: { kind: "scalar", column, types: types_, holds: "many", fixesOrder: true }
	]
}

/**
 * The key of each relation a relation parameter's rows feed (load/types.ts LoadInsert `lineage`: its insert computes the
 * relation's primary key from the stage's row), as a load's check before its inserts: the least document one of whose
 * rows meets an earlier row of the stage, in its normal form's order (load_document, o), at the key's values, with
 * another image of its staged columns. Within one document it is the per-call statement's refusal of two of its rows at
 * one key; across documents, the later call's of a stored row of the key with another payload, the earlier document's;
 * either raises the relation's primary-key law (write/refusal.ts `raised`, a law arm), as the statement's recorded
 * refusal sites do. Once it refuses those documents, every key of the stage is one row of it, so no refusal site of the
 * statement meets two. The stage read once into a CTE of its rows' keys and columns, and one semi-join of that with
 * itself at the key's values, a hash of its rows: no probe of the stage, which holds no index.
 */
const parameterKeyChecks = (
	b: LoadSource,
	installed: Installed,
	stage: LoadStage,
	inserts: ReadonlyArray<LoadInsert>
): ReadonlyArray<StageGuard> =>
	inserts.flatMap((insert): ReadonlyArray<StageGuard> => {
		if (!readsStage(insert, stage)) {
			return []
		}
		const relation = b.model.theory.relations[insert.relation]
		if (relation === undefined || relation.kind === "closed") {
			return defect(`the relation ${insert.relation} a load inserts into, a relation of a table`)
		}
		const table = b.names.relation(insert.relation)
		const primary = defined(
			b.model.constraints.find(
				(c) =>
					c.owner === table.name &&
					c.name ===
						defined(installed.tables.get(nameKey(table)), `the table of ${insert.relation}`)
							.primaryKey.name
			),
			`the primary key of ${insert.relation} among the law model's constraints`
		)
		const fieldOf = (column: string) =>
			defined(
				relation.primary.fields.find((f) => f.column === column),
				`the primary key column ${column} of ${insert.relation}`
			)
		/**
		 * The stage's rows read once, sorted by the key's values then witness order (one sort, O(n log n), the stage
		 * holding no index): each row's key values (k1, …), and whether its image differs from its key's first row's
		 * (`differs`, first_value of each column over the key's rows in witness order); then whether any row up to it in
		 * that order differs (`met`, bool_or over the same window, cumulative): a row meets an earlier row of its key at
		 * another image exactly where some row up to it differs from the first, the per-call refusal of a key a
		 * relation parameter states twice. A stage's rows are keyed by (load_document, o), so the window's order has no
		 * peers and its default frame is every row up to the current one.
		 */
		const ranked = "load_kr"
		const later = "load_x"
		const keyAt = (i: number): string => `k${i + 1}`
		const [k0, ...ks] = insert.lineage.key
		const keyed = [k0, ...ks]
		const keys = keyed.map((_, i) => keyAt(i))
		const [c0, ...cs] = stage.columns
		const refusal = raised({
			kind: "law",
			law: defined(primary.laws[0], `the law of ${insert.relation}'s primary key`).law,
			relation: insert.relation,
			key: insert.lineage.key.map((k, i) => {
				const f = fieldOf(k.column)
				return { field: f.name, expr: col(later, keyAt(i)), type: f.type }
			})
		})
		const window = (partitionBy: ReadonlyArray<Expr>, at: string) => ({
			partitionBy,
			orderBy: [asc(col(at, documentColumn)), asc(col(at, stageOrdinals.row))],
			frame: undefined
		})
		const windowed = (
			name: "first_value" | "bool_or",
			args: ReadonlyArray<Expr>,
			over: ReturnType<typeof window>
		): Expr => ({
			kind: "call",
			fn: { kind: "builtin", name },
			args,
			star: false,
			distinct: false,
			orderBy: [],
			withinGroup: [],
			over
		})
		const keyValues = insert.lineage.key.map((k) => atBase(installed, k.value))
		const staged = window(keyValues, stageAlias)
		const differs = imageDiffers(
			mapNonEmpty([c0, ...cs], (c) => {
				const value = col(stageAlias, c.name)
				return [windowed("first_value", [value], staged), value] as const
			})
		)
		const firstPass = simpleSelect(
			[
				targetAs(col(stageAlias, documentColumn), documentColumn),
				targetAs(col(stageAlias, stageOrdinals.row), stageOrdinals.row),
				...keyValues.map((v, i) => targetAs(v, keyAt(i))),
				targetAs(differs, "differs")
			],
			[{ kind: "table", table: stage.table, alias: stageAlias }],
			[]
		)
		const secondPass = simpleSelect(
			[
				targetAs(col(ranked, documentColumn), "d"),
				...keys.map((k) => targetAs(col(ranked, k), k)),
				targetAs(
					windowed(
						"bool_or",
						[col(ranked, "differs")],
						window(
							keys.map((k) => col(ranked, k)),
							ranked
						)
					),
					"met"
				)
			],
			[derived(firstPass, ranked, false)],
			[]
		)
		return [
			{
				answers: "law",
				query: leastDocument("law", {
					...simpleSelect(
						[
							targetAs(col(later, "d"), "document"),
							targetAs(text(refusal.state), "state"),
							targetAs(
								text(
									refusal.constraint.kind === "constraint"
										? refusal.constraint.name
										: defect("a law arm's refusal, raised under the law's own name")
								),
								"constraint"
							),
							targetAs(refusal.detail, "detail")
						],
						[derived(secondPass, later, false)],
						[col(later, "met")]
					)
				})
			}
		]
	})
