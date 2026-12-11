/**
 * A plan as PostgreSQL 19 planned it, read from the PlannedStmt the planner function sends as a notice
 * (test/support/planner.ts), for what EXPLAIN's text loses: each join's filter, conjunct by conjunct, by its operator's
 * OID and the stored column it reads on the join's inner side (Law 2, test/support/advice.ts).
 *
 * - **The text.** debug_print_plan sends nodeToString's text (PostgreSQL 19 outfuncs.c) as a LOG notice's detail, broken
 *   into lines of at most 78 characters by format_node_dump (print.c), each break at a space it drops, or, in a line of
 *   no space past its first character, at the 78th character, dropping none: so the text is its lines joined by
 *   spaces, and a line of 78 characters and no such space is a break no reader can undo, refused (`unbroken`).
 * - **The tree.** pg_strtok's tokens (read.c): `(`, `)`, `{` and `}` alone, else a run to the next of them or white
 *   space, a backslash escaping the character after it; a node `{TAG :field value ...}`, its fields by the last part of
 *   their names (`join.plan.lefttree` is `lefttree`); a list `( ... )`, a NIL `<>`, and a datum `n [ b ... ]`
 *   (outDatum), the one value of more than one token.
 * - **A join's filter.** Each conjunct of a Nested Loop's, Hash Join's or Merge Join's `joinqual` (EXPLAIN's Join
 *   Filter) that PostgreSQL's own cases could make an index qual of its inner side (indxpath.c
 *   match_clause_to_indexcol): an OpExpr one of whose arguments is a column of the inner side, through RelabelType alone
 *   (match_index_to_operand), and the other reads none of it, the column at the operator's left or its right (then
 *   held by its commutator); a ScalarArrayOpExpr's ANY whose scalar is such a column. Its column is traced down the
 *   inner side's target lists (setrefs.c's INNER_VAR, OUTER_VAR and an index-only scan's INDEX_VAR) to the scan of a
 *   stored relation, its range table entry an RTE_RELATION; a conjunct reaching none is no read's (a function's rows,
 *   a sub-query's, an Append's). Which index could hold it is the catalog's to say, by the operator's OID
 *   (advice.ts `probesOf`).
 */

import { Array as Arr, Data, Option, String as Str } from "effect"
import type { NoticeFields } from "#test/support/pg.ts"
import { plannedMark } from "#test/support/planner.ts"

/** A PlannedStmt that is not as PostgreSQL 19 prints one: the harness's defect, or PostgreSQL's format moved. */
export class MalformedPlanTree extends Data.TaggedError("MalformedPlanTree")<{
	readonly message: string
}> {}

const malformed = (what: string): never => {
	throw new MalformedPlanTree({ message: what })
}

/** The line length format_node_dump breaks at (print.c LINELEN). */
const lineLength = 78

/**
 * The PlannedStmt texts of the plans the planner printed among `notices`, in order: for each mark (planner.ts
 * plannedMark), the last plan before it and after the mark before it; a mark with none before it is malformed.
 */
export const plannedStmtsOf = (notices: ReadonlyArray<NoticeFields>): ReadonlyArray<string> => {
	const plans: Array<string> = []
	let last = Option.none<string>()
	for (const notice of notices) {
		const message = notice.get("M")
		if (message === "plan:") {
			last = Option.some(
				unbroken(notice.get("D") ?? malformed("a plan notice with no detail, its PlannedStmt"))
			)
		} else if (message === plannedMark) {
			plans.push(Option.getOrElse(last, () => malformed("a planner's mark with no plan before it")))
			last = Option.none()
		}
	}
	return plans
}

/** The text format_node_dump broke into `lines` (see the header). */
const unbroken = (dump: string): string => {
	const lines = Str.split(Str.trimEnd(dump), "\n")
	return Arr.join(
		Arr.map(lines, (line, at) =>
			at < lines.length - 1 && line.length === lineLength && !Str.includes(" ")(Str.slice(1)(line))
				? malformed(`a dump line broken inside a token: ${line}`)
				: line
		),
		" "
	)
}

/** One value of a node's text: a node, a list, an atom (its text unescaped), NIL, or a datum. */
type TreeValue =
	| { readonly kind: "node"; readonly tag: string; readonly fields: ReadonlyMap<string, TreeValue> }
	| { readonly kind: "list"; readonly items: ReadonlyArray<TreeValue> }
	| { readonly kind: "atom"; readonly text: string }
	| { readonly kind: "nil" }
	| { readonly kind: "datum" }

