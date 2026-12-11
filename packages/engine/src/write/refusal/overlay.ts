/**
 * The overlay of a refused write: the state its statements would have left, laws unenforced, computed by one SELECT
 * over the stored state, never a write (CANON-REFUSAL; the design round research/agent-raw/f-put-2-canon and
 * research/agent-raw/canon-refusal/design).
 *
 * The pass rewrites the write's own statements, in their flight's order, into common table expressions of one query:
 *
 * - each table a statement writes is read, by every statement after the one before it, as its overlay: the stored table
 *   with the rows each earlier statement removed taken away and the rows it added put in, T_k = (T_{k-1} anti-join D_k
 *   at the primary key) UNION ALL A_k, a removal taking away every row at the key of a row it removes, as the settled
 *   would-be state's put and delete do (research/agent-raw/f-put-2-canon/definition), every column at its base type, a STORED generated one computed as its installation generates it
 *   (write/refusal/tables.ts), so a later statement reads what an earlier one left, as the flight's own statements do;
 *   a view over such a table is read as its query over the overlay;
 * - each data-modifying CTE becomes the SELECT of the rows it would have changed, over the overlays the statement
 *   started from (every part of one statement reads one state, as PostgreSQL's data-modifying CTEs do): an INSERT adds
 *   each request no row of its table meets, a row meeting it as its relation's insertions meet one (ir/law.ts Inserts:
 *   an exact repeat, or any row at the primary key of a raced relation), every other request added beside the row it
 *   meets, whose key's law the pass judges apart; an ON CONFLICT DO UPDATE replaces the row it meets where its WHERE
 *   holds; an UPDATE replaces each row it reaches; a DELETE removes each row it reaches; and each RETURNING row is
 *   computed as PostgreSQL returns it, so the statement's other parts read what the flight's did;
 * - every refusal a statement raises is read as never raised (write/refusal.ts sourcedRefusalGuard), its guard true;
 * - every cast to a domain is a cast to the domain's base, which checks nothing;
 * - every carrier a statement fills (write/carriers/carriers.ts carrierStash) is a CTE of the values it set, and every
 *   later read of its setting a read of that CTE, so the query's order is the flight's.
 *
 * A placeholder of the pass is a slot of the flight (lower/conservative/types.ts WriteParamSlot), each slot one
 * placeholder however many statements read it, as the flight's function takes each slot once
 * (write/program/flight-function.ts): the pass binds the call's value of each slot it reads.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { renumberingHooks } from "#compiler/lower/parts.ts"
import {
	ctesBefore,
	type Cte,
	type CteBody,
	type Delete,
	type Dml,
	type Expr,
	type FromItem,
	type FromSource,
	type Insert,
	insertName,
	isValuesTarget,
	type Merge,
	type NameKey,
	nameKey,
	type OperandSelect,
	type Select,
	selectColumns,
	type SelectCore,
	type Target,
	targetColumnName,
	type Update
} from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	col,
	desc,
	core,
	countStar,
	cte,
	cteRefAs,
	derived,
	eq,
	grouped,
	lit,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	provedCore,
	rowCount,
	select,
	simpleSelect,
	subquery,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { settingCarrier } from "#compiler/sql/carriers.ts"
import {
	identityHooks,
	placeholderReadings,
	Transform,
	transformSelect,
	transformStatement
} from "#compiler/sql/transform.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { refusalFunctionName } from "#compiler/write/refusal.ts"
import type { PassCatalog, PassColumn, PassTable } from "#compiler/write/refusal/tables.ts"

/** A statement of a write's flight as the pass reads it: its AST before binding, and the slot each placeholder $n holds,
 * `slots[n - 1]`. */
export interface PassStatement {
	readonly ast: Dml
	readonly slots: ReadonlyArray<WriteParamSlot>
}

/**
 * A written table after the last statement, each CTE of its columns, its table's: its state (`cte`), its stored rows at
 * no primary key a removed row holds UNION ALL its added rows; the rows the write added and no later statement removed
 * at their key (`added`); and every row a statement removed (`removed`), each none where the write added or removed
 * none.
 */
export interface PassState {
	readonly table: PassTable
	readonly cte: string
	readonly added: string | undefined
	readonly removed: string | undefined
}

/** The overlay of a flight (see the header): its CTEs, in order, and the state each table it writes is left in. */
export interface OverlayPass {
	readonly ctes: ReadonlyArray<Cte>
	readonly states: ReadonlyMap<NameKey, PassState>
	/** The slot each placeholder $n of the pass holds, `slots[n - 1]` (see the header). */
	readonly slots: ReadonlyArray<WriteParamSlot>
}

/** The rows one part of a data-modifying statement adds to or removes from its table: a query of its columns. */
interface Part {
	readonly key: NameKey
	readonly side: "added" | "removed"
	readonly query: OperandSelect
}

