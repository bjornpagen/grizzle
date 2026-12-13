/**
 * A judge's statement over a load's documents at once (load/checks.ts ruleChecks): the statement the judge runs over
 * one transaction's net write, lowered as it lowers it (physical/ddl/rules.ts loweredJudged), carried through every
 * document of an apply in one evaluation, each output row beside the document it holds of (`documentColumn`), so the
 * least document a law refuses is the least of them, every read whole, by hash joins, never a probe of a session
 * table (none holds an index, load/checks.ts temporaryTables).
 *
 * The witness order (load/types.ts DocOrdinal): document d is judged over the store and the documents before it, its
 * own rows its delta. So each query level of the statement holds one document, `d`:
 *
 * - its own, where it reads a delta (a CTE of `deltas`, every document's rows of one relation's side, each beside its
 *   document's ordinal), or a FROM item whose query holds one, which then delivers it beside its columns; two such in
 *   one level are one document's, their documents equal;
 * - else its enclosing level's, a sub-link's or a LATERAL item's correlation;
 * - else none, a level that reads no delta and no written relation.
 *
 * Each read of a relation the apply writes is its rows as they stand at any document, each beside the span of
 * documents it stands at (load/visible.ts `spanned`: an inserted relation's from the document its twin credits it to,
 * a refilled one's by its delta's sides, a stored row's at every document), read where the statement read the table,
 * standing at its level's `d` (`standsAt`).
 *
 * A level grouping its rows groups them by its document too, so an aggregate is one document's. A level whose `d`
 * would read a written relation at no document is an internal error naming it.
 *
 * Why this is the per-document evaluation exactly: it is the same statement, every sub-link kept as the judge wrote it,
 * evaluated at the same document; only the walk over the documents moves, from a LATERAL over them to each delta row's
 * own document, carried into each level as a correlation, so every row a sub-link reads stands or not at exactly the
 * document the walk would have bound. No sub-link is replaced by an aggregate of the documents its rows stand from:
 * that holds only where what it asks is monotone in the document and correlated by equalities alone, and fails for a
 * NOT EXISTS nested in an EXISTS, a key's `pk <>` correlation, an EXISTS over two written relations, and an aggregate
 * over rows a later document removes.
 *
 * Its cost: each sub-link reads a stored relation by its index at the correlation's values, O(log n) a row, and a
 * session table only as the hashed side of a join whose subtree reads no correlation, so PostgreSQL builds its hash
 * once and keeps it across the sub-link's runs: O(n log n) a statement, never a read of a session table per row.
 *
 * @module
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { type PhysicalNames, sessionTypeRef } from "#compiler/ir/physical.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import type { Written } from "#compiler/load/checks.ts"
import { stageOrdinals } from "#compiler/load/types.ts"
import {
	canonicalKey,
	type LevelColumn,
	type Visible,
	standsAt,
	rowsAt
} from "#compiler/load/visible.ts"
import {
	type Expr,
	type FromItem,
	type FromSource,
	type JoinStep,
	type NameKey,
	nameKey,
	type Cte,
	type OperandBody,
	type OperandSelect,
	builtinFunctions,
	type SelectCore,
	type SetOperand,
	targetColumnName,
	type With
} from "#compiler/sql/ast.ts"
import {
	amongCondition,
	and,
	col,
	derived,
	eq,
	gt,
	operandSelect,
	rewrittenInside,
	simpleSelect,
	targetAs
} from "#compiler/sql/build.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"

/** The column a delta's rows, and every level holding a document, deliver its document's ordinal under. */
export const documentColumn = stageOrdinals.document

/** What a statement is carried through the documents over: the relations the apply writes, by their tables, and the
 * deltas it reads, by their CTEs' names. */
export interface Carried {
	/** The law the statement judges, by its display name, which every internal error of it names. */
	readonly law: string
	/** The installation's names, which a change's map reads its relation's columns' session types by. */
	readonly names: PhysicalNames
	readonly written: ReadonlyMap<NameKey, Written>
	/** The deltas the statement reads, by their CTEs' names, each a written relation's side. */
	readonly deltas: ReadonlyMap<string, { readonly w: Written; readonly side: "added" | "removed" }>
}

