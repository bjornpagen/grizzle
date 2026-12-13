/**
 * A load's refills (load/types.ts Load `refills`): each stored relation a load's apply reaches made its definition's
 * rows at the keys the apply touched, by one MERGE each (physical/ddl/refill.ts refillOf, restricted), in the judge's
 * upkeep order (analysis/theory/theory.ts upkeeps: each after every stored relation it reads), so the store an apply
 * leaves holds at every stored relation exactly the rows the per-call upkeeps leave after the same documents in their
 * ordinal order: a stored relation is a function of its holders' rows, so its rows at a unit once the apply is done are
 * its definition's there, whatever order the documents wrote its holders in.
 *
 * What an apply wrote of a holder is read from its twin (`Twin`): an inserted relation's added twin, the key of each
 * row the apply inserted with the least document stating it (BULK-A, load/types.ts LoadInsert), or a stored relation's
 * refill delta (`RefillDelta`), the key of each row its own refill changed with the least document deriving it and
 * whether it holds a row once refilled. Each side of a holder a refill's queries read is a CTE (`sideCtes`): the rows
 * the apply added, the holder's own rows at its twin's keys, one probe of its primary key each; the rows it removed, a
 * refilled stored relation's keys it deleted, an inserted relation's none, a load inserting only. So every refill reads
 * the touched keys alone, by their indexes: O(touched keys), never the store.
 *
 * Each upkeep form (analysis/theory/upkeep.ts) is refilled as its own form keeps it, restricted to the touched keys:
 * - a unit form's and a founded form's units re-derived whole, the definition read at the units the apply touched
 *   (UnitForm `judged`) and every stored row there that no derived row keys removed (Dropped `stale`, at UnitForm
 *   `region`): a Latest head (qti-pie's CurrentChange, each key's latest change) among them, the head a newer row
 *   moves updated at its key;
 * - a delta form's gained facts held and its lost facts removed (Dropped `facts`), a closed loss none, a monotone
 *   form's unit loss none, since it reads the removed sides alone and a load removes no row of a holder;
 * - a counted form's groups moved by the rows the apply added there (`countedRows`), never recounted.
 *
 * Each changed key is credited to the least document of its unit among the apply's (`touchedUnits`): exact, since no
 * apply holds two documents that write one key of a mutable unit (the packer cuts applies there, BULK-F) and a sealed
 * unit is founded by one write.
 *
 * @module
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { definedAt, type QueryColumns, queryColumns } from "#compiler/analysis/theory/columns.ts"
import type { StoredUpkeep } from "#compiler/analysis/theory/unit.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import {
	type ExprDesc,
	exprChildren,
	type InferredQuery,
	type QueryStageDesc,
	type RuleDesc,
	type SourceDesc
} from "#compiler/ir/desc.ts"
import type { TheoryTable } from "#compiler/ir/law.ts"
import { sessionTypeRef } from "#compiler/ir/physical.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import { evidenceCatalog, noViewEvidence } from "#compiler/laws/model/catalog.ts"
import { type SetRefill, stageOrdinals, type Twin } from "#compiler/load/types.ts"
import { canonicalKey, entryBytes, type Measured } from "#compiler/load/visible.ts"
import { tidDeleterOf } from "#compiler/physical/ddl/tid-delete.ts"
import { installedTypes } from "#compiler/sql/type-schemas.ts"
import type { DeltaRelation } from "#compiler/lower/conservative/types.ts"
import { installedTexts } from "#compiler/physical/ddl/context.ts"
import {
	type Dropped,
	type HeadedRows,
	keyedRefillOf,
	refillReturning,
	refillSides,
	type TouchedUnits
} from "#compiler/physical/ddl/refill.ts"
import { type Compiled, type JudgedSource, loweredJudged } from "#compiler/physical/ddl/rules.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import {
	type AddedTable,
	type CreateStoredTable,
	type Cte,
	ctesBefore,
	type Expr,
	type Insert,
	type ObjectName,
	type OperandSelect
} from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	call,
	col,
	core,
	cteRefAs,
	cUtf8Collation,
	derived,
	eq,
	grouped,
	lit,
	notExists,
	operandSelect,
	operandUnionAll,
	or,
	provedCore,
	select,
	simpleSelect,
	target,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import { namedBody, namedQuery } from "#compiler/sql/naming.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The column of a twin's least document (BULK-A's added twin, a refill delta alike): load/types.ts stageOrdinals'. */
const documentColumn = stageOrdinals.document

/**
 * What an apply wrote of a relation, by the table that records it, each row with its least document
 * (`documentColumn`):
 * - `inserted`: an inserted relation's added twin (load/types.ts Twin), the primary key of each row the apply inserted;
 * - `refilled`: a stored relation's refill delta (load/types.ts RefillDelta), each row its refill added or removed,
 *   whole, `load_side` telling which, its refused rows never read as a side.
 */
