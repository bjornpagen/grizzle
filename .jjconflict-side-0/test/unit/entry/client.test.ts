/**
 * The browser client entry, @bjornpagen/grizzle/client (packages/grizzle/src/client.ts), loads the client's zones
 * alone, its value constructors among them: a program that imports it and builds each value an input holds (a SHA-256
 * digest of bytes and of a text, a uuid, an inet and a cidr) loads no module outside client.fixtures.ts clientZones,
 * so none that loads a Node module, where the host's Sha256 digested by node:crypto (core/sha256.ts) and the client
 * entry offered no constructor of those values at all.
 *
 * Oracle: the architecture's zones (.fallowrc.json), read off a load hook in the child (test/support/load-probe.ts).
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	clientProgramGen,
	clientZones,
	probedClientProgram
} from "#test/unit/entry/client.fixtures.ts"
import { zoneOf, zonesOf } from "#test/unit/entry/dsl.fixtures.ts"

/**
 * A program over the client entry that builds each input value loads modules of the client's zones alone: none of the
 * core's, which digests by node:crypto, nor any compiler, served layer or DSL module.
 */
export const aProgramOverTheClientEntryBuildingEachInputValueLoadsModulesOfTheClientZonesAlone =
	property.exhaust(finite(clientProgramGen), {
		box: "@bjornpagen/grizzle/client imported alone, each input value constructor called once",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (program) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const zones = yield* zonesOf(checkout)
				const ran = yield* probedClientProgram(checkout)
				assert.deepEqual(
					{ status: ran.status, stdout: ran.stdout, stderr: ran.stderr },
					{ status: 0, stdout: "", stderr: "" },
					program
				)
				const ours = Arr.filter(ran.loaded, Str.startsWith("packages/"))
				assert.ok(
					Arr.contains(ours, "packages/engine/src/scalar/values/sha256.ts"),
					`${program} loads the host's Sha256`
				)
				assert.deepEqual(
					Arr.flatMap(ours, (file) => {
						const zone = zoneOf(zones, file)
						return Arr.some(clientZones, (z) => z === zone) ? [] : [`${file} (${zone})`]
					}),
					[],
					`${program} loads a module outside the client's zones`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the architecture's client zones (.fallowrc.json, client.fixtures.ts clientZones)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/sha256.ts",
				original: 'import { sha256 } from "@bjornpagen/grizzle-text/sha256"',
				replacement: 'import { sha256Digest as sha256 } from "#compiler/core/sha256.ts"',
				why: "The host's Sha256 digests by node:crypto again, as it did: the client entry loads core/sha256.ts, a core module that loads a Node builtin, and no browser can build a digest an input holds."
			}
		]
	})
