/**
 * Reads across installations, written by the TypeScript API (g.publish, g.recipient, g.import): Qti's publication of
 * Item's id and title to Web's visitor writes exactly the compile input the engine's bundle cases answer
 * (test/pg/cli/bundle.test.ts), and Web's import of it writes exactly their Zone relation, pinned to the publication's
 * definition. Describing refuses a recipient named by a layer that is no installation's root (GZ0105), an import from
 * an installation that does not reach the publication (GZ0105), and a pin that is not 64 lowercase hexadecimal digits
 * (GZ0102).
 *
 * Oracle: the specification, the description's Publication and ImportSource nodes and the engine's bundle fixtures.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"
import {
	bundleExports,
	pinned,
	publisherText,
	zoneText
} from "#test/unit/schema/publish.fixtures.ts"

const describe = (exports: Readonly<Record<string, unknown>>) =>
	descOf(
		repoRoot,
		Arr.map(Rec.toEntries(exports), ([name, value]) => ({
			module: "cases.schema.ts",
			export: name,
			value
		}))
	)

const written = (value: Parameters<typeof encodeInput>[0]): string => {
	const w = encodeInput(value)
	return w.kind === "text" ? w.text : assert.fail(`${w.refusal.path}: ${w.refusal.message}`)
}

/** Qti over a base layer listing the publication, and Web importing it from Qti. */
const belowExports = (): Readonly<Record<string, unknown>> => {
	const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
	const items = g.publish("items", Item, (i) => [i.id]).to(() => [g.recipient(Web, visitor)])
	const QtiBase = g.schema("QtiBase", [Item], [items])
	const Qti = g.layer("Qti", [QtiBase], [], [])
	const Zone = g.import(
		"Zone",
		{ installation: Qti, publication: items, definition: g.pinnedDigest(pinned) },
		(p) => [p.id],
		(z) => [z.id]
	)
	const Web = g.schema("Web", [Zone], [])
	const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
	return { QtiBase, Qti, Web, visitor }
}

const writerCases = ["publisher", "consumer", "publication below its root"] as const
type WriterCase = (typeof writerCases)[number]