/** A token as pg_strtok reads it: one of `(){}`, or a run and whether a backslash escaped any of it. */
interface Token {
	readonly raw: string
	readonly text: string
}

const isSpace = (c: string): boolean => c === " " || c === "\n" || c === "\t"
const isDelimiter = (c: string): boolean => c === "(" || c === ")" || c === "{" || c === "}"

/** The tokens of `text` (read.c pg_strtok): `raw` as written, `text` its escapes undone. */
const tokensOf = (text: string): ReadonlyArray<Token> => {
	const chars = Str.split(text, "")
	const tokens: Array<Token> = []
	let at = 0
	const charAt = (i: number): string => chars[i] ?? ""
	while (at < chars.length) {
		const c = charAt(at)
		if (isSpace(c)) {
			at++
		} else if (isDelimiter(c)) {
			tokens.push({ raw: c, text: c })
			at++
		} else {
			const raw: Array<string> = []
			const unescaped: Array<string> = []
			while (at < chars.length && !isSpace(charAt(at)) && !isDelimiter(charAt(at))) {
				const d = charAt(at)
				const escaped = d === "\\" && at + 1 < chars.length
				const own = escaped ? charAt(at + 1) : d
				raw.push(escaped ? d + own : d)
				unescaped.push(own)
				at += escaped ? 2 : 1
			}
			tokens.push({ raw: Arr.join(raw, ""), text: Arr.join(unescaped, "") })
		}
	}
	return tokens
}

/** The tree of a node's text (see the header). */
export const treeOf = (text: string): TreeValue => {
	const tokens = tokensOf(text)
	let at = 0
	const next = (): Token => tokens[at++] ?? malformed("a plan tree that ends inside a value")
	const peek = (): Option.Option<Token> => Option.fromUndefinedOr(tokens[at])
	const value = (): TreeValue => {
		const t = next()
		switch (t.raw) {
			case "{":
				return node()
			case "(":
				return list()
			case "<>":
				return { kind: "nil" }
			default:
				if (Option.exists(peek(), (p) => p.raw === "[")) {
					/** A datum's bytes, to its `]`, which no law reads. */
					let byte = next()
					while (byte.raw !== "]") {
						byte = next()
					}
					return { kind: "datum" }
				}
				return { kind: "atom", text: t.text }
		}
	}
	const list = (): TreeValue => {
		const items: Array<TreeValue> = []
		while (!Option.exists(peek(), (p) => p.raw === ")")) {
			items.push(value())
		}
		at++
		return { kind: "list", items }
	}
	const node = (): TreeValue => {
		const tag = next().raw
		const fields = new Map<string, TreeValue>()
		while (!Option.exists(peek(), (p) => p.raw === "}")) {
			const name = next().raw
			if (!Str.startsWith(":")(name)) {
				return malformed(`a field of ${tag} named ${name}`)
			}
			const key = Arr.lastNonEmpty(Str.split(Str.slice(1)(name), "."))
			if (fields.has(key)) {
				return malformed(`${tag} with two fields ${key}`)
			}
			fields.set(key, value())
		}
		at++
		return { kind: "node", tag, fields }
	}
	const tree = value()
	return at === tokens.length ? tree : malformed("a plan tree with text after its end")
}

type TreeNode = Extract<TreeValue, { readonly kind: "node" }>

const fieldOf = (n: TreeNode, name: string): TreeValue =>
	n.fields.get(name) ?? malformed(`${n.tag} with no field ${name}`)

const nodeAt = (n: TreeNode, name: string): Option.Option<TreeNode> => {
	const v = fieldOf(n, name)
	return v.kind === "node" ? Option.some(v) : v.kind === "nil" ? Option.none() : malformed(`${n.tag}'s ${name}`)
}

const itemsAt = (n: TreeNode, name: string): ReadonlyArray<TreeValue> => {
	const v = fieldOf(n, name)
	return v.kind === "list" ? v.items : v.kind === "nil" ? [] : malformed(`${n.tag}'s ${name}`)
}

const textAt = (n: TreeNode, name: string): string => {
	const v = fieldOf(n, name)
	return v.kind === "atom" ? v.text : malformed(`${n.tag}'s ${name}`)
}

const integerAt = (n: TreeNode, name: string): number => {
	const text = textAt(n, name)
	const value = Number(text)
	return Number.isInteger(value) ? value : malformed(`${n.tag}'s ${name}, ${text}`)
}

