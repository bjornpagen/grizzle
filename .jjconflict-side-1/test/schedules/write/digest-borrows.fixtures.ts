/** What the property of digest-borrows.test.ts reads: its schema, its space and its helpers. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { String as Str } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import {
	contained,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { Sha256 } from "#compiler/scalar/values/sha256.ts"
import { succeeded } from "#test/support/assert.ts"
import { rigTemplate } from "#test/support/schedules/rig.ts"

/** A path of any length, as pantry's EntryPath is: no key holds it as itself, so a key holds its digest. */
const Path = str.regex("^.*$", "su")

/** A document, keyed by its digest, under the unit Docs at it. */
export const T = relation("T", { x: sha256 }, ["x"])

/** A reference, keyed by its number, under the unit Refs at it, naming its document by its path, whose digest h, a
 * stored generated field, is contained in T's key. */
export const R = relation.generated("R", { b: int4, p: Path }, ["b"], (row) => ({
	h: generated(sha256, Crypto.sha256(row.p))
}))

/** The relation a held call inserts last, which the owner's SHARE lock holds it at. */
export const Gate = relation("Gate", { n: int4 }, ["n"])

/**
 * The schema, R's h contained in T's x, T under the unit Docs at x, both mutable, and the role `writer`, which writes T
 * and R and inserts Gate. Its login `server` serves `drop`, deleting T at :x; `heldAdd`, inserting R at :b and :p, its
 * h the digest of :p, then in a later stratum a Gate row; and `heldMove`, putting R's p at :b to :p, an UPDATE whose
 * row's h PostgreSQL computes again, then a Gate row.
 */
export const digests = (name: string) => {
	const base = schema(
		name,
		[T, R, Gate],
		[
			contained(on(R, "h"), on(T, "x")),
			unit("Docs", { x: sha256 }, "keyed"),
			unit("Refs", { b: int4 }, "keyed"),
			mutable(T),
			mutable(R)
		]
	)
	const writer = role(
		base,
		"writer",
		{ T, R, Gate },
		{ writes: { T: "write", R: "write", Gate: "insert" }, contexts: [], scope: {} }
	)
	const mine = writer.relations
	const add = ChangeSet.empty(writer).insert(
		mine.R,
		query(writer).rule((r) => r.find({ b: param("b", int4), p: param("p", Path) }))
	)
	const move = ChangeSet.empty(writer).put(
		mine.R,
		query(writer).rule((r) =>
			r.match(mine.R, { b: param("b", int4) }).find({ b: param("b", int4), p: param("p", Path) })
		)
	)
	const drop = ChangeSet.empty(writer).delete(
		mine.T,
		query(writer).rule((r) =>
			r.match(mine.T, { x: param("x", sha256) }).find({ x: param("x", sha256) })
		)
	)
	const gate = ChangeSet.empty(writer).insert(mine.Gate, [])
	return {
		schema: base,
		writer,
		server: login(base, "server", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, {
					drop,
					heldAdd: ChangeSet.sequence(add, gate),
					heldMove: ChangeSet.sequence(move, gate)
				})
			]
		})
	}
}

/** W's member: an insert of R, or a put of its p. */
type WMember = "add" | "move"

/** One case of the box: W's member, and A's delete at the digest of W's new path or at another's. */
interface Race {
	readonly w: WMember
	readonly atW: boolean
}

export const raceGen: Gen<Race> = (s) => ({
	w: s.draw(element(["add", "move"] as const)),
	atW: s.draw(element([false, true] as const))
})

export type RaceFeature =
	| "W inserts a reference"
	| "W puts a reference's path"
	| "A at W's digest"
	| "A at another digest"

/** W's reference's number. */
export const wRef = 1

/** The path W writes, multibyte and past a SHA-256 block, so its digest is no prefix of it. */
export const newPath = `docs/${Str.repeat(40)("é")}/ünit.xml`

/** The path a put's reference holds before W moves it. */
export const oldPath = "docs/old.xml"

/** Another path, whose document A deletes where it is not at W's. */
export const otherPath = "docs/other.xml"

/** A path's digest as R's h holds it: SHA-256 of its UTF-8, as PostgreSQL's sha256(convert_to(p, 'UTF8')). */
export const digestOf = (path: string): Sha256 => succeeded(Sha256.ofText(path), "a path's digest")

/** The schedule's installation made once (support/schedules/rig.ts rigTemplate). */
export const digestRig = rigTemplate(import.meta, "digest borrows", digests)
