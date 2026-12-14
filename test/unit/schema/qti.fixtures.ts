/** What qti.test.ts reads: the QTI database's first end-to-end program (Timeback's modulePathsOf), restated in v2's schema API. */

import * as g from "@bjornpagen/grizzle-schema"
import type { RelationParam } from "@bjornpagen/grizzle-schema"
import type { CompileInput } from "@bjornpagen/grizzle-schema/desc"
import { descOf, type ModuleExport } from "@bjornpagen/grizzle-schema/desc-of"
import { decodeInput, encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, Order, Predicate, Record as Rec } from "effect"
import * as timeback from "#test/fixtures/consumers/qti/timeback.schema.ts"
import { repoRoot } from "#test/support/files.ts"

const module = "test/fixtures/consumers/qti/timeback.schema.ts"

const exported: ReadonlyArray<ModuleExport> = Arr.map(Rec.toEntries(timeback), ([name, value]) => ({
	module,
	export: name,
	value
}))

/** The fixture's one compile input, or a failure naming every refusal and where its call stands. */
const inputOf = (exports: ReadonlyArray<ModuleExport>): CompileInput => {
	const described = descOf(repoRoot, exports)
	if (described.kind === "refused") {
		return assert.fail(
			`refused: ${Arr.join(
				Arr.map(described.refusals, (r) => `${r.file}:${r.line} ${r.code} ${r.message}`),
				"; "
			)}`
		)
	}
	assert.equal(described.inputs.length, 1, "one installation")
	return Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
}

/**
 * The writer describes the fixture with no refusal, and its canonical text reads back as the same text (the writer's
 * own reader: this holds the writer to its format, not the engine's reader to it).
 */
export const theWriterDescribesTheSchema = Effect.sync(() => {
	const written = encodeInput(inputOf(exported))
	if (written.kind !== "text") {
		return assert.fail(
			`the writer's input is refused at ${written.refusal.path}: ${written.refusal.message}`
		)
	}
	const decoded = decodeInput(written.text)
	if (decoded.kind !== "decoded") {
		return assert.fail("the writer's text reads back")
	}
	const again = encodeInput(decoded.input)
	assert.equal(again.kind === "text" ? again.text : "", written.text, "and writes the same bytes")
})

/**
 * modulePathsOf's rule as the description states it: atom 0 reads the relation parameter `digests`, declared once with
 * heading { configDigest: sha256 }; atom 1 reads ModulePath with its configDigest bound to atom 0's; the head projects
 * atom 0's configDigest and atom 1's module and path.
 */
export const theQueryReadsItsRelationParameter = Effect.sync(() => {
	const input = inputOf(exported)
	const schema = Option.getOrElse(
		Arr.findFirst(input.description.schemas, (s) => s.name === "TimebackStored"),
		() => assert.fail("the TimebackStored layer")
	)
	const query = Option.getOrElse(
		Arr.findFirst(schema.queries, (q) => q.name === "modulePathsOf"),
		() => assert.fail("the query modulePathsOf")
	)
	const atom0 = { kind: "attribute", atom: 0, attribute: "configDigest" } as const
	assert.deepEqual(query.params, [
		{
			name: "digests",
			type: { kind: "relation", heading: [{ name: "configDigest", type: { kind: "sha256" } }] }
		}
	])
	assert.deepEqual(query.body, {
		kind: "rules",
		arms: [
			{
				atoms: [
					{ source: { kind: "relationParam", name: "digests" }, bindings: [] },
					{
						source: { kind: "relation", name: "ModulePath" },
						bindings: [{ attribute: "configDigest", value: atom0 }]
					}
				],
				selection: [],
				projection: [
					{ name: "configDigest", head: { kind: "term", value: atom0 } },
					{
						name: "module",
						head: { kind: "term", value: { kind: "attribute", atom: 1, attribute: "module" } }
					},
					{
						name: "path",
						head: { kind: "term", value: { kind: "attribute", atom: 1, attribute: "path" } }
					}
				]
			}
		]
	})
})

/**
 * The relation-parameter programs the builder can state over one relation R(k), each with the refusal codes the writer
 * must give it, in order ([] for a legal one): legal reads (one atom, a self-join, an atomOn filter, a nested rule's
 * read) and each misstatement (a name twice, beside a scalar or a page parameter, an empty heading alone, twice or in a
 * derived relation, a parameter in a derived relation, another program's handle, a filter on an attribute the heading
 * lacks).
 */
