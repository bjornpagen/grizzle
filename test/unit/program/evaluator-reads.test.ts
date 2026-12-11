/**
 * rowEvaluator reads a relation where a source of it is first evaluated, and once a schema value, for every evaluator
 * over it (program/evaluate.ts SchemaEvaluation `readingOf`): its stored relation's fields and checks, its derived relation's view, and its closed
 * relation's heading, each read for the first source of the relation it prepares and held for every other, so an
 * evaluator never reads a relation no source of it evaluates. Its schema is read once a schema value
 * (program/schema.ts reachedSchema), reality's `reached` reading (analysis/schema.ts RealityReading): the derived
 * relations its top level declares where the first evaluator over the value is built, and every other where a source of
 * it is first evaluated, each formed and admitted once, as the law model's admission admits it. The host judge of a
 * schema of hundreds of relations reads the few its tests evaluate, where it compiled every one: metis's BlueprintLaws
 * evaluator built and its nine tested relations read in 1.9 seconds of CPU, where it took 6.6 to build.
 *
 * The count is work, never time: V8's precise coverage counts each function's calls (kernel/calls.ts callCounts). The
 * box: a stored relation R beneath one, two or three live derived relations D1 to D3 over it, one definition, and T,
 * R's keys, at the top level above them (evaluator-reads.fixtures.ts schemasOfCopies); each case evaluates rows of R,
 * of D1 or of both, each through its relation alone or beside a selection of it. Over each schema, a value of its own,
 * the first evaluator built and the case evaluated reads exactly the relations the case evaluates, and forms and admits
 * exactly T's definition and D1's where it evaluates D1, at every count of copies; a second evaluator over the value
 * reads, forms and admits none.
 *
 * Features: a stored relation read, a derived relation read, a relation read by two sources, both read.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter, Result } from "effect"
import { rowEvaluator } from "#adapter/public/host.ts"
import { Logic } from "#compiler/public/compute.ts"
import { select } from "#compiler/public/schema.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	admissionsOf,
	D1,
	featuresOf,
	R,
	readsCaseGen,
	relationReadsOf,
	type ReadsCase,
	type ReadsFeature,
	readSites,
	schemasOfCopies
} from "#test/unit/program/evaluator-reads.fixtures.ts"

/** A row of R and of D1, inside every domain. */
const row = { k: 1, x: 2 } as const

/** A schema of the box, a value of its own. */
type CopiesSchema = ReturnType<(typeof schemasOfCopies)[number]["schema"]>

/** The evaluation a case makes over `schema`: an evaluator built, then each source the case reads, an admitted row through each. */
const evaluated = (c: ReadsCase, schema: CopiesSchema): void => {
	const evaluate = Result.getOrThrow(rowEvaluator(schema))
	if (c.stored !== "none") {
		const admitted = Result.getOrThrow(evaluate.admit(R, row))
		evaluate(R, admitted)
		if (c.stored === "and a selection") {
			evaluate(
				select(R, (r) => Logic.ne(r.x, 0)),
				admitted
			)
		}
	}
	if (c.copy !== "none") {
		const admitted = Result.getOrThrow(evaluate.admit(D1, row))
		evaluate(D1, admitted)
		if (c.copy === "and a selection") {
			evaluate(
				select(D1, (d) => Logic.ne(d.x, 0)),
				admitted
			)
		}
	}
}

/**
 * The case's evaluation over a schema value no evaluator read before, counted (readSites): through the first evaluator
 * over it, and then through a second.
 */
const evaluateCase = (c: ReadsCase, schema: CopiesSchema) =>
	Effect.gen(function* () {
		const [, first] = yield* callCounts(
			Effect.sync(() => evaluated(c, schema)),
			readSites
		)
		const [, again] = yield* callCounts(
			Effect.sync(() => evaluated(c, schema)),
			readSites
		)
		return { first, again }
	})

/**
 * An evaluator reads exactly the relations its sources evaluate, each once, and its schema value admits exactly the
 * derived relations its top level declares and those its sources evaluate, once, however many relations it holds.
 */
export const anEvaluatorReadsExactlyTheRelationsItsSourcesEvaluateEachOnceAndAdmitsExactlyTheDerivedRelationsItsTopLevelDeclaresAndItsSourcesEvaluateOnceASchemaValue =
	property.exhaust(finite(readsCaseGen), {
		needs: { calls: callCounting },
		situations: [
			"a stored relation read",
			"a derived relation read",
			"a relation read by two sources",
			"both read"
		] satisfies ReadonlyArray<Reached<ReadsFeature>>,
		check: (_, k: Case<ReadsFeature>) => (c) =>
			Effect.gen(function* () {
				for (const feature of featuresOf(c)) {
					k.note(feature)
				}
				for (const { copies, schema } of schemasOfCopies) {
					const { first, again } = yield* evaluateCase(c, schema())
					const at = `${Formatter.format(c)} over ${copies} copies`
					assert.equal(
						first.read,
						relationReadsOf(c),
						`${at}: each relation it evaluates read once`
					)
					assert.equal(
						first.formed,
						admissionsOf(c),
						`${at}: T's definition and each it evaluates formed once`
					)
					assert.equal(
						first.admitted,
						admissionsOf(c),
						`${at}: T's canonical relation and each it evaluates admitted once`
					)
					assert.equal(
						again.read,
						0,
						`${at}: a second evaluator over the value reads none, the first's readings its own`
					)
					assert.equal(again.formed, 0, `${at}: a second evaluator over the value forms none`)
					assert.equal(again.admitted, 0, `${at}: a second evaluator over the value admits none`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the relations a case evaluates and the definitions its schema value admits, counted (kernel/calls.ts callCounts)"
		},
		box: "rows of R, of D1 or of both, each through its relation alone or beside a selection of it, over R beneath one, two and three live derived relations of one definition and T at the top level, each schema a value of its own",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/evaluate.ts",
				original:
					"\t\t\treadings.getOrInsertComputed(relation, () => relationReadingOf(checked, codes, relation))\n",
				replacement: "\t\t\trelationReadingOf(checked, codes, relation)\n",
				why: "A relation is read again for each source of it the evaluator prepares, so a selection beside its relation reads it twice."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					"\t\t\t\t\t\tnamedDerived.flatMap((r) => (r.level === top || checked.has(r.name) ? [r.name] : []))\n",
				replacement: "\t\t\t\t\t\tnamedDerived.map((r) => r.name)\n",
				why: "Every derived relation of the schema is admitted where the first evaluator is built, each copy formed, so a schema of more copies forms more, whatever the case evaluates, as the law model's compile did."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\t\twhile (!namedForms.has(digest) && formed < group.length) {\n",
				replacement: "\t\t\t\twhile (formed < group.length) {\n",
				why: "A form's naming forms every definition that may share it, so D1's forms D2 and D3, and a schema of more copies forms more."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\t\t\t(peers.get(peersOf(subject.reads, subject.query)) ?? []).every(\n",
				replacement:
					"\t\t\t\t(peers.get(peersOf(subject.reads, subject.query)) ?? []).filter((r) => formOfNamed(r).form.digest === digest).every(\n",
				why: "Who reads D1's form is decided over every peer of its group formed, so D1's admission forms D2 and D3, which no case evaluates, and a schema of more copies forms more."
			},
			{
				file: "packages/engine/src/program/schema.ts",
				original: "\tstateOf(schema).reached.read(() =>\n",
				replacement:
					"\t((made: () => Result.Result<CheckedSchema, CompileError>) => made())(() =>\n",
				why: "Each evaluator reads its schema anew, so a second evaluator over one value admits T and D1 again."
			}
		]
	})