/**
 * A table's change so far (Overlay #advance): the CTE of the rows the statements so far added that no later one removed
 * at their primary key, and the CTE of every row they removed, each none where no statement added or removed one.
 */
interface Change {
	readonly added: string | undefined
	readonly removed: string | undefined
}

/** What a data-modifying CTE becomes: the query of its RETURNING rows, and its parts' rows. */
interface Changed {
	readonly returning: OperandSelect
	readonly parts: ReadonlyArray<Part>
}

/**
 * The union of `arms`, each a copy of its own: the printer builds each place of a statement's tree once
 * (sql/scope.ts), so no two places share one node, where the pass reads one request or one state at many.
 */
const unionOf = (arms: NonEmptyReadonlyArray<OperandSelect>): OperandSelect => {
	const [first, ...rest] = mapNonEmpty(arms, (arm) => structuredClone(arm))
	return operandSelect(operandUnionAll([first, ...rest]))
}

/** The alias the pass reads a met or a replaced row under, and a request under. */
const metAlias = "__met"
const requestAlias = "__request"

/** `expr` of no value of its own type, NULL: NULLIF of it and itself. */
const nothingLike = (expr: Expr): Expr => ({ kind: "nullif", expr, absent: expr })

/** The RETURNING targets of `targets`, each read over a row of the old and the new side by `read`. */
const returningTargets = (targets: ReadonlyArray<Target>, read: Transform): ReadonlyArray<Target> =>
	targets.map((t, at) =>
		targetAs(
			read.expr(t.expr),
			targetColumnName(t) ?? defect(`RETURNING target ${String(at)} is named`)
		)
	)

/** A table's columns, each at its base type, read off `alias`. */
const columnsOf = (table: PassTable, alias: string): ReadonlyArray<Target> =>
	table.columns.map((c) =>
		targetAs({ kind: "cast", expr: col(alias, c.name), type: c.type }, c.name)
	)

/**
 * The value of each column of a row of `table` whose plain columns are `plain` (by name): a plain column's own, and a
 * generated one's generation over them, a partial one's guarded by its selection, NULL elsewhere.
 */
const rowValues = (
	table: PassTable,
	plain: (column: PassColumn) => Expr
): ReadonlyMap<string, Expr> => {
	const plains = new Map<string, Expr>()
	for (const c of table.columns) {
		if (c.generation.kind === "plain") {
			plains.set(c.name, plain(c))
		}
	}
	const over = new Transform({
		...identityHooks,
		expr: (e) =>
			e.kind === "column" && e.table === undefined
				? defined(plains.get(e.column), `the plain column ${e.column} a generation reads`)
				: e
	})
	const values = new Map<string, Expr>()
	for (const c of table.columns) {
		const g = c.generation
		switch (g.kind) {
			case "plain":
				values.set(c.name, defined(plains.get(c.name), "a plain column's value"))
				break
			case "stored":
				values.set(c.name, over.expr(g.expr))
				break
			case "partial": {
				const value = over.expr(g.expr)
				values.set(c.name, {
					kind: "case",
					whens: [{ when: over.expr(g.when), result: value }],
					else: nothingLike(value)
				})
				break
			}
		}
	}
	return values
}

/** A row's columns as targets, each its value at its column's base type. */
const rowTargets = (table: PassTable, values: ReadonlyMap<string, Expr>): ReadonlyArray<Target> =>
	table.columns.map((c) =>
		targetAs(
			{ kind: "cast", expr: defined(values.get(c.name), `the value of ${c.name}`), type: c.type },
			c.name
		)
	)

/** Equality of the row read under `alias` with `values` at each of `columns`. */
const equalAt = (
	alias: string,
	columns: ReadonlyArray<string>,
	values: (column: string) => Expr
): ReadonlyArray<Expr> => columns.map((c) => eq(col(alias, c), values(c)))

/** The carrier setting a literal argument names, none for any other argument (sql/carriers.ts settingCarrier). */
const carrierSettingOf = (arg: Expr | undefined): string | undefined =>
	arg?.kind === "literal" &&
	arg.value.kind === "text" &&
	settingCarrier(arg.value.value) !== undefined
		? arg.value.value
		: undefined

/** The overlay compiler of one flight (see the header). */
class Overlay {
	readonly #catalog: PassCatalog
	/** Each table some statement of the flight writes, by key. */
	readonly #written: ReadonlySet<NameKey>
	readonly #ctes: Array<Cte> = []
	/** Each written table's current state, its CTE; a table no statement wrote yet is its stored rows. */
	readonly #state = new Map<NameKey, string>()
	/** Each written table's change so far (`#advance`). */
	readonly #changes = new Map<NameKey, Change>()
	/** Each carrier setting a statement filled, as a later statement reads its value. */
	readonly #carriers = new Map<string, Expr>()
	#fresh = 0

	constructor(catalog: PassCatalog, written: ReadonlySet<NameKey>) {
		this.#catalog = catalog
		this.#written = written
	}

