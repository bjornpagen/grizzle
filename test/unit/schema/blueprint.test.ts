/**
 * metis's Blueprint Builder as a consumer of grizzle v2 (lane CONSUMER-BLUEPRINT, matrix rows BLUEPRINT-009..024): the
 * Learning Commons schema module and its release admin (test/fixtures/consumers/blueprint/standards.schema.ts, restated from
 * metis STANDARDS b9acaaff2) are described by the writer, and the description reads back byte for byte.
 *
 * Oracle: the description's own reader (packages/schema wire.ts), against the writer's text.
 */

import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { theWriterDescribesTheSchema } from "#test/unit/schema/blueprint.fixtures.ts"

/** The writer describes metis's Learning Commons schema module and release admin, and the text reads back as itself. */
export const theWriterDescribesMetissLearningCommonsSchema = property.exhaust(
	finite(() => "learningCommons"),
	{
		needs: {},
		situations: [],
		check: () => () => theWriterDescribesTheSchema,
		oracle: { kind: "specification", name: "the description's reader, against the writer's text" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)
