/**
 * An update program's expected constraint entries (`g.expected` and `g.expectedRefusal`): written into the description
 * with their explicit HTTP status (`"200"` for `g.expected`, `"403" | "404" | "409" | "412" | "422"` for
 * `g.expectedRefusal`), admitting any declared constraint (unique key, tuple CHECK, inclusion, overlap, denial).
 *
 * Oracle: the specification, g.expected / g.expectedRefusal JSDoc and desc.ts's Expected.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const statuses = [200, 403, 404, 409, 412, 422] as const
const constraintKinds = ["key", "tuple", "inclusion", "denial"] as const

const Doc = g.relation("Doc", { id: g.str.bytes(64) }, (d) => [d.id])
const Draft = g.relation(
	"Draft",
	{ doc: g.str.bytes(64), slug: g.str.bytes(64), score: g.int4 },
	(d) => [d.doc]
)
const slugOnce = g.key(
	"slugOnce",
	g.disclosed,
	g.on(Draft, (d) => [d.slug])
)
const scorePositive = g.tupleConstraint("scorePositive", g.disclosed, Draft, (d) =>
	g.gt(d.score, 0n)
)
const draftHasDoc = g.inclusion(
	"draftHasDoc",
	g.disclosed,
	g.on(Draft, (d) => [d.doc]),
	g.on(Doc, (d) => [d.id])
)
const noForbiddenScore = g.denialConstraint("noForbiddenScore", g.disclosed, (r) => {
	const { d } = r.vars({ d: Draft })
	return r
		.atom(Draft, { doc: d.doc, score: d.score })
		.select(g.eq(d.score, 999n))
		.project({ doc: d.doc })
})

const L = g.schema(
	"ExpectedStatusLayer",
	[Doc, Draft],
	[slugOnce, scorePositive, draftHasDoc, noForbiddenScore]
)

const save = g
	.transition(L)
	.params({ doc: g.str.bytes(64), slug: g.str.bytes(64), score: g.int4 })
	.changes((u, p) => [
		u.insert(Draft, (r) => r.project({ doc: p.doc, slug: p.slug, score: p.score }))
	])

const constraintByKind = {
	key: slugOnce,
	tuple: scorePositive,
	inclusion: draftHasDoc,
	denial: noForbiddenScore
} as const

export const expectedAndExpectedRefusalDescribeEveryStatusAndConstraintKind = property.exhaust(
	finite((source) => ({
		kind: source.draw(element(constraintKinds)),
		status: source.draw(element(statuses))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ kind, status }) =>
				Effect.sync(() => {
					const target = constraintByKind[kind]
					const outcome =
						status === 200
							? g.expected(target, "handledArm")
							: g.expectedRefusal(target, "handledArm", status)
					const program = g.updateProgram("save", L, g.call, save, [outcome], [], () => [])
					const described = descOf(
						repoRoot,
						Arr.map(Rec.toEntries({ L, program }), ([name, value]) => ({
							module: "expected-status.schema.ts",
							export: name,
							value
						}))
					)
					assert.ok(described.kind !== "refused", `${kind}/${String(status)} is described`)
					const input = Option.getOrElse(Arr.head(described.inputs), () =>
						assert.fail("one installation")
					)
					const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
						assert.fail("one layer")
					)
					const descProgram = Option.getOrElse(Arr.head(layer.updatePrograms), () =>
						assert.fail("one update program")
					)
					const statusWord = {
						200: "200",
						403: "403",
						404: "404",
						409: "409",
						412: "412",
						422: "422"
					} as const
					assert.deepEqual(
						descProgram.expected,
						[{ arm: "handledArm", constraint: target.name, status: statusWord[status] }],
						`${kind}/${String(status)}: exact Expected description`
					)
				}),
		oracle: {
			kind: "specification",
			name: "g.expected lowers to status '200' and g.expectedRefusal lowers to its declared 4xx status string across every constraint kind"
		},
		box: "every (constraint kind, expected HTTP status) pair over {key, tuple, inclusion, denial} x {200, 403, 404, 409, 412, 422}",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "status: expectedStatusWord(e.status)",
				replacement: 'status: "200"',
				why: "Hardcoding status to 200 loses declared 4xx refusal statuses on ExpectedDesc."
			}
		]
	}
)