	/** Each slot a statement reads, by its text, with its placeholder's number among the flight's slots. */
	readonly #slots = new Map<string, { readonly slot: WriteParamSlot; readonly number: number }>()

	/** The number of `slot`'s placeholder: one per slot, in the order the statements first read them. */
	#slot(slot: WriteParamSlot): number {
		const key = canonicalTextOf(slot)
		const known = this.#slots.get(key)
		if (known !== undefined) {
			return known.number
		}
		const number = this.#slots.size + 1
		this.#slots.set(key, { slot, number })
		return number
	}

	#name(what: string): string {
		this.#fresh += 1
		return `__pass${String(this.#fresh)}_${what}`
	}

	#table(key: NameKey): PassTable {
		return defined(this.#catalog.table(key), "the refusal pass reads every table a write writes")
	}

	/** The current state of written table `key` read under `alias`: its CTE, or its stored rows at base types. */
	stateAs(key: NameKey, alias: string): FromSource {
		const state = this.#state.get(key)
		if (state !== undefined) {
			return cteRefAs(state, alias)
		}
		const t = this.#table(key)
		const stored = "__stored"
		return derived(
			simpleSelect(columnsOf(t, stored), [{ kind: "table", table: t.name, alias: stored }], []),
			alias,
			false
		)
	}

	/** The pass's transform of the k-th statement's parts: `top`, its WITH's CTE names, each read as `prefix` names it. */
	#transform(prefix: string, top: ReadonlySet<string>): Transform {
		const catalog = this.#catalog
		const self: { t: Transform | undefined } = { t: undefined }
		const t = (): Transform => defined(self.t, "the transform")
		const replaceSource = (source: FromSource): FromSource | undefined => {
			switch (source.kind) {
				case "table":
				case "read": {
					const key = nameKey(source.table)
					if (this.#written.has(key)) {
						return this.stateAs(key, source.alias)
					}
					const view = catalog.view(key)
					return view === undefined ? undefined : derived(t().setQuery(view), source.alias, false)
				}
				case "view": {
					const view = catalog.view(nameKey(source.view))
					return view === undefined ? undefined : derived(t().setQuery(view), source.alias, false)
				}
				case "probe": {
					const key = nameKey(source.table)
					if (!this.#written.has(key)) {
						return undefined
					}
					const inner = source.inner
					const where = [
						...source.by.columns.map((c): Expr => {
							const left: Expr =
								c.key.kind === "column" ? col(inner, c.key.column) : t().expr(c.key.expr)
							return { kind: "binary", op: "=", left, right: t().expr(c.value), schema: c.schema }
						}),
						...source.filter.map(t().expr)
					]
					const body = core(
						source.columns.map((c) => targetAs(col(inner, c.read), c.as)),
						[this.stateAs(key, inner)],
						where
					)
					const tail = (): Pick<OperandSelect, "orderBy" | "limit"> => {
						const by = source.by
						switch (by.kind) {
							case "key":
							case "arbiter":
								return { orderBy: [], limit: rowCount(lit.int(1, types.bigint)) }
							case "rows":
								return { orderBy: [], limit: { kind: "all" } }
							case "group":
								return {
									orderBy: by.order.map((c) => asc(col(inner, c))),
									limit: { kind: "all" }
								}
							case "last":
								return {
									orderBy: by.order.map((c) => desc(col(inner, c))),
									limit: rowCount(lit.int(1, types.bigint))
								}
						}
					}
					const probed: OperandSelect = { ...operandSelect(body), ...tail() }
					return derived(probed, source.alias, true)
				}
				case "cte":
					return top.has(source.name)
						? {
								...source,
								name: `${prefix}${source.name}`,
								alias:
									source.alias.kind === "own" ? { kind: "as", alias: source.name } : source.alias
							}
						: undefined
				case "enclosing":
				case "transition":
				case "derived":
				case "function":
				case "arrays":
				case "values":
				case "context":
					return undefined
			}
		}
		const expr = (e: Expr): Expr => {
			if (e.kind !== "call") {
				return e
			}
			const fn = e.fn
			if (fn.kind === "qualified" && fn.name === refusalFunctionName) {
				return lit.bool(false)
			}
			const [setting, value] = e.args
			const name = carrierSettingOf(setting)
			if (fn.kind !== "builtin" || name === undefined) {
				return e
			}
			if (fn.name === "set_config") {
				return defined(value, "a carrier's set_config sets a value")
			}
			if (fn.name === "current_setting") {
				return defined(
					this.#carriers.get(name),
					`the refusal pass reads the carrier ${name} after a statement fills it`
				)
			}
			return e
		}
		/** A core that sets carriers (write/carriers/carriers.ts carrierStash) is also a CTE of its values, each its
		 * setting's, which every later read of the setting reads. */
		const coreHook = (c: SelectCore, original: SelectCore): SelectCore => {
			const filled = original.targets.flatMap((target, at) => {
				const e = target.expr
				if (e.kind !== "call" || e.fn.kind !== "builtin" || e.fn.name !== "set_config") {
					return []
				}
				const name = carrierSettingOf(e.args[0])
				return name === undefined ? [] : [{ name, at }]
			})
			if (filled.length === 0) {
				return c
			}
			const fill = this.#name("fill")
			const values = c.targets.map((target, at) => targetAs(target.expr, `v${String(at)}`))
			this.#pending.push(
				cte(
					fill,
					structuredClone(
						operandSelect({ ...c, distinct: false, rows: "operand", targets: values })
					)
				)
			)
			for (const { name, at } of filled) {
				this.#carriers.set(
					name,
					subquery(writtenSublink, () =>
						simpleSelect([targetAs(col(fill, `v${String(at)}`), "v")], [cteRefAs(fill, fill)], [])
					)
				)
			}
			return c
		}
		self.t = new Transform({
			...identityHooks,
			replaceSource,
			expr,
			core: coreHook,
			typeRef: (type: TypeRef) => catalog.base(type)
		})
		return self.t
	}

	/** CTEs a statement's transform made beside its own (carrier fills), placed after its CTEs. */
	readonly #pending: Array<Cte> = []

	/** The k-th statement, `statement`, each placeholder numbered as its slot's (`#slot`): its CTEs, then its changes'
	 * overlay. */
	statement(k: number, statement: PassStatement): void {
		const prefix = `__s${String(k)}_`
		const ast = transformStatement(
			statement.ast,
			renumberingHooks((n) =>
				this.#slot(defined(statement.slots[n - 1], `the slot of placeholder $${String(n)}`))
			)
		)
		const ctes = ast.with.kind === "ctes" ? ast.with.ctes : []
		const top = new Set(ctes.map((c) => c.name))
		const transform = this.#transform(prefix, top)
		const parts: Array<Part> = []
		const place = (name: string, body: CteBody, materialized: Cte["materialized"]): void => {
			if (body.kind === "select") {
				this.#ctes.push({ name, materialized, query: structuredClone(transform.cteBody(body)) })
				return
			}
			const changed = this.#changed(body, transform)
			this.#ctes.push({
				name,
				materialized: "MATERIALIZED",
				query: structuredClone(changed.returning)
			})
			appendAll(parts, changed.parts)
		}
		for (const c of ctes) {
			place(`${prefix}${c.name}`, unwithed(c.query), c.materialized)
		}
		switch (ast.kind) {
			case "select":
				transform.setQuery({ ...ast, with: { kind: "none" } })
				break
			case "insert":
			case "update":
			case "delete":
			case "merge":
				place(`${prefix}main`, { ...ast, with: { kind: "none" } }, "MATERIALIZED")
				break
		}
		appendAll(this.#ctes, this.#pending.splice(0))
		this.#advance(parts)
	}

	/**
	 * Each table `parts` change, its change so far and its state after them. Its rows removed so far are every row any
	 * statement removed (`removed`, the earlier ones UNION ALL these), and its rows added so far those an earlier
	 * statement added that these leave at their primary key, UNION ALL the rows these add (`added`); its state is its
	 * stored rows at no key a removed row holds, UNION ALL its added rows. So a table's state after the k-th statement
	 * is the iterated one, T_k = (T_{k-1} anti-join D_k at the primary key) UNION ALL A_k: a stored row is in both
	 * exactly where no statement removed a row at its key, and a row the j-th statement added exactly where no statement
	 * after it did.
	 */
	#advance(parts: ReadonlyArray<Part>): void {
		const keys = [...new Set(parts.map((p) => p.key))]
		for (const key of keys) {
			const t = this.#table(key)
			const before = this.#changes.get(key)
			const rowsOf = (name: string, alias: string, where: ReadonlyArray<Expr>): OperandSelect =>
				simpleSelect(columnsOf(t, alias), [cteRefAs(name, alias)], where)
			/** The union of `arms` as a CTE of its own, none for no arm. */
			const cteOf = (what: string, arms: ReadonlyArray<OperandSelect>): string | undefined => {
				if (!isNonEmpty(arms)) {
					return undefined
				}
				const name = this.#name(what)
				this.#ctes.push({ name, materialized: "MATERIALIZED", query: unionOf(arms) })
				return name
			}
			const own = (s: Part["side"]): ReadonlyArray<OperandSelect> =>
				parts.filter((p) => p.key === key && p.side === s).map((p) => p.query)
			/** The rows read under `alias` at no primary key a row of the CTE `removing` holds. */
			const unremoved = (removing: string | undefined, alias: string): ReadonlyArray<Expr> =>
				removing === undefined
					? []
					: [
							notExists(writtenSublink, () =>
								simpleSelect(
									[targetAs(lit.int(1, types.integer), "one")],
									[cteRefAs(removing, "__removing")],
									equalAt("__removing", t.primary, (c) => col(alias, c))
								)
							)
						]
			const removedNow = cteOf("removed", own("removed"))
			const removed =
				before?.removed === undefined || removedNow === undefined
					? (removedNow ?? before?.removed)
					: cteOf("removedAll", [
							rowsOf(before.removed, "__removed", []),
							rowsOf(removedNow, "__removed", [])
						])
			const addedNow = own("added")
			const added =
				before?.added === undefined
					? cteOf("added", addedNow)
					: removedNow === undefined && !isNonEmpty(addedNow)
						? before.added
						: cteOf("addedAll", [
								rowsOf(before.added, "__added", unremoved(removedNow, "__added")),
								...addedNow
							])
			this.#changes.set(key, { added, removed })
			const stored = "__stored"
			const kept = simpleSelect(
				columnsOf(t, stored),
				[{ kind: "table", table: t.name, alias: stored }],
				unremoved(removed, stored)
			)
			const state = this.#name("state")
			this.#ctes.push({
				name: state,
				materialized: "NOT MATERIALIZED",
				query: unionOf([kept, ...(added === undefined ? [] : [rowsOf(added, "__added", [])])])
			})
			this.#state.set(key, state)
		}
	}

	/** A data-modifying CTE's body, transformed by `transform`, as the rows it changes (see the header). */
	#changed(body: Exclude<CteBody, { readonly kind: "select" }>, transform: Transform): Changed {
		switch (body.kind) {
			case "insert":
				return this.#inserted(body, transform)
			case "update":
				return this.#updated(body, transform)
			case "delete":
				return this.#deleted(body, transform)
			case "merge":
				return this.#merged(body, transform)
		}
	}

	#inserted(raw: Insert, transform: Transform): Changed {
		const key = nameKey(raw.table)
		const t = this.#table(key)
		/** The INSERT's own arbitration of a request a stored row repeats is the pass's to make: its arbiter probes of its
		 * own table reach no row, so every request reaches the pass (write/insert/protocol.ts storedRepeat). */
		const unarbitrated = new Transform({
			...identityHooks,
			fromSource: (s) =>
				s.kind === "probe" && s.by.kind === "arbiter" && nameKey(s.table) === key
					? { ...s, filter: [...s.filter, lit.bool(false)] }
					: s
		})
		const i: Insert = transform.insert(
			raw.source.kind === "query"
				? { ...raw, source: { kind: "query", query: unarbitrated.setQuery(raw.source.query) } }
				: raw
		)
		const requests: FromSource = isValuesTarget(i)
			? { kind: "values", rows: i.source.rows, alias: requestAlias, columns: i.columns }
			: derived(i.source.query, requestAlias, false)
		const outputs = isValuesTarget(i) ? i.columns : selectColumns(i.source.query)
		const stated = new Map(
			i.columns.map((c, at) => [c, col(requestAlias, defined(outputs[at], "an INSERT's column"))])
		)
		const values = rowValues(t, (c) =>
			defined(
				stated.get(c.name),
				`the INSERT into ${t.name.name} states its plain column ${c.name}`
			)
		)
		const valueOf = (c: string): Expr => defined(values.get(c), `the value of ${c}`)
		const alias = insertName(i)
		/** RETURNING over an inserted row: the target's row is the new one, `old` none. */
		const insertedReturning = new Transform({
			...identityHooks,
			expr: (e) => {
				if (e.kind === "column" && e.table === alias) {
					return valueOf(e.column)
				}
				if (e.kind === "returning") {
					return e.side === "new" ? valueOf(e.column) : nothingLike(valueOf(e.column))
				}
				return e
			}
		})
		const conflict = i.onConflict
		const action = conflict.kind === "none" ? undefined : conflict.action
		/** Where a row of the table meets a request: at the arbiter an ON CONFLICT DO UPDATE names; else as the
		 * relation's insertions meet one (see the header). */
		const meets: ReadonlyArray<Expr> =
			conflict.kind === "columns" && action?.kind === "doUpdate"
				? equalAt(metAlias, conflict.columns, valueOf)
				: t.inserts === "race"
					? equalAt(metAlias, t.primary, valueOf)
					: equalAt(metAlias, [...stated.keys()], valueOf)
		const met = (): FromSource =>
			derived(
				{
					...simpleSelect(columnsOf(t, metAlias), [this.stateAs(key, metAlias)], meets),
					limit: rowCount(lit.int(1, types.bigint))
				},
				metAlias,
				true
			)
		const unmet = notExists(writtenSublink, () =>
			simpleSelect(
				[targetAs(lit.int(1, types.integer), "one")],
				[this.stateAs(key, metAlias)],
				meets
			)
		)
		const added: Part = {
			key,
			side: "added",
			query: simpleSelect(rowTargets(t, values), [requests], [unmet])
		}
		const returningOf = (targets: ReadonlyArray<Target>): OperandSelect => unionOf(arms(targets))
		const arms = (targets: ReadonlyArray<Target>): NonEmptyReadonlyArray<OperandSelect> => {
			const inserted = simpleSelect(
				[
					targetAs(lit.int(1, types.integer), "__arm"),
					...returningTargets(targets, insertedReturning)
				],
				[requests],
				[unmet]
			)
			if (action?.kind === "doSelect") {
				const metRow = new Transform({
					...identityHooks,
					expr: (e) =>
						(e.kind === "column" && e.table === alias) || e.kind === "returning"
							? col(metAlias, e.column)
							: e
				})
				return [
					inserted,
					simpleSelect(
						[targetAs(lit.int(2, types.integer), "__arm"), ...returningTargets(targets, metRow)],
						[requests, met()],
						[]
					)
				]
			}
			return [inserted]
		}
		if (action?.kind === "doUpdate") {
			const updated = this.#upserted(i, t, key, values, alias)
			return {
				returning: dropArm(
					unionOf(
						appendNonEmpty(
							arms(i.returning),
							simpleSelect(
								[
									targetAs(lit.int(3, types.integer), "__arm"),
									...returningTargets(i.returning, updated.returning)
								],
								[requests, updated.source],
								updated.where
							)
						)
					),
					i.returning
				),
				parts: [
					added,
					{
						key,
						side: "added",
						query: simpleSelect(updated.added, [requests, updated.source], updated.where)
					},
					{
						key,
						side: "removed",
						query: simpleSelect(columnsOf(t, metAlias), [requests, updated.source], updated.where)
					}
				]
			}
		}
		return { returning: dropArm(returningOf(i.returning), i.returning), parts: [added] }
	}

	/** An ON CONFLICT DO UPDATE's rows (`#inserted`): the row each request meets at its arbiter where its WHERE holds,
	 * and that row with its SET applied, each over the request as EXCLUDED. */
	#upserted(
		i: Insert,
		t: PassTable,
		key: NameKey,
		requested: ReadonlyMap<string, Expr>,
		alias: string
	): {
		readonly source: FromSource
		readonly where: ReadonlyArray<Expr>
		readonly added: ReadonlyArray<Target>
		readonly returning: Transform
	} {
		const conflict = i.onConflict
		if (conflict.kind !== "columns" || conflict.action.kind !== "doUpdate") {
			return defect("an upsert's arbiter is its columns, and its action DO UPDATE")
		}
		const action = conflict.action
		const over = new Transform({
			...identityHooks,
			expr: (e) => {
				if (e.kind === "column" && e.table === alias) {
					return col(metAlias, e.column)
				}
				if (e.kind === "excluded") {
					return defined(requested.get(e.column), `EXCLUDED.${e.column}`)
				}
				return e
			}
		})
		const set = new Map(action.set.map((a) => [a.column, over.expr(a.value)]))
		const values = rowValues(t, (c) => set.get(c.name) ?? col(metAlias, c.name))
		const valueOf = (c: string): Expr => defined(values.get(c), `the value of ${c}`)
		const source = derived(
			{
				...simpleSelect(
					columnsOf(t, metAlias),
					[this.stateAs(key, metAlias)],
					equalAt(metAlias, conflict.columns, (c) =>
						defined(requested.get(c), `the arbiter's ${c}`)
					)
				)
			},
			metAlias,
			true
		)
		return {
			source,
			where: action.where.map(over.expr),
			added: rowTargets(t, values),
			returning: new Transform({
				...identityHooks,
				expr: (e) => {
					if (e.kind === "column" && e.table === alias) {
						return valueOf(e.column)
					}
					if (e.kind === "returning") {
						return e.side === "new" ? valueOf(e.column) : col(metAlias, e.column)
					}
					return e
				}
			})
		}
	}

	#updated(raw: Update, transform: Transform): Changed {
		const u = transform.update(raw)
		const key = nameKey(u.table)
		const t = this.#table(key)
		const set = new Map(u.set.map((a) => [a.column, a.value]))
		const values = rowValues(t, (c) => set.get(c.name) ?? col(u.alias, c.name))
		const valueOf = (c: string): Expr => defined(values.get(c), `the value of ${c}`)
		const from: ReadonlyArray<FromItem> = [this.stateAs(key, u.alias), ...u.from]
		const returning = new Transform({
			...identityHooks,
			expr: (e) => {
				if (e.kind === "column" && e.table === u.alias) {
					return valueOf(e.column)
				}
				if (e.kind === "returning") {
					return e.side === "new" ? valueOf(e.column) : col(u.alias, e.column)
				}
				return e
			}
		})
		return {
			returning: simpleSelect(returningTargets(u.returning, returning), from, u.where),
			parts: [
				{ key, side: "added", query: simpleSelect(rowTargets(t, values), from, u.where) },
				{ key, side: "removed", query: simpleSelect(columnsOf(t, u.alias), from, u.where) }
			]
		}
	}

	#deleted(raw: Delete, transform: Transform): Changed {
		const d = transform.delete(raw)
		const key = nameKey(d.table)
		const t = this.#table(key)
		const from: ReadonlyArray<FromItem> = [this.stateAs(key, d.alias), ...d.using]
		const returning = new Transform({
			...identityHooks,
			expr: (e) =>
				e.kind === "returning"
					? e.side === "old"
						? col(d.alias, e.column)
						: nothingLike(col(d.alias, e.column))
					: e
		})
		return {
			returning: simpleSelect(returningTargets(d.returning, returning), from, d.where),
			parts: [{ key, side: "removed", query: simpleSelect(columnsOf(t, d.alias), from, d.where) }]
		}
	}

	#merged(raw: Merge, transform: Transform): Changed {
		const m = transform.merge(raw)
		const key = nameKey(m.table)
		const t = this.#table(key)
		const target = this.stateAs(key, m.alias)
		const parts: Array<Part> = []
		const returning: Array<OperandSelect> = []
		/** The conditions of the WHEN clauses of `match` before the one at `at`, none of which may hold. */
		const earlier = (match: string, at: number): ReadonlyArray<Expr> =>
			m.whens
				.slice(0, at)
				.filter((w) => w.match === match)
				.map((w) => not(isNonEmpty(w.condition) ? and(w.condition) : lit.bool(true)))
		const pair: ReadonlyArray<FromItem> = [target, m.using]
		for (const [at, when] of m.whens.entries()) {
			const holds = [...when.condition, ...earlier(when.match, at)]
			switch (when.match) {
				case "MATCHED":
				case "NOT MATCHED BY SOURCE": {
					const from: ReadonlyArray<FromItem> = when.match === "MATCHED" ? pair : [target]
					const where: ReadonlyArray<Expr> =
						when.match === "MATCHED"
							? [m.on, ...holds]
							: [
									notExists(writtenSublink, () =>
										simpleSelect([targetAs(lit.int(1, types.integer), "one")], [m.using], [m.on])
									),
									...holds
								]
					const action = when.action
					switch (action.kind) {
						case "doNothing":
							break
						case "delete":
							parts.push({
								key,
								side: "removed",
								query: simpleSelect(columnsOf(t, m.alias), from, where)
							})
							returning.push(
								simpleSelect(
									returningTargets(
										m.returning,
										new Transform({
											...identityHooks,
											expr: (e) =>
												e.kind === "returning"
													? e.side === "old"
														? col(m.alias, e.column)
														: nothingLike(col(m.alias, e.column))
													: e
										})
									),
									from,
									where
								)
							)
							break
						case "update": {
							const set = new Map(action.set.map((a) => [a.column, a.value]))
							const values = rowValues(t, (c) => set.get(c.name) ?? col(m.alias, c.name))
							const valueOf = (c: string): Expr => defined(values.get(c), `the value of ${c}`)
							parts.push({
								key,
								side: "removed",
								query: simpleSelect(columnsOf(t, m.alias), from, where)
							})
							parts.push({
								key,
								side: "added",
								query: simpleSelect(rowTargets(t, values), from, where)
							})
							returning.push(
								simpleSelect(
									returningTargets(
										m.returning,
										new Transform({
											...identityHooks,
											expr: (e) => {
												if (e.kind === "column" && e.table === m.alias) {
													return valueOf(e.column)
												}
												if (e.kind === "returning") {
													return e.side === "new" ? valueOf(e.column) : col(m.alias, e.column)
												}
												return e
											}
										})
									),
									from,
									where
								)
							)
							break
						}
					}
					break
				}
				case "NOT MATCHED": {
					const action = when.action
					if (action.kind === "doNothing") {
						break
					}
					const from: ReadonlyArray<FromItem> = [m.using]
					const where = [
						notExists(writtenSublink, () =>
							simpleSelect([targetAs(lit.int(1, types.integer), "one")], [target], [m.on])
						),
						...holds
					]
					const row =
						action.kind === "insert"
							? new Map(action.row.map((a) => [a.column, a.value]))
							: new Map<string, Expr>()
					const values = rowValues(t, (c) =>
						defined(row.get(c.name), `the MERGE's insert into ${t.name.name} states ${c.name}`)
					)
					const valueOf = (c: string): Expr => defined(values.get(c), `the value of ${c}`)
					parts.push({
						key,
						side: "added",
						query: simpleSelect(rowTargets(t, values), from, where)
					})
					returning.push(
						simpleSelect(
							returningTargets(
								m.returning,
								new Transform({
									...identityHooks,
									expr: (e) => {
										if (e.kind === "column" && e.table === m.alias) {
											return valueOf(e.column)
										}
										if (e.kind === "returning") {
											return e.side === "new" ? valueOf(e.column) : nothingLike(valueOf(e.column))
										}
										return e
									}
								})
							),
							from,
							where
						)
					)
					break
				}
			}
		}
		const [first, ...rest] = returning
		return {
			returning:
				first === undefined
					? {
							...simpleSelect(returningTargets(m.returning, transform), [target], [lit.bool(false)])
						}
					: unionOf([first, ...rest]),
			parts
		}
	}

	/** The overlay of the flight's statements so far; a flight of queries alone writes nothing, so its overlay holds no
	 * state and reads no slot. */
	pass(): OverlayPass {
		const [first, ...rest] = this.#ctes
		if (first === undefined) {
			return { ctes: [], slots: [], states: new Map() }
		}
		/** The pass as one query of its CTEs: each placeholder it reads, in the order it reads them, numbered $1 on. */
		const whole: Select = {
			...select(provedCore("oneRow", [], [], [])),
			with: withOf([first, ...rest])
		}
		const used = placeholderReadings(whole).map((p) => p.number)
		const dense = new Map(used.map((n, at) => [n, at + 1] as const))
		const numbered = transformSelect(
			whole,
			renumberingHooks((n) => defined(dense.get(n), `placeholder $${String(n)} the pass reads`))
		)
		return {
			ctes: numbered.with.kind === "ctes" ? numbered.with.ctes : defect("the pass keeps its CTEs"),
			slots: used.map((n) =>
				defined(
					[...this.#slots.values()].find((s) => s.number === n)?.slot,
					`the slot of the flight's placeholder $${String(n)}`
				)
			),
			states: new Map(
				[...this.#state].map(([key, name]) => {
					const change = defined(this.#changes.get(key), "a written table's change")
					return [
						key,
						{ table: this.#table(key), cte: name, added: change.added, removed: change.removed }
					] as const
				})
			)
		}
	}
}

/** A data-modifying statement's own WITH folded away: the pass hoists every CTE of a statement to its one WITH. */
const unwithed = (body: CteBody): CteBody =>
	body.with.kind === "none"
		? body
		: defect("a data-modifying CTE of a write statement holds a WITH of its own")

/** `query`, the union of an INSERT's arms each led by its `__arm` column, delivering the RETURNING columns alone. */
const dropArm = (query: OperandSelect, targets: ReadonlyArray<Target>): OperandSelect => {
	const arms = "__arms"
	return simpleSelect(
		targets.map((t, at) => {
			const name = targetColumnName(t) ?? defect(`RETURNING target ${String(at)} is named`)
			return targetAs(col(arms, name), name)
		}),
		[derived(query, arms, false)],
		[]
	)
}

/** The tables a statement writes: its data-modifying CTEs' and its own, by key. */
const writtenBy = (ast: Dml): ReadonlyArray<NameKey> => {
	const of = (body: CteBody | Dml): ReadonlyArray<NameKey> =>
		body.kind === "select" ? [] : [nameKey(body.table)]
	return [
		...(ast.with.kind === "ctes" ? ast.with.ctes.flatMap((c) => of(c.query)) : []),
		...of(ast)
	]
}

/**
 * The overlay of `statements`, a write's flight's statements in order (see the header), over the installation
 * `catalog` reads.
 */
export const overlayPass = (
	statements: NonEmptyReadonlyArray<PassStatement>,
	catalog: PassCatalog
): OverlayPass => {
	const overlay = new Overlay(catalog, new Set(statements.flatMap((s) => writtenBy(s.ast))))
	for (const [k, s] of statements.entries()) {
		overlay.statement(k, s)
	}
	return overlay.pass()
}

/**
 * `query` read over the state `pass` leaves: each read of a table the write writes a read of its state (PassState
 * `cte`), and the pass's CTEs before the query's own, so one statement of the pass's placeholders.
 */
export const overPass = (pass: OverlayPass, query: Select): Select => {
	const read = new Transform({
		...identityHooks,
		replaceSource: (source) => {
			if (source.kind !== "table" && source.kind !== "read") {
				return undefined
			}
			const state = pass.states.get(nameKey(source.table))
			return state === undefined ? undefined : cteRefAs(state.cte, source.alias)
		}
	})
	const over = read.setQuery(query)
	return { ...over, with: ctesBefore(structuredClone(pass.ctes), over.with) }
}

/**
 * The rows `pass` leaves the table `key` holding, every column at its base type, each distinct row once with the number
 * of its copies, `__copies`: one query, whose rows are a set however many copies of a row the pass leaves.
 */
export const passState = (pass: OverlayPass, key: NameKey): Select => {
	const state = defined(pass.states.get(key), "the pass's state of a table the write writes")
	const columns = state.table.columns.map((c) => col("__state", c.name))
	return overPass(
		pass,
		select(
			grouped(
				core(
					[...columnsOf(state.table, "__state"), targetAs(countStar(), "__copies")],
					[{ kind: "table", table: state.table.name, alias: "__state" }],
					[]
				),
				columns
			)
		)
	)
}