const nodesIn = (items: ReadonlyArray<TreeValue>): ReadonlyArray<TreeNode> =>
	Arr.map(items, (v) => (v.kind === "node" ? v : malformed("a list of nodes holding another value")))

/** setrefs.c's special varnos (primnodes.h): a column of the inner side, of the outer, of an index-only scan's index. */
const innerVar = -1
const outerVar = -2
const indexVar = -3

/** The joins whose `joinqual` is EXPLAIN's Join Filter, as EXPLAIN names each. */
const joinNames = new Map([
	["NESTLOOP", "Nested Loop"],
	["HASHJOIN", "Hash Join"],
	["MERGEJOIN", "Merge Join"]
])

/**
 * How a join filter's conjunct holds the inner side's column, as an index qual would: at its operator's left, at its
 * right (an index holds it by the operator's commutator), or as the scalar of an ANY over an array.
 */
export type ConjunctForm = "left" | "right" | "array"

/**
 * A conjunct of a join's filter that PostgreSQL's cases could make an index qual of the join's inner side (see the
 * header): the join as EXPLAIN names it, the inner side's stored scan by its range table index, the relation's OID,
 * the column's number and name, the operator's OID, and its form.
 */
export interface JoinConjunct {
	readonly join: string
	readonly rti: number
	readonly relid: string
	readonly attnum: number
	readonly column: string
	readonly operator: string
	readonly form: ConjunctForm
}

/** A column as a Var names it: its varno and its attribute number. */
interface VarRef {
	readonly varno: number
	readonly attno: number
}

/** The Var `e` is through RelabelType alone, at this level: none where it is another expression. */
const bareVar = (e: TreeValue): Option.Option<VarRef> => {
	if (e.kind !== "node") {
		return Option.none()
	}
	if (e.tag === "RELABELTYPE") {
		return bareVar(fieldOf(e, "arg"))
	}
	return e.tag === "VAR" && integerAt(e, "varlevelsup") === 0
		? Option.some({ varno: integerAt(e, "varno"), attno: integerAt(e, "varattno") })
		: Option.none()
}

/** Whether `e` reads the inner side anywhere: any Var of it, at any depth. */
const readsInner = (e: TreeValue): boolean => {
	switch (e.kind) {
		case "node":
			return (
				(e.tag === "VAR" && integerAt(e, "varno") === innerVar) ||
				Arr.some([...e.fields.values()], readsInner)
			)
		case "list":
			return Arr.some(e.items, readsInner)
		default:
			return false
	}
}

/** The inner side's column `e` holds as an index qual would, its form and its operator: none where it holds none. */
const heldOf = (
	e: TreeNode
): Option.Option<{ readonly attno: number; readonly operator: string; readonly form: ConjunctForm }> => {
	const innerColumn = (side: TreeValue) =>
		Option.filter(bareVar(side), (v) => v.varno === innerVar)
	if (e.tag === "OPEXPR") {
		const [left, right, ...more] = itemsAt(e, "args")
		if (left === undefined || right === undefined || more.length > 0) {
			return Option.none()
		}
		const operator = textAt(e, "opno")
		return Option.match(innerColumn(left), {
			onSome: (v) =>
				readsInner(right) ? Option.none() : Option.some({ attno: v.attno, operator, form: "left" as const }),
			onNone: () =>
				Option.flatMap(innerColumn(right), (v) =>
					readsInner(left) ? Option.none() : Option.some({ attno: v.attno, operator, form: "right" as const })
				)
		})
	}
	if (e.tag === "SCALARARRAYOPEXPR" && textAt(e, "useOr") === "true") {
		const [scalar, array, ...more] = itemsAt(e, "args")
		if (scalar === undefined || array === undefined || more.length > 0 || readsInner(array)) {
			return Option.none()
		}
		return Option.map(innerColumn(scalar), (v) => ({
			attno: v.attno,
			operator: textAt(e, "opno"),
			form: "array" as const
		}))
	}
	return Option.none()
}

/**
 * The scan of a stored relation the column `attno` of `n`'s output is, traced down its target lists (setrefs.c): its
 * range table index and attribute number; none where the column is an expression, or the scan's relation none stored.
 */
