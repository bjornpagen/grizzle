/**
 * The installed COMMENTs a record states (deploy/snapshot/recorded.ts RecordedManifest `displays`, recordedComments):
 * a record keeps of each COMMENT only its hashed identifier's display, and reads back every COMMENT the compile made,
 * its target drawn from the objects' statements, so `grizzle names` and the next draft's comments read what PostgreSQL
 * holds.
 *
 * - **Property:** each schema compiled, its target state's manifest (build.ts targetState) recorded (recordedManifest):
 *   recordedComments over the record is the compile's comments (physical/install/comments.ts commentsOf), in order.
 * - **Oracle:** second implementation, the compile's own comments, against those the record reads back.
 * - **Space:** generated schemas (install.fixtures.ts generatedGen), aimed at a set's schema (schemas.ts setsSchema),
 *   whose roster's domains and law's constraint are hashed names.
 * - **Features:** a comment read back.
 */

import { assert } from "@bjornpagen/testing/assert"
import { aimed, int, type Space } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { canonicalTextOf } from "#compiler/core/canonical.ts"
import { targetState } from "#compiler/deploy/snapshot/build.ts"
import { recordedComments, recordedManifest } from "#compiler/deploy/snapshot/recorded.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName } from "#test/support/kernel/naming.ts"
import { compile, type DeploySubject } from "#test/support/migrate/kit.ts"
import { setChanges, setsSchema } from "#test/support/unit/deploy/schemas.ts"
import { generatedGen } from "#test/support/unit/physical/install.fixtures.ts"

/** Each version of the set's schema: its first, and each change of its table. */
const setsSpace: Space<DeploySubject> = (source) => {
	const versions = ["first", ...setChanges] as const
	const version = versions[source.draw(int(0, versions.length - 1))]
	assert.ok(version !== undefined, "a version")
	return setsSchema(version)
}

const commentSpace = aimed((source): DeploySubject => generatedGen(source), {
	"a comment read back": setsSpace
})

/** A record reads back every COMMENT the compile made, in order. */
export const aRecordReadsBackEveryCommentTheCompileMadeInOrder = property.explore(commentSpace, {
	needs: {},
	budget: { floor: 10 },
	check: (_, c: Case<"a comment read back">) => (desc) =>
		Effect.sync(() => {
			const installation = compile(desc, {
				schema: atName("comments"),
				logins: [],
				extensions: [],
				codes: firstCodes
			})
			const { manifest } = succeeded(
				targetState({ installation, checks: lawChecks(installation) }),
				"the installation's content"
			)
			const record = recordedManifest(manifest)
			assert.equal(
				canonicalTextOf(recordedComments(record)),
				canonicalTextOf(manifest.comments),
				"the comments the record reads back are the compile's"
			)
			if (manifest.comments.length > 0) {
				c.note("a comment read back")
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "the compile's own comments (physical/install/comments.ts commentsOf), against those the record reads back"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/deploy/snapshot/recorded.ts",
			original: "new Map(Object.entries(m.displays))",
			replacement: "new Map<string, string>()",
			why: "The record reads its displays back as none, so `grizzle names` prints no hashed name and the next draft restates every COMMENT as changed."
		}
	]
})
