import { Option } from "effect"
import { defaultRule, schemaless, uncontracted, undiscriminated } from "#model/entities.ts"
import type {
	Discriminated,
	EventContract,
	LaterPositions,
	MediaAlternative
} from "#model/entities.ts"

/**
 * A media alternative's members a test leaves at what the document's silence gives: no discriminator hint, no event
 * contract, no encoding rules, no item rule, no refused field and no schema read.
 */
export const plainAlternative = {
	discriminator: undiscriminated,
	encoding: [],
	events: uncontracted,
	later: defaultRule,
	itemSchema: schemaless,
	prefixEncoding: [],
	refusedFields: [],
	schema: schemaless
} as const satisfies Partial<MediaAlternative>

/** A schema slot naming the stored schema `key`. */
export const schemaAt = (key: string): MediaAlternative["schema"] => ({ _tag: "Schema", key })

/** The store key a slot names, if it names one. */
export const slotKey = (slot: MediaAlternative["schema"]): Option.Option<string> =>
	slot._tag === "Schema" ? Option.some(slot.key) : Option.none()

/** An alternative's discriminator hint, if it is hinted. */
export const hintOf = (alternative: MediaAlternative): Option.Option<Discriminated> =>
	alternative.discriminator._tag === "Undiscriminated"
		? Option.none()
		: Option.some(alternative.discriminator)

/** An alternative's event contract, if it reads its events by one. */
export const contractOf = (alternative: MediaAlternative): Option.Option<EventContract> =>
	alternative.events._tag === "Contracted"
		? Option.some(alternative.events.contract)
		: Option.none()

/** The item rule of later positions, if they take one. */
export const itemRuleOf = <R>(later: LaterPositions<R>): Option.Option<R> =>
	later._tag === "ItemRule" ? Option.some(later.rule) : Option.none()

/** The component a discriminator branch names, if its chain ends at one. */
export const branchComponent = (branch: Discriminated["branches"][number]): Option.Option<string> =>
	branch.target._tag === "Component" ? Option.some(branch.target.name) : Option.none()
