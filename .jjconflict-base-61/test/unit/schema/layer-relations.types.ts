/**
 * A layer holds its relations by name, at their types (qti-pie's levels: rootLevel's recordOf, levelOver's
 * Object.assign and the casts of g.schema's and g.layer's results): `Qti.relations.Item` is `Item`, a layer over bases
 * holds theirs too, and a factory generic over a layer bounds it by the record it reads. Each line must type-check, and
 * each `@ts-expect-error` states a read tsc must refuse.
 */

import * as g from "@bjornpagen/grizzle-schema"

const Package = g.relation("Package", { name: g.str.bytes(40) }, (r) => [r.name])
const Item = g.relation("Item", { id: g.int8, pkg: g.str.bytes(40) }, (r) => [r.id])
const Note = g.relation("Note", { id: g.int8 }, (r) => [r.id])

export const Qti = g.schema("Qti", [Package, Item], [])
export const Notes = g.layer("Notes", [Qti], [Note], [])

export const item: typeof Item = Qti.relations.Item
export const fromBase: typeof Package = Notes.relations.Package
export const own: typeof Note = Notes.relations.Note
// @ts-expect-error a root layer holds no relation of a layer above it
export const above = Qti.relations.Note

/** A factory over any layer holding Package, reading it by name. */
export const packagesOf = <
	L extends g.Layer<string> & g.HoldsRelations<{ readonly Package: typeof Package }>
>(
	level: L
) =>
	g.query("packages", level).rule((r) => {
		const { name } = r.vars({ p: level.relations.Package }).p
		return r.atom(level.relations.Package, { name }).project({ name })
	})
export const packages = packagesOf(Notes)
// @ts-expect-error a layer holding no Package
export const none = packagesOf(g.schema("Bare", [Note], []))

/** A publish generic over its relations: each inserted from its own parameter, by name, none read by name. */
export const publishOf = <
	N extends string,
	const Rs extends ReadonlyArray<g.Relation<N, g.Heading, "insertOnly" | "mutable">>
>(
	level: g.Layer<N>,
	relations: Rs
) =>
	g
		.transition(level)
		.params(g.tuplesOfEach(relations))
		.changes((u, p) => [...u.insertEach(relations, p)])
export const publish = g.updateProgram(
	"publish",
	Qti,
	g.call,
	publishOf(Qti, [Package, Item]),
	[],
	[],
	() => []
)
export const rows: { readonly Package: unknown; readonly Item: unknown } = g.tuplesOfEach([
	Package,
	Item
])

/** A relation parameter less an attribute every relation it is of holds (qti-pie's package rows). */
export const itemRows: { readonly id: typeof g.int8 } = g
	.tuplesOf(Item)
	.without("pkg").relationParam
// @ts-expect-error an attribute the heading lacks
export const stray = g.tuplesOf(Item).without("name")
