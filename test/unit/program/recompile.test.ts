import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { Reached } from "@bjornpagen/testing/features"
import { exact } from "@bjornpagen/testing/oracle"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { queryInput } from "#compiler/program/input.ts"
import { templateFor } from "#compiler/program/template.ts"
import { inputArtifacts, schemaInputOf, testCompile } from "#test/support/compile.ts"
import { buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import { caseGen } from "#test/support/oracle/public/generate.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import {
	type RecompileFeature,
	request,
	statementsOf
} from "#test/unit/program/recompile.fixtures.ts"

/** Compiling again every generated read compiles as a Db compiles it, and compiling it again after other reads gives the same template. Its budget is its suite's before it was a property (test/unit/program/recompile.test.ts at 4ca3036a): 200 runs and 200 steered cases. */
export const compilingAgainEveryGeneratedReadCompilesAsADbCompilesItAndCompilingItAgainAfterOtherReadsGivesTheSameTemplate =
	property.explore(caseGen, {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: ["compiled", "compiled again after another read"] satisfies ReadonlyArray<
			Reached<RecompileFeature>
		>,
		check: (_, notes: Case<RecompileFeature>) => (c) =>
			Effect.sync(() => {
				const fail = (why: string): never => {
					throw new Error(`${why}\n${printCase(c)}`)
				}
				const built = buildSchema(c.schema)
				const schema = built.schema
				const input = schemaInputOf(schema)
				const artifacts = inputArtifacts(input, testCompile)
				const asDb = (query: unknown) =>
					Result.flatMap(artifacts, (a) =>
						Result.flatMap(queryInput(query), (q) => templateFor(q, input, a, request, undefined))
					)
				const queries = Arr.flatMap(c.reads, (read) =>
					read.kind === "query" ? [buildRoot(built, schema, read.query)] : []
				)
				const first = Arr.map(queries, asDb)
				for (const [i, query] of queries.entries()) {
					const outcome = first[i]
					if (outcome === undefined) {
						return fail(`the outcome of read ${i}`)
					}
					if (!outcome.ok) {
						return fail(`read ${i} is refused: ${outcome.error.message}`)
					}
					notes.note("compiled")
					const fresh = asDb(query)
					if (!fresh.ok) {
						return fail(`read ${i} is refused after other reads compiled: ${fresh.error.message}`)
					}
					if (
						Option.isSome(
							exact.diff(statementsOf(fresh.value.template), statementsOf(outcome.value.template))
						)
					) {
						fail("a compilation compiles another template after other reads compiled")
					}
					if (queries.length > 1) {
						notes.note("compiled again after another read")
					}
				}
			}),
		oracle: {
			kind: "universal",
			name: "a compilation is a function of its query and schema: compiled again after other reads, the same statements"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/program/recompile.test.ts#compilingAgainEveryGeneratedReadCompilesAsADbCompilesItAndCompilingItAgainAfterOtherReadsGivesTheSameTemplate:3.1:4.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.1.2.1.2.1.0.1.0.1.0.1.0.1.2.1.0.1.0.0.1.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0"
				),
				reason:
					"SWEEP-WRITE on 40e581f (census 5's constant texts likewise): a set operation every arm of which its own conditions prove empty died on the binder's refusal, and an empty arm pruned from the text took a placeholder only it read, a slot the text no longer used; the set operation is an empty read, its first arm read `WHERE false`, and an empty arm reading a placeholder stays in the text read `WHERE false` beside its conditions (sql/bind.ts pruned, Binder body)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/program/input.ts",
				original:
					'\tif (built !== undefined) {\n\t\treturn Result.flatMap(\n\t\t\tcatchCompileError(() => publicDesc(built, "query")),\n\t\t\t(desc) =>\n\t\t\t\tResult.map(parseOver(built.schema.over.value), (schema): QueryInput => ({\n\t\t\t\t\tkind: "built",\n\t\t\t\t\tdesc,\n\t\t\t\t\tschema\n\t\t\t\t}))\n\t\t)\n\t}',
				replacement: "\t{}",
				why: "Operator mutant (guard) at packages/engine/src/program/compile.ts:112 in queryInput: `if (built !== undefined) {\n\t\treturn Result.flatMap(\n\t\t\tcatchCompileError(() => p` becomes `{}`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})