const storedColumn = (
	n: TreeNode,
	attno: number,
	rtable: ReadonlyArray<TreeNode>
): Option.Option<VarRef & { readonly relid: string; readonly column: string }> => {
	const entry = Arr.findFirst(nodesIn(itemsAt(n, "targetlist")), (t) => integerAt(t, "resno") === attno)
	return Option.flatMap(entry, (t) =>
		Option.flatMap(bareColumn(fieldOf(t, "expr")), (v) => {
			if (v.varno === outerVar) {
				return Option.flatMap(nodeAt(n, "lefttree"), (child) => storedColumn(child, v.attno, rtable))
			}
			if (v.varno === innerVar) {
				return Option.flatMap(nodeAt(n, "righttree"), (child) => storedColumn(child, v.attno, rtable))
			}
			if (v.varno === indexVar) {
				const indexed = Arr.findFirst(
					nodesIn(itemsAt(n, "indextlist")),
					(i) => integerAt(i, "resno") === v.attno
				)
				return Option.flatMap(indexed, (i) =>
					Option.flatMap(bareColumn(fieldOf(i, "expr")), (w) => scanned(n, w, rtable))
				)
			}
			return scanned(n, v, rtable)
		})
	)
}

/** A target list's column: a Var alone, at this level. */
const bareColumn = (e: TreeValue): Option.Option<VarRef> =>
	e.kind === "node" && e.tag === "VAR" && integerAt(e, "varlevelsup") === 0
		? Option.some({ varno: integerAt(e, "varno"), attno: integerAt(e, "varattno") })
		: Option.none()

/** The column `v` of the scan `n`, where `n` scans its range table entry and the entry is a stored relation's. */
const scanned = (
	n: TreeNode,
	v: VarRef,
	rtable: ReadonlyArray<TreeNode>
): Option.Option<VarRef & { readonly relid: string; readonly column: string }> => {
	if (!n.fields.has("scanrelid") || integerAt(n, "scanrelid") !== v.varno) {
		return Option.none()
	}
	const entry = rtable[v.varno - 1] ?? malformed(`a scan of range table entry ${v.varno}, which the range table lacks`)
	if (integerAt(entry, "rtekind") !== 0) {
		return Option.none()
	}
	const eref = Option.getOrElse(nodeAt(entry, "eref"), () => malformed(`entry ${v.varno} with no eref`))
	const name = itemsAt(eref, "colnames")[v.attno - 1]
	return Option.some({
		...v,
		relid: textAt(entry, "relid"),
		column:
			name?.kind === "atom"
				? quotedName(name.text)
				: malformed(`entry ${v.varno} with no column ${v.attno}`)
	})
}

/** A column's name as its String node prints it (outfuncs.c _outString): within double quotes. */
const quotedName = (text: string): string =>
	text.length >= 2 && Str.startsWith('"')(text) && Str.endsWith('"')(text)
		? Str.slice(1, -1)(text)
		: malformed(`a column name ${text}`)

/** Every node of `v`, at any depth, `v` first. */
function* nodesOf(v: TreeValue): Generator<TreeNode> {
	if (v.kind === "node") {
		yield v
		for (const f of v.fields.values()) {
			yield* nodesOf(f)
		}
	} else if (v.kind === "list") {
		for (const item of v.items) {
			yield* nodesOf(item)
		}
	}
}

/**
 * Every conjunct of a join's filter in the PlannedStmt `text` that PostgreSQL's cases could make an index qual of a
 * stored read on the join's inner side (JoinConjunct), over its plan and every sub-plan's.
 */
export const joinConjunctsOf = (text: string): ReadonlyArray<JoinConjunct> => {
	const stmt = treeOf(text)
	if (stmt.kind !== "node" || stmt.tag !== "PLANNEDSTMT") {
		return malformed("a plan notice that is no PlannedStmt")
	}
	const rtable = nodesIn(itemsAt(stmt, "rtable"))
	const plans = [...Option.toArray(nodeAt(stmt, "planTree")), ...nodesIn(itemsAt(stmt, "subplans"))]
	return Arr.flatMap(plans, (plan) =>
		Arr.flatMap([...nodesOf(plan)], (n) => {
			const join = joinNames.get(n.tag)
			if (join === undefined) {
				return []
			}
			return Arr.flatMap(nodesIn(itemsAt(n, "joinqual")), (conjunct) =>
				heldOf(conjunct).pipe(
					Option.flatMap((held) =>
						nodeAt(n, "righttree").pipe(
							Option.flatMap((inner) => storedColumn(inner, held.attno, rtable)),
							Option.map(
								(column): JoinConjunct => ({
									join,
									rti: column.varno,
									relid: column.relid,
									attnum: column.attno,
									column: column.column,
									operator: held.operator,
									form: held.form
								})
							)
						)
					),
					Option.toArray
				)
			)
		})
	)
}