type Written =
	| { readonly kind: "inserted"; readonly twin: Twin }
	| { readonly kind: "refilled"; readonly table: ObjectName }

/**
 * What a load's refills read of an installation (`deriveSourceOf`): what its judged reads are lowered over
 * (physical/ddl/rules.ts JudgedSource), its queries' columns, and each stored table's CREATE.
 */
export interface DeriveSource extends JudgedSource {
	readonly columns: QueryColumns
	readonly storedCreate: (relation: string) => CreateStoredTable
}

/**
 * An installation's DeriveSource, read off its plan and its statements, as the served compile of a load holds them: its
 * law model and checked schema, its names, its stored text columns (physical/ddl/context.ts installedTexts), its
 * queries' columns, and each stored table's CREATE among its statements.
 */
export const deriveSourceOf = (
	installation: Pick<Installation, "checked" | "laws" | "names" | "statements">
): DeriveSource => {
	const creates = new Map(
		installation.statements.flatMap((s) =>
			s.kind === "createStoredTable" ? [[printObjectName(s.name), s] as const] : []
		)
	)
	return {
		checked: installation.checked,
		model: installation.laws,
		names: installation.names,
		texts: installedTexts(installation.laws, installation.names),
		columns: queryColumns(installation.checked, SourceLoc("the installation", [])),
		storedCreate: (relation) =>
			defined(
				creates.get(printObjectName(installation.names.relation(relation))),
				`the table of the stored relation ${relation}, installed before a load's refill of it`
			)
	}
}

/**
 * What `setRefills` derives over: each inserted relation's added twin, by the relation's name, and the table of each
 * stored relation's refill delta (load/types.ts RefillDelta), a temporary table of the apply's session.
 */
export interface DeriveInput {
	readonly twins: ReadonlyMap<string, Twin>
	readonly delta: (relation: string) => ObjectName
	/** The table of each stored relation's staged derived rows (load/types.ts SetRefill `staged`), a temporary table of
	 * the apply's session. */
	readonly staged: (relation: string) => ObjectName
	/** Each stored table's CHECKs as predicates over its columns by name (refill.ts Restriction `keys` `admits`). */
	readonly admits: (relation: string) => (column: (name: string) => Expr) => ReadonlyArray<Expr>
}

/**
 * Each stored relation the apply reaches refilled at the keys it touched (the module's doc), in the judge's upkeep order:
 * a stored relation is reached where a holder of its unit (ir/unit.ts Unit `holders`) is inserted or refilled before it.
 */
export const setRefills = (b: DeriveSource, input: DeriveInput): ReadonlyArray<SetRefill> => {
	const catalog = evidenceCatalog({ laws: b.model, views: noViewEvidence })
	const twins = new Map<string, Written>(
		[...input.twins].map(([r, twin]) => [r, { kind: "inserted", twin }] as const)
	)
	return b.model.theory.upkeeps.flatMap((u): ReadonlyArray<SetRefill> => {
		if (!u.stored.unit.holders.some((h) => twins.has(h.relation))) {
			return []
		}
		const refill = refillAt(b, catalog, u, twins, input, input.admits(u.relation))
		twins.set(u.relation, { kind: "refilled", table: refill.delta.table })
		return [refill]
	})
}

/**
 * How a load credits the rows of a stored relation's refill (`creditOf`): each to its unit's least document (`unit`,
 * `touchedUnits`), where its definition proves a row stands from that document on; or by the one document of its apply
 * that touches it (`perDocument`), where it does not, the read `read` the proof stops at and why (`negated`, a reference
 * read under NOT; `uncontained`, a reference read no containment from a holder of its unit matched in the same rule
 * reaches, whether the key is reached through a stored relation, an imported query or a reader, or by a containment
 * over a selection of its source). A perDocument relation's touching documents, those writing a holder of its unit or
 * a relation it reads by reference, are cut one to an apply (load/compile.ts cutArmsOf, CutKeyRead `relation`), so its
 * refill reads what one served call of its one touching document reads: a later document founding a reference it reads
 * is the next apply's.
 */
export type Credit =
	| { readonly kind: "unit" }
	| { readonly kind: "perDocument"; readonly why: "negated" | "uncontained"; readonly read: string }

/**
 * The stored relations of `b` a load credits per document (Credit `perDocument`), each with the relations whose writes
 * touch it: the holders of its unit and the relations it reads by reference.
 */
export const perDocumentRelations = (
	b: DeriveSource
): ReadonlyArray<{ readonly relation: string; readonly touching: ReadonlySet<string> }> =>
	b.model.theory.upkeeps.flatMap((u) =>
		creditOf(b, u).kind === "perDocument"
			? [
					{
						relation: u.relation,
						touching: new Set([
							...u.stored.unit.holders.map((h) => h.relation),
							...u.stored.references
						])
					}
				]
			: []
	)

