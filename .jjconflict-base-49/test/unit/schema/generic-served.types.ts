/**
 * A read over served queries, generic over them as qti-pie's level factories are (\`catInputsOf\`, \`partsBeforeOf\`):
 * `.over([sittings, parts], own)` declares each served query's parameters and its own, and hands its rule its own
 * parameters and each served query's rows bound at the reader's parameters of the same names, so no factory spreads a
 * generic query's parameters, binds it through `(...args: never) => object`, or asserts its rows' type. Each line
 * must type-check, and each `@ts-expect-error` states a read tsc must refuse.
 */

import * as g from "@bjornpagen/grizzle-schema"

const SittingKey = g.refinement("SittingKey", g.int8)
const Sitting = g.relation("Sitting", { stage: SittingKey, child: g.int8 }, (r) => [r.stage])
const Part = g.relation("Part", { stage: SittingKey, part: g.natural }, (r) => [r.stage, r.part])
const Delivery = g.schema("Delivery", [Sitting, Part], [])
type DeliveryNames = "Sitting" | "Part"

/** A sittings query's head, and a parts query's: what a factory requires of the queries it is given. */
type SittingTags = { readonly stage: (typeof SittingKey)["ty"] }
type PartTags = {
	readonly stage: (typeof SittingKey)["ty"]
	readonly part: (typeof g.natural)["ty"]
}

/** A factory over any sittings and parts queries, whatever their parameters, at any layer reaching Delivery's. */
export const throughOf = <
	N extends string,
	S extends g.Served<g.ParamSpecs, SittingTags>,
	P extends g.Served<g.ParamSpecs, PartTags>
>(source: {
	readonly layer: g.Layer<N | DeliveryNames>
	readonly sittings: S
	readonly parts: P
}) =>
	g
		.query("through", source.layer)
		.over([source.sittings, source.parts], { floor: g.int8 })
		.rule((r, p, [sittings, parts]) => {
			const { stage } = r.vars({ s: sittings }).s
			const { part } = r.vars({ q: parts }).q
			const { child } = r.vars({ t: Sitting }).t
			return r
				.atom(sittings, { stage })
				.atom(parts, { stage, part })
				.atom(Sitting, { stage, child })
				.select(g.gt(child, p.floor))
				.project({ stage, part })
		})

const sittings = g
	.query("sittings", Delivery)
	.params({ learner: g.int8 })
	.rule((r, p) => {
		const { stage, child } = r.vars({ s: Sitting }).s
		return r.atom(Sitting, { stage, child }).select(g.eq(child, p.learner)).project({ stage })
	})
const parts = g
	.query("parts", Delivery)
	.params({ from: g.natural })
	.rule((r, p) => {
		const { stage, part } = r.vars({ s: Part }).s
		return r.atom(Part, { stage, part }).select(g.ge(part, p.from)).project({ stage, part })
	})

export const through = throughOf({ layer: Delivery, sittings, parts })
/** The built read's parameters are each served query's and its own, by name and type. */
export const params: {
	readonly learner: typeof g.int8
	readonly from: typeof g.natural
	readonly floor: typeof g.int8
} = through.params

/** A query whose head is not a sitting's is no sittings query. */
const items = g.query("items", Delivery).rule((r) => {
	const { child } = r.vars({ s: Sitting }).s
	return r.atom(Sitting, { child }).project({ child })
})
// @ts-expect-error a served query of another head
export const wrong = throughOf({ layer: Delivery, sittings: items, parts })
