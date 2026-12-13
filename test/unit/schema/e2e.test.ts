/**
 * The first end-to-end request (test/fixtures/e2e-v1, docs/engine.md version 1, docs/desc.md version 2): the committed
 * request.json, which the engine's tests read, is the request the TypeScript writer writes for web.schema.ts now.
 *
 * Oracle: the writer itself, against the committed text.
 */

import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { committedRequestIsCurrent } from "#test/unit/schema/e2e.fixtures.ts"

/** The committed end-to-end request is the writer's request. */
export const theCommittedEndToEndRequestIsTheWritersRequest = property.exhaust(
	finite(() => "web"),
	{
		needs: {},
		situations: [],
		check: () => () => committedRequestIsCurrent,
		oracle: { kind: "specification", name: "the writer's request for the fixture schema module" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)