/**
 * `statement` carried through every document (the module's doc): its rows, each its document's ordinal after its
 * columns (`documentColumn`). A statement whose top level holds no document is an internal error: every judge
 * statement reads a delta.
 */
export const throughDocuments = (statement: OperandSelect, c: Carried): OperandSelect => {
	const carried = new Carrier(c).select(statement, top, "delivered", noPush)
	return carried.held
		? carried.select
		: defect("a judge's statement that reads a delta at its top level")
}

/**
 * The level a query is carried under: the statement's top, which holds no document but its own, or a level within an
 * enclosing one whose document (`document`, an expression of the enclosing level) it reads where it holds none.
 */
type Outer = { readonly kind: "top" } | { readonly kind: "within"; readonly document: Expr }

/** The statement's top level (`Outer`). */
const top: Outer = { kind: "top" }

/** A level within one whose document is `document` (`Outer`). */
const within = (document: Expr): Outer => ({ kind: "within", document })

/** The refilled relation a level reads, where it reads one: its read's alias and the relation. */
type Refilled =
	| { readonly kind: "none" }
	| { readonly kind: "one"; readonly alias: string; readonly w: Written }

/** Whether a carried query's reader reads its document after its columns: a FROM item's and the statement's do, a
 * sub-link's never. */
type Deliver = "delivered" | "unread"

/** A query carried, and whether it holds a document (`documentColumn`, after its columns where it is delivered). */
interface Held<T> {
	readonly select: T
	readonly held: boolean
}

class Carrier {
	readonly #c: Carried
	/** The CTEs whose rows each hold a document: the deltas, and each of the statement's own CTEs that reads one. */
	readonly #documents: Set<string>
	#carriers = 0

	constructor(c: Carried) {
		this.#c = c
		this.#documents = new Set(c.deltas.keys())
	}

	/**
	 * `s` carried, its levels at `outer`, the enclosing level's document, where none of theirs holds one; each level
	 * holding its own delivering it after its columns where `deliver` says the reader reads it (a FROM item's query, the
	 * statement's), never a sub-link's, whose reader reads its columns as they are (EXISTS none, a scalar one its one).
	 */
	select(
		s: OperandSelect,
		outer: Outer,
		deliver: Deliver,
		pushed: Pushed
	): Held<OperandSelect> {
		const w = this.#with(s.with, outer)
		const body = this.#body(s.body, outer, deliver, pushed)
		return { select: { ...s, with: w, body: body.select }, held: body.held }
	}

