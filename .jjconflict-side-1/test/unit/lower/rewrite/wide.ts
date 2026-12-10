import { boolean, type Gen, int as intGen, map, option, uniqueArray } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { makeIdSupply, type NodeId } from "#compiler/core/ids.ts"
import { DagBuilder } from "#compiler/ir/builder.ts"
import { rooted } from "#compiler/ir/dag.ts"
import { type TypedLiteral, storedColumn } from "#compiler/ir/expr.ts"
import { conservativeMeta, type Heading, type MetaSpec, type VarDecl } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { statedKey } from "#test/support/fixtures/ir/build.ts"
import { validateDag } from "#test/support/oracle/dag-validate.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import {
	boolType,
	compareParamType,
	int4Type,
	scalarOfSpec
} from "#test/support/oracle/gen/domain.ts"
import { canonicalFacts } from "#test/support/oracle/gen/facts.ts"
import { definedOpOf } from "#test/support/oracle/gen/ops.ts"
import { type GenRelation, type GenSchema, schemaName } from "#test/support/oracle/gen/schema.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import { present } from "#test/support/unit/lower/support.ts"

/**
 * Unrefined text: no pattern, so no byte bound, which is what makes a column wide payload (late-fetch widePayload).
 *
 * Wide-payload query cases for R06 late fetch.
 *
 * The query generator draws text only with the generated pattern's byte bound (gen/domain.ts), so none of its columns
 * is wide payload and R06 never fires on it. These cases carry what R06 is about: a bounded take whose stage holds an
 * unrefined text column beside a declared key, under an order that avoids the text. Each is an ordinary QueryCase, so
 * the reference evaluator and the PostgreSQL oracle run it like a generated one.
 *
 * The schema is Doc(id, body, score) keyed by id, and Ref(id, doc, n) keyed by id; body is unrefined text. The
 * installer declares every text field with the generated pattern (gen/domain.ts fieldDescOf), which every body below
 * satisfies, so the installed column holds exactly the values the unrefined field holds. The stage is a region over
 * Doc, optionally joined to Ref, optionally filtered and optionally renamed; the take orders by score in either
 * direction, then a key, so its order is complete and ties in score are common, or, in a share of the
 * cases R06 must refuse, by the payload itself; the root is the take or a projection of it. In another share R06 must
 * refuse, the take is correlated: a region over Ref reads it, each Ref fact ranking only the documents its doc names,
 * so the take's rows are selected per outer tuple, and the root is that region or a projection of it.
 */
const wideText: ScalarType = compareParamType(scalarOfSpec({ carrier: "text" }))

const relation = (
	name: string,
	columns: ReadonlyArray<readonly [string, ScalarType]>,
	primaryKey: ReadonlyArray<string>
): GenRelation => ({
	name,
	columns: Arr.map(columns, ([c, type]) => ({ name: statedFieldName(c), type })),
	primaryKey: Arr.map(primaryKey, statedFieldName),
	keys: [],
	mutable: false
})

const Doc = relation(
	"Doc",
	[
		["id", int4Type],
		["body", wideText],
		["score", int4Type]
	],
	["id"]
)

const Ref = relation(
	"Ref",
	[
		["id", int4Type],
		["doc", int4Type],
		["n", int4Type]
	],
	["id"]
)

const wideSchema: GenSchema = {
	name: schemaName,
	relations: [Doc, Ref],
	closed: [],
	containments: []
}

const int = (n: number): TypedLiteral => ({ kind: "int", value: BigInt(n) })
const text = (s: string): TypedLiteral => ({ kind: "text", value: s })

/** Every value at most two code points, as the installed pattern requires. */
const bodies = ["", "a", "b", "ab", "é", "ba"] as const

const headingOf = (r: GenRelation): Heading =>
	Arr.map(r.columns, (c) => ({ name: c.name, type: c.type }))