export const publicationsAndImportsWriteTheBundleText = property.exhaust(
	finite((source) => source.draw(element(writerCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: WriterCase) =>
			Effect.sync(() => {
				const described = describe(bundleExports())
				assert.ok(described.kind === "described", "both installations are described")
				const inputOf = (root: string) =>
					Option.getOrElse(
						Arr.findFirst(described.inputs, (i) => i.description.root === root),
						() => assert.fail(`the installation ${root}`)
					)
				switch (c) {
					case "publisher":
						assert.equal(
							written({
								...inputOf("Qti"),
								spans: { files: [], spans: [] },
								emit: { exports: [] }
							}),
							publisherText,
							"Qti's publication, offered to Web's visitor"
						)
						break
					case "consumer": {
						const text = written({
							...inputOf("Web"),
							spans: { files: [], spans: [] },
							emit: { exports: [] }
						})
						assert.ok(
							Str.includes(`"relations":[${zoneText(pinned)}]`)(text),
							`Web imports Qti.items as Zone, pinned: ${text}`
						)
						break
					}
					case "publication below its root": {
						const below = describe(belowExports())
						assert.ok(below.kind === "described", "a publication of a base layer is described")
						const sources = Arr.flatMap(below.inputs, (i) =>
							Arr.flatMap(i.description.schemas, (s) =>
								Arr.flatMap(s.relations, (r) =>
									r.definition.kind === "imported" ? [r.definition.source] : []
								)
							)
						)
						assert.deepEqual(
							sources,
							[
								{
									installation: "Qti",
									publicationSchema: "QtiBase",
									publication: "items",
									definition: { kind: "pinnedDigest", digest: pinned }
								}
							],
							"the import names the installation's root and the base layer listing the publication"
						)
						break
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "the Publication and ImportSource nodes and test/pg/cli/bundle.test.ts's fixtures"
		},
		box: "a publication of two attributes to another installation's principal, and its import of one",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "\t\t\t\tpublications.push(x.node)\n",
				replacement: "",
				why: "A publication is dropped from its layer's description, so no installation may read it."
			},
			{
				file: "packages/schema/src/publish.ts",
				original: "publicationSchema: at.layer,",
				replacement: "publicationSchema: at.root,",
				why: "An import names its publisher's root for the layer holding the publication, wrong under a base layer."
			}
		]
	}
)

const refusalCases = ["recipient below a root", "publisher not reaching", "malformed pin"] as const
type RefusalCase = (typeof refusalCases)[number]

/** The exports of each refused case, and the code and message it is refused with. */
const refusedCase = (
	c: RefusalCase
): {
	readonly exports: Readonly<Record<string, unknown>>
	readonly code: string
	readonly says: string
} => {
	const Item = g.relation("Item", { id: g.int4 }, (i) => [i.id])
	const Base = g.schema("Base", [], [])
	const visitor = g.principal("visitor", Base, [], [], [], [], [], [], [], [])
	switch (c) {
		case "recipient below a root": {
			const items = g.publish("items", Item, (i) => [i.id]).to(() => [g.recipient(Base, visitor)])
			return {
				exports: {
					Qti: g.schema("Qti", [Item], [items]),
					Base,
					Web: g.layer("Web", [Base], [], []),
					visitor
				},
				code: "GZ0105",
				says: "schema Base is no installation's root"
			}
		}
		case "publisher not reaching": {
			const items = g.publish("items", Item, (i) => [i.id]).to(() => [g.recipient(Web, visitor)])
			const Qti = g.schema("Qti", [Item], [items])
			const Other = g.schema("Other", [], [])
			const Zone = g.import(
				"Zone",
				{ installation: Other, publication: items, definition: g.pinnedDigest(pinned) },
				(p) => [p.id],
				(z) => [z.id]
			)
			const Web = g.layer("Web", [Base], [Zone], [])
			return {
				exports: { Qti, Other, Base, Web, visitor },
				code: "GZ0105",
				says: "publication items belongs to schema Qti, no layer of installation Other"
			}
		}
		case "malformed pin": {
			const items = g.publish("items", Item, (i) => [i.id]).to(() => [g.recipient(Web, visitor)])
			const Qti = g.schema("Qti", [Item], [items])
			const Zone = g.import(
				"Zone",
				{
					installation: Qti,
					publication: items,
					definition: g.pinnedDigest(Str.toUpperCase(pinned))
				},
				(p) => [p.id],
				(z) => [z.id]
			)
			const Web = g.layer("Web", [Base], [Zone], [])
			return {
				exports: { Qti, Base, Web, visitor },
				code: "GZ0102",
				says: "import Zone's pinned digest is 64 lowercase hexadecimal digits"
			}
		}
	}
}

export const aCrossInstallationReadNamesWhatItReaches = property.exhaust(
	finite((source) => source.draw(element(refusalCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: RefusalCase) =>
			Effect.sync(() => {
				const { exports, code, says } = refusedCase(c)
				const described = describe(exports)
				assert.ok(described.kind === "refused", `${c} is refused`)
				assert.ok(
					Arr.some(described.refusals, (r) => r.code === code && Str.includes(says)(r.message)),
					`${c}: ${code} ${says}, among ${Arr.join(
						Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
						"; "
					)}`
				)
			}),
		oracle: { kind: "specification", name: "g.publish's and g.import's JSDoc" },
		box: "a recipient below its installation's root, an import from a root not reaching, a malformed pin",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "if (found.roots.get(other.name) !== other) {",
				replacement: "if (false) {",
				why: "A recipient named by a base layer names an installation no request holds."
			},
			{
				file: "packages/schema/src/desc-of.ts",
				original: "} else if (!closureOf(other, new Set()).has(layer.name)) {",
				replacement: "} else if (false) {",
				why: "An import names a publisher that holds no such publication, met only by the engine."
			},
			{
				file: "packages/schema/src/publish.ts",
				original: "!isDigest(pin.digest),",
				replacement: "false,",
				why: "A pin of the wrong form reaches the engine's wire reader, refused there without the import's span."
			}
		]
	}
)
