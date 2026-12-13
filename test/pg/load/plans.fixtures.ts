/**
 * The probe law's second method (plans.test.ts): plans drawn from PostgreSQL's plan alphabet, and an executor model that
 * counts how many times each scan of a plan runs when every row source yields one row and when it yields two. A scan of
 * a session table whose run count grows with the rows is read once a row of something else; a Seq Scan of a stored
 * relation reads it whole. test/support/load/probes.ts refusedReadsOf must name exactly the scans the model counts so.
 *
 * The model follows the executor's rescans (src/backend/executor): a Nested Loop starts its inner side once for each
 * row of its outer side (nodeNestloop.c); a SubPlan runs once for each row its parent evaluates it on (nodeSubplan.c);
 * an InitPlan, a CTE's among them, runs once while no parameter of it changes; a Hash, a hashed Aggregate or a
 * Materialize whose subtree takes no parameter keeps what it built across its parent's rescans (ExecReScanHashJoin,
 * ExecReScanAgg, ExecReScanMaterial); a CTE Scan rereads its CTE's tuplestore at every start; a ModifyTable writes its
 * target and scans nothing of it. A scan whose conditions name a row outside its subtree runs again for each value of
 * that row.
 *
 * @module
 */
import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { workload } from "#compiler/program/workload/value.ts"
import { login, role, wholeEntriesOf, wholeWritesOf } from "#compiler/public/schema.ts"
import { loaded } from "#compiler/public/workload.ts"
import type { AnyLogin } from "#compiler/types/schema/world.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import type { AmbientSession } from "#test/support/ambient.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import type { Read } from "#test/support/load/probes.ts"
import {
	buildWSchema,
	resolveSchema,
	schemaSketchGen,
	type WSchema
} from "#test/support/oracle/write/schema.ts"

/** A plan node of the law's alphabet: a node type, its relation and alias, its children and its relationship. */
export const node = (
	type: string,
	at: Readonly<Record<string, string>>,
	plans: ReadonlyArray<Read>
): Read => ({ ...at, "Node Type": type, Plans: plans })

/** A scan of a session table (`grizzle_s_…`) or a stored one, as `alias`, in `relationship`, with its conditions. */
export const scan = (
	relation: string,
	alias: string,
	relationship: string,
	conditions: Readonly<Record<string, string>>
) =>
	node(
		Str.startsWith("grizzle_")(relation) ? "Seq Scan" : "Index Scan",
		{ "Relation Name": relation, Alias: alias, "Parent Relationship": relationship, ...conditions },
		[]
	)

/** Whether a relation is one of a load's session tables. */
const isSession = (relation: string): boolean => Str.startsWith("grizzle_")(relation)

/** The condition fields a plan node may state. */
const conditionKeys = [
	"Filter",
	"Index Cond",
	"Recheck Cond",
	"Hash Cond",
	"Merge Cond",
	"Join Filter",
	"TID Cond"
] as const

/** Whether a character continues an identifier. */
const identifierChar = (c: string): boolean =>
	(c >= "a" && c <= "z") ||
	(c >= "A" && c <= "Z") ||
	(c >= "0" && c <= "9") ||
	c === "_" ||
	c === "$"

/**
 * The aliases a condition's text reads columns of, by a character scan: each `alias.column` (either part quoted or not)
 * that no `::` (a cast's type) and no name precedes, and no `(` follows (a function's schema-qualified name).
 */
const referencesIn = (text: string): ReadonlyArray<string> => {
	const cs = Str.split(text, "")
	/** The character at `i`, or none past either end. */
	const ch = (i: number): string => cs[i] ?? ""
	const found: Array<string> = []
	let at = 0
	while (at < cs.length) {
		const before = at === 0 ? "" : ch(at - 1)
		const quoted = ch(at) === '"'
		const startsName = quoted || identifierChar(ch(at))
		if (
			!startsName ||
			identifierChar(before) ||
			before === "." ||
			before === '"' ||
			before === ":"
		) {
			at += 1
			continue
		}
		const nameEnd = (from: number): number => {
			if (ch(from) === '"') {
				let i = from + 1
				while (i < cs.length && !(ch(i) === '"' && ch(i + 1) !== '"')) {
					i += ch(i) === '"' ? 2 : 1
				}
				return i + 1
			}
			let i = from
			while (i < cs.length && identifierChar(ch(i))) {
				i += 1
			}
			return i
		}
		const first = nameEnd(at)
		if (ch(first) !== ".") {
			at = first
			continue
		}
		const second = nameEnd(first + 1)
		let after = second
		while (ch(after) === " ") {
			after += 1
		}
		if (second > first + 1 && ch(after) !== "(") {
			const alias = Arr.join(cs.slice(at, first), "")
			found.push(quoted ? Str.replaceAll('""', '"')(Str.slice(1, -1)(alias)) : alias)
		}
		at = second
	}
	return found
}

