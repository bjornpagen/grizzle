/**
 * Canonical order (design 3.7): a generated package is a function of the document's value and its semantic orders.
 * The member order of `paths`, of each path item, of `components.schemas` and of a JSON media schema's `properties` is
 * not semantic, so a document and its twin with those orders reversed generate the same files, byte for byte.
 *
 * Oracle: the twin of each generated document (metamorphic), generated beside it into the case's own directory.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import {
	type CanonicalFeature,
	canonicalFeatures,
	canonicalSpace,
	packageOf,
	renderedOf,
	twinOf
} from "#test/normalize/canonical-order.fixtures.ts"
import { digestService } from "#test/support/digest.ts"

/**
 * A document and its member-reversed twin generate the same package. Its budget replaces the one example case of the
 * suite it converts (a fixture and its twin), on two drawn documents, each a whole generation twice.
 */
export const canonicalOrder = property.explore(canonicalSpace, {
	needs: { scratch: Scratch.dir, digest: digestService },
	situations: [
		"a document generated with no diagnostic",
		"a body constant object"
	] satisfies ReadonlyArray<Reached<CanonicalFeature>>,
	check: (resources, c: Case<CanonicalFeature>) => (sketch) =>
		Effect.gen(function* () {
			c.noteAll(canonicalFeatures(sketch))
			const scratch = yield* resources.scratch
			const digest = yield* resources.digest
			const document = renderedOf(sketch)
			const written = yield* packageOf(scratch, digest, "fixture", document, sketch.config)
			const twin = yield* packageOf(scratch, digest, "twin", twinOf(document), sketch.config)
			c.noteAll(written.diagnostics.length === 0 ? ["a document generated with no diagnostic"] : [])
			assert.deepEqual(twin.files, written.files)
		}),
	oracle: {
		kind: "universal",
		name: "a document and its member-reversed twin generate the same package"
	},
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/normalize/canonical-order.test.ts#canonicalOrder:-:1.0.0.1.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.1.0.2.2.0.0.1.0.1.1.0.1.0.0.0.0.0.1.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a JSON body whose required nested object's members each admit one value, /name/name declared before /name/id: its constants (the describe list and the CONSTANTS help line) followed the declared order, so the twin listed them reversed (names/flatten.ts walked a schema's properties as declared; found by the rotating stream at seed 0x3ddc2fdb, case 177)",
			since: "2026-12-07"
		}
	],
	budget: { floor: 1, steered: 8 },
	kills: [
		{
			file: "packages/cli-generator/src/names/flatten.ts",
			original: "\tconst properties = inKeyOrder(Record.toEntries(node.value.properties ?? {}))",
			replacement: "\tconst properties = Record.toEntries(node.value.properties ?? {})",
			why: "A constant object's value is built in the order the document declares its members, so the twin prints the value with its members reversed; the steered constant object fails."
		},
		{
			file: "packages/cli-generator/src/names/flatten.ts",
			original: "\tkeyOrdered(new Map(inKeyOrder(entries)))",
			replacement: "\tkeyOrdered(new Map(entries))",
			why: "A schema's members keep the order the document declares them in, so a body's constants follow it and the member-reversed twin lists them reversed; the kept case fails."
		},
		{
			file: "packages/cli-generator/src/generate.ts",
			original: "\t\tif (Arr.some(diagnostics, isDocumentRefusal)) {",
			replacement: "\t\tif (Arr.every(diagnostics, isDocumentRefusal)) {",
			why: "Generation is refused when every diagnostic refuses the document, which a document with no diagnostic satisfies, so a document the generator accepts writes no package; the property fails (CATCH's evidence, mutant fd1b756ea3)."
		}
	]
})
