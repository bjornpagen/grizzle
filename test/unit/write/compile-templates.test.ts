/**
 * A write's compile writes each node's and expression's template once (ir/dag-digest.ts DagTemplates,
 * write/program/compile.ts compileAt): a template is a function of its node alone, and every key and digest of the
 * compile reads it from the compile's one store, its share planning's keys (ShareKeys), its lowering's evaluation keys
 * (lower/conservative/call/keys.ts EvaluationKeys) and attachment share keys (lower/shapes/share/index.ts shareKey), and
 * its read-backs' digests (write/readback/lower.ts QueryDigest) and lowerings, where each held a store of its own and
 * wrote the template again. On edullm's qti at hub 98230c3b6 the changes phase spent 118 s of 483 s sampled writing
 * templates, 213,278 of the first 400,000 a template written before; at e9e32a69c its write compiles, before
 * certification, took 567 s of CPU, and 436 s with one store a compile.
 *
 * The box, exhausted: a write of one member and of eight reading one call of eight bound imports, a chain of eight
 * levels of bound queries and eight readers of a take bound to a variable (shared-imports.fixtures.ts); and a
 * read-back's write (readback-placement.fixtures.ts) compiled over a subject of its own, keeping its read-back's program,
 * and compiled again over one subject, the second compile taking the program the first kept, comparing their queries'
 * digests.
 *
 * Property, per case: the templates the compile writes (calls of nodeTemplateOf and exprTemplateOf, counted by V8,
 * test/support/kernel/calls.ts) are the nodes and expressions whose templates it reads, each counted once whichever
 * store reads it (DagTemplates `node` and `expr`, observed for the compile). Oracle: specification, one template written
 * per distinct node and expression a compile reads. Kill: the write's lowering and its read-backs' read stores of their
 * own, so a node the share planning's keys read is written again by an evaluation key or a read-back's digest.
 *
 * And no store outlives its compile: the stores alive once the write is compiled, the compiled write and its subject
 * held, are those alive before it (a census of the heap, @bjornpagen/testing/census over DagTemplates, after a full collection), so a compile's
 * templates, one for every node any key of it reached, go with it, where a kept read-back's program, kept for as long
 * as its subject's names (write/readback/lower.ts lowered), would hold them for the generate's life. The compile, its
 * observation and both counts run in an isolate of the case's own (compile-templates.isolate.fixtures.ts), whose heap
 * holds the compile and the case's write alone. Kill: a kept
 * read-back's query holds the templates of the compile that kept it.
 *
 * Features: an evaluation key digested, a read-back's query digested, a node the share planning keyed, a read-back's
 * program kept.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	compileTemplates,
	type Shape,
	templated
} from "#test/unit/write/compile-templates.isolate.fixtures.ts"

type Feature =
	| "an evaluation key digested"
	| "a read-back's query digested"
	| "a node the share planning keyed"
	| "a read-back's program kept"

/** A write's compile writes each node's and expression's template once, whichever of its keys and digests reads it. */
export const aWritesCompileWritesEachNodesAndExpressionsTemplateOnceWhicheverOfItsKeysAndDigestsReadsIt =
	property.exhaust(
		finite((source) =>
			source.draw(
				element<Shape>([
					"one reader of a call",
					"eight readers of a call",
					"a chain of eight levels",
					"eight readers of a bound take",
					"a read-back compiled first",
					"a read-back compiled again"
				])
			)
		),
		{
			needs: { isolate: compileTemplates.need, calls: callCounting },
			situations: [
				"an evaluation key digested",
				"a read-back's query digested",
				"a node the share planning keyed",
				"a read-back's program kept"
			],
			check:
				({ isolate }, k: Case<Feature>) =>
				(shape) =>
					Effect.gen(function* () {
						const { before, after, held, written, read, counts } = yield* (yield* isolate).run(
							templated,
							shape
						)
						assert.equal(
							after,
							before,
							`${shape}: no store outlives its compile, the compiled write and its subject held`
						)
						assert.ok(held, `${shape}: the compile's value is held`)
						assert.equal(
							written,
							read,
							`${shape}: the templates written, one for each node and expression whose template is read`
						)
						if (counts.evaluations > 0) {
							k.note("an evaluation key digested")
						}
						if (counts.queries > 0) {
							k.note("a read-back's query digested")
						}
						if (counts.shares > 0) {
							k.note("a node the share planning keyed")
						}
						if (counts.kept > 0) {
							k.note("a read-back's program kept")
						}
					}),
			oracle: {
				kind: "specification",
				name: "one template written per distinct node and expression a compile reads"
			},
			box: "one and eight readers of one call of eight bound imports, a chain of eight bound levels, eight readers of a take bound to a variable, and a read-back's write compiled first and again over one subject",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/context.ts",
					original: '\t\tcase "write":\n\t\tcase "readBack":\n\t\t\treturn subject.templates\n',
					replacement:
						'\t\tcase "write":\n\t\tcase "readBack":\n\t\t\treturn new DagTemplates("derivation")\n',
					why: "The write's lowering and each read-back's read stores of their own, as each consumer held one: a node the share planning's keys or a read-back's digest read is written again by the lowering's evaluation keys, and the templates written pass the nodes read."
				},
				{
					file: "packages/engine/src/write/readback/lower.ts",
					original: "\tconst query = new QueryDigest(read.node)\n",
					replacement:
						"\tconst query = Object.assign(new QueryDigest(read.node), { templates: options.templates })\n",
					why: "A kept read-back's query holds the templates of the compile that kept it, so the store of every compile that keeps a read-back outlives it for as long as its subject's names, every node's template it wrote: the stores alive after the first compile pass those before."
				}
			]
		}
	)