/** Every node of a subtree, itself first. */
const allOf = (n: Read): ReadonlyArray<Read> => [n, ...Arr.flatMap(n.Plans ?? [], allOf)]

/** Whether a subtree reads a column of a row outside it: a condition in it names an alias it does not scan. */
const takesOuterRow = (n: Read): boolean => {
	const own = new Set(Arr.flatMap(allOf(n), (m) => (m.Alias === undefined ? [] : [m.Alias])))
	return Arr.some(allOf(n), (m) =>
		Arr.some(conditionKeys, (key) => {
			const text = m[key]
			return text !== undefined && Arr.some(referencesIn(text), (alias) => !own.has(alias))
		})
	)
}

/** The rows a node yields when every row source yields `k`: one for an ungrouped Aggregate or an input-less Result. */
const rowsOf = (n: Read, k: number): number =>
	(n["Node Type"] === "Aggregate" && n.Strategy === "Plain" && n["Group Key"] === undefined) ||
	(n["Node Type"] === "Result" && (n.Plans ?? []).length === 0)
		? 1
		: k

/** Whether a node keeps what it built across its parent's rescans while no parameter of it changes. */
const keepsBuilt = (n: Read): boolean =>
	n["Node Type"] === "Hash" ||
	n["Node Type"] === "Materialize" ||
	(n["Node Type"] === "Aggregate" && n.Strategy === "Hashed")

/** A read the model counts: the relation a scan reads (a CTE Scan's as `CTE <name>`), and how many times it runs. */
interface Run {
	readonly relation: string
	readonly session: boolean
	readonly whole: boolean
	readonly runs: number
}

/**
 * Every scan's runs when the plan's top runs once and every row source yields `k` rows: the executor's starts of each
 * node, a child started per row where its parent rescans it and once where a kept build or a parameter-free InitPlan
 * holds it.
 */
const runsOf = (plan: Read, k: number): ReadonlyArray<Run> => {
	const sessionCtes = new Set(
		Arr.flatMap(allOf(plan), (n) => {
			const name = n["Subplan Name"] ?? ""
			return n["Parent Relationship"] === "InitPlan" &&
				Str.startsWith("CTE ")(name) &&
				Arr.some(
					allOf(n),
					(m) =>
						m["Relation Name"] !== undefined &&
						isSession(m["Relation Name"]) &&
						Str.endsWith(" Scan")(m["Node Type"])
				)
				? [Str.slice(4)(name)]
				: []
		})
	)
	const visit = (n: Read, starts: number): ReadonlyArray<Run> => {
		const relation = n["Relation Name"]
		const scanning = Str.endsWith(" Scan")(n["Node Type"])
		const perValue = scanning && takesOuterRow(n) ? k : 1
		const cte = n["CTE Name"]
		const own: ReadonlyArray<Run> =
			relation !== undefined && scanning
				? [
						{
							relation,
							session: isSession(relation),
							whole:
								n["Node Type"] === "Seq Scan" && !isSession(relation) && n.Schema !== "pg_catalog",
							runs: starts * perValue
						}
					]
				: n["Node Type"] === "CTE Scan" && cte !== undefined && sessionCtes.has(cte)
					? [{ relation: `CTE ${cte}`, session: true, whole: false, runs: starts * perValue }]
					: []
		const children = n.Plans ?? []
		const outer = Arr.findFirst(children, (c) => c["Parent Relationship"] === "Outer")
		return [
			...own,
			...Arr.flatMap(children, (child) => {
				const relationship = child["Parent Relationship"]
				const childStarts =
					(keepsBuilt(child) || relationship === "InitPlan") && !takesOuterRow(child)
						? Math.min(starts, 1)
						: relationship === "SubPlan" || relationship === "InitPlan"
							? starts * k
							: n["Node Type"] === "Nested Loop" && relationship === "Inner"
								? starts * (outer._tag === "Some" ? rowsOf(outer.value, k) : k)
								: starts
				return visit(child, childStarts)
			})
		]
	}
	return visit(plan, 1)
}

