import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import { resolveCase } from "#test/support/oracle/public/generate.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import {
	holds,
	type Read,
	sketchGen,
	type TemplateFeature
} from "#test/unit/program/context.fixtures.ts"

/** A template rests on committed-snapshot evidence only for a snapshot, and shares one conservative artifact. Its budget is its suite's before it was a property (test/unit/program/context.test.ts at 4ca3036a): 100 runs and 100 steered cases. */
export const aTemplateRestsOnCommittedSnapshotEvidenceOnlyForASnapshotAndSharesOneConservativeArtifact =
	property.explore(
		(source) => {
			const sketch = source.draw(sketchGen)
			return sketch.kind === "planted"
				? sketch
				: ({ kind: "resolved", c: source.draw(resolveCase(sketch.sketch)) } as const)
		},
		{
			needs: {},
			budget: { floor: 25, steered: 100 },
			situations: [
				"rows",
				"page",
				"a committed-snapshot certificate",
				"several relations",
				"a generated program"
			] satisfies ReadonlyArray<Reached<TemplateFeature>>,
			check: (_, k: Case<TemplateFeature>) => (drawn) =>
				Effect.sync(() => {
					if (drawn.kind === "planted") {
						holds(
							{
								program: drawn.program.program,
								schema: undefined,
								read: drawn.read,
								what: `${drawn.program.name} as ${drawn.read}`
							},
							k.note
						)
						return
					}
					const c = drawn.c
					const built = buildSchema(c.schema)
					k.note("a generated program")
					for (const [i, read] of c.reads.entries()) {
						if (read.kind !== "query") {
							continue
						}
						const program = buildRoot(built, built.schema, read.query)
						const reads: ReadonlyArray<Read> =
							read.query.delivery.kind === "ordered" ? ["rows", "page"] : ["rows"]
						for (const as of reads) {
							holds(
								{
									program,
									schema: built.schema,
									read: as,
									what: `read ${i} as ${as}\n${printCase(c)}`
								},
								k.note
							)
						}
					}
				}),
			oracle: {
				kind: "specification",
				name: "a transaction's template rests on no committed-snapshot evidence, and the conservative lowering on none at all"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/program/context.test.ts#aTemplateRestsOnCommittedSnapshotEvidenceOnlyForASnapshotAndSharesOneConservativeArtifact:1f.3:1.4.1.0.0.0.1.0.0.1.0.1.0.1.0.1.2.0.1.0.1.0.1.0.1.0.1.2.0.1.0.1.0.1.0.1.0.1.0.1.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0"
					),
					reason:
						"SWEEP-WRITE on 40e581f (census 5's constant texts likewise): a set operation every arm of which its own conditions prove empty died on the binder's refusal, and an empty arm pruned from the text took a placeholder only it read, a slot the text no longer used; the set operation is an empty read, its first arm read `WHERE false`, and an empty arm reading a placeholder stays in the text read `WHERE false` beside its conditions (sql/bind.ts pruned, Binder body)",
					since: "2026-11-30"
				}
			],
			kills: [
				{
					file: "packages/engine/src/program/compile.ts",
					original: "\t\tcatalog: evidenceCatalog(artifacts),\n\t\tcontext",
					replacement: '\t\tcatalog: evidenceCatalog(artifacts),\n\t\tcontext: "snapshot"',
					why: "A transaction's template is lowered under committed-snapshot evidence (program/compile.ts compileQuery); the compilation's verified context promise fails: a plan compiled for the transaction context, not snapshot."
				},
				{
					file: "packages/engine/src/program/compile.ts",
					original: "\t\tprograms: { optimized, checked: served },",
					replacement:
						'\t\tprograms: { optimized, checked: context === "snapshot" ? { ...served, dag: analyzed.value.dag } : served },',
					why: "The conservative lowering is keyed by the context: under a snapshot it lowers the analysis's restated DAG."
				}
			]
		}
	)