export const relationParamCases = [
	"read once",
	"read twice (a self-join)",
	"read through a filter",
	"read in a nested rule",
	"its heading changed after it is declared",
	"declared twice",
	"named like a scalar parameter",
	"named like a page parameter",
	"of an empty heading",
	"of an empty heading, declared twice",
	"in a derived relation",
	"of an empty heading in a derived relation",
	"read by another program",
	"filtered on an attribute it lacks",
	"one handle written by two changes",
	"a handle and a name alike in one program",
	"another program's handle written by a change"
] as const
type RelationParamCase = (typeof relationParamCases)[number]

const expectedCodes: Readonly<Record<RelationParamCase, ReadonlyArray<string>>> = {
	"read once": [],
	"read twice (a self-join)": [],
	"read through a filter": [],
	"read in a nested rule": [],
	"its heading changed after it is declared": [],
	"declared twice": ["GZ0104"],
	"named like a scalar parameter": ["GZ0104"],
	"named like a page parameter": ["GZ0104"],
	"of an empty heading": ["GZ0101"],
	"of an empty heading, declared twice": ["GZ0101", "GZ0104"],
	"in a derived relation": ["GZ0102"],
	"of an empty heading in a derived relation": ["GZ0101", "GZ0102"],
	"read by another program": ["GZ0103"],
	"filtered on an attribute it lacks": ["GZ0103"],
	"one handle written by two changes": [],
	"a handle and a name alike in one program": ["GZ0104"],
	"another program's handle written by a change": ["GZ0103"]
}

/** The case's layer: R(k) and the programs the case states. */
const exportsOf = (c: RelationParamCase): Record<string, unknown> => {
	const L = g.schema("L")
	const R = L.relation("R", { k: g.sha256, v: g.sha256 }, ["k"])
	const keys = { k: g.sha256 }
	const rows = { k: g.sha256, v: g.sha256 }
	const one = (body: Parameters<typeof L.query>[1]) => ({ L, R, q: L.query("q", body) })
	switch (c) {
		case "read once":
			return one((q) => ({ k: q.atom(q.relationParam("p", keys)).k }))
		case "read twice (a self-join)":
			return one((q) => {
				const p = q.relationParam("p", keys)
				const a = q.atom(p)
				const b = q.atomOn(p, (f) => f.on("k", a.k))
				return { a: a.k, b: b.k }
			})
		case "read through a filter":
			return one((q) => {
				const r = q.atom(R)
				return { k: q.atomOn(q.relationParam("p", keys), (f) => f.on("k", r.v)).k }
			})
		case "read in a nested rule":
			return one((q) => {
				const p = q.relationParam("p", keys)
				const r = q.atom(R)
				q.nest("ps", "many", (c, outer) => ({ k: c.atomOn(p, (f) => f.on("k", outer("v"))).k }))
				return { k: r.k }
			})
		case "its heading changed after it is declared":
			return one((q) => {
				const h: Record<string, typeof g.sha256> = { k: g.sha256 }
				const p = q.relationParam("p", h)
				h["x"] = g.sha256
				Reflect.deleteProperty(h, "k")
				return { k: q.atom(p)["k"] ?? assert.fail("the declared attribute k") }
			})
		case "declared twice":
			return one((q) => {
				const a = q.atom(q.relationParam("p", keys))
				const b = q.atom(q.relationParam("p", { v: g.sha256 }))
				return { a: a.k, b: b.v }
			})
		case "named like a scalar parameter":
			return one((q) => {
				const a = q.atom(q.relationParam("p", keys))
				q.select(g.eq(a.k, q.param("p", g.sha256)))
				return { k: a.k }
			})
		case "named like a page parameter":
			return one((q) => {
				const a = q.atom(q.relationParam("p", keys))
				q.orderBy("k", "asc")
				q.takeParam("p")
				return { k: a.k }
			})
		case "of an empty heading":
			return one((q) => {
				q.atom(q.relationParam("p", {}))
				return { k: q.atom(R).k }
			})
		case "of an empty heading, declared twice":
			return one((q) => {
				const a = q.atom(q.relationParam("p", keys))
				q.atom(q.relationParam("p", {}))
				return { k: a.k }
			})
		case "in a derived relation":
			return {
				L,
				R,
				d: L.derived("D", keys, ["k"], (q) => ({ k: q.atom(q.relationParam("p", keys)).k }))
			}
		case "of an empty heading in a derived relation":
			return {
				L,
				R,
				d: L.derived("D", keys, ["k"], (q) => {
					q.atom(q.relationParam("p", {}))
					return { k: q.atom(R).k }
				})
			}
		case "read by another program": {
			const leaked: Array<RelationParam<typeof keys>> = []
			return {
				L,
				R,
				q1: L.query("q1", (q) => {
					const p = q.relationParam("p", keys)
					leaked.push(p)
					return { k: q.atom(p).k }
				}),
				q2: L.query("q2", (q) => ({
					k: q.atom(Option.getOrElse(Arr.head(leaked), () => assert.fail("q1's parameter"))).k
				}))
			}
		}
		case "one handle written by two changes": {
			const S = L.relation("S", { k: g.sha256, v: g.sha256 }, ["k"])
			return {
				L,
				R,
				S,
				u: L.updateProgram(
					"u",
					"call",
					(u) => {
						const p = u.relationParam("p", rows)
						return [u.insert(R).fromInput(p), u.insert(S).fromInput(p)]
					},
					[]
				)
			}
		}
		case "a handle and a name alike in one program": {
			const S = L.relation("S", { k: g.sha256, v: g.sha256 }, ["k"])
			return {
				L,
				R,
				S,
				u: L.updateProgram(
					"u",
					"call",
					(u) => [u.insert(R).fromInput(u.relationParam("p", rows)), u.insert(S).fromInput("p")],
					[]
				)
			}
		}
		case "another program's handle written by a change": {
			const leaked: Array<RelationParam<typeof rows>> = []
			return {
				L,
				R,
				q1: L.query("q1", (q) => {
					const p = q.relationParam("p", rows)
					leaked.push(p)
					return { k: q.atom(p).k }
				}),
				u: L.updateProgram(
					"u",
					"call",
					(u) => [
						u
							.insert(R)
							.fromInput(Option.getOrElse(Arr.head(leaked), () => assert.fail("q1's parameter")))
					],
					[]
				)
			}
		}
		case "filtered on an attribute it lacks":
			return one((q) => {
				const r = q.atom(R)
				const wide: Record<string, typeof g.sha256> = { k: g.sha256 }
				return {
					k: q.atomOn(q.relationParam("p", wide), (f) => f.on("v", r.v))["k"] ?? assert.fail("k")
				}
			})
	}
}