/**
 * The reads of a plan the model refuses, by relation: each session scan whose runs grow from one row a source to two,
 * and each whole read of a stored relation.
 */
export const modelRefusedOf = (plan: Read): ReadonlyArray<string> => {
	const one = runsOf(plan, 1)
	const two = runsOf(plan, 2)
	return Arr.flatMap(one, (a, i) => {
		const b = defined(two[i], "the same scan at two rows a source")
		return [...(a.session && b.runs > a.runs ? [a.relation] : []), ...(a.whole ? [a.relation] : [])]
	})
}

/** The relation each of refusedReadsOf's reads names: the text after its last ` over ` or ` of `. */
export const relationOfRead = (read: string): string =>
	Option.match(Str.lastIndexOf(" over ")(read), {
		onSome: (at) => Str.slice(at + 6)(read),
		onNone: () =>
			Option.match(Str.lastIndexOf(" of ")(read), {
				onSome: (at) => Str.slice(at + 4)(read),
				onNone: () => read
			})
	})

/** Plan generation's alphabet: relations, a session table's and a stored one's. */
const sessionNames = ["grizzle_s_stage", "grizzle_d_delta"] as const
const storedNames = ["book", "edition"] as const

/** A drawn condition on a scan as `alias`: none, its own column, an outer row's, a statement's parameter, a cast, a call. */
const conditionGen =
	(alias: string): Gen<Readonly<Record<string, string>>> =>
	(s) =>
		s.draw(
			weighted<Readonly<Record<string, string>>>([
				[3, element([{}] as const)],
				[2, element([{ Filter: `(${alias}.c = 1)` }] as const)],
				[2, element([{ Filter: `(${alias}.c = o.c)` }] as const)],
				[1, element([{ Filter: `(${alias}.c > $1)` }] as const)],
				[1, element([{ Filter: `((${alias}.c)::casts.text_t IS NOT NULL)` }] as const)],
				[1, element([{ Filter: `(NOT casts.row_check((${alias}.c)::casts.text_t))` }] as const)]
			])
		)

/**
 * A DELETE of a stored relation as `as` over a Hash Join of a Seq Scan of a stored relation against the hashed tids of a
 * session table as `ids`: its target or another, as `as` or `other`, joined by its tid alone, by another column or by
 * its tid and another condition.
 */
const tidDeleteGen =
	(relationship: string, as: string, other: string): Gen<Read> =>
	(t) => {
		const target = t.draw(element(storedNames))
		return node(
			"ModifyTable",
			{
				"Parent Relationship": relationship,
				Operation: "Delete",
				"Relation Name": target,
				Alias: as
			},
			[
				node(
					"Hash Join",
					{
						"Parent Relationship": "Outer",
						"Hash Cond": t.draw(
							element([
								`(${as}.ctid = ${other}.c1)`,
								`(${as}.book = ${other}.c1)`,
								`((${as}.ctid = ${other}.c1) AND (${as}.c = 1))`
							] as const)
						)
					},
					[
						node(
							"Seq Scan",
							{
								"Relation Name": t.draw(element([target, ...storedNames] as const)),
								Alias: t.draw(element([as, other] as const)),
								"Parent Relationship": "Outer"
							},
							[]
						),
						node("Hash", { "Parent Relationship": "Inner" }, [
							scan(t.draw(element(sessionNames)), other, "Outer", {})
						])
					]
				)
			]
		)
	}

/**
 * A plan drawn from PostgreSQL's alphabet to `depth`: a scan of a session or stored relation, Seq or Index, under its
 * conditions; or a Nested Loop, a Hash Join over a Hash, an Aggregate (plain or hashed), a Materialize, a Subquery Scan
 * or a ModifyTable over children; each node possibly carrying a SubPlan or an InitPlan (a CTE's, read by a CTE Scan of
 * it beside); the root an outer row source `o`.
 */