interface WideSketch {
	readonly docs: ReadonlyArray<readonly [number, number, number]>
	readonly refs: ReadonlyArray<readonly [number, number, number]>
	readonly join: boolean
	readonly filter: number | undefined
	readonly rename: boolean
	readonly descending: boolean
	/** The order reads the payload, which R06 then refuses (the narrow tuple no longer decides the first k). */
	readonly orderBody: boolean
	readonly k: number
	readonly project: boolean
	/** The take ranks per Ref fact, the documents its doc names: rows selected per outer tuple, which R06 refuses. */
	readonly correlated: boolean
}

/** Up to six facts of one relation over ids 0..7, each id at most once. */
const factsGen = (
	second: number,
	third: number
): Gen<ReadonlyArray<readonly [number, number, number]>> =>
	uniqueArray(
		intGen(0, 7),
		(id) => (source) =>
			[id, source.draw(intGen(0, second)), source.draw(intGen(0, third))] as const,
		{ min: 0, max: 6 }
	)

const wideSketchGen: Gen<WideSketch> = (source) => ({
	docs: source.draw(factsGen(bodies.length - 1, 3)),
	refs: source.draw(factsGen(7, 2)),
	join: source.draw(boolean),
	filter: source.draw(map(option(intGen(0, 3)), Option.getOrUndefined)),
	rename: source.draw(boolean),
	descending: source.draw(boolean),
	orderBody: source.draw(map(intGen(0, 3), (n) => n === 0)),
	k: source.draw(intGen(1, 3)),
	project: source.draw(boolean),
	correlated: source.draw(map(intGen(0, 3), (n) => n === 0))
})

const keyed = (key: ReadonlyArray<FieldName>): MetaSpec => ({
	...conservativeMeta,
	logicalKeys: [statedKey(key)]
})