/**
 * How a load credits `u`'s rows (Credit), proved of its definition. A row's derivation reads its unit's
 * holders, every one written by one document of an apply (the packer's cut, BULK-F), and the relations it reads by
 * reference (ir/unit.ts StoredUnit `references`), each under a sealed unit another document of the apply may found. Its
 * credit is its unit's where every such read is positive and stands on a containment from a holder of its unit matched
 * in the same rule into a relation of the reference's sealed unit, over every row of the holder, at the variables the
 * read binds the unit's key at (analysis/theory/theory.ts TheoryEvidence `containments`; schema/own.ts Owned `unitOf`):
 * a sealed unit's every relation is founded by one write, so then a reference the row reads is founded no later than
 * the row's unit's document, or that document's own holder row breaks the containment, at its statement where the
 * containment is immediate or at its COMMIT where it is deferred, and the document is refused per call, as the load's
 * checks refuse it. A negated reference read, or one no such containment reaches, may let the row stand from a later
 * document than its unit's: the first such read makes the credit `perDocument`.
 */
const creditOf = (b: DeriveSource, u: StoredUpkeep): Credit => {
	const references = new Set(u.stored.references)
	if (references.size === 0) {
		return { kind: "unit" }
	}
	const holders = new Set(u.stored.unit.holders.map((h) => h.relation))
	const owned = Object.values(b.checked.owned.relations).find((r) => r.name === u.relation)
	if (owned?.desc.kind !== "derived") {
		return defect(`the definition of stored relation ${u.relation}`)
	}
	const definition = owned.desc.query
	const containments = b.model.theory.evidence.containments.filter(
		(c) => c.from.selection.length === 0
	)
	/** The variable a read binds `field` to, where it binds it to one. */
	const varOf = (bindings: { readonly [field: string]: ExprDesc }, field: string): unknown => {
		const e = bindings[field]
		return e?.kind === "var" ? e.var : undefined
	}
	/** The reads the credit's proof stops at, in the order the walk meets them. */
	const misses: Array<Extract<Credit, { readonly kind: "perDocument" }>> = []
	/** Each relational filter of `e`, a negation's or an existence's, at any depth. */
	const filtersOf = (
		e: ExprDesc
	): ReadonlyArray<Extract<ExprDesc, { readonly kind: "absent" | "exists" }>> =>
		e.kind === "absent" || e.kind === "exists"
			? [e]
			: exprChildren(e).flatMap((c) => filtersOf(c.term))
	const checkRule = (rule: RuleDesc): void => {
		const filters = rule.where.flatMap(filtersOf)
		const reads = [
			...rule.matches.map((m) => ({ source: m.source, bindings: m.bindings })),
			...filters.flatMap((f) =>
				f.kind === "exists" ? [{ source: f.source, bindings: f.bindings }] : []
			)
		]
		for (const f of filters) {
			if (f.kind === "absent" && f.source.kind === "relation" && references.has(f.source.name)) {
				misses.push({ kind: "perDocument", why: "negated", read: f.source.name })
			}
		}
		for (const read of reads) {
			const source = read.source
			if (source.kind !== "relation" || !references.has(source.name)) {
				continue
			}
			const read_ = read
			const member = b.checked.owned.unitOf.get(source.name)
			/** A holder matched in the rule whose containment into a relation of the reference's sealed unit pairs
			 * every field of the unit's key with the variable the read binds that key's field at. */
			const stands =
				member !== undefined &&
				rule.matches.some(
					(h) =>
						h.source.kind === "relation" &&
						holders.has(h.source.name) &&
						containments.some((c) => {
							const into = b.checked.owned.unitOf.get(c.to.relation)
							if (
								h.source.kind !== "relation" ||
								c.from.relation !== h.source.name ||
								into?.unit !== member.unit
							) {
								return false
							}
							return member.fields.every((field, j) => {
								const at = c.to.fields.indexOf(
									defined(into.fields[j], "a unit key field of the containment's target")
								)
								const from = c.from.fields[at]
								const bound = varOf(read_.bindings, field)
								return (
									at >= 0 &&
									from !== undefined &&
									bound !== undefined &&
									varOf(h.bindings, from) === bound
								)
							})
						})
				)
			if (!stands) {
				misses.push({ kind: "perDocument", why: "uncontained", read: source.name })
			}
		}
		for (const m of rule.matches) {
			sourceQuery(m.source)
		}
		for (const f of filters) {
			sourceQuery(f.source)
		}
		for (const interior of rule.interiors) {
			interior.arms.forEach(checkRule)
		}
		for (const a of rule.attach) {
			checkStage(a.child.stage)
		}
	}
	const sourceQuery = (source: SourceDesc): void => {
		if (source.kind === "query" || source.kind === "step") {
			checkStage(source.query.stage)
		}
	}
	const checkStage = (stage: QueryStageDesc): void => {
		switch (stage.kind) {
			case "rules":
				stage.arms.forEach(checkRule)
				return
			case "recursive":
				stage.recursive.base.forEach(checkRule)
				stage.recursive.rec.forEach(checkRule)
				return
			case "union":
				checkStage(stage.input)
				stage.arms.forEach(checkRule)
				return
			case "attach":
				checkStage(stage.input)
				checkStage(stage.attach.child.stage)
				return
			case "named":
			case "order":
			case "take":
			case "approx":
				checkStage(stage.input)
				return
		}
	}
	checkStage(definition.stage)
	const [first] = misses
	return first ?? { kind: "unit" }
}