export const planGen: Gen<Read> = (s) => {
	let next = 0
	const alias = (): string => {
		next += 1
		return `a${next}`
	}
	const scanGen =
		(relationship: string): Gen<Read> =>
		(t) => {
			const session = t.draw(element([true, false] as const))
			const relation = session ? t.draw(element(sessionNames)) : t.draw(element(storedNames))
			const as = alias()
			return node(
				t.draw(element(["Seq Scan", "Index Scan"] as const)),
				{
					"Relation Name": relation,
					Alias: as,
					"Parent Relationship": relationship,
					...t.draw(conditionGen(as))
				},
				[]
			)
		}
	const planAt =
		(depth: number, relationship: string): Gen<Read> =>
		(t) => {
			if (depth === 0) {
				return t.draw(scanGen(relationship))
			}
			const kind = t.draw(
				element([
					"scan",
					"nested loop",
					"hash join",
					"aggregate",
					"materialize",
					"subquery",
					"modify",
					"tid delete",
					"result"
				] as const)
			)
			const base: Read =
				kind === "scan"
					? t.draw(scanGen(relationship))
					: kind === "nested loop"
						? node("Nested Loop", { "Parent Relationship": relationship }, [
								t.draw(planAt(depth - 1, "Outer")),
								t.draw(planAt(depth - 1, "Inner"))
							])
						: kind === "hash join"
							? node("Hash Join", { "Parent Relationship": relationship }, [
									t.draw(planAt(depth - 1, "Outer")),
									node("Hash", { "Parent Relationship": "Inner" }, [
										t.draw(planAt(depth - 1, "Outer"))
									])
								])
							: kind === "aggregate"
								? node(
										"Aggregate",
										{
											"Parent Relationship": relationship,
											Strategy: t.draw(element(["Plain", "Hashed"] as const))
										},
										[t.draw(planAt(depth - 1, "Outer"))]
									)
								: kind === "materialize"
									? node("Materialize", { "Parent Relationship": relationship }, [
											t.draw(planAt(depth - 1, "Outer"))
										])
									: kind === "subquery"
										? node(
												"Subquery Scan",
												{ "Parent Relationship": relationship, Alias: alias() },
												[t.draw(planAt(depth - 1, "Subquery"))]
											)
										: kind === "modify"
											? node(
													"ModifyTable",
													{
														"Parent Relationship": relationship,
														"Relation Name": t.draw(element(sessionNames)),
														Alias: alias()
													},
													[t.draw(planAt(depth - 1, "Outer"))]
												)
											: kind === "tid delete"
												? t.draw(tidDeleteGen(relationship, alias(), alias()))
												: node("Result", { "Parent Relationship": relationship }, [])
			const attached = t.draw(element(["none", "subplan", "initplan", "cte"] as const))
			if (attached === "none" || depth < 2) {
				return base
			}
			const name = `r${next + 1}`
			const extra: ReadonlyArray<Read> =
				attached === "subplan"
					? [
							node("Result", { "Parent Relationship": "SubPlan", "Subplan Name": "SubPlan 1" }, [
								t.draw(planAt(depth - 2, "Outer"))
							])
						]
					: attached === "initplan"
						? [
								node(
									"Result",
									{ "Parent Relationship": "InitPlan", "Subplan Name": "InitPlan 1" },
									[t.draw(planAt(depth - 2, "Outer"))]
								)
							]
						: [
								node(
									"Aggregate",
									{
										"Parent Relationship": "InitPlan",
										"Subplan Name": `CTE ${name}`,
										Strategy: "Plain"
									},
									[t.draw(planAt(depth - 2, "Outer"))]
								),
								node(
									"CTE Scan",
									{ "Parent Relationship": "Outer", "CTE Name": name, Alias: name },
									[]
								)
							]
			return { ...base, Plans: [...(base.Plans ?? []), ...extra] }
		}
	const inner = s.draw(planAt(s.draw(int(0, 4)), "Inner"))
	return node("Nested Loop", {}, [scan("book", "o", "Outer", {}), inner])
}

