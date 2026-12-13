/**
 * A load counts a column whose declared type is a SHA-256 digest at its 32 bytes in every map its insert builds
 * (load/stage.ts keyReadsOf, LoadRelation `widths`), whatever expression computes it: a digest a document's row does
 * not state, computed by the insert from a column it does, is no stage column, and its width is its declaration's.
 *
 * Each case, a login of one loaded member inserting Shelf's Sent shape, `Sent(book, n) → note, sent`, `sent` the
 * SHA-256 of `note`, from a relation parameter of the document's sends (qti-pie's VersionSent from sentKeys), the
 * digest beside the key or within it (`placings`). Compiled as `grizzle generate` drafts the installation, with no
 * database (test/support/compiled-served.ts compiledInstallation).
 *
 * Oracle: the specification: the load compiles, and the stage of the sends counts the digest as a fixed read of
 * sha256Octets bytes in the image of Sent's insert, and, within the key, in its key too.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { sha256Octets } from "#compiler/core/digest.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import type { ColumnRead } from "#compiler/load/ingest.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { int4, natural, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { Variants } from "#compiler/served/variants.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const placings = ["beside the key", "within the key"] as const
type Placing = (typeof placings)[number]

/** The login of one loaded member inserting Sent from its sends, the digest placed as `placing` says. */
const loginOf = (placing: Placing) => {
	const fields = { book: int4, n: natural, note: str.bytes(64), sent: sha256 }
	const Sent =
		placing === "beside the key"
			? relation("Sent", fields, ["book", "n"])
			: relation("Sent", fields, ["book", "n", "sent"])
	const base = schema(
		`digest_image_${placing === "beside the key" ? "beside" : "within"}`,
		[Sent],
		[unit("Books", { book: int4 })]
	)
	const loader = role(
		base,
		"loader",
		{ Sent },
		{ writes: { Sent: "insert" }, contexts: [], scope: {} }
	)
	const load = ChangeSet.empty(loader).insert(
		Sent,
		query(loader).rule((r) => {
			const sends = r.relation("sends", { book: int4, n: natural, note: str.bytes(64) })
			const { book, n, note } = v(sends, "send")
			return r.match(sends, { book, n, note }).find({ book, n, note, sent: Crypto.sha256(note) })
		})
	)
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
	})
}

/** Every change a load's variants hold. */
const changesOf = <C>(v: Variants<C>): ReadonlyArray<C> =>
	v.kind === "change" ? [v.change] : [...changesOf(v.holding), ...changesOf(v.lacking)]

/** A digest a load's insert computes is counted at its declared 32 bytes. */
export const aComputedDigestIsCountedAtItsDeclaredWidth = property.exhaust(
	finite((source): Placing => source.draw(element(placings))),
	{
		needs: {},
		situations: placings satisfies ReadonlyArray<Reached<Placing>>,
		check: (_, c: Case<Placing>) => (placing) =>
			Effect.sync(() => {
				c.note(placing)
				const built = defined(builtLogin(loginOf(placing)), "a login built by login(...)")
				const owned = succeeded(built.base.content.owned(), "the login's base")
				const { installation } = Effect.runSync(
					compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
				)
				const forms = Arr.flatMap(installation.loads, (load) => changesOf(load.variants))
				assert.ok(forms.length > 0, "the login compiles a load")
				const digest = (read: ColumnRead): boolean =>
					read.kind === "fixed" && read.bytes === sha256Octets
				for (const form of forms) {
					const reads = Arr.flatMap(form.stages, (s) => s.keys)
					assert.ok(reads.length > 0, "the sends' stage is read by Sent's insert")
					for (const read of reads) {
						assert.ok(Arr.some(read.image, digest), "the image counts the digest at 32 bytes")
						assert.equal(
							Arr.some(read.key, digest),
							placing === "within the key",
							"the key counts the digest exactly where it holds it"
						)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "load/stage.ts keyReadsOf: a column of a declared fixed width is counted at it, a SHA-256 digest at 32 bytes"
		},
		box: "Sent's shape, its digest of the note computed by the insert, beside its key or within it",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/stage.ts",
				original: "\t\t\tconst bytes = relation.widths.get(name)\n",
				replacement: "\t\t\tconst bytes = relation.key.some((k) => k.column === name) ? relation.widths.get(name) : undefined\n",
				why: "A digest beside the key, which the insert computes from a stated column, is counted by no width, so the load of Shelf's Sent dies at compile (keyReadsOf's internal compiler error)."
			}
		]
	}
)
