/** What the property of former-roles.test.ts reads: its space of crossings over a cluster's roles, and its case. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result } from "effect"
import {
	decideFormerSpace,
	formerCandidates,
	type StatedFormerSpace
} from "#adapter/migrate/former-roles.ts"
import { parseRolePrefix, type RoleSpace } from "#compiler/core/identity.ts"

/** How a drawn crossing's former roles stand. */
export type FormerFeature =
	| "bound under the connection's space"
	| "bound under the stated space"
	| "a stated space the connection's"
	| "absent"
	| "partial"
	| "ambiguous"

const prefixed = (text: string): RoleSpace => {
	const prefix = parseRolePrefix(text)
	if (!prefix.ok) {
		throw new Error(`${text} is a role prefix`)
	}
	return { kind: "prefixed", prefix: prefix.value }
}

/** A space's role of `stem`, by the specification: the stem itself, or `<prefix>__<stem>`. */
const roleUnder = (space: RoleSpace, stem: string): string =>
	space.kind === "stems" ? stem : `${space.prefix}__${stem}`

const spaces: Arr.NonEmptyReadonlyArray<RoleSpace> = [
	{ kind: "stems" },
	prefixed("timeback"),
	prefixed("old")
]

/** A drawn crossing: the connection's space, the stated one, the record's stems and the roles the cluster holds. */
export interface Drawn {
	readonly connection: RoleSpace
	readonly stated: StatedFormerSpace
	readonly stems: readonly [string, ...Array<string>]
	readonly held: ReadonlyMap<string, number>
}

export const formerGen: Gen<Drawn> = (source) => {
	const connection = source.draw(element(spaces))
	const stated: StatedFormerSpace = source.draw(
		element<StatedFormerSpace>([
			{ kind: "unstated" },
			...Arr.map(spaces, (space): StatedFormerSpace => ({ kind: "stated", space }))
		])
	)
	const stems = source.draw(
		element<readonly [string, ...Array<string>]>([
			["timeback_lists__reader"],
			["timeback_lists__reader", "timeback_lists__writer"]
		])
	)
	const held = new Map<string, number>()
	let oid = 16384
	for (const space of spaces) {
		for (const stem of stems) {
			if (source.draw(element([false, true]))) {
				held.set(roleUnder(space, stem), oid)
			}
			oid += 1
		}
	}
	return { connection, stated, stems, held }
}

const sameSpace = (a: RoleSpace, b: RoleSpace): boolean => roleUnder(a, "x") === roleUnder(b, "x")

/**
 * The binding by the specification: the candidates are the connection's space and the stated one; it binds exactly
 * where one candidate holds any of the record's roles and that one holds every one of them, each by its OID; where no
 * candidate holds any it is absent, where two do ambiguous, and where the one holds only some partial.
 */
export const formerCase = (d: Drawn, c: Case<FormerFeature>) =>
	Effect.sync(() => {
		const candidates =
			d.stated.kind === "stated" && !sameSpace(d.stated.space, d.connection)
				? [d.connection, d.stated.space]
				: [d.connection]
		if (d.stated.kind === "stated" && sameSpace(d.stated.space, d.connection)) {
			c.note("a stated space the connection's")
		}
		const holding = Arr.filter(candidates, (space) =>
			Arr.some(d.stems, (stem) => d.held.has(roleUnder(space, stem)))
		)
		const read: unknown = decideFormerSpace(
			formerCandidates(d.connection, d.stated),
			d.stems,
			d.held
		)
		const [one] = holding
		if (one === undefined) {
			c.note("absent")
			assert.deepEqual(
				read,
				Result.fail({ kind: "absent", candidates }),
				"no candidate holds any: absent"
			)
			return
		}
		if (holding.length > 1) {
			c.note("ambiguous")
			assert.deepEqual(
				read,
				Result.fail({ kind: "ambiguous", spaces: holding }),
				"two candidates hold some"
			)
			return
		}
		const lacking = Arr.filter(d.stems, (stem) => !d.held.has(roleUnder(one, stem)))
		if (lacking.length > 0) {
			c.note("partial")
			assert.deepEqual(
				read,
				Result.fail({
					kind: "partial",
					space: one,
					held: Arr.filter(d.stems, (stem) => d.held.has(roleUnder(one, stem))),
					lacking
				}),
				"the one candidate holds only some: partial"
			)
			return
		}
		c.note(
			sameSpace(one, d.connection)
				? "bound under the connection's space"
				: "bound under the stated space"
		)
		assert.deepEqual(
			read,
			Result.succeed({
				space: one,
				roles: Arr.map(d.stems, (stem) => ({
					stem,
					role: roleUnder(one, stem),
					oid: d.held.get(roleUnder(one, stem))
				}))
			}),
			"the one candidate holds every role: bound, each by its OID"
		)
	})
