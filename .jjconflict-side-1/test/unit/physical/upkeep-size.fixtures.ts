/**
 * What upkeep-size.test.ts reads: stacks of stored derivations under a stored relation, a law and a role's query entry,
 * the size of the relation's upkeep and of the law's judge, of the relation's definition where the installation states
 * it whole, its fill, its record and its re-check's refill, and of the entry's world view.
 *
 * A stack is forward_branch_rule's shape cut to its bones (qti-pie pantry src/qti/overlay-queries/tests.ts
 * ForwardBranchRule over targetedBranchRuleRows, commonSectionRows and fixedBackwardRows, each over the queries below
 * it, each reading qti.node): N, written, keyed by its document then its place, the document a declared unit; the
 * derivations of the first level over N, and each of a level above over every derivation of the one below, joined to N
 * at its place, each a derivation of one document read at its key, so admission stores each in a table of its own
 * (analysis/derived/storage.ts); D, stored, joining the written T to the top at its place; Linked, live, reading the
 * top at each link's target across documents, under the check Small; and W, the role reader's query entry, the top's
 * places T holds, the top's fields alone, so no stored relation's definition is W's. Every derivation is a derived
 * relation of its own name, or a query its readers import, as qti's derivations beneath ForwardBranchRule are, the top
 * computing a program of its value where the case says, as test/pg/derived/stored's compiles do. D's definition,
 * Small's and W's are the same at every depth, fan and naming; spelled in place, the top's would hold the fan to the
 * depth's power of copies of N, and its call.
 */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Order } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { fillStatement } from "#compiler/physical/derived/objects.ts"
