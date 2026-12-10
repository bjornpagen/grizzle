/**
 * The manifest's bytes per installed object (deploy/snapshot/recorded.ts RecordedManifest): what a committed
 * manifest.json records grows only where a reader needs it, so a record that copies what another field, the migration
 * files or the snapshot already state fails here, not in a consumer's repository.
 *
 * - **Property:** each schema of the box drafted fresh, its manifest.json as grizzle writes it (deploy/snapshot/build.ts
 *   writeSnapshot, the file a consumer commits, its seal and report among it) holds at most its bound of UTF-8 bytes per
 *   installed object, the bound the file held when it was last cut, so a field added or a copy recorded fails.
 * - **Oracle:** specification: the measured bytes of each schema's record at the bound's landing.
 * - **Box, exhausted:** the shop's versions, the books' versions and the plans' closed relation, whose literal packs
 *   the record holds by their literal alone (RecordedPack).
 * - **Kills:** a recorded pack keeping the elements its literal spells; a record stating again every edge its objects'
 *   statements name (RecordedObject `unnamed`); a record keying each COMMENT's display by its target whole, which the
 *   objects' statements state (RecordedManifest `displays`).
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { writeSnapshot } from "#compiler/deploy/snapshot/build.ts"
import { succeeded } from "#test/support/assert.ts"
import { joined } from "#test/support/chunked.ts"
import { firstCodes } from "#test/support/compile.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { atName } from "#test/support/kernel/naming.ts"
import { draftChain, fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import {
	books1,
	books2,
	plainPlans,
	shopV1,
	shopV2,
	shopV3,
	shopV4
} from "#test/support/unit/deploy/schemas.ts"

/** Each schema of the box and the most bytes its record holds per installed object. */
const box: NonEmptyReadonlyArray<{
	readonly name: string
	readonly desc: SchemaDesc
	readonly bound: number
}> = [
	{ name: "shop 1", desc: shopV1, bound: 834 },
	{ name: "shop 2", desc: shopV2, bound: 891 },
	{ name: "shop 3", desc: shopV3, bound: 915 },
	{ name: "shop 4", desc: shopV4, bound: 927 },
	{ name: "books 1", desc: books1, bound: 897 },
	{ name: "books 2", desc: books2, bound: 889 },
	{ name: "plans", desc: plainPlans(3n), bound: 919 }
]

/** A schema's record holds at most its bound of bytes per installed object. */
export const aSchemasManifestHoldsAtMostItsBoundOfBytesPerInstalledObject = property.exhaust(
	finite((source) => source.draw(element(box))),
	{
		needs: {},
		situations: Arr.map(box, (b) => b.name),
		check: (_, c: Case<string>) => (entry) =>
			Effect.sync(() => {
				const name = entry.name
				c.note(name)
				const [drafted] = draftChain(
					[
						{
							desc: entry.desc,
							options: {
								schema: atName("manifest_bytes"),
								logins: [],
								extensions: [],
								codes: firstCodes
							},
							declared: noDeclarations
						}
					],
					fromEmpty
				)
				assert.ok(drafted !== undefined, "a draft")
				const manifest = drafted.snapshot.manifest
				const written = succeeded(writeSnapshot(drafted)).manifest
				const bytes = new TextEncoder().encode(joined(written)).length
				const perObject = Math.ceil(bytes / manifest.objects.length)
				assert.ok(
					perObject <= entry.bound,
					`${name}'s manifest holds ${perObject} bytes per installed object (${bytes} over ${manifest.objects.length}), past its bound ${entry.bound}: a field added to the record states a reader that needs it, else it is cut`
				)
			}),
		oracle: {
			kind: "specification",
			name: "each schema's record bytes measured when the bound landed"
		},
		box: "the shop's four versions, the books' two and the plans' closed relation, each drafted fresh",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/recorded.ts",
				original: "\t\tconst { kind: _kind, elements: _elements, ...pack } = s\n",
				replacement: "\t\tconst { kind: _kind, ...pack } = s\n",
				why: "A recorded pack keeps the elements its literal spells, a copy no reader of a record reads."
			},
			{
				file: "packages/engine/src/deploy/snapshot/recorded.ts",
				original:
					"\t\tif (!defined(named.get(e.to), \"an edge's dependent among its manifest's objects\").has(e.from)) {",
				replacement: "\t\tif (true) {",
				why: "The record states every edge its objects' statements name beside the statements, a copy createdAfter draws from them where it is read."
			},
			{
				file: "packages/engine/src/physical/install/comments.ts",
				original: "[targetName(c.on), c.text] as const",
				replacement: "[JSON.stringify(c.on), c.text] as const",
				why: "The record keys each COMMENT's display by its target whole, its kind and its relation's or schema's names, which the objects' statements state: a copy of their names beside each display."
			}
		]
	}
)
