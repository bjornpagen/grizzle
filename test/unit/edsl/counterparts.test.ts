/**
 * The two writers of a description agree: for each schema the Idris API has a counterpart of, the committed text the
 * Idris API is held to (compiler/test/edsl/counterparts.sh) is the text the TypeScript writer writes now.
 *
 * Oracle: the TypeScript writer itself, against the committed text.
 */

import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	committedTextIsTheWriters,
	counterpartNames
} from "#test/unit/edsl/counterparts.fixtures.ts"

/** Each counterpart's committed description text is the TypeScript writer's. */
export const theCommittedCounterpartTextIsTheTypeScriptWritersText = property.exhaust(
	finite(() => counterpartNames[0] ?? ""),
	{
		needs: {},
		situations: [],
		check: () => (name) => committedTextIsTheWriters(name),
		oracle: {
			kind: "specification",
			name: "the TypeScript writer's description of the counterpart's module"
		},
		box: "every counterpart",
		kept: [],
		kills: []
	}
)
