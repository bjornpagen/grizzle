import { Array as Arr, Option } from "effect"
import type { BaseSpec, ClosedSpec } from "#test/support/worlds/model/types.ts"

/** The base's roster `closed`; a roster the base lacks is a defect of the harness. */
const rosterIn = (base: BaseSpec, closed: string): ClosedSpec =>
	Option.getOrThrowWith(
		Arr.findFirst(base.closed, (c) => c.name === closed),
		() => new Error(`the base ${base.name} has no roster ${closed}`)
	)

/**
 * The handles of the base's roster `closed`, in its order: the one place the members of a roster are stated (BaseSpec
 * `closed`). A field of its handles names the roster alone (FieldDomain "handle"), so every value drawn for it, every
 * check of one and every code of one reads them here, and a roster changed by a migration is changed for every field
 * of it at once.
 */
export const rosterMembers = (base: BaseSpec, closed: string): Arr.NonEmptyReadonlyArray<string> =>
	rosterIn(base, closed).members
