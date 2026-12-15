/**
 * metis's Blueprint Builder as a consumer of grizzle v2 (lane CONSUMER-BLUEPRINT, matrix rows BLUEPRINT-009..024): the
 * Learning Commons schema module and its release admin (test/fixtures/consumers/blueprint/standards.schema.ts, and
 * currentRelease's slice of it, the first end-to-end program; restated from
 * metis STANDARDS b9acaaff2) are described by the writer, and the description reads back byte for byte.
 *
 * Oracle: the description's own reader (packages/schema wire.ts), against the writer's text.
 */

import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import {
	blueprintModules,
=======
import { blueprintModules } from "#test/support/written.ts"
import {
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { blueprintModules } from "#test/support/written.ts"
import {
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { blueprintModules } from "#test/support/written.ts"
import {
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { blueprintModules } from "#test/support/written.ts"
import {
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	committedReleaseRequestIsCurrent,
	theWriterDescribes
} from "#test/unit/schema/blueprint.fixtures.ts"

/** The writer describes metis's Learning Commons schema module and release admin, and the text reads back as itself. */
export const theWriterDescribesMetissLearningCommonsSchema = property.exhaust(
	finite((source) => source.draw(int(0, blueprintModules.length - 1))),
	{
		needs: {},
		situations: [],
		check: () => (i) => theWriterDescribes(blueprintModules[i] ?? []),
		oracle: { kind: "specification", name: "the description's reader, against the writer's text" },
		box: "both fixture modules: the schema module, and currentRelease's slice of it",
		kept: [],
		kills: []
	}
)

/** The committed request line of currentRelease's slice (the engine's end-to-end case) is the command line's. */
export const theCommittedCurrentReleaseRequestIsTheCommandLines = property.exhaust(
	finite(() => "currentRelease"),
	{
		needs: {},
		situations: [],
		check: () => () => committedReleaseRequestIsCurrent,
		oracle: { kind: "specification", name: "the command line's request for the fixture slice" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)