import { Fn, Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { v as typedVars } from "#compiler/public/query.ts"
import { fn, login } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { type QueryValue, queryOver as query, varsOver as v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { derivedBuilder, relationBuilder as relation } from "#compiler/schema/relation.ts"
import { schemaBuilder as schema } from "#compiler/schema/schema.ts"
import { checkBuilder, unitBuilder } from "#compiler/schema/statements.ts"
import type { RowTerm } from "#compiler/schema/terms.ts"
import { loginDescOf, roleBuilder as role } from "#compiler/schema/world.ts"
import {
	type CreateStoredTable,
	type CreateView,
	type Expr,
	nameKey,
	type OperandSelect,
	type SqlStatement
} from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	identityHooks,
	inertVisitor,
	Transform,
	visitDml,
	visitSelect
} from "#compiler/sql/transform.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { judgeDispatchesOf, judgedStatementsOf, upkeepReadsOf } from "#test/support/judge.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { tableOfSource } from "#test/support/sql.ts"

/** How the derivations beneath D and Linked are declared: each a derived relation of its own name, or a query the level
 * above imports, which admission stores alike, by its canonical form (analysis/derived/canonical.ts). */
export type Naming = "named" | "imported"

const namings = ["named", "imported"] as const satisfies ReadonlyArray<Naming>

/** What the top derivation's head computes beside its fields: nothing, or a program, a declared function's value of its
 * value, as test/pg/derived/stored's compiles are (edullm's WalkPattern). */
export type Computes = "nothing" | "a call"

const computings = ["nothing", "a call"] as const satisfies ReadonlyArray<Computes>

/** A stack: how many levels of stored derivations stand beneath D and Linked, one to four; how many derivations each
 * level below the top holds, every one read by each derivation of the level above, one or two; how they are declared;
 * and what the top computes. */
export interface Stack {
	readonly depth: number
	readonly fan: number
	readonly naming: Naming
	readonly computes: Computes
}

export const stackGen: Gen<Stack> = (s) => ({
	depth: s.draw(int(1, 4)),
	fan: s.draw(int(1, 2)),
	naming: s.draw(element(namings)),
	computes: s.draw(element(computings))
})

/** A value's program, immutable, which the top computes where the case says. */
const compile = fn("compile", {
	calls: [],
	args: { x: int4 },
	returns: int4,
	volatility: "immutable",
	nullInput: "called",
	language: "sql",
	body: fn.body`SELECT x * 7 + 1`
})

const N = relation("N", { doc: int4, at: int4, v: int4 }, ["doc", "at"], [])
/** T, written, which D and W join to the top, and Link, written, which Linked reads the top across documents at. */
const T = relation("T", { doc: int4, at: int4, w: int4 }, ["doc", "at"], [])
const Link = relation("Link", { doc: int4, at: int4, toDoc: int4, toAt: int4 }, ["doc", "at"], [])
const base = schema(
	"upkeep_size",
	[N, T, Link, compile],
	[unitBuilder("Document", { doc: int4 }, false, "keyed", [])],
	[]
)

/** The variables of a match of N, typed by its fields, so the top's program is a call of `compile` at its value. */
const placeOf = () => typedVars(N, "n")

/** A row of Linked as Small reads it. */
type LinkedRow = { readonly v: RowTerm }

/**
 * The stack's schema and the login desk over it: P1, a document's places of a positive value, and, beside each P below
 * the top where the fan is two, Q1, those above one; each P and Q above, its places whose value is above the one
 * below's at the place, P(i-1)'s and, at fan two, Q(i-1)'s too, a Q's below the latter's, so each level reads every
 * derivation of the one below it at its place; D and Linked over the top P; and desk's role reader, whose query entry W
 * reads the top P. Each derivation is named, its level holding it, or a query its readers import, over the base.
 */
const stackSchemaOf = (stack: Stack) => {
	/** The head of a derivation of a place `doc` and `at` of value `value`: the top's computes its program too, where the
	 * case says. */
	const headOf = (doc: unknown, at: unknown, n: ReturnType<typeof placeOf>, top: boolean) =>
		top && stack.computes === "a call"
			? { doc, at, v: n.v, program: Fn.call(compile, { x: n.v }) }
			: { doc, at, v: n.v }
	/** A first level's derivation, of the places whose value is above `floor`. */
	const leafOf = (floor: number, top: boolean): QueryValue =>
		query(base).rule((r: RuleValue) => {
			const n = placeOf()
			return r
				.match(N, { doc: n.doc, at: n.at, v: n.v })
				.where(Logic.gt(n.v, floor))
				.find(headOf(n.doc, n.at, n, top))
		})
	/** A derivation over `p` and, where the fan is two, `q`, the level below's, at the place: its value above p's, and
	 * below q's for a Q, above it for a P. */
	const levelOf = (
		p: unknown,
		q: unknown,
		over: unknown,
		kind: "P" | "Q",
		top: boolean
	): QueryValue =>
		query(over).rule((r: RuleValue) => {
			const first = v(p, "p")
			const n = placeOf()
			const read = r
				.match(p, { doc: first["doc"], at: first["at"], v: first["v"] })
				.match(N, { doc: first["doc"], at: first["at"], v: n.v })
			const head = headOf(first["doc"], first["at"], n, top)
			if (q === undefined) {
				return read.where(logicValue.gt(n.v, first["v"])).find(head)
			}
			const second = v(q, "q")
			return read
				.match(q, { doc: first["doc"], at: first["at"], v: second["v"] })
				.where(
					logicValue.gt(n.v, first["v"]),
					kind === "P" ? logicValue.gt(n.v, second["v"]) : logicValue.lt(n.v, second["v"])
				)
				.find(head)
		})
	let p: unknown = undefined
	let q: unknown = undefined
	let reader: AnySchema = base
	for (let i = 1; i <= stack.depth; i++) {
		const beside = stack.fan === 2 && i < stack.depth
		const top = i === stack.depth
		const atP = i === 1 ? leafOf(0, top) : levelOf(p, q, reader, "P", top)
		const atQ = beside
			? i === 1
				? leafOf(1, false)
				: levelOf(p, q, reader, "Q", false)
			: undefined
		if (stack.naming === "named") {
			const named = [
				derivedBuilder(`P${i}`, atP, []),
				...(atQ === undefined ? [] : [derivedBuilder(`Q${i}`, atQ, [])])
			]
			reader = schema.extend([reader], `upkeep_size_${i}`, named, [], [])
			p = named[0]
			q = named[1]
		} else {
			p = atP
			q = atQ
		}
	}
	const top = p
	/** The top's fields D and Linked read: its program too, where it computes one. */
	const fieldsOf = (row: Readonly<Record<string, unknown>>, at: unknown, doc: unknown) =>
		stack.computes === "a call"
			? { doc, at, v: row["v"], program: row["program"] }
			: { doc, at, v: row["v"] }
	const D = derivedBuilder(
		"D",
		query(reader).rule((r: RuleValue) => {
			const t = v(T, "t")
			const at = v(top, "top")
			return r
				.match(T, { doc: t["doc"], at: t["at"], w: t["w"] })
				.match(top, fieldsOf(at, t["at"], t["doc"]))
				.find({ ...fieldsOf(at, t["at"], t["doc"]), w: t["w"] })
		}),
		[]
	)
	const Linked = derivedBuilder(
		"Linked",
		query(reader).rule((r: RuleValue) => {
			const link = v(Link, "link")
			const target = v(top, "target")
			return r
				.match(Link, {
					doc: link["doc"],
					at: link["at"],
					toDoc: link["toDoc"],
					toAt: link["toAt"]
				})
				.match(top, fieldsOf(target, link["toAt"], link["toDoc"]))
				.find(fieldsOf(target, link["at"], link["doc"]))
		}),
		[]
	)
	const stacked = schema.extend(
		[reader],
		"upkeep_size_top",
		[D, Linked],
		[checkBuilder("Small", Linked, (t: LinkedRow) => logicValue.le(t.v, 100), [])],
		[]
	)
	const W = query(stacked).rule((r: RuleValue) => {
		const t = v(T, "t")
		const at = v(top, "top")
		return r
			.match(T, { doc: t["doc"], at: t["at"] })
			.match(top, fieldsOf(at, t["at"], t["doc"]))
			.find(fieldsOf(at, t["at"], t["doc"]))
	})
	return {
		schema: stacked,
		desk: login(
			stacked,
			"desk",
			[role(stacked, "reader", { W }, { writes: {}, contexts: [], scope: {} })],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
		)
	}
}

/** How many nodes a walk of a statement meets (`visit`, by sql/transform.ts's visitor): its expressions, FROM items,
 * WITH clauses and set operations, at every depth. */
const nodesIn = (visit: (visitor: typeof inertVisitor) => undefined): number => {
	let nodes = 0
	const count = (): void => {
		nodes += 1
	}
	visit({ ...inertVisitor, expr: count, fromItem: count, with: count, setOp: count })
	return nodes
}

/** How many nodes a query holds (`nodesIn`). */
const nodesOf = (statement: OperandSelect): number =>
	nodesIn((visitor) => visitSelect(statement, visitor))

/** The tables a query names in a FROM, at any depth, each printed once, in code point order. */
const tablesOf = (statement: OperandSelect): ReadonlyArray<string> => {
	const tables = new Set<string>()
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			Option.map(Option.fromNullishOr(tableOfSource(source)), (t) => tables.add(printObjectName(t)))
			return source
		}
	}).select(statement)
	return Arr.sort(tables, Order.String)
}

