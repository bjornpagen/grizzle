import { readCanonical } from "@bjornpagen/grizzle-engine/protocol"
/**
 * Gate one's QTI project (test/fixtures/next-gate) is exactly gate one's control input (control.desc, Codex's six-relation input): the description
 * and emit map the public API writes for it, read through the same project and schema loaders as grizzle generate,
 * equal the committed control's. A side's selection (`g.cols(...).where`) lowers to the side's `where` and carries
 * its predicate's refusals.
 */
import * as g from "@bjornpagen/grizzle-schema"
import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Predicate, String as Str } from "effect"
import { installationsOf } from "#cli/installations.ts"
import { loadProject } from "#cli/project.ts"
import { fileText, joinPath, repoRoot } from "#test/support/files.ts"

const project = joinPath(repoRoot, "test/fixtures/next-gate")

/**
 * CONTENT ONLY: the gate project's written description and emit map are control.desc's (Codex's content oracle). It
 * compares no format version and no spans, so it is no check of an engine input: the engine's input is what the
 * command line writes for the project, at the engine's own version.
 */
export const theGateProjectWritesTheControlContent = property.exhaust(
	finite(() => joinPath(project, "grizzle.config.ts")),
	{
		needs: {},
		situations: [],
		check: () => (config) =>
			Effect.gen(function* () {
				const loaded = yield* loadProject(config)
				const [installation, ...rest] = yield* installationsOf(loaded)
				assert.equal(rest.length, 0, "one installation")
				const controlText = yield* fileText(joinPath(project, "control.desc"))
				const read = (text: string): unknown => {
					const r = readCanonical(Str.trimEnd(text))
					return r.kind === "malformed" ? assert.fail(r.detail) : r.value
				}
				const written = read(installation.text)
				const control = read(controlText)
				const members = (v: unknown, key: string): unknown =>
					Predicate.isObject(v) && Predicate.hasProperty(v, key) ? v[key] : "none"
				assert.deepEqual(
					members(written, "description"),
					members(control, "description"),
					"the description's content (no version, no spans)"
				)
				assert.deepEqual(
					members(written, "emit"),
					members(control, "emit"),
					"the emit map's content"
				)
			}).pipe(Effect.orDie),
		oracle: {
			kind: "specification",
			name: "gate one's control input (control.desc, Codex's six-relation input)"
		},
		box: "the gate project",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "\t\twhere: c.selection.map((conjunct) => conjunct.expr(l))",
				replacement: "\t\twhere: []",
				why: "A selected side is written over every tuple, so a verdict's mirror states every address."
			},
			{
				file: "packages/schema/src/index.ts",
				original: '\t\t\tout += "/"',
				replacement: '\t\t\tout += "\\\\/"',
				why: "A pattern holding a / is written as RegExp spells it, so one pattern is two descriptions."
			}
		]
	}
)

/** A side's selection carries its predicate's refusals, and a well-formed one none. */
export const aSelectionCarriesItsPredicatesRefusals = property.exhaust(
	finite((source) => source.draw(int(0, 1))),
	{
		needs: {},
		situations: [],
		check: () => (malformed: number) =>
			Effect.sync(() => {
				const S = g.schema("Probe")
				const R = S.relation("R", { a: g.sha256, n: g.int8 }, ["a"])
				const T = S.relation("T", { a: g.sha256 }, ["a"])
				const side = g
					.cols(R, "a")
					.where((r) => g.eq(r.n, malformed === 1 ? g.decimal("not a number") : g.integer(1n)))
				const c = S.inclusion("probe", "hidden", side, g.cols(T, "a"))
				assert.deepEqual(
					Arr.map(c.decl.refusals, (x) => x.code),
					malformed === 1 ? ["GZ0102"] : [],
					"the predicate's refusals are the constraint's"
				)
			}),
		oracle: { kind: "specification", name: "a selection's refusals are its side's" },
		box: "a selection of a well-formed and of a malformed literal",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original: "\t\t\t\trefusals: [...refusals, ...selected.refusals]",
				replacement: "\t\t\t\trefusals",
				why: "A malformed selection is written without its refusal, so the description states a predicate no checker read."
			}
		]
	}
)