const resolveWide = (s: WideSketch): QueryCase => {
	const b = new DagBuilder(makeIdSupply())
	const column = (node: NodeId, name: string, type: ScalarType) =>
		b.expr(storedColumn(node, statedFieldName(name), type))
	const base = (r: GenRelation) =>
		b.node({
			kind: "Base",
			relation: r.name,
			occurrence: b.ids.occurrence(),
			primaryKey: nonEmptyList(r.primaryKey, "a primary key"),
			keys: [],
			relationKind: "relation",
			generated: [],
			digests: [],
			unit: [],
			determined: [],
			heading: headingOf(r),
			loc: undefined,
			meta: conservativeMeta
		})
	const vars = new Map<string, VarDecl>()
	const v = (name: string, type: ScalarType): VarDecl => {
		const known = vars.get(name)
		if (known !== undefined) {
			return known
		}
		const made: VarDecl = { id: b.ids.var(), name: statedFieldName(name), type }
		vars.set(name, made)
		return made
	}
	const docOcc = {
		id: b.ids.occurrence(),
		source: base(Doc),
		bindings: [
			{ column: statedFieldName("id"), var: v("id", int4Type) },
			{ column: statedFieldName("body"), var: v("body", wideText) },
			{ column: statedFieldName("score"), var: v("score", int4Type) }
		],
		constants: []
	}
	const refOcc = s.join
		? {
				id: b.ids.occurrence(),
				source: base(Ref),
				bindings: [
					{ column: statedFieldName("id"), var: v("rid", int4Type) },
					{ column: statedFieldName("doc"), var: v("id", int4Type) }
				],
				constants: []
			}
		: undefined
	const occurrences = refOcc === undefined ? [docOcc] : [refOcc, docOcc]
	const names = Arr.map(
		s.join ? ["rid", "id", "body", "score"] : ["id", "body", "score"],
		statedFieldName
	)
	const key = statedFieldName(s.join ? "rid" : "id")
	const typeOf = (name: string): ScalarType => present(vars.get(name), `the variable ${name}`).type
	let stage = b.node({
		kind: "MatchRegion",
		scope: b.ids.scope(),
		vars: [...vars.values()],
		occurrences,
		equalities: [],
		correlated: [],
		heading: Arr.map(names, (name) => ({ name, type: typeOf(name) })),
		meta: keyed([key]),
		loc: undefined
	})
	let heading: Heading = Arr.map(names, (name) => ({ name, type: typeOf(name) }))
	if (s.filter !== undefined) {
		const pred = b.expr({
			kind: "op",
			form: "fixed",
			op: definedOpOf("int4ge"),
			args: [
				column(stage.id, "score", int4Type),
				b.expr({
					kind: "literal",
					value: int(s.filter),
					args: [],
					type: int4Type,
					nonNull: "literal"
				})
			],
			type: boolType,
			nonNull: "strict",
			volatility: "immutable"
		})
		stage = b.node({
			kind: "Filter",
			input: stage,
			pred,
			heading,
			meta: keyed([key]),
			loc: undefined
		})
	}
	const rename = (name: string) => statedFieldName(s.rename ? `${name}_out` : name)
	if (s.rename) {
		const input = stage
		const out = Arr.map(heading, (c) => ({
			name: rename(c.name),
			expr: column(input.id, c.name, c.type)
		}))
		heading = Arr.map(heading, (c) => ({ name: rename(c.name), type: c.type }))
		stage = b.node({
			kind: "ProjectSet",
			input,
			out,
			heading,
			meta: keyed([rename(key)]),
			loc: undefined
		})
	}
	const outer = b.reserve()
	const outerVars = {
		ref: { id: b.ids.var(), name: statedFieldName("ref"), type: int4Type },
		d: { id: b.ids.var(), name: statedFieldName("d"), type: int4Type },
		body: { id: b.ids.var(), name: statedFieldName("doc_body"), type: wideText }
	}
	const take = b.node({
		kind: "Take",
		input: stage,
		orders: [
			{
				keys: [
					{ column: rename(s.orderBody ? "body" : "score"), dir: s.descending ? "desc" : "asc" },
					{ column: rename(key), dir: "asc" }
				]
			}
		],
		bound: { kind: "literal", k: BigInt(s.k) },
		correlation: s.correlated ? [{ column: rename("id"), expr: column(outer, "d", int4Type) }] : [],
		heading,
		meta: keyed([rename(key)]),
		loc: undefined
	})
	const read = s.correlated
		? b.define(outer, {
				kind: "MatchRegion",
				scope: b.ids.scope(),
				vars: [outerVars.ref, outerVars.d, outerVars.body],
				occurrences: [
					{
						id: b.ids.occurrence(),
						source: base(Ref),
						bindings: [
							{ column: statedFieldName("id"), var: outerVars.ref },
							{ column: statedFieldName("doc"), var: outerVars.d }
						],
						constants: []
					},
					{
						id: b.ids.occurrence(),
						source: take,
						bindings: [
							{ column: rename("id"), var: outerVars.d },
							{ column: rename("body"), var: outerVars.body }
						],
						constants: []
					}
				],
				equalities: [],
				correlated: [],
				heading: [
					{ name: statedFieldName("ref"), type: int4Type },
					{ name: statedFieldName("d"), type: int4Type },
					{ name: statedFieldName("doc_body"), type: wideText }
				],
				meta: conservativeMeta,
				loc: undefined
			})
		: take
	const delivered: ReadonlyArray<readonly [FieldName, ScalarType]> = s.correlated
		? [
				[statedFieldName("ref"), int4Type],
				[statedFieldName("doc_body"), wideText]
			]
		: [
				[rename("id"), int4Type],
				[rename("body"), wideText]
			]
	const root = s.project
		? b.node({
				kind: "ProjectSet",
				input: read,
				out: Arr.map(delivered, ([name, type]) => ({ name, expr: column(read.id, name, type) })),
				heading: Arr.map(delivered, ([name, type]) => ({ name, type })),
				loc: undefined,
				meta: conservativeMeta
			})
		: read
	return {
		schema: wideSchema,
		facts: canonicalFacts({
			Doc: Arr.map(s.docs, ([id, body, score]) => [
				int(id),
				text(present(bodies[body], `body ${body}`)),
				int(score)
			]),
			Ref: Arr.map(s.refs, ([id, doc, n]) => [int(id), int(doc), int(n)])
		}),
		query: { dag: validateDag(rooted([root])), params: {} },
		spelling: { mode: "drawn", edge: false }
	}
}

/** Wide-payload cases: a bounded take over unrefined text beside a declared key. */
export const wideCaseGen: Gen<QueryCase> = map(wideSketchGen, resolveWide)