	/**
	 * A statement's own WITH carried: each query CTE at `outer`, one holding a document delivering it after its columns
	 * and read thereafter as a delta is, its readers' levels taking their document from it; a CTE writing rows, which no
	 * judge's statement states, an internal error.
	 */
	#with(w: With, outer: Outer): With {
		if (w.kind === "none") {
			return w
		}
		return {
			...w,
			ctes: mapNonEmpty(w.ctes, (cte): Cte => {
				if (cte.query.kind !== "select") {
					return defect(`${this.#c.law}'s statement's CTE ${cte.name}, which writes rows`)
				}
				const carried = this.select(cte.query, outer, "delivered", noPush)
				if (carried.held) {
					this.#documents.add(cte.name)
				}
				return { ...cte, query: carried.select }
			})
		}
	}

	#body(
		body: OperandBody,
		outer: Outer,
		deliver: Deliver,
		pushed: Pushed
	): Held<OperandBody> {
		switch (body.kind) {
			case "core":
				return this.#core(body, outer, deliver, pushed)
			case "select":
				return this.select(body, outer, deliver, pushed)
			case "setOp": {
				if (body.op === "UNION ALL" && (body.rows === "disjoint" || body.rows === "certified")) {
					return defect(
						`a judge's statement's UNION ALL of set arms (${body.rows}), carried through a load's documents`
					)
				}
				const [a0, a1, ...more] = body.arms.map((arm) => this.#arm(arm, outer, deliver, pushed))
				if (
					a0 === undefined ||
					a1 === undefined ||
					[a1, ...more].some((arm) => arm.held !== a0.held)
				) {
					return defect(
						"a set operation of a judge's statement one of whose arms reads a delta and one not"
					)
				}
				const arms = [a0.select, a1.select, ...more.map((arm) => arm.select)] as const
				return {
					select:
						body.op === "UNION ALL"
							? {
									kind: "setOp",
									op: "UNION ALL",
									rows: body.rows === "oneRow" ? "oneRow" : "operand",
									arms
								}
							: { kind: "setOp", op: body.op, arms },
					held: a0.held
				}
			}
		}
	}

	/** An item delivering `document` (an enclosing level's) as a column of a level of its own, fenced apart, one row. */
	#carrierOf(document: Expr): { readonly item: FromSource; readonly document: LevelColumn } {
		this.#carriers += 1
		const alias = `load_d${this.#carriers}`
		return {
			item: derived(
				{ ...simpleSelect([targetAs(document, documentColumn)], [], []), fence: "barrier" },
				alias,
				false
			),
			document: { alias, column: documentColumn }
		}
	}

	#arm(
		arm: SetOperand,
		outer: Outer,
		deliver: Deliver,
		pushed: Pushed
	): Held<SetOperand> {
		if (arm.kind !== "core") {
			return this.select(arm, outer, deliver, pushed)
		}
		const carried = this.#core(arm, outer, deliver, pushed)
		return carried.select.kind === "core"
			? { select: carried.select, held: carried.held }
			: { select: operandSelect(carried.select), held: carried.held }
	}

	/**
	 * `core` carried (the module's doc): read as it stands where it reads no refilled relation; where it reads one, the
	 * union of the level reading the relation's rows standing at its document and the level reading, in their place, the
	 * rows a later document withdrew (`withdrawnRows`), UNION where the level is DISTINCT, UNION ALL where it is not, a key
	 * standing in at most one of them; a level aggregating a refilled relation, or reading two, an internal error.
	 */
	#core(
		core: SelectCore,
		outer: Outer,
		deliver: Deliver,
		pushed: Pushed
	): Held<OperandBody> {
		const kept = this.#level(core, outer, deliver, { kind: "none" }, pushed)
		if (kept.refilled.kind === "none") {
			return { select: kept.select, held: kept.held }
		}
		if (core.groupBy.length > 0 || aggregates(core)) {
			return defect(
				`a judge's statement level aggregating the refilled relation ${kept.refilled.w.table.name}, carried through a load's documents`
			)
		}
		const withdrawn = this.#level(
			core,
			outer,
			deliver,
			{ kind: "read", alias: kept.refilled.alias },
			pushed
		)
		const arms = [kept.select, withdrawn.select] as const
		return {
			select:
				core.distinct === false
					? { kind: "setOp", op: "UNION ALL", rows: "operand", arms }
					: { kind: "setOp", op: "UNION", arms },
			held: kept.held
		}
	}

	/**
	 * One level of `core` carried: every written relation it reads standing at its document (`standsAt`), but the read
	 * `withdrawn` names, where it names one, which reads the rows a later document withdrew from that refilled
	 * relation instead (`withdrawnRows`); and the refilled relation it reads, if any.
	 */
	#level(
		core: SelectCore,
		outer: Outer,
		deliver: Deliver,
		withdrawn: { readonly kind: "none" } | { readonly kind: "read"; readonly alias: string },
		pushed: Pushed
	): Held<SelectCore> & {
		readonly refilled: Refilled
	} {
		const own: Array<LevelColumn> = []
		/** The aliases this level's own FROM names, whose columns are its own and no enclosing level's. */
		const local0 = new Set(core.from.flatMap(aliasesOf))
		const atHere = (): Outer => (own[0] === undefined ? outer : within(columnOf(own[0])))
		/** The written relations this level reads, each by its read's alias, which stand at its document. */
		const standing: Array<{
			readonly alias: string
			readonly w: Written
			readonly on: "left" | "level"
		}> = []
		const refilled: Array<{ readonly alias: string; readonly w: Written }> = []
		/**
		 * The reads this level makes by one lookup of a change's map at the key its conditions bind (`rowsAt`), each in
		 * place of a read of a session table: every delta it reads but the one that drives it, at the delta's side, and
		 * a refilled relation's withdrawn rows, its delta's `removed` side, which stand at the documents before the one
		 * withdrawing them.
		 */
		const lookups: Array<{
			readonly alias: string
			readonly w: Written
			readonly side: "added" | "removed"
			readonly at: "document" | "before"
		}> = []
		/** Whether a delta already drives this level: a level of no enclosing one is driven by its first delta. */
		let driven = outer.kind === "within"
		const source = (s: FromSource, on: "left" | "level"): FromSource => {
			switch (s.kind) {
				case "cte": {
					const read = this.#c.deltas.get(s.name)
					if (read !== undefined && driven) {
						const alias = s.alias.kind === "as" ? s.alias.alias : s.name
						own.push({ alias, column: documentColumn })
						lookups.push({ alias, w: read.w, side: read.side, at: "document" })
						return s
					}
					driven = driven || read !== undefined
					if (this.#documents.has(s.name)) {
						own.push({
							alias: s.alias.kind === "as" ? s.alias.alias : s.name,
							column: documentColumn
						})
					}
					return s
				}
				case "derived": {
					const inner = this.select(
						s.query,
						s.lateral === false ? outer : atHere(),
						"delivered",
						pushedInto(core.where, s.alias, local0)
					)
					if (inner.held) {
						own.push({ alias: s.alias, column: documentColumn })
					}
					return { ...s, query: inner.select }
				}
				case "table": {
					const w = this.#c.written.get(nameKey(s.table))
					if (w === undefined) {
						return s
					}
					if (w.kind === "refilled") {
						refilled.push({ alias: s.alias, w })
						if (withdrawn.kind === "read" && s.alias === withdrawn.alias) {
							lookups.push({ alias: s.alias, w, side: "removed", at: "before" })
							return s
						}
					}
					standing.push({ alias: s.alias, w, on })
					return s
				}
				case "read":
				case "view":
				case "probe":
				case "transition":
				case "enclosing":
				case "function":
				case "arrays":
				case "values":
				case "context":
					return s
			}
		}
		const from = core.from.map((item): FromItem => {
			if (item.kind !== "joins") {
				return source(item, "level")
			}
			return {
				...item,
				first: source(item.first, "level"),
				steps: mapNonEmpty(item.steps, (step) => ({
					...step,
					source: source(step.source, step.kind === "left" ? "left" : "level")
				}))
			}
		})
		const [firstOwn, ...othersOwn] = own
		const first = firstOwn === undefined ? undefined : columnOf(firstOwn)
		const others = othersOwn.map(columnOf)
		const here: Outer = first === undefined ? outer : within(first)
		/** The equalities an enclosing level states of this level's outputs, stated here of the expressions they name. */
		const pushedHere = core.targets.flatMap((t) => {
			const name = targetColumnName(t)
			const value = name === undefined ? undefined : pushed.get(name)
			return value === undefined ? [] : [eq(t.expr, value)]
		})
		const document =
			first === undefined
				? []
				: [
						...others.map((d) => eq(first, d)),
						...(outer.kind === "top" ? [] : [eq(first, outer.document)])
					]
		const conditions = [...core.where, ...pushedHere, ...document]
		/**
		 * The document this level's written reads stand at, as a column of an item of the level: its own document's
		 * column where it reads one; else the enclosing level's, delivered by an item of its own, one row fenced apart
		 * (`(SELECT <document> OFFSET 0) AS load_dN`), where it reads a written relation; else none.
		 */
		const carrier =
			first === undefined && outer.kind === "within" && (standing.length > 0 || lookups.length > 0)
				? this.#carrierOf(outer.document)
				: undefined
		const levelDocument: LevelColumn | undefined = firstOwn ?? carrier?.document
		const atDocument = (what: string): LevelColumn =>
			levelDocument ?? defect(`${this.#c.law}'s statement reading ${what} at no document`)
		const standsOf = (alias: string, w: Written): Expr =>
			standsAt(visibleOf(this.#c.names, w), alias, atDocument(w.table.name))
		/** Every conjunct this level states: its WHERE's, the pushed and document equalities, and its joins' ONs. */
		const conjuncts = [
			...conditions,
			...from.flatMap((item) => (item.kind === "joins" ? item.steps.flatMap(onOf) : []))
		].flatMap(conjunctsOf)
		/** Each lookup's read, the map's rows at the key columns its conditions bind, LATERAL beside the items it reads. */
		const lookedUp = new Map(
			lookups.map((l): readonly [string, FromSource] => {
				const [k0, ...ks] = keyBound(conjuncts, l.alias, l.w)
				return [
					l.alias,
					derived(
						rowsAt(
							visibleOf(this.#c.names, l.w),
							l.side,
							k0 === undefined
								? defect(
										`${this.#c.law}'s statement reads ${l.w.table.name}'s change at a level whose conditions bind no column of its key, so it would be read whole for each row before it`
									)
								: [k0, ...ks]
						),
						l.alias,
						true
					)
				]
			})
		)
		const looked = (src: FromSource): FromSource => lookedUp.get(sourceAlias(src)[0] ?? "") ?? src
		/** Comma-joined lookups move after every other item, which their keys may read. */
		const lookedFrom = [
			...from.flatMap((item): ReadonlyArray<FromItem> =>
				item.kind === "joins"
					? [
							{
								...item,
								first: looked(item.first),
								steps: mapNonEmpty(item.steps, (step) => ({ ...step, source: looked(step.source) }))
							}
						]
					: looked(item) === item
						? [item]
						: []
			),
			...from.flatMap((item): ReadonlyArray<FromItem> =>
				item.kind !== "joins" && looked(item) !== item ? [looked(item)] : []
			)
		]
		/** A read that is a LEFT join step's source stands in that step's ON, where its rows are the join's. */
		const placed = lookedFrom.map((item): FromItem => {
			if (item.kind !== "joins") {
				return item
			}
			return {
				...item,
				steps: mapNonEmpty(item.steps, (step) => {
					const read = step.source.kind === "table" ? step.source.alias : undefined
					const left = standing.find((r) => r.on === "left" && r.alias === read)
					return step.kind === "left" && left !== undefined
						? { ...step, on: and([step.on, standsOf(left.alias, left.w)]) }
						: step
				})
			}
		})
		const stands = [
			...standing.flatMap(({ alias, w, on }) => (on === "level" ? [standsOf(alias, w)] : [])),
			...lookups.flatMap((l) =>
				l.at === "before"
					? [gt(col(l.alias, documentColumn), columnOf(atDocument("a refilled relation")))]
					: []
			)
		]
		const links = new SubLinks(this, here)
		const frame = {
			from: carrier === undefined ? placed : [carrier.item, ...placed],
			where: [
				...[...conditions, ...core.among.map(amongCondition)].map((e) => links.expr(e)),
				...stands
			],
			among: [],
			having: core.having.map((e) => links.expr(e)),
			groupBy:
				first !== undefined && (core.groupBy.length > 0 || aggregates(core))
					? [...core.groupBy.map((e) => links.expr(e)), first]
					: core.groupBy.map((e) => links.expr(e))
		}
		const delivered =
			first === undefined || deliver === "unread" ? [] : [targetAs(first, documentColumn)]
		const carried: SelectCore =
			core.distinct === false
				? {
						...core,
						...frame,
						targets: [
							...core.targets.map((t) => ({ ...t, expr: links.expr(t.expr) })),
							...delivered
						]
					}
				: {
						...core,
						...frame,
						targets: [
							...mapNonEmpty(core.targets, (t) => ({ ...t, expr: links.expr(t.expr) })),
							...delivered
						]
					}
		const [one, ...more] = refilled
		if (more.length > 0) {
			return defect(
				`a judge's statement level reading two refilled relations, ${refilled.map((r) => r.w.table.name).join(" and ")}, carried through a load's documents`
			)
		}
		return {
			select: carried,
			held: first !== undefined,
			refilled: one === undefined ? { kind: "none" } : { kind: "one", ...one }
		}
	}
}

/** The sub-links of one level, each query carried with the level's document as its enclosing one. */
class SubLinks extends Transform {
	readonly #carrier: Carrier
	readonly #at: Outer

	constructor(carrier: Carrier, at: Outer) {
		super(identityHooks)
		this.#carrier = carrier
		this.#at = at
	}

	override exprChildren(e: Expr): Expr {
		if (e.kind === "exists" || e.kind === "subquery") {
			return {
				...e,
				query: rewrittenInside(
					e.query,
					(q) => this.#carrier.select(q, this.#at, "unread", noPush).select
				)
			}
		}
		if (e.kind === "among") {
			return this.expr(amongCondition(e.among))
		}
		if (e.kind === "array") {
			return defect(`a judge's statement's ${e.kind} sub-link, carried through a load's documents`)
		}
		return super.exprChildren(e)
	}
}

/** Whether `core` aggregates its rows: a target or a HAVING conjunct calls an aggregate, its own, no sub-link's. */
const aggregates = (core: SelectCore): boolean => {
	let found = false
	const walk = new (class extends Transform {
		override exprChildren(e: Expr): Expr {
			if (e.kind === "exists" || e.kind === "subquery" || e.kind === "array") {
				return e
			}
			if (
				e.kind === "call" &&
				e.over === undefined &&
				e.fn.kind === "builtin" &&
				builtinFunctions[e.fn.name].reach === "rows"
			) {
				found = true
			}
			return super.exprChildren(e)
		}
	})(identityHooks)
	for (const e of [...core.targets.map((t) => t.expr), ...core.having]) {
		walk.expr(e)
	}
	return found
}

/** A level's document as the expression reading it. */
const columnOf = (d: LevelColumn): Expr => col(d.alias, d.column)

/** The aliases a FROM item names at its level: its source's, or every source's of a join. */
const aliasesOf = (item: FromItem): ReadonlyArray<string> =>
	item.kind === "joins"
		? [item.first, ...item.steps.map((step) => step.source)].flatMap(sourceAlias)
		: sourceAlias(item)

/** A source's alias at its level. */
const sourceAlias = (s: FromSource): ReadonlyArray<string> =>
	s.kind === "cte"
		? [s.alias.kind === "as" ? s.alias.alias : s.name]
		: "alias" in s
			? [s.alias]
			: []

/** The columns of an enclosing level `where` reads, at its own level (no sub-link's): each a column of no item of
 * `local`, each once. */
const outerColumns = (
	where: ReadonlyArray<Expr>,
	local: ReadonlySet<string>
): ReadonlyArray<{ readonly table: string; readonly column: string }> => {
	const found = new Map<string, { readonly table: string; readonly column: string }>()
	const walk = new (class extends Transform {
		override exprChildren(x: Expr): Expr {
			if (
				x.kind === "exists" ||
				x.kind === "subquery" ||
				x.kind === "array" ||
				x.kind === "among"
			) {
				return x
			}
			if (x.kind === "column" && x.table !== undefined && !local.has(x.table)) {
				found.set(`${x.table}.${x.column}`, { table: x.table, column: x.column })
			}
			return super.exprChildren(x)
		}
	})(identityHooks)
	for (const e of where) {
		walk.expr(e)
	}
	return [...found.values()]
}

/** Equalities an enclosing level states of a FROM item's outputs: each output column's name, and the value it equals. */
type Pushed = ReadonlyMap<string, Expr>

const noPush: Pushed = new Map()

/**
 * The equalities `where` (a level's) states between an output column of its FROM item `alias` and a value of no item of
 * its level (`local`), an enclosing level's: each the column's name and that value, which the item's own levels state
 * of the expression the column names (`#level` pushed), so a session table they read is joined by them at its own level.
 */
const pushedInto = (
	where: ReadonlyArray<Expr>,
	alias: string,
	local: ReadonlySet<string>
): Pushed => {
	const pushed = new Map<string, Expr>()
	for (const e of where) {
		if (e.kind !== "binary" || e.op !== "=") {
			continue
		}
		const sides = [
			[e.left, e.right],
			[e.right, e.left]
		] as const
		for (const [mine, value] of sides) {
			if (
				mine.kind === "column" &&
				mine.table === alias &&
				outerColumns([value], local).length > 0 &&
				readsOnlyEnclosing(value, local)
			) {
				pushed.set(mine.column, value)
			}
		}
	}
	return pushed
}

/** Whether `e` reads no column of an item of `local`, and no sub-link: a value of the enclosing levels alone. */
const readsOnlyEnclosing = (e: Expr, local: ReadonlySet<string>): boolean => {
	let only = true
	new (class extends Transform {
		override exprChildren(x: Expr): Expr {
			if (
				x.kind === "exists" ||
				x.kind === "subquery" ||
				x.kind === "array" ||
				x.kind === "among"
			) {
				only = false
				return x
			}
			if (x.kind === "column" && (x.table === undefined || local.has(x.table))) {
				only = false
			}
			return super.exprChildren(x)
		}
	})(identityHooks).expr(e)
	return only
}

/**
 * `w` as its map reads it (load/visible.ts Visible): its key's columns, each at its field's base carrier, whose jsonb
 * text is canonical (canonicalKey, an internal error naming the column where it is not), and its heading's columns at
 * the types its change holds them in.
 */
export const visibleOf = (names: PhysicalNames, w: Written): Visible => {
	const key = mapNonEmpty(w.relation.primary.fields, (f) =>
		canonicalKey(w.relation.name, f.column, baseOf(f.type).carrier)
	)
	const heading = mapNonEmpty(w.relation.heading, (f) => ({
		column: f.column,
		type: sessionTypeRef(names, f.type)
	}))
	return w.kind === "inserted"
		? { kind: "inserted", relation: w.relation.name, table: w.table, key, heading, twin: w.twin }
		: { kind: "refilled", relation: w.relation.name, table: w.table, key, heading, delta: w.delta }
}

/** A join step's ON, a conjunct of its level's conditions where it joins inner rows, none of a LEFT step's. */
const onOf = (step: JoinStep): ReadonlyArray<Expr> => (step.kind === "on" ? [step.on] : [])

/** An expression's conjuncts: an AND's, each in turn; any other expression itself. */
const conjunctsOf = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and" ? e.args.flatMap(conjunctsOf) : [e]

/**
 * The key columns of `w`'s read under `alias` that `conjuncts` bind: each with the value an equality states of it that
 * reads no column of the read itself, a whole key or any part of one (`rowsAt` reads the change's rows at them).
 */
const keyBound = (
	conjuncts: ReadonlyArray<Expr>,
	alias: string,
	w: Written
): ReadonlyArray<{ readonly column: string; readonly equals: Expr }> => {
	const bound = w.key.map((column) => {
		const equals = conjuncts.flatMap((e) => {
			if (e.kind !== "binary" || e.op !== "=") {
				return []
			}
			const [mine, other] =
				e.left.kind === "column" && e.left.table === alias && e.left.column === column
					? [e.left, e.right]
					: [e.right, e.left]
			return mine.kind === "column" &&
				mine.table === alias &&
				mine.column === column &&
				!readsAlias(other, alias)
				? [other]
				: []
		})
		return { column, equals: equals[0] }
	})
	return bound.flatMap((b) => (b.equals === undefined ? [] : [{ column: b.column, equals: b.equals }]))
}

/** Whether `e` reads a column of `alias`. */
const readsAlias = (e: Expr, alias: string): boolean => {
	let reads = false
	new (class extends Transform {
		override exprChildren(x: Expr): Expr {
			if (x.kind === "column" && x.table === alias) {
				reads = true
			}
			return super.exprChildren(x)
		}
	})(identityHooks).expr(e)
	return reads
}
