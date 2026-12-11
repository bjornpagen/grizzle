/**
 * A variant's identity image (scalar/variant-digest.ts) of every type an arm's field is of beyond a boolean's, an
 * integer's, a float's and a text's, on PostgreSQL 19: a uuid under a domain, a date, a numeric of scale 2 and one of no
 * typmod, an inet, a cidr, a set over a roster, and a range of int4, of int8 and of dates, each its arm's one field.
 *
 * The box: one to eight cells of values drawn from few of each arm's, so equal values recur: uuids at their bytes'
 * edges, dates at PostgreSQL's epoch of dates and at the calendar's ends, decimals with NaN and the infinities,
 * networks of each family with and without a mask, every set over three handles, and short ranges. Each cell is
 * written to a relation whose generated field is its value's image (Value.digest), which PostgreSQL computes.
 *
 * Oracle: the host's image of each value (the domain entry's digestOf) is PostgreSQL's, byte for byte, and the images
 * partition the cells exactly as the reference model's identity does (variant-digests.fixtures.ts identityOf).
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Layer, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import { Sha256 } from "#compiler/scalar/values/sha256.ts"
import {
	Digests,
	digestsInstall,
	digestsTemplate,
	type Held,
	hostImageOf,
	identityOf,
	space
} from "#test/pg/fields/variant-digests.fixtures.ts"
import { listedRows, writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

type Feature = Held["tag"]

/** Each arm's value's image, the host's, is PostgreSQL's, and the images part the cells as their identity does. */
export const aVariantsImageOfEveryArmTypeIsPostgreSQLsAndItsIdentity = property.explore(space, {
	needs: { fixture: Substrate.fresh(digestsTemplate) },
	situations: [
		"id",
		"day",
		"amount",
		"ratio",
		"host",
		"network",
		"flags",
		"narrow",
		"wide",
		"days"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check:
		({ fixture }, c: Case<Feature>) =>
		(values: ReadonlyArray<Held>) =>
			Effect.flatMap(fixture, (taken) =>
				Effect.gen(function* () {
					for (const value of values) {
						c.note(value.tag)
					}
					const o = yield* openedIn(Digests, {}, digestsInstall, taken)
					yield* Effect.gen(function* () {
						const db = yield* Db.open(o.served.login.roles.app, {})
						const cells = Arr.map(values, (value, id) => ({ id, value }))
						const written = yield* writeAnswerOf(
							db.workload.cells.once({ params: {}, facts: { insert: { Cell: cells } } })
						)
						assert.equal(written._tag, "accepted", "every cell is written")
						const images = yield* listedRows(db.workload.images.once())
						assert.deepEqual(
							Arr.map(cells, (cell) => [
								cell.id,
								Sha256.toHex(Result.getOrThrow(hostImageOf(cell.value)))
							]),
							Arr.map(images, (row) => [row.id, Sha256.toHex(row.image)]),
							"each cell's image the host computes of its value is PostgreSQL's, byte for byte"
						)
						const byImage = new Map(
							Arr.map(images, (row) => [row.id, Sha256.toHex(row.image)] as const)
						)
						for (const a of cells) {
							for (const b of cells) {
								assert.equal(
									byImage.get(a.id) === byImage.get(b.id),
									identityOf(a.value) === identityOf(b.value),
									"two cells have one image exactly where their values are one identity"
								)
							}
						}
					}).pipe(
						(body) =>
							o.served.layer.pipe(
								Layer.build,
								Effect.flatMap((context) => Effect.provideContext(body, context))
							),
						Effect.scoped
					)
				}).pipe(Effect.scoped, Effect.provideService(Substrate, taken.substrate))
			).pipe(bounded),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL's own image of each value, and the reference model's identity"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/scalar/variant-digest.ts",
			original: "Array.from(members).toSorted(compareCodePoints)",
			replacement: "Array.from(members)",
			why: "A set's image reads its members in the order its value lists them, so two equal sets image apart, and the host's image of one is not PostgreSQL's."
		},
		{
			file: "packages/engine/src/lower/conservative/expr/variant.ts",
			original: '[cast(call("trim_scale", [x]), types.text)]',
			replacement: "[cast(x, types.text)]",
			why: "A numeric's image in PostgreSQL reads its text at its column's scale, 1.50 where the host's reads 1.5, so the host's image of a numeric(9, 2) value is not PostgreSQL's."
		},
		{
			file: "packages/engine/src/scalar/values/net.ts",
			original: '\ttext.includes("/") ? text :',
			replacement: "\ttrue ? text :",
			why: "A network's image on the host reads inet_out's text, which leaves a whole mask out, where PostgreSQL's cast to text states it, so the host's image of an inet of its whole mask is not PostgreSQL's."
		}
	]
})
