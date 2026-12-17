/**
 * An app's built document is served as its exact bytes (apps.ts mountedResource): a bundle that is not NFC, as metis's
 * Rolldown output is (its regular expression classes spell U+F900 and the U+2000 quads), a byte order mark first or not,
 * mounted and read back: the UTF-8 of the text resources/read answers is the bundle, byte-identical.
 * test/pg/edge/app-bytes.test.ts holds the same through describe and the engine.
 *
 * Oracle: the bundle's bytes (TextEncoder of its text), compared byte for byte.
 */

import { isArray, isObject, type Json } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Result } from "effect"
import { documentOfBytes } from "#edge-test/document.fixtures.ts"
import { mountedResource } from "#edge/apps.ts"

const nonNfc = `${String.fromCodePoint(0xf900)}-${String.fromCodePoint(0xfaff)}${String.fromCodePoint(0x2000)}${String.fromCodePoint(0x2001)}`

/** Documents a build writes: a bundle whose class is not NFC, and the same behind a byte order mark. */
const bundles = [
	`<!doctype html><html><body><script>const r = /[${nonNfc}]/u</script></body></html>`,
	`\u{FEFF}<!doctype html><script>/[${nonNfc}]/u</script>`
] as const

const textOf = (contents: Json): string => {
	const first = isArray(contents) ? contents.items[0] : undefined
	const text = first !== undefined && isObject(first) ? first.members.get("text") : undefined
	return typeof text === "string" ? text : ""
}

/** A built document is served byte-identical. */
export const anAppsDocumentIsServedAsItsBytes = property.exhaust(
	finite((source) => source.draw(element(bundles))),
	{
		needs: {},
		situations: [],
		check: () => (bundle) =>
			Effect.sync(() => {
				const bytes = new TextEncoder().encode(bundle)
				const mounted = mountedResource(
					"app",
					{
						kind: "app",
						name: "view",
						html: documentOfBytes(bytes),
						csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
						permissions: {
							camera: false,
							microphone: false,
							geolocation: false,
							clipboardWrite: false
						},
						border: "host"
					},
					{}
				)
				assert.ok(Result.isSuccess(mounted), "the document mounts")
				const served = Result.isSuccess(mounted)
					? new TextEncoder().encode(textOf(mounted.success.contents))
					: bytes
				assert.equal(served.toBase64(), bytes.toBase64(), "the edge serves the document's bytes")
			}),
		show: (bundle) => JSON.stringify(bundle),
		oracle: { kind: "specification", name: "the bundle's bytes, compared byte for byte" },
		box: "a bundle that is not NFC, with and without a byte order mark",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/apps.ts",
				original: "const text = utf8Text(bytes.success)",
				replacement:
					'const raw = utf8Text(bytes.success); const text = raw === undefined ? undefined : raw.normalize("NFC")',
				why: "The edge normalizes the document it serves: U+F900 is served as U+8C48 and the quads as U+2002 and U+2003, so a host reads bytes the build never wrote."
			},
			{
				file: "packages/edge/src/apps.ts",
				original: "const text = utf8Text(bytes.success)",
				replacement:
					'const raw = utf8Text(bytes.success); const text = raw === undefined ? undefined : raw.startsWith("\\uFEFF") ? raw.slice(1) : raw',
				why: "The reader drops a leading byte order mark, so a document that begins with one is served three bytes short."
			}
		]
	}
)
