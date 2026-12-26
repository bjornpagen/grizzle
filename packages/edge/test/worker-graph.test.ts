/**
 * The edge's entry loads no Node server (docs/edge.md "Hosts"): a process that imports the edge, as a Worker's bundle,
 * a Vercel function and a Node process do when they start, loads no module of a Node HTTP server's packages, and the
 * Node listener (packages/edge/src/node.ts), an entry of its own that only a Node process imports, loads every one of
 * them. A Worker that evaluated the listener would not start: its bundle resolves `ws` to the package's browser entry,
 * which has no `WebSocket` for @effect/platform-node's NodeWS to extend.
 *
 * - The oracle is Node's own loader: every module a fresh Node process loads for one import, as its load hook reports
 *   them, with no model of resolution or of bundling beside it (worker-graph.fixtures.ts modulesLoadedBy).
 * - The box, exhausted: every package of a Node HTTP server (worker-graph.fixtures.ts nodeServerPackages).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	edgeEntry,
	modulesLoadedBy,
	nodeListener,
	nodeServerPackages,
	ofPackage
} from "#edge-test/worker-graph.fixtures.ts"

/**
 * Importing the edge loads no module of a Node server's package, and importing its Node listener loads one of each:
 * the listener is the edge's one module that needs a Node server, and the edge's entry does not import it.
 */
export const theEdgesEntryLoadsNoNodeServer = property.exhaust(
	finite((source) =>
		Arr.getUnsafe(nodeServerPackages, source.draw(int(0, nodeServerPackages.length - 1)))
	),
	{
		box: "every package of a Node HTTP server: @effect/platform-node, the package it is built on, and ws",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (name) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const [entry, listener] = yield* Effect.all(
					[modulesLoadedBy(checkout, edgeEntry), modulesLoadedBy(checkout, nodeListener)],
					{ concurrency: "unbounded" }
				)
				assert.deepEqual(
					Arr.filter(entry, ofPackage(name)),
					[],
					`importing ${edgeEntry} loads ${name}, a Node server's package: a Worker's bundle evaluates it as it starts`
				)
				assert.ok(
					Arr.some(listener, ofPackage(name)),
					`importing ${nodeListener} loads no module of ${name}: the box names a package the edge's Node server is not built of, and the property above holds of it for no reason`
				)
			}),
		oracle: {
			kind: "specification",
			name: "docs/edge.md Hosts: the Node listener is an entry of its own and the edge's entry loads none of it, read from Node's own loader in a fresh process"
		},
		show: (name) => name,
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: 'import { type Answer, plain, refusalAnswer } from "#edge/mcp.ts"\n',
				replacement:
					'import { type Answer, plain, refusalAnswer } from "#edge/mcp.ts"\nimport "#edge/node.ts"\n',
				why: "mount.ts imports the Node listener, as it did until 25 Dec 2026: every host's entry loads @effect/platform-node's server and ws, and a Worker's bundle, where ws has no WebSocket, fails as it starts."
			}
		]
	}
)
