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
				original: "...rest.map(term)],\n\t\t\t\twhere: selected.where.map((w) => w.expr(l))",
				replacement: "...rest.map(term)],\n\t\t\t\twhere: []",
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
				const R = g.relation("R", { a: g.sha256, t: g.str.bytes(8) }, (r) => [r.a])
				const T = g.relation("T", { a: g.sha256 }, (t) => [t.a])
				const side = g.on(
					g.select(R, (r) => g.eq(r.t, g.typed(g.str.bytes(malformed === 1 ? 0 : 8), "x"))),
					(r) => [r.a]
				)
				const c = g.inclusion(
					"probe",
					g.hidden,
					side,
					g.on(T, (t) => [t.a])
				)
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
				file: "packages/schema/src/schema.ts",
				original: "...w.refusals,\n\t\t\t\t...foreignFields(w, r.row,",
				replacement: "...foreignFields(w, r.row,",
				why: "A malformed selection is written without its refusal, so the description states a predicate no checker read."
			}
		]
	}
)