/** How many calls of the installed function `name` a query holds, at every depth. */
const callsOf = (statement: OperandSelect, name: string): number => {
	let calls = 0
	const call = (e: Expr): void => {
		if (e.kind === "call" && e.fn.kind === "qualified" && e.fn.name === name) {
			calls += 1
		}
	}
	visitSelect(statement, { ...inertVisitor, expr: call })
	return calls
}

/**
 * The sizes of a stack's statements over the top, in nodes: each statement of D's upkeep (support/judge.ts
 * upkeepReadsOf), in its body's order, and each statement the judge tests Small by, smallest first, since their order
 * is their parts' names'; D's definition where the installation states it whole (`Whole`); W's view; how many stored
 * relations are upkept; and the calls of `compile` D's upkeep, Small's judge and W's view hold, and the top's own
 * upkeep.
 */
interface Sizes {
	readonly upkeep: ReadonlyArray<number>
	readonly judge: ReadonlyArray<number>
	readonly whole: Whole
	readonly upkept: number
	readonly calls: {
		readonly upkeep: number
		readonly judge: number
		readonly world: number
		readonly top: number
	}
	/** W's view, the body of its CREATE VIEW: its nodes and the tables it reads, printed, in code point order. */
	readonly world: { readonly nodes: number; readonly reads: ReadonlyArray<string> }
	/** The tables D's fill reads, printed, in code point order, and those of T and the top, the stored relation D's
	 * upkeep reads beside T. */
	readonly fillReads: ReadonlyArray<string>
	readonly upkeepReads: ReadonlyArray<string>
	/** The judge's loops over its walked tags and over its due parts (judge.ts judgeDispatchesOf). */
	readonly dispatches: { readonly tags: number; readonly parts: number }
}