/** The table of the theory's relation `name`, an ordinary or a stored relation's, whose rows a twin's keys name. */
const tableOf = (b: DeriveSource, name: string): TheoryTable => {
	const relation = b.model.theory.relations[name]
	if (relation === undefined || relation.kind === "closed") {
		defect(`the installed table of ${name}, a relation a load writes`)
	}
	return relation
}

/** The table that records what an apply wrote of a relation (Written). */
const writtenTable = (w: Written): ObjectName => (w.kind === "inserted" ? w.twin.table : w.table)

/** A refilled relation's delta table; an inserted relation's twin records no removed row and no whole row. */
const refilledTable = (w: Written): ObjectName => {
	if (w.kind !== "refilled") {
		defect("a refilled relation's delta, read as one")
	}
	return w.table
}

/** The names a side's CTE takes (`sideCtes`), never r<n>, so no shift of a lowered query renames a read of one. */
const sideName = (side: DeltaSide, at: number): string => `load_${side}_${at}`

/**
 * The CTEs of the sides of `u`'s holders the apply wrote, and the delta relation each side is to the lowering: an
 * inserted holder's added rows, its rows at its twin's keys, one probe of its primary key each, and no removed row, a
 * load inserting only; a refilled holder's added and removed rows, its delta's, whole; every other side the empty
 * relation.
 */
const sideCtes = (
	b: DeriveSource,
	u: StoredUpkeep,
	twins: ReadonlyMap<string, Written>
): {
	readonly ctes: ReadonlyArray<Cte>
	readonly deltas: (relation: string, side: DeltaSide) => DeltaRelation | undefined
} => {
	const holders = [...new Set(u.reads.map((r) => r.relation))].filter((h) => twins.has(h))
	const ctes: Array<Cte> = []
	const relations = new Map<string, DeltaRelation>()
	holders.forEach((holder, at) => {
		const twin = defined(twins.get(holder), "a holder's twin")
		const table = tableOf(b, holder)
		const heading = table.heading
		const columns = heading.map((f) => ({ field: f.name, column: f.column }))
		const sideCte = (name: string, query: OperandSelect, which: "added" | "removed"): void => {
			ctes.push({ name, materialized: "planner", query })
			relations.set(`${holder}\u0000${which}`, { kind: "cte", cte: name, columns })
		}
		/** A refill delta's rows of one side, whole: its added or its removed rows, never its refused ones. */
		const deltaSide = (side: "added" | "removed"): OperandSelect =>
			simpleSelect(
				heading.map((f) => target(col("t", f.column))),
				[{ kind: "table", table: refilledTable(twin), alias: "t" }],
				[eq(col("t", refillReturning.side), lit.text(refillSides[side], types.text))]
			)
		switch (twin.kind) {
			case "inserted": {
				const key = twin.twin.key.map((c) => c.name)
				sideCte(
					sideName("added", at),
					simpleSelect(
						heading.map((f) => target(col("h", f.column))),
						[
							{ kind: "table", table: twin.twin.table, alias: "t" },
							{ kind: "table", table: b.names.relation(holder), alias: "h" }
						],
						key.map((c) => eq(col("h", c), col("t", c)))
					),
					"added"
				)
				return
			}
			case "refilled":
				sideCte(sideName("added", at), deltaSide("added"), "added")
				sideCte(sideName("removed", at), deltaSide("removed"), "removed")
				return
		}
	})
	return {
		ctes,
		deltas: (relation, side) =>
			side === "met" ? undefined : (relations.get(`${relation}\u0000${side}`) ?? { kind: "empty" })
	}
}

/**
 * The units of `u` the apply touched (refill.ts TouchedUnits): each value of its unit key a twin of one of its holders
 * names, read off the twin's key, which the unit key leads (ir/unit.ts Unit `holders`), with the least document there:
 *
 *   SELECT k1, …, min(document) FROM (SELECT t.<h's unit fields>, t.document FROM <h's twin> t UNION ALL …) GROUP BY k1, …
 */
