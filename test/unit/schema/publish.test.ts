/**
 * Reads across installations, written by the TypeScript API (g.publish, g.grant, g.import): Qti's publication of
 * Item's id and title, granted to Web's visitor, writes exactly the compile input the engine's bundle cases answer
 * (test/pg/cli/bundle.test.ts), and Web's import of it writes exactly their Zone relation, pinned to the publication's
 * definition. Describing refuses a publication no grant names (GZ0105), a granted principal whose layer two
 * installations' roots reach (GZ0105), and a pin that is not 64 lowercase hexadecimal digits (GZ0102).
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
	derivedBundleExports,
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
	const items = g.publish("items", Item, (i) => [i.id])
	const QtiBase = g.schema("QtiBase", [Item], [items])
	const Qti = g.layer("Qti", [QtiBase], [], [])
	const Zone = g.import(
		"Zone",
		{ publication: items, definition: g.pinnedDigest(pinned) },
		(p) => [p.id],
		(z) => [z.id]
	)
	const Web = g.schema("Web", [Zone], [])
	const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
	return { QtiBase, Qti, Web, visitor, itemsGrant: g.grant(items, [visitor]) }
}

const writerCases = [
	"publisher",
	"consumer",
	"derived publication",
	"publication below its root",
	"external principal grant",
	"external publication import"
] as const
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
					case "derived publication": {
						const derived = describe(derivedBundleExports(pinned))
						assert.ok(
							derived.kind === "described",
							"the derived publication and its reader are described"
						)
						const imports = Arr.flatMap(derived.inputs, (input) =>
							Arr.flatMap(input.description.schemas, (schema) =>
								Arr.flatMap(schema.relations, (relation) =>
									relation.definition.kind === "imported" ? [relation.name] : []
								)
							)
						)
						assert.deepEqual(imports, ["Shelf"])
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
					case "external principal grant": {
						const Item = g.relation("Item", { id: g.int4, title: g.int4 }, (i) => [i.id])
						const items = g.publish("items", Item, (i) => [i.id, i.title])
						const Qti = g.schema("Qti", [Item], [items])
						const itemsGrant = g.grant(items, [g.externalPrincipal("Web", "visitor")])
						const decoupled = describe({ Qti, itemsGrant })
						assert.ok(decoupled.kind === "described", "publisher with externalPrincipal describes")
						assert.equal(decoupled.inputs.length, 1, "only Qti is described, no consumer module")
						const first = decoupled.inputs[0]
						assert.ok(first !== undefined, "Qti input present")
						assert.equal(
							written({
								...first,
								spans: { files: [], spans: [] },
								emit: { exports: [] }
							}),
							publisherText,
							"externalPrincipal produces the exact same canonical wire description as a same-bundle grant"
						)
						break
					}
					case "external publication import": {
						const extItems = g.externalPublication("Qti", "Qti", "items", {
							id: g.int4,
							title: g.int4
						})
						const Zone = g.import(
							"Zone",
							{ publication: extItems, definition: g.pinnedDigest(pinned) },
							(p) => [p.id],
							(z) => [z.id]
						)
						const Web = g.schema("Web", [Zone], [])
						const decoupled = describe({ Web })
						assert.ok(decoupled.kind === "described", "consumer with externalPublication describes")
						assert.equal(decoupled.inputs.length, 1, "only Web is described, no publisher module")
						const first = decoupled.inputs[0]
						assert.ok(first !== undefined, "Web input present")
						const text = written({
							...first,
							spans: { files: [], spans: [] },
							emit: { exports: [] }
						})
						assert.ok(
							Str.includes(`"relations":[${zoneText(pinned)}]`)(text),
							`externalPublication import matches same-bundle Zone wire text: ${text}`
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

const refusalCases = [
	"ungranted publication",
	"principal of a shared layer",
	"malformed pin",
	"external publication with sameBundle",
	"empty external principal"
] as const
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
	const items = g.publish("items", Item, (i) => [i.id])
	const Qti = g.schema("Qti", [Item], [items])
	const Zone = (definition: string) =>
		g.import(
			"Zone",
			{ publication: items, definition: g.pinnedDigest(definition) },
			(p) => [p.id],
			(z) => [z.id]
		)
	switch (c) {
		case "ungranted publication": {
			const Web = g.schema("Web", [Zone(pinned)], [])
			const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
			return {
				exports: { Qti, Web, visitor },
				code: "GZ0105",
				says: "publication items is granted to no principal"
			}
		}
		case "principal of a shared layer": {
			const Base = g.schema("Base", [Zone(pinned)], [])
			const visitor = g.principal("visitor", Base, [], [], [], [], [], [], [], [])
			return {
				exports: {
					Qti,
					Base,
					WebA: g.layer("WebA", [Base], [], []),
					WebB: g.layer("WebB", [Base], [], []),
					visitor,
					itemsGrant: g.grant(items, [visitor])
				},
				code: "GZ0105",
				says: "which the roots WebA and WebB each reach"
			}
		}
		case "malformed pin": {
			const Web = g.schema("Web", [Zone(Str.toUpperCase(pinned))], [])
			const visitor = g.principal("visitor", Web, [], [], [], [], [], [], [], [])
			return {
				exports: { Qti, Web, visitor, itemsGrant: g.grant(items, [visitor]) },
				code: "GZ0102",
				says: "import Zone's pinned digest is 64 lowercase hexadecimal digits"
			}
		}
		case "external publication with sameBundle": {
			const extItems = g.externalPublication("Qti", "Qti", "items", { id: g.int4 })
			const badImport: unknown = Reflect.apply(g.import, undefined, [
				"Zone",
				{ publication: extItems, definition: g.sameBundle },
				(p: { readonly id: unknown }) => [p.id],
				(z: { readonly id: unknown }) => [z.id]
			])
			const Web: unknown = Reflect.apply(g.schema, undefined, ["Web", [badImport], []])
			return {
				exports: { Web },
				code: "GZ0102",
				says: "reads an external publication and requires g.pinnedDigest"
			}
		}
		case "empty external principal": {
			const badGrant = g.grant(items, [g.externalPrincipal("", "visitor")])
			return {
				exports: { Qti, badGrant },
				code: "GZ0102",
				says: "g.externalPrincipal takes a non-empty installation root name"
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
		box: "a publication no grant names, a granted principal two roots reach, a malformed pin",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "\t\t\tif (first === undefined) {\n",
				replacement: "\t\t\tif (false) {\n",
				why: "A publication no grant names describes, its recipients unread."
			},
			{
				file: "packages/schema/src/desc-of.ts",
				original: "\t\tif (more.length > 0) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A principal of a layer two roots reach is described as the first root's, an installation chosen silently."
			},
			{
				file: "packages/schema/src/publish.ts",
				original: 'typeof digest !== "string" || !isDigest(digest),',
				replacement: "false,",
				why: "A pin of the wrong form reaches the engine's wire reader, refused there without the import's span."
			}
		]
	}
)