/**
 * D's definition where the installation states it whole, in nodes: its fill (physical/derived/objects.ts
 * fillStatement), the record its table's CREATE holds in the manifest, and each refill of its table by the re-check of a
 * data step (physical/ddl/recheck.ts), its MERGE.
 */
export interface Whole {
	readonly fill: number
	readonly record: number
	readonly refills: ReadonlyArray<number>
}

export const sizesOf = (stack: Stack): Sizes => {
	const { schema: stacked, desk } = stackSchemaOf(stack)
	const owned = owning(stacked)
	const installation = succeeded(
		fixtureInstallation(
			owned,
			completeInstallOptions(
				owned,
				testKey,
				[succeeded(ownLogin(defined(loginDescOf(desk), "a login built by login(...)")))],
				[],
				firstCodebook(rostersOf(owned)),
				"pinned"
			)
		),
		"every stack compiles"
	)
	const compiled = installation.names.declaredFunction("compile").ref.name
	const upkeep = upkeepReadsOf(installation, "D")
	const judged = Arr.map(judgedStatementsOf(installation), (s) => s.query)
	/** The top, the stored relation D's upkeep reads beside T. */
	const top = Arr.flatMap(installation.laws.theory.upkeeps, (u) =>
		u.relation === "D"
			? Arr.filter(
					Arr.map(u.reads, (r) => r.relation),
					(r) => r !== "T"
				)
			: []
	)
	const table = nameKey(installation.names.relation("D"))
	const record = Option.getOrThrow(
		Arr.findFirst(
			Arr.flatMap(installation.manifest.objects, (o) => o.ddl),
			(st: SqlStatement): st is CreateStoredTable =>
				st.kind === "createStoredTable" && nameKey(st.name) === table
		)
	)
	const refills = Arr.filter(
		installation.recheck === "none" ? [] : installation.recheck.refills,
		(r) => nameKey(r.statement.table) === table
	)
	/** W's view's body: the one view the installation creates behind a security barrier (physical/ddl/roles.ts
	 * worldViewPlan), reader holding no other entry. */
	const world = Option.getOrThrow(
		Arr.findFirst(
			Arr.flatMap(installation.manifest.objects, (o) => o.ddl),
			(st: SqlStatement): st is CreateView => st.kind === "createView" && st.barrier
		)
	).query
	const sum = (statements: ReadonlyArray<OperandSelect>): number =>
		Arr.reduce(statements, 0, (n, statement) => n + callsOf(statement, compiled))
	return {
		upkeep: Arr.map(upkeep, nodesOf),
		judge: Arr.sort(Arr.map(judged, nodesOf), Order.Number),
		whole: {
			fill: nodesOf(fillStatement(record).query),
			record: nodesOf(record.query),
			refills: Arr.map(refills, (r) => nodesIn((visitor) => visitDml(r.statement, visitor)))
		},
		upkept: installation.laws.theory.upkeeps.length,
		calls: {
			upkeep: sum(upkeep),
			judge: sum(judged),
			world: callsOf(world, compiled),
			top: sum(Arr.flatMap(top, (relation) => upkeepReadsOf(installation, relation)))
		},
		fillReads: tablesOf(fillStatement(record).query),
		upkeepReads: Arr.sort(
			Arr.map(["T", ...top], (relation) => printObjectName(installation.names.relation(relation))),
			Order.String
		),
		dispatches: judgeDispatchesOf(installation),
		world: { nodes: nodesOf(world), reads: tablesOf(world) }
	}
}