const touchedUnits = (
	b: DeriveSource,
	u: StoredUpkeep,
	twins: ReadonlyMap<string, Written>
): TouchedUnits => {
	const arms = u.stored.unit.holders.flatMap((h) => {
		const twin = twins.get(h.relation)
		return twin === undefined
			? []
			: [
					core(
						[
							...h.fields.map((f) => target(col("t", b.names.column(h.relation, f)))),
							target(col("t", documentColumn))
						],
						[{ kind: "table", table: writtenTable(twin), alias: "t" }],
						[]
					)
				]
	})
	if (!isNonEmpty(arms)) {
		defect(`a holder of stored relation ${u.relation} the apply wrote`)
	}
	const width = u.stored.fields.length
	const positional = Array.from({ length: width + 1 }, (_, i) => `c${i + 1}`)
	const keyColumns = positional.slice(0, width).map((c) => col("w", c))
	return {
		rows: operandSelect({
			kind: "core",
			distinct: false,
			rows: "operand",
			targets: [
				...keyColumns.map((c) => target(c)),
				target(call("min", [col("w", `c${width + 1}`)]))
			],
			from: [derived(namedQuery(operandSelect(operandUnionAll(arms)), positional), "w", false)],
			where: [],
			among: [],
			groupBy: keyColumns,
			having: []
		}),
		columns: mapNonEmpty(u.stored.fields, (f) => b.names.column(u.relation, f))
	}
}

/** A lowered query's rows as refill.ts reads them (HeadedRows), each field of its heading at its stored column. */
const headedOf = (b: DeriveSource, relation: string, compiled: Compiled): HeadedRows | "none" => {
	if (compiled.kind === "none") {
		return "none"
	}
	const heading = compiled.heading.map((f) => b.names.column(relation, f))
	if (!isNonEmpty(heading)) {
		defect(`stored relation ${relation}'s rows, of one field at least`)
	}
	return { query: compiled.statement, heading }
}

