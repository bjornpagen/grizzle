/**
 * The generator's `verdict` command (main.ts, design 8.2): a document set whose every document can be read gets one
 * verdict class on stdout and exits 0; an entry or a `--document` member that cannot be read leaves no verdict, prints
 * its DOC-14 refusal on stderr and exits 1, the two alike.
 *
 * Oracle: design 8.2's verdict is of a document read; a document that cannot be read is no document refused.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Effect, String as Str } from "effect"
import { Digest } from "effect/crypto"
import { digestService } from "#test/support/digest.ts"
import {
	readable,
	type VerdictFeature,
	verdictFeaturesOf,
	verdictRun,
	verdictSpace
} from "#test/verdict.fixtures.ts"

/** A readable set gets a verdict; an unreadable entry and an unreadable member each end the run alike, with none. */
export const unreadableSetLeavesNoVerdict = property.exhaust(verdictSpace, {
	box: "the golden document as the entry or no file, beside no member, a readable member or no file",
	needs: { scratch: Scratch.dir, digest: digestService },
	situations: [
		"an unreadable entry",
		"an unreadable member",
		"an unreadable entry beside a readable member",
		"a readable set"
	] satisfies ReadonlyArray<Reached<VerdictFeature>>,
	check: (resources, k: Case<VerdictFeature>) => (c) =>
		Effect.gen(function* () {
			k.noteAll(verdictFeaturesOf(c))
			const scratch = yield* resources.scratch
			const digest = yield* resources.digest
			const ran = yield* Effect.provideService(
				verdictRun(scratch, `${c.entry}-${c.member}`, c),
				Digest.Digest,
				digest
			)
			if (readable(c)) {
				assert.equal(ran.exitCode, 0, "a readable set reaches a verdict")
				assert.ok(
					ran.stdout === "accepted\n" ||
						ran.stdout === "partly-refused\n" ||
						ran.stdout === "refused\n",
					"stdout is one verdict class"
				)
				return
			}
			assert.equal(ran.exitCode, 1, "an unreadable document of the set exits 1")
			assert.equal(ran.stdout, "", "an unreadable document of the set leaves no verdict")
			assert.ok(
				Str.includes("DOC-14/unreadable")(ran.stderr),
				"stderr names the unreadable document"
			)
		}),
	oracle: {
		kind: "specification",
		name: "design 8.2: a verdict classifies a document read; an unreadable entry or member is a load failure, exit 1, no verdict"
	},
	kept: [],
	kills: [
		{
			file: "packages/cli-generator/src/main.ts",
			original:
				"bytes: yield* readOperatorFile(argument, document).pipe(Effect.catch(loadRefused)),",
			replacement:
				"bytes: yield* readOperatorFile(argument, document).pipe(Effect.orElseSucceed(() => new Uint8Array())),",
			why: "An unreadable entry is read as no bytes, which the front end refuses as a document, so the run prints the refused verdict and exits 0; the property fails."
		}
	]
})
