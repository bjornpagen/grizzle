/** What the properties of read-domain.test.ts read: its spaces, models and helpers. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { bigint } from "@bjornpagen/testing/values"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int8, mintOf } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { Id, toId } from "#test/support/ids.ts"
import { fixtureTemplate } from "#test/support/pg/reads/support.ts"

const centsKey = Symbol("Cents")
/** A declared domain a stored field declares. */
const Cents = domain(centsKey, "Cents", int8, (x) => Logic.between(x, 0n, 100n))

const shareKey = Symbol("Share")
/**
 * A declared domain no stored field declares, of Cents's definition: domains of one definition share one installed
 * domain, so a refusal by it is a refusal by either.
 */
const Share = domain(shareKey, "Share", int8, (x) => Logic.between(x, 0n, 100n))

const ratioKey = Symbol("Ratio")
/** A declared domain no stored field declares, of its own definition: only a parameter's cast checks it. */
const Ratio = domain(ratioKey, "Ratio", int8, (x) => Logic.between(x, 0n, 50n))

/** Each domain's values on the host, minted under its key. */
export const toCents = mintOf(centsKey)
export const toShare = mintOf(shareKey)
export const toRatio = mintOf(ratioKey)

const Price = relation("Price", { id: Id, amount: Cents }, ["id"])

export const Priced = schema("Priced", [Price], [])

/** The prices of the amount `amount`, a stored field's domain. */
const byAmount = query(Priced).rule((r) => {
	const { id, amount } = v(Price, "price")
	return r
		.match(Price, { id, amount })
		.where(Logic.eq(amount, param("amount", Cents)))
		.find({ id })
})

/** Every price beside the share `share`, of a domain only the parameter is cast to. */
const shared = query(Priced).rule((r) => {
	const { id } = v(Price, "price")
	return r.match(Price, { id }).find({ id, share: param("share", Share) })
})

/** Every price beside the ratio `ratio`, of a domain of its own definition only the parameter is cast to. */
const rated = query(Priced).rule((r) => {
	const { id } = v(Price, "price")
	return r.match(Price, { id }).find({ id, ratio: param("ratio", Ratio) })
})

export const stored = [
	{ id: toId("00000000-0000-4000-8000-000000000001"), amount: toCents(7n) },
	{ id: toId("00000000-0000-4000-8000-000000000002"), amount: toCents(40n) }
] as const

/**
 * Which domain the read's parameter is cast to: one a stored field declares (Cents), one of its definition only the
 * parameter is (Share), or one of its own definition only the parameter is (Ratio).
 */
type Via = "stored" | "shared" | "own"

/**
 * Each read's domain, its bounds, and the declared domains its installed domain is, whose laws its refusal names:
 * every domain of the definition, since PostgreSQL reports the installed domain alone.
 */
export const domainOf = {
	stored: { domain: "Cents", most: 100n, laws: ["Cents", "Share"] },
	shared: { domain: "Share", most: 100n, laws: ["Cents", "Share"] },
	own: { domain: "Ratio", most: 50n, laws: ["Ratio"] }
} as const satisfies Record<
	Via,
	{ readonly domain: string; readonly most: bigint; readonly laws: ReadonlyArray<string> }
>

interface Case {
	readonly via: Via
	readonly value: bigint
}

/** A value of int8 from -20 to 120: inside every domain, inside Cents and Share alone, or outside them all. */
export const caseGen: Gen<Case> = (source) => ({
	via: source.draw(element(["stored", "shared", "own"] as const)),
	value: source.draw(bigint(-20n, 120n))
})

/** Whether a value is inside the domain of `via`'s read. */
export const inside = (via: Via, value: bigint): boolean =>
	value >= 0n && value <= domainOf[via].most

export type Feature = `${Via} outside its domain refused` | `${Via} answered`

/** How the module's fixture is installed: its label and the programs its login's workload holds. */
export const domainInstall = Object.freeze({
	label: "read-domain",
	programs: { byAmount, shared, rated }
})

/** Priced installed as `grizzle generate` drafts it, once per member: the template every case clones. */
export const domainTemplate = fixtureTemplate(import.meta, Priced, domainInstall)