/** `u`'s refill over the keys the apply touched (the module's doc), its delta `deltaTable`. */
const refillAt = (
	b: DeriveSource,
	catalog: ReturnType<typeof evidenceCatalog>,
	u: StoredUpkeep,
	twins: ReadonlyMap<string, Written>,
	input: DeriveInput,
	admits: (column: (name: string) => Expr) => ReadonlyArray<Expr>
): SetRefill => {
	const deltaTable = input.delta(u.relation)
	const stagedTable = input.staged(u.relation)
	const create = b.storedCreate(u.relation)
	const stored = tableOf(b, u.relation)
	const key = stored.primary.fields.map((f) => f.column)
	const { ctes, deltas } = sideCtes(b, u, twins)
	const label = `a load's refill of stored relation ${u.relation}`
	const compiled = (query: InferredQuery, columns: QueryColumns): Compiled =>
		loweredJudged(b, catalog, query, columns, label, u.loc, deltas, "units")
	const lowered = (query: InferredQuery, columns: QueryColumns): HeadedRows | "none" =>
		headedOf(b, u.relation, compiled(query, columns))
	const form = u.form
	const restricted = ((): { readonly derived: HeadedRows | "none"; readonly dropped: Dropped } => {
		switch (form.kind) {
			case "unit":
			case "founded": {
				const columns = definedAt(b.columns, form.definitionOf)
				const region = compiled(form.region, b.columns)
				return {
					derived: lowered(form.judged, columns),
					dropped:
						region.kind === "none"
							? { kind: "none" }
							: { kind: "stale", region: unitRegion(b, u, region.statement) }
				}
			}
			case "delta": {
				const lost = form.lost.kind === "checked" ? lowered(form.lost.query, b.columns) : "none"
				return {
					derived: lowered(form.gained, b.columns),
					dropped: lost === "none" ? { kind: "none" } : { kind: "facts", rows: lost }
				}
			}
			case "counted":
				return {
					derived: countedRows(b, u, form, create.name, (q) => lowered(q, b.columns)),
					dropped: { kind: "none" }
				}
		}
	})()
	const columns = mapNonEmpty(create.columns, (c) => c.name)
	/** The refill's delta (load/types.ts RefillDelta): its least document, its side (refill.ts refillSides), then S's columns, each at its
	 * session type (ir/physical.ts sessionTypeRef), a pg_catalog base as the judge's deltas hold them, so a session that
	 * holds it holds no installation type. */
	const sessionColumns = mapNonEmpty(create.columns, (c) => {
		const field = defined(
			stored.heading.find((f) => f.column === c.name),
			`the field of ${u.relation} its column ${c.name} holds`
		)
		return { name: c.name, type: sessionTypeRef(b.names, field.type) }
	})
	const delta: SetRefill["delta"] = {
		table: deltaTable,
		columns: [
			{ name: documentColumn, type: types.integer },
			{ name: refillReturning.side, type: types.text },
			...sessionColumns
		]
	}
	/** The staged derived rows' table (load/types.ts SetRefill `staged`): each row's document, then S's columns at their
	 * session types, keyed by S's primary key. */
	const staged: SetRefill["staged"] = {
		table: stagedTable,
		columns: [{ name: documentColumn, type: types.integer }, ...sessionColumns]
	}
	if (restricted.derived === "none") {
		defect(`stored relation ${u.relation}'s rows at a load's touched keys, a query of rows`)
	}
	const { upsert, staging, dropped, refused } = keyedRefillOf(create, key, {
		deleter: tidDeleterOf(b.names.schema, u.relation),
		row: { kind: "named", schema: installedTypes(create.name.schema), name: create.name.name, typmod: [], array: false },
		derived: restricted.derived,
		dropped: restricted.dropped,
		units: touchedUnits(b, u, twins),
		keyColumn: (column) =>
			canonicalKey(
				u.relation,
				column,
				baseOf(
					defined(
						stored.heading.find((f) => f.column === column),
						`the field of ${u.relation} its column ${column} holds`
					).type
				).carrier
			),
		reads: ctes,
		admits,
		staged: stagedTable
	})
	/** The upsert's RETURNING as its CTE names it: each old column o<i>, each new column n<i>. */
	const refilled = "load_refilled"
	const returned = [...columns.map((_, i) => `o${i + 1}`), ...columns.map((_, i) => `n${i + 1}`)]
	/** The staged row at a changed row's key, which credits it to its document (refill.ts keyedRefillOf). */
	const credit = "load_credit"
	/** The rows of one side of the upsert's changes, each credited to its staged row's document by its new key, which an
	 * insert and an update both hold: its new rows, added, where a column of S's key is present among them, an insert's
	 * or an update's; its old rows, removed, where one is present among those, an update's. */
	const sideOf = (side: "added" | "removed") => {
		const prefix = side === "added" ? "n" : "o"
		const at = (prefixed: string, column: string): string =>
			`${prefixed}${columns.indexOf(column) + 1}`
		if (!isNonEmpty(key)) {
			return defect(`the key of stored relation ${u.relation}`)
		}
		const [first] = key
		return provedCore(
			"keyed",
			[
				target(col(credit, documentColumn)),
				target(lit.text(refillSides[side], types.text)),
				...columns.map((c) => target(col(refilled, at(prefix, c))))
			],
			[
				{
					kind: "joins",
					first: { kind: "cte", name: refilled, alias: { kind: "own" }, rows: "operand" },
					steps: [
						{
							kind: "on",
							source: { kind: "table", table: stagedTable, alias: credit },
							on: and(mapNonEmpty(key, (c) => eq(col(credit, c), col(refilled, at("n", c)))))
						}
					]
				}
			],
			[{ kind: "isNotNull", expr: col(refilled, at(prefix, first)) }]
		)
	}
	/** The refused rows (refill.ts Refilled `refused`): each one's document, `refused`, then its columns. */
	const refusedArm = (query: OperandSelect) => {
		const r1 = "load_refused"
		const names = ["c1", ...columns.map((_, i) => `c${i + 2}`)]
		return provedCore(
			"keyed",
			[
				target(col(r1, "c1")),
				target(lit.text(refillSides.refused, types.text)),
				...columns.map((_, i) => target(col(r1, `c${i + 2}`)))
			],
			[derived(namedQuery(query, names), r1, false)],
			[]
		)
	}
	/** The dropped rows as the removal names them (refill.ts Refilled `dropped` `rows`), its deletion's and its delta
	 * record's one read of them. */
	const goneName = "load_gone"
	/** The deletion of the dropped rows (refill.ts Refilled `dropped` `deleted`), its one row read beside each recorded
	 * row, so it runs where any row is dropped. */
	const deletedName = "load_dropped"
	/** The dropped rows recorded in the delta: each one's document, `removed`, its columns, each read beside the
	 * deletion's one row, so the deletion runs where a row is recorded. */
	const droppedArm = provedCore(
		"keyed",
		[
			target(col(goneName, refillReturning.document)),
			target(lit.text(refillSides.removed, types.text)),
			...columns.map((c) => target(col(goneName, c)))
		],
		[
			{ kind: "cte", name: goneName, alias: { kind: "own" }, rows: "operand" },
			{ kind: "cte", name: deletedName, alias: { kind: "own" }, rows: "operand" }
		],
		[]
	)
	/** The delta's arms before the MERGE's removed rows: the DELETE's first, then the MERGE's added rows; the refused
	 * rows after. */
	/**
	 * The removal: the derived rows staged into `staged`, computed once here, and, where the refill drops any, the
	 * DELETE of the dropped rows with its rows recorded in the delta, each a statement part the other does not read:
	 *
	 *   WITH <sides>, d, u, gone AS MATERIALIZED (<dropped rows>), dropped AS MATERIALIZED (SELECT <deleter>(ARRAY(… gone))),
	 *     logged AS (INSERT INTO <delta> SELECT … FROM gone, dropped)
	 *   INSERT INTO <staged> SELECT u.document, d.* FROM d, u WHERE …
	 */
	const removal: Insert = {
		kind: "insert",
		with: ctesBefore(
			staging.with.kind === "none" ? [] : staging.with.ctes,
			dropped.kind === "none"
				? { kind: "none" }
				: {
						kind: "ctes",
						recursive: false,
						ctes: [
							{ name: goneName, materialized: "MATERIALIZED", query: dropped.rows },
							{ name: deletedName, materialized: "MATERIALIZED", query: dropped.deleted(goneName) },
							{
								name: "load_logged",
								materialized: "planner",
								query: {
									kind: "insert",
									with: { kind: "none" },
									table: deltaTable,
									alias: { kind: "table" },
									onConflict: { kind: "none" },
									returning: [],
									columns: delta.columns.map((c) => c.name),
									source: { kind: "query", query: select(droppedArm) }
								}
							}
						]
					}
		),
		table: stagedTable,
		alias: { kind: "table" },
		onConflict: { kind: "none" },
		returning: [],
		columns: staged.columns.map((c) => c.name),
		source: { kind: "query", query: staging.rows }
	}
	/**
	 * The addition, after the removal's statement has ended: the upsert of the staged rows (refill.ts keyedRefillOf), its
	 * added rows, its updates' old rows and the refused staged rows into the delta. Two statements, so a unique key a
	 * dropped row held is free for the row the upsert writes there, the order an upkeep removes then inserts in
	 * (physical/ddl/rules.ts upkeepBlock, its removals' statements before its additions').
	 */
	const addition: Insert = {
		kind: "insert",
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [
				{
					name: refilled,
					materialized: "planner",
					query: namedBody(upsert, returned)
				}
			]
		},
		table: deltaTable,
		alias: { kind: "table" },
		onConflict: { kind: "none" },
		returning: [],
		columns: delta.columns.map((c) => c.name),
		source: {
			kind: "query",
			query: select(
				unionAll(
					"disjoint",
					appendNonEmpty(
						[sideOf("added"), ...(refused.kind === "none" ? [] : [refusedArm(refused.query)])],
						sideOf("removed")
					)
				)
			)
		}
	}
	/** The refill's statements in the order a load sends them, the one place it is stated (load/types.ts SetRefill
	 * `statements`): the removal's statement has ended, its DELETE done, before the addition's upsert writes a row. */
	const statements: SetRefill["statements"] = [removal, addition]
	/**
	 * The refill's change as its maps hold it (load/visible.ts entryBytes), measured once both statements have ended:
	 * each document's bytes of each side, a map's share, which the runner decides the apply by (core/wire.ts
	 * derivedFit):
	 *
	 *   SELECT p.load_document, p.load_side, sum(<entry bytes of p>) FROM <delta> AS p
	 *     WHERE p.load_side IN ('added', 'removed') GROUP BY p.load_document, p.load_side
	 */
	const measuredChange: Measured = {
		key: mapNonEmpty(stored.primary.fields, (f) => ({ column: f.column })),
		heading: mapNonEmpty(sessionColumns, (c) => ({ column: c.name }))
	}
	const measured = "load_p"
	const measure = select(
		grouped(
			core(
				[
					target(col(measured, documentColumn)),
					target(col(measured, refillReturning.side)),
					target(call("sum", [entryBytes(measuredChange, (c) => col(measured, c))]))
				],
				[{ kind: "table", table: deltaTable, alias: measured }],
				[
					or([
						eq(col(measured, refillReturning.side), lit.text(refillSides.added, types.text)),
						eq(col(measured, refillReturning.side), lit.text(refillSides.removed, types.text))
					])
				]
			),
			[col(measured, documentColumn), col(measured, refillReturning.side)]
		)
	)
	return { relation: u.relation, delta, staged, statements, measure }
}

