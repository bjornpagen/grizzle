/**
 * A program's gates are written as its description's `gates`: a gated query's (`g.query(n, L).gated(...)`) and a gated
 * update program's (its positional `gates`), each the gate's term over the claims it reads, a set in its canonical
 * order; a program gated by none writes `[]`.
 *
 * Oracle: the specification, program.ts Gate's JSDoc and desc.ts's Query and UpdateProgram `gates`.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["gated", "ungated"] as const
type Case = (typeof cases)[number]

const Role = g.str.bytes(16)
const Staff = g.claims("Staff", { role: Role }, g.fromTokenClaim("staff"))
const Item = g.relation("Item", { id: g.int8, title: g.str.bytes(200) }, (i) => [i.id])
const L = g.schema("Gated", [Item], [Staff])

const isAdmin = g.eq(Staff.claim.role, Role.of("admin"))
const canEdit = g.isIn(Staff.claim.role, [Role.of("admin"), Role.of("editor")])

/** The schema's read and write, gated as `c` says. */
const programsOf = (c: Case) => {
	const start = g.query("items", L).scans(Item)
	const body = c === "gated" ? start.gated(isAdmin, canEdit) : start
	const items = body.rule((r) => {
		const { i } = r.vars({ i: Item })
		return r.atom(Item, { id: i.id }).project({ id: i.id })
	})
	const addItem = g.updateProgram(
		"addItem",
		L,
		g.call,
		g
			.transition(L)
			.params({ items: g.tuplesOf(Item) })
			.changes((u, p) => [u.insert(Item, p.items)]),
		[],
		c === "gated" ? [canEdit] : [],
		() => []
	)
	return { items, addItem }
}

const isAdminDesc: D.Expr = {
	kind: "compare",
	op: "eq",
	left: { kind: "claim", claims: "Staff", attribute: "role" },
	right: { kind: "literal", value: { kind: "text", text: "admin" } }
}
const canEditDesc: D.Expr = {
	kind: "in",
	arg: { kind: "claim", claims: "Staff", attribute: "role" },
	values: [
		{ kind: "text", text: "admin" },
		{ kind: "text", text: "editor" }
	]
}

export const programGatesAreWritten = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries({ L, Staff, ...programsOf(c) }), ([name, value]) => ({
						module: "gated.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", "the programs are described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer")
				)
				const query = Option.getOrElse(Arr.head(layer.queries), () => assert.fail("the query"))
				const write = Option.getOrElse(Arr.head(layer.updatePrograms), () =>
					assert.fail("the write")
				)
				assert.deepEqual(
					{ query: query.gates, write: write.gates },
					c === "gated"
						? { query: [canEditDesc, isAdminDesc], write: [canEditDesc] }
						: { query: [], write: [] },
					"each program's gates, a set in canonical order"
				)
			}),
		oracle: {
			kind: "specification",
			name: "program.ts Gate's JSDoc and desc.ts's Query and UpdateProgram gates"
		},
		box: "a query and an update program, gated and ungated",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "\t\t\t\t\t\t\t\tgates: gates.map((g) => g.expr(l)),\n\t\t\t\t\t\t\t\tscans",
				replacement: "\t\t\t\t\t\t\t\tgates: [],\n\t\t\t\t\t\t\t\tscans",
				why: "A gated query is written ungated, so its call serves any caller."
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					"\t\t\t\t\t\t\t\t\tgates: gates.map((g) => g.expr(l)),\n\t\t\t\t\t\t\t\t\toutcome",
				replacement: "\t\t\t\t\t\t\t\t\tgates: [],\n\t\t\t\t\t\t\t\t\toutcome",
				why: "A gated write is written ungated, so any caller commits it."
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					"gated: (first, ...rest) => queryScanned(name, layer, cardinality, span, scans, [first, ...rest])",
				replacement:
					"gated: (first) => queryScanned(name, layer, cardinality, span, scans, [first])",
				why: "A query's second gate is dropped, so a caller failing it is served."
			}
		]
	}
)