/** The names every relationParam source under a description node reads, nested rules included. */
const relationParamReads = (node: unknown): ReadonlyArray<string> => {
	if (Arr.isArray(node)) {
		return Arr.flatMap(node, relationParamReads)
	}
	if (!Predicate.isReadonlyObject(node)) {
		return []
	}
	const own =
		Predicate.hasProperty(node, "kind") &&
		node.kind === "relationParam" &&
		Predicate.hasProperty(node, "name") &&
		Predicate.isString(node.name)
			? [node.name]
			: []
	return [...own, ...Arr.flatMap(Rec.values(node), relationParamReads)]
}

/** The writer's refusal codes for the case, in its order, or its description where it refuses nothing. */
const describedCase = (c: RelationParamCase) =>
	descOf(
		repoRoot,
		Arr.map(Rec.toEntries(exportsOf(c)), ([name, value]) => ({
			module: "cases.schema.ts",
			export: name,
			value
		}))
	)

/**
 * The writer refuses the case with exactly its codes; a legal case describes every relation parameter it reads with
 * the heading it was declared with, and every atom of a relationParam source names a declared relation parameter.
 */
export const theWriterChecks = (c: RelationParamCase) =>
	Effect.sync(() => {
		const described = describedCase(c)
		const codes: ReadonlyArray<string> =
			described.kind === "refused"
				? Arr.sort(
						Arr.map(described.refusals, (r) => r.code),
						Order.String
					)
				: []
		assert.deepEqual(codes, expectedCodes[c], `a relation parameter ${c}`)
		if (described.kind !== "refused") {
			const input = Option.getOrElse(Arr.head(described.inputs), () =>
				assert.fail("one installation")
			)
			for (const schema of input.description.schemas) {
				for (const program of schema.updatePrograms) {
					assert.deepEqual(
						program.params,
						[
							{
								name: "p",
								type: {
									kind: "relation",
									heading: [
										{ name: "k", type: { kind: "sha256" } },
										{ name: "v", type: { kind: "sha256" } }
									]
								}
							}
						],
						"one parameter p, declared once by its handle"
					)
					assert.deepEqual(
						Arr.map(program.changes, (c) => c.tuples),
						[
							{ kind: "param", name: "p" },
							{ kind: "param", name: "p" }
						],
						"each change writes the one declared p"
					)
				}
				for (const query of schema.queries) {
					const relationParams = Arr.filter(query.params, (p) => p.type.kind === "relation")
					assert.deepEqual(
						relationParams,
						[
							{
								name: "p",
								type: { kind: "relation", heading: [{ name: "k", type: { kind: "sha256" } }] }
							}
						],
						"p, declared once with its heading as declared"
					)
					const read = relationParamReads(query.body)
					assert.ok(read.length > 0, "a relationParam atom")
					assert.ok(
						Arr.every(read, (name) => name === "p"),
						"every relationParam atom names the declared p"
					)
				}
			}
		}
	})
