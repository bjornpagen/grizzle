/** QTI's compiler input, read through the same project and schema loaders as grizzle generate. */
import { requestLine } from "@bjornpagen/grizzle-engine/protocol"
import { assert, assertVariant, unorderedEqual } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { installationsOf, installedOf } from "#cli/installations.ts"
import { loadProject } from "#cli/project.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const project = joinPath(repoRoot, "test/fixtures/consumers/qti")

const named = <A extends { readonly name: string }>(
	declarations: ReadonlyArray<A>,
	name: string
): A =>
	Option.getOrElse(
		Arr.findFirst(declarations, (d) => d.name === name),
		() => assert.fail(name)
	)

/** Each query reads all the fields of its base relation by the first attribute of the key. */
const lookups = { mediaExtensionsOf: "MediaFile", modulePathsOf: "ModulePath" } as const

/** The loader writes both relations in one call. Each reader query binds its own digest heading. */
export const theModulePathsRequestMatchesTheQtiProject = property.exhaust(
	finite(() => joinPath(project, "grizzle.config.ts")),
	{
		needs: {},
		situations: [],
		check: () => (config) =>
			Effect.gen(function* () {
				const loaded = yield* loadProject(config)
				const installations = yield* installationsOf(loaded)
				const [installation, ...rest] = installations
				assert.equal(rest.length, 0, "the loader and reader share one installation")
				const schema = named(installation.input.description.schemas, installation.root)
				const load = named(schema.updatePrograms, "loadModulePaths")
				assert.equal(load.mode, "call")
				unorderedEqual(
					Arr.map(load.changes, ({ op, relation, tuples }) => ({ op, relation, tuples })),
					[
						{ op: "insert", relation: "MediaFile", tuples: { kind: "param", name: "mediaFiles" } },
						{ op: "insert", relation: "ModulePath", tuples: { kind: "param", name: "modulePaths" } }
					]
				)
				const reader = named(schema.principals, "reader")
				const loader = named(schema.principals, "loader")
				assert.deepEqual(loader.updates, [load.name])
				assert.deepEqual(reader.updates, [])
				unorderedEqual(reader.reads, Rec.keys(lookups))
				for (const [name, table] of Rec.toEntries(lookups)) {
					const query = named(schema.queries, name)
					assertVariant(query.body, "kind", "rules")
					const rule = query.body.arms[0]
					unorderedEqual(
						Arr.map(rule.atoms, (a) => a.source),
						[
							{ kind: "relationParam", name: "digests" },
							{ kind: "relation", name: table }
						]
					)
					const relation = named(schema.relations, table)
					assertVariant(relation.definition, "kind", "base")
					assert.deepEqual(query.params, [
						{
							name: "digests",
							type: {
								kind: "relation",
								heading: [{ name: relation.key[0], type: { kind: "sha256" } }]
							}
						}
					])
					unorderedEqual(
						Arr.map(rule.projection, (p) => p.name),
						Arr.map(relation.definition.attributes, (a) => a.name)
					)
				}
				const line = requestLine({
					kind: "generate",
					installations: yield* installedOf(loaded, installations)
				})
				const recorded = yield* fileText(joinPath(project, "module-paths.request.jsonl"))
				assert.equal(recorded, `${line}\n`, "the committed request includes every declaration")
			}).pipe(Effect.orDie),
		oracle: { kind: "specification", name: "the CLI's canonical generate request" },
		box: "the QTI module paths project",
		kept: [],
		kills: []
	}
)