/**
 * The plans the law was first held over, one of each standing a session table's scan may have (a hash built once under
 * a SubPlan, a probe under a SubPlan or a Nested Loop, a one-row outer, a written stage, an InitPlan, a CTE, a cast, a
 * function call, a stored relation read whole), each kept as a recorded value of planGen.
 */
export const lawPlans: Arr.NonEmptyReadonlyArray<Read> = [
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		node(
			"Hash Join",
			{
				"Parent Relationship": "SubPlan",
				"Subplan Name": "SubPlan 1",
				"Hash Cond": "(e.n = s.n)"
			},
			[
				scan("edition", "e", "Outer", { Filter: "(e.book = b.book)" }),
				node("Hash", { "Parent Relationship": "Inner" }, [
					scan("grizzle_s_stage", "s", "Outer", {})
				])
			]
		)
	]),
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		scan("grizzle_s_stage", "s", "SubPlan", { Filter: "(s.book = b.book)" })
	]),
	node("Nested Loop", {}, [
		scan("book", "b", "Outer", {}),
		scan("grizzle_s_stage", "s", "Inner", { Filter: "(s.book = b.book)" })
	]),
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		node(
			"Hash Join",
			{
				"Parent Relationship": "SubPlan",
				"Subplan Name": "SubPlan 1",
				"Hash Cond": "(e.n = s.n)"
			},
			[
				scan("edition", "e", "Outer", {}),
				node("Hash", { "Parent Relationship": "Inner" }, [
					scan("grizzle_s_stage", "s", "Outer", { Filter: "(s.book = b.book)" })
				])
			]
		)
	]),
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		node(
			"Nested Loop",
			{
				"Parent Relationship": "SubPlan",
				"Subplan Name": "SubPlan 1",
				"Join Filter": "(e.n = s.n)"
			},
			[
				node("Limit", { "Parent Relationship": "Outer" }, [
					scan("edition", "e", "Outer", { Filter: "(e.book = b.book)" })
				]),
				node("Aggregate", { "Parent Relationship": "Inner", Strategy: "Hashed" }, [
					scan("grizzle_s_stage", "s", "Outer", {})
				])
			]
		)
	]),
	node("Nested Loop", {}, [
		node("Aggregate", { "Parent Relationship": "Outer", Strategy: "Plain" }, [
			scan("grizzle_s_carrier", "c", "Outer", {})
		]),
		node("Aggregate", { "Parent Relationship": "Inner", Strategy: "Plain" }, [
			scan("grizzle_s_stage", "s", "Outer", {})
		])
	]),
	node("Nested Loop", {}, [
		scan("book", "b", "Outer", {}),
		node(
			"ModifyTable",
			{
				"Parent Relationship": "Inner",
				Operation: "Insert",
				"Relation Name": "grizzle_s_stage",
				Alias: "s"
			},
			[node("Result", { "Parent Relationship": "Outer" }, [])]
		)
	]),
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		node(
			"Result",
			{
				"Parent Relationship": "SubPlan",
				"Subplan Name": "SubPlan 1",
				"One-Time Filter": "(InitPlan 2).col1"
			},
			[
				node(
					"Aggregate",
					{ "Parent Relationship": "InitPlan", "Subplan Name": "CTE r9", Strategy: "Plain" },
					[scan("grizzle_s_stage", "s", "Outer", {})]
				)
			]
		)
	]),
	node("Hash Join", { "Hash Cond": "(b.book = s.book)" }, [
		node("Seq Scan", { "Relation Name": "book", Alias: "b", "Parent Relationship": "Outer" }, []),
		node("Hash", { "Parent Relationship": "Inner" }, [scan("grizzle_s_stage", "s", "Outer", {})])
	]),
	node("Hash Join", { "Hash Cond": "(s.book = b.book)" }, [
		scan("grizzle_s_stage", "s", "Outer", {}),
		node("Hash", { "Parent Relationship": "Inner" }, [
			node("Seq Scan", { "Relation Name": "book", Alias: "b", "Parent Relationship": "Outer" }, [])
		])
	]),
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		node(
			"Hash Join",
			{
				"Parent Relationship": "SubPlan",
				"Subplan Name": "SubPlan 1",
				"Hash Cond": "((e.n)::casts.natural_n = s.n)"
			},
			[
				scan("edition", "e", "Outer", {}),
				node("Hash", { "Parent Relationship": "Inner" }, [
					scan("grizzle_s_stage", "s", "Outer", {
						Filter: '((s.text)::"casts"."text_t" IS NOT NULL)'
					})
				])
			]
		)
	]),
	node("Nested Loop", {}, [
		node(
			"Aggregate",
			{ "Parent Relationship": "InitPlan", "Subplan Name": "CTE r9", Strategy: "Plain" },
			[scan("grizzle_s_stage", "s", "Outer", {})]
		),
		scan("book", "b", "Outer", {}),
		node("CTE Scan", { "Parent Relationship": "Inner", "CTE Name": "r9", Alias: "r9" }, [])
	]),
	node("Nested Loop", {}, [
		scan("book", "b", "Outer", {}),
		node(
			"Subquery Scan",
			{ "Parent Relationship": "Inner", Alias: "l", Filter: "(l.book = b.book)" },
			[
				node(
					"Result",
					{ "Parent Relationship": "Subquery", "One-Time Filter": "(InitPlan 1).col1" },
					[
						node(
							"Aggregate",
							{
								"Parent Relationship": "InitPlan",
								"Subplan Name": "InitPlan 1",
								Strategy: "Plain"
							},
							[scan("grizzle_d_delta", "d", "Outer", {})]
						)
					]
				)
			]
		)
	]),
	node("Index Scan", { "Relation Name": "book", Alias: "b" }, [
		node(
			"Aggregate",
			{ "Parent Relationship": "InitPlan", "Subplan Name": "CTE r9", Strategy: "Plain" },
			[
				scan("grizzle_s_stage", "s", "Outer", {
					Filter: "(NOT casts.row_check((s.c3)::casts.text_t))"
				})
			]
		)
	]),
	node("Hash Join", { "Hash Cond": "(e.book = s.book)" }, [
		scan("edition", "e", "Outer", { Filter: "(e.n > $1)" }),
		node("Hash", { "Parent Relationship": "Inner" }, [scan("grizzle_s_stage", "s", "Outer", {})])
	]),
	node("ModifyTable", { Operation: "Delete", "Relation Name": "edition", Alias: "r1" }, [
		node("Hash Join", { "Parent Relationship": "Outer", "Hash Cond": "(r1.ctid = ids.c1)" }, [
			node(
				"Seq Scan",
				{ "Relation Name": "edition", Alias: "r1", "Parent Relationship": "Outer" },
				[]
			),
			node("Hash", { "Parent Relationship": "Inner" }, [
				scan("grizzle_d_delta", "ids", "Outer", {})
			])
		])
	])
]

