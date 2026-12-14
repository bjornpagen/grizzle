/** STORE-FORM scratch: does grizzle store qti-pie's two-level item facet form? Prints each derived relation's holding. */
import * as g from "#index.ts"
import { asDrafted, compilation } from "#test/support/migrate/kit.ts"
import { unitLocalityText } from "#compiler/core/causes.ts"
import { uncheckedDeltaText } from "#compiler/core/errors.ts"

const Id = g.int8
const Kind = g.int4
const Entry = g.relation(
	"Entry",
	{ identifier: Id, kind: Kind, at: g.int8, createdAt: g.int8, updatedAt: g.int8, titleOrder: g.int8, ordinal: g.int8, metadataSeq: g.int8, version: g.int8 },
	["identifier", "kind"]
)
const MetadataFacet = g.relation(
	"MetadataFacet",
	{ identifier: Id, kind: Kind, seq: g.int8, facet: g.int4, value: g.int8 },
	["identifier", "kind", "seq", "facet"]
)
const VersionDocument = g.relation(
	"VersionDocument",
	{ identifier: Id, kind: Kind, number: g.int8, package: g.int8, path: g.int8 },
	["identifier", "kind", "number"]
)
const Package = g.relation("Package", { package: g.int8 }, ["package"])
const ReferenceTarget = g.relation(
	"ReferenceTarget",
	{ package: g.int8, path: g.int8, start: g.int8, name: g.int8, identifier: Id, kind: Kind },
	["package", "path", "start", "name"]
)
const Base = g.schema(
	"store_form",
	[Entry, MetadataFacet, VersionDocument, Package, ReferenceTarget],
	[
		g.unit("Key", { identifier: Id, kind: Kind }, "bulk"),
		g.unit.sealed("Pkg", { package: g.int8 }, "keyed"),

		g.contained(g.on(VersionDocument, "package"), g.on(Package, "package")),
		g.contained(g.on(ReferenceTarget, "package"), g.on(Package, "package"))
	]
)

/** Level 1: a test's live item refs beside its facet; `withItemSort` carries the item's sort keys from Entry(item). */
const level1 = (withItemSort: boolean) =>
	g.query(Base).rule((r) => {
		const t = g.v(Entry, "test")
		const f = g.v(MetadataFacet, "fact")
		const d = g.v(VersionDocument, "doc")
		const ref = g.v(ReferenceTarget, "ref")
		const it = g.v(Entry, "item")
		const base = r
			.match(Entry, { identifier: t.identifier, kind: t.kind, metadataSeq: t.metadataSeq, version: t.version })
			.match(MetadataFacet, { identifier: t.identifier, kind: t.kind, seq: t.metadataSeq, facet: f.facet, value: f.value })
			.match(VersionDocument, { identifier: t.identifier, kind: t.kind, number: t.version, package: d.package, path: d.path })
			.match(ReferenceTarget, { package: d.package, path: d.path, start: ref.start, name: ref.name, identifier: ref.identifier, kind: ref.kind })
		const head = {
			identifier: t.identifier,
			kind: t.kind,
			start: ref.start,
			name: ref.name,
			facet: f.facet,
			value: f.value,
			item: ref.identifier,
			itemKind: ref.kind
		}
		return withItemSort
			? base
					.match(Entry, { identifier: ref.identifier, kind: ref.kind, at: it.at, createdAt: it.createdAt, updatedAt: it.updatedAt, titleOrder: it.titleOrder, ordinal: it.ordinal })
					.find({ ...head, at: it.at, createdAt: it.createdAt, updatedAt: it.updatedAt, titleOrder: it.titleOrder, ordinal: it.ordinal })
			: base.find(head)
	})

const L1sorted = g.derived("ItemFacetRefSorted", level1(true))
const L1 = g.derived("ItemFacetRef", level1(false))
const Lv1 = g.schema.extend([Base], "store_form_1", [L1sorted, L1], [])

/** Level 2: one row per (item, facet, value), counted over level 1; `asUnit` names the item's fields as the Key unit's. */
const level2 = (src: typeof L1, asUnit: boolean) =>
	g.query(Lv1).rule((r) => {
		const x = g.v(src, "ref")
		return r
			.match(src, { identifier: x.identifier, kind: x.kind, start: x.start, name: x.name, facet: x.facet, value: x.value, item: x.item, itemKind: x.itemKind })
			.find(
				asUnit
					? { identifier: x.item, kind: x.itemKind, facet: x.facet, value: x.value, refs: r.count() }
					: { item: x.item, itemKind: x.itemKind, facet: x.facet, value: x.value, refs: r.count() }
			)
	})
const L2 = g.derived("ItemFacet", level2(L1, false))
const L2unit = g.derived("ItemFacetAtItem", level2(L1, true))
/** Level 2 with the item sort keys: counted over the sorted level 1. */
const L2sorted = g.derived(
	"ItemFacetSorted",
	g.query(Lv1).rule((r) => {
		const x = g.v(L1sorted, "ref")
		return r
			.match(L1sorted, { identifier: x.identifier, kind: x.kind, start: x.start, name: x.name, facet: x.facet, value: x.value, item: x.item, itemKind: x.itemKind, at: x.at, createdAt: x.createdAt, updatedAt: x.updatedAt, titleOrder: x.titleOrder, ordinal: x.ordinal })
			.find({ identifier: x.item, kind: x.itemKind, facet: x.facet, value: x.value, at: x.at, createdAt: x.createdAt, updatedAt: x.updatedAt, titleOrder: x.titleOrder, ordinal: x.ordinal, refs: r.count() })
	})
)
/** Control: a count at the test's own unit (stores counted today). */
const L2test = g.derived(
	"FacetRefsAtTest",
	g.query(Lv1).rule((r) => {
		const x = g.v(L1, "ref")
		return r
			.match(L1, { identifier: x.identifier, kind: x.kind, start: x.start, name: x.name, facet: x.facet, value: x.value, item: x.item, itemKind: x.itemKind })
			.find({ identifier: x.identifier, kind: x.kind, facet: x.facet, value: x.value, refs: r.count() })
	})
)
const Lv2 = g.schema.extend([Lv1], "store_form_2", [L2, L2unit, L2sorted, L2test], [])

const result = compilation(Lv2, asDrafted)
if (!result.ok) {
	console.log("REFUSED", JSON.stringify(result.error, null, 1).slice(0, 4000))
} else {
	for (const name of ["ItemFacetRefSorted", "ItemFacetRef", "ItemFacet", "ItemFacetAtItem", "ItemFacetSorted", "FacetRefsAtTest"]) {
		const c = result.value.checked.canonicalOf(name)
		const h = c?.holding
		console.log(name, "=>", h === undefined ? "?" : h.kind === "stored" ? `stored bound=${h.bound} references=${JSON.stringify((h.relation.unit as { references?: unknown }).references ?? null)}` : `live ${h.why.kind} ${h.why.kind === "notUnitLocal" ? `${h.why.lacks.condition}: ${unitLocalityText(h.why.lacks)}` : h.why.kind === "unboundedUpkeep" ? `${h.why.delta.reason}: ${uncheckedDeltaText(h.why.delta)}` : ""}`)
	}
}
