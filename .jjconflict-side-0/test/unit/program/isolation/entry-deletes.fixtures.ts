/** What entry-deletes.test.ts reads: its deletions of Claim, and each case's login compiled as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	derived,
	key,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

/** How `retire` deletes Claim at :root beside Ended: not at all, through Claim itself, or through the entry First. */
export const ALONGSIDE = ["nothing", "Claim itself", "the filtered entry First"] as const
export type Alongside = (typeof ALONGSIDE)[number]

export const alongsideGen: Gen<Alongside> = element(ALONGSIDE)

const Claim = relation("Claim", { root: int4, step: int4 }, ["root", "step"])
const Ended = relation("Ended", { root: int4, step: int4 }, ["root", "step"])
const Hold = relation("Hold", { res: int4, seat: int4, root: int4, step: int4 }, [
	"res",
	"root",
	"step"
])

const Seats = schema(
	"EntryDeletes",
	[Claim, Ended, Hold],
	[
		unit("Root", { root: int4 }, "keyed"),
		unit("Seat", { res: int4 }, "keyed"),
		mutable(Claim),
		mutable(Ended)
	]
)
const Live = derived(
	"Live",
	query(Seats).rule((r) => {
		const { res, seat, root, step } = v(Hold, "hold")
		return r
			.match(Hold, { res, seat, root, step })
			.match(Claim, { root, step })
			.where(r.not(Ended, { root, step }))
			.find({ res, seat, root, step })
	})
)
const Laws = schema.extend([Seats], "EntryDeletesLaws", [Live], [key(on(Live, "res", "seat"))])

/**
 * The case's login over Laws: `claimer`, inserting Claims and Holds by `claim`, and `retirer`, writing Ended and Claim,
 * or Ended and First over Claim (one writable entry for each relation), deleting them as drawn by `retire`.
 */
export const loginOf = (alongside: Alongside) => {
	const first = query(Laws).rule((r) => {
		const { root, step } = v(Claim, "first")
		return r.match(Claim, { root, step }).where(Logic.eq(step, 0)).find({ root, step })
	})
	const claimer = role(Laws, "claimer", wholeEntriesOf(Laws), {
		writes: { Claim: "insert", Hold: "insert" },
		contexts: [],
		scope: {}
	})
	const claim = workload(claimer, {
		claim: ChangeSet.empty(claimer).insert(Claim, []).insert(Hold, [])
	})
	const at = { root: param("root", int4) }
	if (alongside === "the filtered entry First") {
		const { Claim: _claim, ...others } = wholeEntriesOf(Laws)
		const retirer = role(
			Laws,
			"retirer",
			{ ...others, First: first },
			{ writes: { Ended: "write", First: "write" }, contexts: [], scope: {} }
		)
		const retire = ChangeSet.empty(retirer).deleteWhere({ Ended: at, First: at })
		return changeLogin(
			login(Laws, "app", [claimer, retirer], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [claim, workload(retirer, { retire })]
			})
		)
	}
	const retirer = role(Laws, "retirer", wholeEntriesOf(Laws), {
		writes: { Ended: "write", Claim: "write" },
		contexts: [],
		scope: {}
	})
	const empty = ChangeSet.empty(retirer)
	const retire =
		alongside === "nothing"
			? empty.deleteWhere({ Ended: at })
			: empty.deleteWhere({ Ended: at, Claim: at })
	return changeLogin(
		login(Laws, "app", [claimer, retirer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [claim, workload(retirer, { retire })]
		})
	)
}
