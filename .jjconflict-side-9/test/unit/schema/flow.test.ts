/**
 * metis's carved Blueprint flows (LoadStandards, BlueprintPool) in the TypeScript API describe exactly den's fixtures
 * of them, so den's request goldens are taken of the flows the API writes.
 *
 * Oracle: den's committed fixtures, read and rewritten canonically by the description's own reader and writer.
 */

import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import {
	carvedFlows,
	leakRefused,
	leaks,
	portedFlows,
	requestWrites,
	thePortedFlowIsDescribed,
	theModuleWritesDensFixture,
	theRequestIsLoweredByItsRoot
} from "#test/unit/schema/flow.fixtures.ts"

/** Each carved flow's module writes den's fixture's description. */
export const theCarvedFlowsWriteDensFixtures = property.exhaust(
	finite((source) => source.draw(element(carvedFlows))),
	{
		needs: {},
		situations: [],
		check: () => theModuleWritesDensFixture,
		oracle: { kind: "specification", name: "den's committed fixtures of the two flows" },
		box: "both carved flows: LoadStandards and BlueprintPool",
		kept: [],
		kills: []
	}
)

/** A flow term read outside its context, or reading a relation, is refused GZ0103; the same flow without it is not. */
export const aFlowTermReadsOnlyItsOwnContext = property.exhaust(
	finite((source) => source.draw(element(leaks))),
	{
		needs: {},
		situations: [],
		check: () => leakRefused,
		oracle: {
			kind: "specification",
			name: "den's projection language: a context reads its own payloads"
		},
		box: "every leak: a start's handle, an each's element, a relation's attribute; and none",
		kept: [],
		kills: []
	}
)

/** metis's flows ported to the typed API are described, and read back as themselves. */
export const thePortedFlowsAreDescribed = property.exhaust(
	finite((source) => source.draw(element(portedFlows))),
	{
		needs: {},
		situations: [],
		check: () => thePortedFlowIsDescribed,
		oracle: { kind: "specification", name: "the description's reader, against the writer's text" },
		box: "every ported flow: speech, media grant, media copy, analytics refresh, timeback text, rollups, installation refresh",
		kept: [],
		kills: []
	}
)

/** An insert into a root's request relation, and an atom over it, lower to the root (and the sequence field) by name. */
export const aRequestRelationLowersToItsRoot = property.exhaust(
	finite((source) => source.draw(element(requestWrites))),
	{
		needs: {},
		situations: [],
		check: () => theRequestIsLoweredByItsRoot,
		oracle: {
			kind: "specification",
			name: "Desc v36: a change's target and an atom's source name a request relation by its root and field"
		},
		box: "every request relation a given root declares: its own, a sequence of values', a sequence of tuples'",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/flow.ts",
				original: '{ kind: "requestSequence", root, field }',
				replacement: '{ kind: "request", root }',
				why: "A sequence's request relation is written as its root's own."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "target: r.target(l),",
				replacement: 'target: { kind: "relation", name: r.name },',
				why: "A change of a request relation names a relation no layer declares."
			}
		]
	}
)