/** A unit form's region (UnitForm `region`), each unit key's values in the key's order, headed by S's unit columns
 * (refill.ts Dropped `stale`). */
const unitRegion = (b: DeriveSource, u: StoredUpkeep, region: OperandSelect): HeadedRows => ({
	query: region,
	heading: mapNonEmpty(u.stored.fields, (f) => b.names.column(u.relation, f))
})

/**
 * A counted form's rows at the groups the apply touched (analysis/theory/upkeep.ts CountedForm), each group's stored
 * count moved by the rows the apply added there, never recounted: a group S holds at its count plus the added; a group
 * it holds none of at the added; a group the zero arm gains that neither holds nor the apply counts at zero. A load
 * removes no row, so `removed` and `emptied` move nothing.
 *
 *   SELECT a.g…, s.count + a.n FROM (<added>) a, S s WHERE s.g… = a.g…
 *   UNION ALL SELECT a.g…, a.n FROM (<added>) a WHERE NOT EXISTS (SELECT FROM S s WHERE s.g… = a.g…)
 *   UNION ALL SELECT z.g…, 0 FROM (<zeros>) z WHERE NOT EXISTS (S at z.g…) AND NOT EXISTS (<added> at z.g…)
 */
const countedRows = (
	b: DeriveSource,
	u: StoredUpkeep,
	form: Extract<StoredUpkeep["form"], { readonly kind: "counted" }>,
	table: ObjectName,
	lowered: (query: InferredQuery) => HeadedRows | "none"
): HeadedRows | "none" => {
	const added = lowered(form.added)
	const zeros = form.zeros === "nonzero" ? "none" : lowered(form.zeros)
	if (added === "none" && zeros === "none") {
		return "none"
	}
	const groups = mapNonEmpty(form.groups, (g) => b.names.column(u.relation, g))
	const count = b.names.column(u.relation, form.count)
	const heading: NonEmptyReadonlyArray<string> = [...groups, count]
	const at = (rows: HeadedRows, column: string): string => `c${rows.heading.indexOf(column) + 1}`
	const positional = (rows: HeadedRows): ReadonlyArray<string> =>
		rows.heading.map((_, i) => `c${i + 1}`)
	const read = (rows: HeadedRows, alias: string) =>
		derived(namedQuery(rows.query, positional(rows)), alias, false)
	/** The added counts, read by three arms, computed once: a CTE of the query. */
	const addedName = "load_counted"
	const readAdded = (alias: string) => cteRefAs(addedName, alias)
	const storedAt = (alias: string, rows: HeadedRows): Expr =>
		notExists(writtenSublink, () =>
			simpleSelect(
				[],
				[{ kind: "table", table, alias: "s" }],
				[and(mapNonEmpty(groups, (g) => eq(col("s", g), col(alias, at(rows, g)))))]
			)
		)
	const arms =
		added === "none"
			? []
			: [
					core(
						[
							...groups.map((g) => target(col("a", at(added, g)))),
							target(binary("+", col("s", count), col("a", at(added, count))))
						],
						[readAdded("a"), { kind: "table", table, alias: "s" }],
						groups.map((g) => eq(col("s", g), col("a", at(added, g))))
					),
					core(
						[
							...groups.map((g) => target(col("a", at(added, g)))),
							target(col("a", at(added, count)))
						],
						[readAdded("a")],
						[storedAt("a", added)]
					)
				]
	const zeroArms =
		zeros === "none"
			? []
			: [
					core(
						[
							...groups.map((g) => target(col("z", at(zeros, g)))),
							target(lit.int(0, types.bigint))
						],
						[read(zeros, "z")],
						[
							storedAt("z", zeros),
							...(added === "none"
								? []
								: [
										notExists(writtenSublink, () =>
											simpleSelect(
												[],
												[readAdded("x")],
												[
													and(
														mapNonEmpty(groups, (g) =>
															eq(col("x", at(added, g)), col("z", at(zeros, g)))
														)
													)
												]
											)
										)
									])
						]
					)
				]
	const all = [...arms, ...zeroArms]
	if (!isNonEmpty(all)) {
		return "none"
	}
	const body = operandSelect(operandUnionAll(all))
	return {
		query:
			added === "none"
				? body
				: {
						...body,
						with: {
							kind: "ctes",
							recursive: false,
							ctes: [
								{
									name: addedName,
									materialized: "planner",
									query: namedQuery(added.query, positional(added))
								}
							]
						}
					},
		heading
	}
}

