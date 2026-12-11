import { Array as Arr, Option } from "effect"
import { deltaTargets } from "#test/support/worlds/model/session/apply.ts"
import { relationSpecOf, roleOf } from "#test/support/worlds/model/session/state.ts"
import {
	updatableFields,
	type Written,
	writtenNamed
} from "#test/support/worlds/model/session/writes.ts"
import type { Action, BaseSpec, EntryOp, ModelState } from "#test/support/worlds/model/types.ts"

/**
 * A form a ChangeSet's write takes, as grizzle plans it: an insertion (write/insert/protocol.ts); an exact deletion of
 * the stated facts (write/delete/exact.ts); a put's target (write/put/choose.ts PutChoice `target`): an UPDATE ... FROM
 * then the insert half of a put held to its entry or claims (`updateThenInsert`), the split of a put that may move a
 * unique value or a range key's (`uniqueSplit`), the displacing deletion and the insert half (`deleteThenInsert`), the
 * insert half alone of a put that sets no field (`insertHalf`), the ON CONFLICT DO UPDATE of a whole put
 * (`onConflictDoUpdate`), and an UPDATE ... FROM alone and an owner's put, which no op of the model's bases takes; an
 * anchored deletion, which no op of the model states; and a read-back of a delta or of rows (write/schedule/plan.ts
 * ReadBack).
 */
export type WriteForm =
	| "insert"
	| "exactDelete"
	| "anchoredDelete"
	| "updateThenInsert"
	| "updateFrom"
	| "uniqueSplit"
	| "deleteThenInsert"
	| "insertHalf"
	| "onConflictDoUpdate"
	| "ownerPut"
	| "readBack"

/**
 * The target grizzle chooses for a put through `w` (write/put/choose.ts choosePutTargets), restated over the base: the
 * fields it sets over a stored row, the target's fields outside its primary key that `w` may update (writes.ts
 * updatableFields); a key holding a range, or a field it sets that a candidate key reads, splits it where it sets one
 * and no read-back reads the target's delta, else its displacing deletion and insert half; one that sets none is its
 * insert half alone; any other is held to its entry, a query entry's (no base here states a scope), or whole.
 */
const putForm = (base: BaseSpec, w: Written, deltaRead: boolean): WriteForm => {
	const spec = relationSpecOf(base, w.target)
	if (spec === undefined) {
		return "insertHalf"
	}
	const set = Arr.filter(updatableFields(base, w), (f) => !spec.key.includes(f))
	const ranged = Arr.some(
		spec.fields,
		(f) => spec.key.includes(f.name) && f.domain.kind === "range"
	)
	const moving = Arr.some(base.laws, (l) =>
		l.kind === "key"
			? l.relation === w.target && Arr.some(l.fields, (f) => set.includes(f))
			: l.kind === "rangeKey" &&
				l.relation === w.target &&
				Arr.some([...l.scalars, l.range], (f) => set.includes(f))
	)
	if (ranged || moving) {
		return Arr.isReadonlyArrayNonEmpty(set) && !deltaRead ? "uniqueSplit" : "deleteThenInsert"
	}
	if (!Arr.isReadonlyArrayNonEmpty(set)) {
		return "insertHalf"
	}
	return w.kind === "query" ? "updateThenInsert" : "onConflictDoUpdate"
}

/**
 * The forms an apply's ChangeSet takes through its session's role, as the model restates grizzle's plan: each op's
 * (an insertion, an exact deletion, a put's target), and a read-back where it reads any; none for any other action.
 * The executor holds the restatement to the plan grizzle compiled (drive/index.ts runStep).
 */
export const writeFormsOf = (state: ModelState, action: Action): ReadonlyArray<WriteForm> => {
	if (action.kind !== "apply") {
		return []
	}
	const session = state.sessions[action.session]
	const role = session?.kind === "db" ? roleOf(state.install, session.role) : undefined
	if (role === undefined) {
		return []
	}
	const base = state.install.base
	const deltas = deltaTargets(base, role, action.strata, action.reads)
	const opForm = (op: EntryOp): ReadonlyArray<WriteForm> =>
		Option.match(Option.fromUndefinedOr(writtenNamed(base, role, op.relation)), {
			onNone: () => [],
			onSome: (w): ReadonlyArray<WriteForm> => {
				switch (op.kind) {
					case "insert":
						return ["insert"]
					case "delete":
						return ["exactDelete"]
					case "put":
						return [putForm(base, w, deltas.has(w.target))]
				}
			}
		})
	return Arr.dedupe([
		...Arr.flatMap(action.strata.flat(), opForm),
		...(Arr.isReadonlyArrayNonEmpty(action.reads) ? (["readBack"] as const) : [])
	])
}
