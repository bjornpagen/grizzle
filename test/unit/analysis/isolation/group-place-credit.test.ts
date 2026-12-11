/**
 * A law's row at a group a served write locks is held by that lock, a derived unit's as a declared unit's
 * (analysis/isolation/borrows.ts writtenPlaces over groupPlaces, witnessAt): every served write of the grouped
 * relation's rows borrows the referenced row's place exclusively at its group, its declared unit's or, where it sits in
 * none, its derived unit's (core/certificate.ts BorrowLock `rows`), so a law's row of that relation at the key the
 * written row's place holds changes under no other call while this one holds it. Before (qti-pie CAT-CODE 7e431f13,
 * against grizzle ba267d2a), writtenPlaces kept a declared unit's places alone, so a law tying two grouped relations at
 * a derived unit's key was refused `law` though both writes held its lock there.
 *
 * The box: Moment(s, at) keyed by both, under no unit or under S(s); Opened(k, s, at) and Closed(k, s, at), each
 * (s, at) contained in Moment's; Both, the stored join of Opened and Closed at one (s, at), under a check no row holds
 * (Apart); and one role inserting all three, whose `close` inserts a Closed at :s and :at where no Opened is, and whose
 * `open` inserts an Opened where no Closed is, each a read of the other's group at Moment's key: 2 cases.
 *
 * Oracle: specification: both members fault nothing; under no unit each borrows Moment's derived unit exclusively,
 * under S the unit S.
 *
 * Features: Moment's place, derived or declared.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { lockName } from "#compiler/analysis/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	login,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

type Place = "derived" | "declared"

const Moment = relation("Moment", { s: int4, at: int4 }, ["s", "at"])
const Opened = relation("Opened", { k: int4, s: int4, at: int4 }, ["k"])
const Closed = relation("Closed", { k: int4, s: int4, at: int4 }, ["k"])

/** The login of a case: Moment's place as `place` says, the check Apart over Both, and the members `close` and `open`. */
const loginOf = (place: Place) => {
	const Base = schema(
		"GroupPlaces",
		[Moment, Opened, Closed],
		[
			contained(on(Opened, "s", "at"), on(Moment, "s", "at")),
			contained(on(Closed, "s", "at"), on(Moment, "s", "at")),
			...(place === "declared" ? [unit("S", { s: int4 }, "keyed")] : [])
		]
	)
	const Both = derived(
		"Both",
		query(Base).rule((r) => {
			const { s, at } = v(Opened, "o")
			return r.match(Opened, { s, at }).match(Closed, { s, at }).find({ s, at })
		})
	)
	const S = schema.extend(
		[Base],
		"GroupPlaces_1",
		[Both],
		[check("Apart", Both, (b) => Logic.lt(b.s, b.s))]
	)
	const writer = role(
		S,
		"writer",
		{ Moment, Opened, Closed },
		{ writes: { Moment: "insert", Opened: "insert", Closed: "insert" }, contexts: [], scope: {} }
	)
	const mine = writer.relations
	const close = ChangeSet.empty(writer).insert(
		mine.Closed,
		query(writer).rule((r) =>
			r
				.match(mine.Moment, { s: param("s", int4), at: param("at", int4) })
				.where(r.not(mine.Opened, { s: param("s", int4), at: param("at", int4) }))
				.find({ k: param("k", int4), s: param("s", int4), at: param("at", int4) })
		)
	)
	const open = ChangeSet.empty(writer).insert(
		mine.Opened,
		query(writer).rule((r) =>
			r
				.match(mine.Moment, { s: param("s", int4), at: param("at", int4) })
				.where(r.not(mine.Closed, { s: param("s", int4), at: param("at", int4) }))
				.find({ k: param("k", int4), s: param("s", int4), at: param("at", int4) })
		)
	)
	return login(S, "app", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { close, open })]
	})
}

const placeGen: Gen<Place> = (source) => source.draw(element<Place>(["derived", "declared"]))

/** A law's row at a group a served write locks is held by that lock, a derived unit's as a declared unit's. */
export const aLawsRowAtAGroupAServedWriteLocksIsHeldByThatLockADerivedUnitsAsADeclaredUnits =
	property.exhaust(finite(placeGen), {
		box: "Moment(s, at) under no unit or S(s); Opened and Closed at Moment's key; Both their join at one (s, at) under a check no row holds; `close` and `open` each inserting where the other's group at Moment's key is empty",
		needs: {},
		situations: ["derived", "declared"] satisfies ReadonlyArray<Reached<Place>>,
		check: (_, c: Case<Place>) => (place: Place) =>
			Effect.sync(() => {
				c.note(place)
				const members = compiledMembers(changeLogin(loginOf(place)))
				assert.deepEqual(
					Arr.map(members, (m) => m.member),
					["close", "open"],
					"the login's members"
				)
				for (const m of members) {
					assert.deepEqual(m.entry.compiled.locks.faults, [], `${m.member}'s faults`)
					assert.deepEqual(
						Arr.map(m.entry.compiled.locks.borrows, (b) => `${lockName(b.lock)} ${b.mode}`),
						[place === "derived" ? "rows Moment exclusive" : "unit S exclusive"],
						`${m.member}'s borrows`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "both members fault nothing, each borrowing Moment's place exclusively, its derived unit under no unit, S under S"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t...groupPlaces(at, relation)\n",
				replacement: '\t\t...groupPlaces(at, relation).filter((p) => p.lock.kind === "unit")\n',
				why: "A derived unit's group lock holds no law's row, as at ba267d2a: under no unit, `close` and `open` are refused `law` at Apart, each the other's row at Moment's key though both hold its derived unit there."
			}
		]
	})