/** A drawn schema, the write oracle's (oracle/write/schema.ts schemaSketchGen, resolved). */
export const drawnSchemaGen: Gen<WSchema> = (s) => s.draw(resolveSchema(s.draw(schemaSketchGen)))

/**
 * `schema` installed as `grizzle generate` drafts it (install-migrate.ts installGenerated), its full role `writer` in
 * the login `server` serving one loaded member, `load`, which inserts into every relation the schema holds: the load
 * file whose statements the law reads, and the login that serves it.
 */
export const drawnLoadInstall = (schema: WSchema, ambient: AmbientSession) =>
	Effect.gen(function* () {
		const built = buildWSchema(schema, "Wl")
		const logins: Array<AnyLogin> = []
		const { installed } = yield* installGenerated(
			(name) => {
				const value = built.rename(name)
				const writer = role(value, "writer", wholeEntriesOf(value), {
					writes: wholeWritesOf(value),
					contexts: [],
					scope: {}
				})
				const load = ChangeSet.empty(value).insertAll(Rec.map(built.relations, () => []))
				const server = login(value, "server", [writer], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(writer, { load: loaded(load) })]
				})
				logins.push(server)
				return { schema: value, logins: [server] }
			},
			{ ambient, label: "loadlaw" }
		)
		const server = Option.getOrThrow(Arr.last(logins))
		return { installed, login: server }
	})
