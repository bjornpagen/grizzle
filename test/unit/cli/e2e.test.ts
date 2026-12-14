/**
 * The first end-to-end refused request (test/fixtures/e2e-v1/refused.json, engine request version 2): the committed
 * text, which the engine's tests read, is the request the command line writes for refused.schema.ts now.
 *
 * Oracle: the writer and the command line's request line, against the committed text.
 */

import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { committedRefusedRequestIsCurrent } from "#test/unit/cli/e2e.fixtures.ts"

/** The committed end-to-end refused request is the command line's request. */
export const theCommittedRefusedRequestIsTheCommandLinesRequest = property.exhaust(
	finite(() => "refused"),
	{
		needs: {},
		situations: [],
		check: () => () => committedRefusedRequestIsCurrent,
		oracle: { kind: "specification", name: "the command line's request for the refused fixture" },
		box: "the one fixture",
		kept: [],
		kills: []
	}
)
