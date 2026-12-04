/**
 * What placed-reads.test.ts reads: its drawn members of query CTEs, each member's facts and their expansion, the one
 * installation they are proven under, and its oracle's reading of a case's shared reads.
 */

import { boolean, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import {
	type BorrowInstallation,
	borrowInstallation
} from "#compiler/analysis/isolation/borrows.ts"
import type {
	CteFacts,
	CteUse,
	MemberFacts,
	ReadFact,
	RelationFacts,
	CoreSource,
	StatementFacts,
	WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import type { ReadMode } from "#compiler/core/certificate.ts"

/** The box's relations: L and M, each keyed (k, n), and F, keyed (k); none sits in a unit and none holds a law. */
type Rel = "L" | "M" | "F"

const RELS: Arr.NonEmptyReadonlyArray<Rel> = ["L", "M", "F"]

/** What a read binds its relation's field k to: the call's parameter :k or :n. */
type By = ":k" | ":n"

/** One read of a query, alike at each of its instances but for its binding: its relation and its mode. */
interface QueryRead {
	readonly rel: Rel
	readonly mode: ReadMode
}

/**
 * One instance of a query CTE in a statement: its query, by its place among the case's queries; what each of the
 * query's reads binds k to there, by the read's place; and where the statement's own body reads it, the place among the
 * body's reads its use stands at, or none, an instance no use reads.
 */
interface DrawnInstance {
	readonly query: number
	readonly by: ReadonlyArray<By>
	readonly at: number | undefined
}

interface DrawnWrite {
	readonly rel: Rel
	readonly op: WriteFact["op"]
}

/** A statement: its own body's reads, each with its binding, its instances, and the write it makes, if any. */
interface DrawnStatement {
	readonly own: ReadonlyArray<QueryRead & { readonly by: By }>
	readonly instances: ReadonlyArray<DrawnInstance>
	readonly write: DrawnWrite | undefined
}

/** A case: its queries, each one read or two, and one member's statements, each reading instances of them. */
export interface Drawn {
	readonly queries: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<QueryRead>>
	readonly statements: Arr.NonEmptyReadonlyArray<DrawnStatement>
}

const byGen: Gen<By> = element([":k", ":n"] as const)

const queryReadGen: Gen<QueryRead> = (s) => ({
	rel: s.draw(element(RELS)),
	mode: s.draw(element(["positive", "negated", "counted", "arbiter"] as const))
})

const queryGen: Gen<Arr.NonEmptyReadonlyArray<QueryRead>> = (s) => {
	const first = s.draw(queryReadGen)
	return [first, ...Array.from({ length: s.draw(int(0, 1)) }, () => s.draw(queryReadGen))]
}

const writeGen: Gen<DrawnWrite> = (s) => ({
	rel: s.draw(element(RELS)),
	op: s.draw(
		weighted<WriteFact["op"]>([
			[2, constant("insert")],
			[1, constant("update")],
			[1, constant("delete")]
		])
	)
})

/** An instance of one of `queries` used at a place among `own` reads of its statement's body, or unused. */
const instanceGen =
	(queries: Drawn["queries"], own: number): Gen<DrawnInstance> =>
	(s) => {
		const query = s.draw(int(0, queries.length - 1))
		const reads = queries[query] ?? []
		return {
			query,
			by: Arr.map(reads, () => s.draw(byGen)),
			at: s.draw(
				weighted<number | undefined>([
					[3, int(0, own)],
					[1, constant(undefined)]
				])
			)
		}
	}

const statementGen =
	(queries: Drawn["queries"]): Gen<DrawnStatement> =>
	(s) => {
		const own = Array.from({ length: s.draw(int(0, 1)) }, () => ({
			...s.draw(queryReadGen),
			by: s.draw(byGen)
		}))
		return {
			own,
			instances: Array.from({ length: s.draw(int(1, 3)) }, () =>
				s.draw(instanceGen(queries, own.length))
			),
			write: s.draw(boolean) ? s.draw(writeGen) : undefined
		}
	}

export const drawnGen: Gen<Drawn> = (s) => {
	const first = s.draw(queryGen)
	const queries: Drawn["queries"] = [
		first,
		...Array.from({ length: s.draw(int(0, 1)) }, () => s.draw(queryGen))
	]
	const head = s.draw(statementGen(queries))
	return {
		queries,
		statements: [
			head,
			...Array.from({ length: s.draw(int(0, 1)) }, () => s.draw(statementGen(queries)))
		]
	}
}

/** A read of `rel` in `mode` beneath no probe, binding k to `by`: it takes its base mode wherever a site reaches it. */
const readOf = (rel: Rel, mode: ReadMode, by: By): ReadFact => ({
	relation: rel,
	mode,
	base: mode,
	probes: [],
	own: false,
	columns: [],
	group: { bound: [{ field: "k", by: { kind: "param", name: by === ":k" ? "k" : "n" } }] }
})

/** An instance's reads: its query's, each binding k as the instance does. */
const instanceReads = (d: Drawn, i: DrawnInstance): ReadonlyArray<ReadFact> =>
	Arr.map(d.queries[i.query] ?? [], (r, at) => readOf(r.rel, r.mode, i.by[at] ?? ":k"))

const ownReads = (s: DrawnStatement): ReadonlyArray<ReadFact> =>
	Arr.map(s.own, (r) => readOf(r.rel, r.mode, r.by))

/** A body's one core, each row source it reads, none where it reads nothing. */
const coresOf = (sources: ReadonlyArray<CoreSource>): ReadonlyArray<ReadonlyArray<CoreSource>> =>
	sources.length === 0 ? [] : [sources]

const writesOf = (s: DrawnStatement): ReadonlyArray<WriteFact> =>
	s.write === undefined
		? []
		: [
				{
					relation: s.write.rel,
					op: s.write.op,
					keyedBy: s.write.op === "insert" ? "arbiter" : "reads",
					carriers: [],
					sets: [],
					certain: s.write.op === "insert" && s.own[0]?.mode !== "positive",
					from: s.own[0]?.mode === "positive" ? [{ cte: undefined, read: 0 }] : []
				}
			]

/**
 * A statement's facts: its own reads, its instances, each a query CTE whose one core is its reads, and the uses of those
 * an instance is read at, in the order of their places, each in the body's one core beneath no probe.
 */
const statementOf = (d: Drawn, s: DrawnStatement): StatementFacts => {
	const reads = ownReads(s)
	const ctes = Arr.map(s.instances, (i): CteFacts => {
		const held = instanceReads(d, i)
		return {
			reads: held,
			probes: [],
			cores: coresOf(Arr.map(held, (_, read): CoreSource => ({ kind: "read", read }))),
			uses: [],
			rows: [{ kind: "core", core: 0 }],
			query: i.query
		}
	})
	const uses = Arr.sort(
		Arr.flatMap(s.instances, (i, cte): ReadonlyArray<CteUse> =>
			i.at === undefined ? [] : [{ cte, probes: [], core: 0, at: i.at }]
		),
		Order.mapInput(Order.Number, (u: CteUse) => u.at)
	)
	return {
		writes: writesOf(s),
		reads,
		probes: [],
		cores: coresOf([
			...Arr.map(uses, (_, use): CoreSource => ({ kind: "use", use })),
			...Arr.map(reads, (_, read): CoreSource => ({ kind: "read", read }))
		]),
		uses,
		ctes,
		stashes: false,
		fills: []
	}
}

/**
 * The statement every member closes with: an insert of F that reads nothing, so no member is a flight of one statement
 * that writes nothing, which the borrow rules place no read of (analysis/isolation/borrows.ts memberBorrows).
 */
const closing: StatementFacts = {
	writes: [
		{
			relation: "F",
			op: "insert",
			keyedBy: "arbiter",
			sets: [],
			certain: true,
			carriers: [],
			from: []
		}
	],
	reads: [],
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes: false,
	fills: []
}

/** The case's member: one statement per drawn statement, in flight order, then the closing insert. */
export const memberOf = (d: Drawn): MemberFacts => ({
	name: "m",
	statements: Arr.append(
		Arr.map(d.statements, (s) => statementOf(d, s)),
		closing
	)
})

/**
 * The member's expansion: each statement reads its own reads and, after them, the reads of every instance it uses, each
 * as a read of its own body, so no two instances share a read; an instance no use reads reads nothing there either.
 */
export const expansionOf = (d: Drawn): MemberFacts => ({
	name: "m",
	statements: Arr.append(
		Arr.map(d.statements, (s): StatementFacts => {
			const reads = [
				...ownReads(s),
				...Arr.flatMap(s.instances, (i) => (i.at === undefined ? [] : instanceReads(d, i)))
			]
			return {
				writes: writesOf(s),
				reads,
				probes: [],
				cores: coresOf(Arr.map(reads, (_, read): CoreSource => ({ kind: "read", read }))),
				uses: [],
				ctes: [],
				stashes: false,
				fills: []
			}
		}),
		closing
	)
})

const relationFacts = (rel: Rel): RelationFacts => ({
	triggerLaws: [],
	keys: [rel === "F" ? ["k"] : ["k", "n"]],
	primary: rel === "F" ? ["k"] : ["k", "n"],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: [],
	exclusions: []
})

/** The installation every case is proven under: each relation's facts, no unit, and one role granted every change. */
export const installation: BorrowInstallation = borrowInstallation(
	new Map(Arr.map(RELS, (rel) => [rel, relationFacts(rel)] as const)),
	[
		new Map(
			Arr.map(
				RELS,
				(rel) => [rel, new Set(["SELECT", "INSERT", "UPDATE", "DELETE"] as const)] as const
			)
		)
	],
	new Map(),
	new Map(),
	new Set(),
	new Set(),
	new Map(),
	new Map()
)

/**
 * Whether some read of a query CTE of the case's member takes one mode at two of its instances: the same read of the
 * same query, the same read fact by its canonical text, at two instances a use reads, as the borrow rules key a placed
 * read (analysis/isolation/seals.ts readsUnder). Every read of the box stands beneath no probe, so it takes its base mode
 * wherever a site reaches it. Two instances of one query whose read binds k to two parameters read two facts, two reads
 * of the statement.
 */
export const sharedRead = (d: Drawn): boolean =>
	Arr.some(d.statements, (s) => {
		const seen = new Map<string, number>()
		for (const [cte, i] of s.instances.entries()) {
			if (i.at === undefined) {
				continue
			}
			for (const [at, read] of instanceReads(d, i).entries()) {
				const key = `${i.query}|${at}|${canonicalTextOf(read)}|${read.base}`
				const first = seen.get(key)
				if (first !== undefined && first !== cte) {
					return true
				}
				seen.set(key, cte)
			}
		}
		return false
	})

/** What placed-reads.test.ts's property notes of a case: whether it holds a shared read (sharedRead). */
export type Situation =
	| "a read of a query CTE taking one mode at two instances"
	| "a case of no such read"

/**
 * A case aimed at a situation by construction: a drawn case whose first statement also reads, at its first place, two
 * instances of its first query binding each read alike, which holds a shared read; or a drawn case whose every
 * instance is of a query of its own, so no two instances share a read.
 */
export const situationAim = (situation: Situation): Gen<Drawn> => {
	switch (situation) {
		case "a read of a query CTE taking one mode at two instances":
			return (s) => {
				const drawn = s.draw(drawnGen)
				const twin: DrawnInstance = {
					query: 0,
					by: Arr.map(drawn.queries[0], () => s.draw(byGen)),
					at: 0
				}
				const [head, ...rest] = drawn.statements
				return {
					...drawn,
					statements: [{ ...head, instances: [...head.instances, twin, twin] }, ...rest]
				}
			}
		case "a case of no such read":
			return (s) => {
				const drawn = s.draw(drawnGen)
				const instances = Arr.flatMap(drawn.statements, (st) => st.instances)
				const queries = Arr.map(instances, (i) => drawn.queries[i.query] ?? drawn.queries[0])
				const firsts = Arr.scan(drawn.statements, 0, (n, st) => n + st.instances.length)
				return {
					queries: Arr.isReadonlyArrayNonEmpty(queries) ? queries : drawn.queries,
					statements: Arr.map(drawn.statements, (st, j) => ({
						...st,
						instances: Arr.map(st.instances, (inst, i) => ({
							...inst,
							query: (firsts[j] ?? 0) + i
						}))
					}))
				}
			}
	}
}