/**
 * A refill's delta as its session creates it (sql/ast.ts AddedTable): `load_document`, then `load_side` and the stored
 * relation's columns at their pg_catalog kinds, a text at the stored C collation. A heap, no key and no index, as every
 * session table of a load: an indexed ON COMMIT DELETE ROWS table rebuilds its index at COMMIT, which invalidates every
 * plan cached over it; each statement reads it whole.
 */
export const deltaAdded = (_source: DeriveSource, refill: SetRefill): AddedTable =>
	addedOf(refill.relation, refill.delta)

/**
 * A refill's staged derived rows as its session creates them (sql/ast.ts AddedTable), as `deltaAdded` gives its delta:
 * `load_document`, then the stored relation's columns; a heap the MERGE reads whole, its source.
 */
export const stagedAdded = (_source: DeriveSource, refill: SetRefill): AddedTable =>
	addedOf(refill.relation, refill.staged)

/** A table of a refill's (its delta, its staged rows) as an added table: its columns past `load_document` at their
 * pg_catalog kinds, a text at the stored C collation. */
const addedOf = (relation: string, table: SetRefill["delta"]): AddedTable => {
	const [, ...past] = table.columns
	const columns = past.map((c) => {
		const type = c.type
		if (type.kind !== "builtin" || type.array) {
			return defect(
				`column ${c.name} of ${table.table.name}, a table of the refill of ${relation}, held at a pg_catalog type a stage holds`
			)
		}
		return {
			name: c.name,
			kind: {
				type: { kind: "catalog" as const, type: { ...type, array: false as const } },
				collation: type.name === "text" ? cUtf8Collation : ("default" as const)
			}
		}
	})
	if (!isNonEmpty(columns)) {
		defect(`the columns of ${table.table.name}, a table of the refill of ${relation}`)
	}
	return { name: table.table.name, document: documentColumn, columns }
}
